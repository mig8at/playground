package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"
	"strings"
	"time"

	"creditop/my-tools/connectors/admin"
)

// El admin de legacy-application por su conector (`connectors/admin`): la sesión, el token CSRF y las páginas de Inertia por
// HTTP, sin navegador. Las credenciales salen de `connectors/.env.<ambiente>` (ADMIN_USER y ADMIN_PASS), una cuenta por persona.
//
// ⚠ ENTRAR (`admin login`) TECLEA UNA CONTRASEÑA, así que lo corre una persona y NO se ofrece como herramienta del modelo.
// Lo guardado después lo usan los demás comandos. Lo que escribe (`admin allied-create`) no escribe sin `--apply`.

func adminTargetParam(required bool) param {
	return param{Name: "target", Type: "string", Desc: "el ambiente del admin (qa no tiene admin propio: usá dev; producción es sólo lectura)", Required: required, Enum: admin.Targets}
}

func adminTargets(arg string) ([]string, int) {
	if arg == "" {
		return admin.Targets, 0
	}
	if _, err := admin.BaseFor(arg); err != nil {
		return nil, fail(2, "%v", err)
	}
	return []string{strings.ToLower(arg)}, 0
}

func runAdminLogin(args []string) int {
	fs := flag.NewFlagSet("admin login", flag.ContinueOnError)
	target := fs.String("target", "", "dev | staging | local")
	if fs.Parse(args) != nil {
		return 2
	}
	if *target == "" {
		return fail(2, "falta --target (%s)", strings.Join(admin.Targets, " | "))
	}
	if _, err := admin.BaseFor(*target); err != nil {
		return fail(2, "%v", err)
	}
	t := strings.ToLower(*target)
	var s *admin.StoredSession
	var err error
	if t == "local" {
		_, s, err = admin.LoginLocal(context.Background())
	} else {
		user, pass, cerr := admin.Credentials(t)
		if cerr != nil {
			return fail(2, "%v", cerr)
		}
		fmt.Printf("  credencial: %s (de connectors/.env.%s)\n", user, t)
		_, s, err = admin.Login(context.Background(), t, user, pass)
	}
	if err != nil {
		return fail(1, "no se pudo entrar: %v", err)
	}
	path, err := admin.WriteSession(s)
	if err != nil {
		return fail(1, "entró pero no pude guardar la sesión: %v", err)
	}
	who := ""
	if s.Who != nil {
		who = " (" + *s.Who + ")"
	}
	fmt.Printf("  ✔ admin en %s: entró %s%s → %s\n    la sesión quedó guardada (su contenido no se muestra)\n", t, s.User, who, path)
	return 0
}

func runAdminLogout(args []string) int {
	fs := flag.NewFlagSet("admin logout", flag.ContinueOnError)
	target := fs.String("target", "", "dev | staging | local")
	if fs.Parse(args) != nil {
		return 2
	}
	if _, err := admin.BaseFor(*target); err != nil {
		return fail(2, "%v", err)
	}
	removed, err := admin.RemoveSession(strings.ToLower(*target))
	if err != nil {
		return fail(1, "%v", err)
	}
	if removed {
		fmt.Printf("  ✔ sesión de admin en %s borrada\n", *target)
	} else {
		fmt.Printf("  · no había sesión de admin en %s\n", *target)
	}
	return 0
}

func runAdminStatus(args []string) int {
	fs := flag.NewFlagSet("admin status", flag.ContinueOnError)
	target := fs.String("target", "", "dev | staging | local (default: todos)")
	asJSON := fs.Bool("json", false, "el estado en JSON")
	if fs.Parse(args) != nil {
		return 2
	}
	targets, code := adminTargets(*target)
	if targets == nil {
		return code
	}
	type row struct {
		Target string `json:"target"`
		Exists bool   `json:"exists"`
		Valid  *bool  `json:"valid"`
		User   string `json:"user,omitempty"`
		Who    string `json:"who,omitempty"`
		Since  string `json:"since,omitempty"`
		Detail string `json:"detail"`
	}
	var rows []row
	for _, t := range targets {
		r := row{Target: t}
		s, err := admin.ReadSession(t)
		if err != nil {
			r.Detail = err.Error()
		} else if s == nil {
			r.Detail = "no hay sesión guardada"
		} else {
			r.Exists, r.User, r.Since = true, s.User, s.CreatedAt
			if s.Who != nil {
				r.Who = *s.Who
			}
			c, ferr := admin.FromSession(s)
			if ferr != nil {
				r.Detail = ferr.Error()
			} else {
				ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
				who, perr := c.Probe(ctx)
				cancel()
				switch {
				case errors.Is(perr, admin.ErrNoSession):
					f := false
					r.Valid, r.Detail = &f, "el admin manda al login: la sesión venció"
				case perr != nil:
					r.Detail = "no se pudo saber: " + perr.Error()
				default:
					v := true
					r.Valid, r.Detail = &v, "sirve"
					if who != "" {
						r.Who = who
					}
				}
			}
		}
		rows = append(rows, r)
	}
	if *asJSON {
		return printJSON(rows)
	}
	for _, r := range rows {
		state := "—  no hay"
		if r.Exists {
			switch {
			case r.Valid == nil:
				state = "?  sin saber"
			case *r.Valid:
				state = "✅ sirve"
			default:
				state = "✖  vencida"
			}
		}
		who := r.Who
		if who == "" {
			who = r.User
		}
		fmt.Printf("  %-8s %-14s %-44s %s\n", r.Target, state, who, r.Detail)
	}
	return 0
}

func runAdminGet(args []string) int {
	fs := flag.NewFlagSet("admin get", flag.ContinueOnError)
	target := fs.String("target", "", "dev | staging | local")
	path := fs.String("path", "/aliados", "la ruta del admin")
	asJSON := fs.Bool("json", false, "las props de la página en JSON")
	if fs.Parse(args) != nil {
		return 2
	}
	if _, err := admin.BaseFor(*target); err != nil {
		return fail(2, "%v", err)
	}
	c, err := admin.Open(context.Background(), strings.ToLower(*target))
	if err != nil {
		return fail(2, "%v", err)
	}
	r, err := c.Get(context.Background(), *path)
	if err != nil {
		return fail(1, "%v", err)
	}
	if *asJSON && r.Page != nil {
		return printJSON(r.Page.Props)
	}
	fmt.Printf("  actúa como %s\n  GET %s → HTTP %d\n", c.ActingAs(), *path, r.Status)
	if r.Page != nil {
		keys := make([]string, 0, len(r.Page.Props))
		for k := range r.Page.Props {
			keys = append(keys, k)
		}
		fmt.Printf("  página %s · props: %s\n", r.Page.Component, strings.Join(keys, ", "))
	}
	return 0
}

func runAdminAlliedCreate(args []string) int {
	fs := flag.NewFlagSet("admin allied-create", flag.ContinueOnError)
	target := fs.String("target", "", "dev | staging | local")
	name := fs.String("name", "", "el nombre; tiene que empezar por «"+admin.AutoPrefix+"» (default: PRUEBA AUTO + la hora)")
	typeID := fs.Int("type", 0, "allied_type_id (default: el primero del formulario)")
	industry := fs.Int("industry", 0, "allied_industry_id (default: el primero del formulario)")
	country := fs.Int("country", 0, "country_id (default: Colombia, 47)")
	price := fs.Int("price", 0, "precio (default 1000000)")
	asJSON := fs.Bool("json", false, "el resultado en JSON")
	apply := applyFlag(fs)
	if fs.Parse(args) != nil {
		return 2
	}
	if _, err := admin.BaseFor(*target); err != nil {
		return fail(2, "%v", err)
	}
	t := strings.ToLower(*target)
	ctx := context.Background()
	c, err := admin.Open(ctx, t)
	if err != nil {
		return fail(2, "%v", err)
	}
	plan, err := c.PlanAllied(ctx, admin.AlliedOptions{Name: *name, TypeID: *typeID, IndustryID: *industry, CountryID: *country, Price: *price})
	if err != nil {
		return fail(1, "%v", err)
	}
	// Con --json la salida estándar es JSON puro (la lee el harness); la vista previa va a stderr.
	out := os.Stdout
	if *asJSON {
		out = os.Stderr
	}
	fmt.Fprintf(out, "  Va a CREARSE en el admin de %s el comercio %q\n", t, plan.Name)
	fmt.Fprintf(out, "    actúa como %s\n", plan.ActingAs)
	fmt.Fprintf(out, "    tipo %d · industria %d · país %d · precio %d\n", plan.TypeID, plan.IndustryID, plan.CountryID, plan.Price)
	if t != "local" {
		fmt.Fprintf(out, "    ⚠ escribe en la base COMPARTIDA y sube una imagen al bucket del admin; y se crean su sucursal, su asesor de prueba y su cuenta de Cognito\n")
	}
	if !*apply {
		if *asJSON {
			fmt.Fprintln(os.Stderr, "\n  (vista previa: no se escribió nada — repetí con --apply para hacerlo)")
			return 0
		}
		return dryRun()
	}
	got, err := c.CreateAllied(ctx, plan)
	if err != nil {
		return fail(1, "no se pudo crear el comercio: %v", err)
	}
	if *asJSON {
		return printJSON(got)
	}
	fmt.Printf("\n  comercio %d · %s   (alta en %.1f s)\n", got.ID, got.Name, got.Elapsed.Seconds())
	if got.Flash == nil {
		fmt.Println("  el admin no mostró nada del asesor de prueba (¿versión sin la función?)")
		return 0
	}
	fmt.Printf("  asesor     %s · sucursal %s\n  cognito    %s\n", got.Flash.Email, got.Flash.BranchName, got.Flash.Cognito)
	for _, n := range got.Flash.Notes {
		fmt.Printf("  · %s\n", n)
	}
	return 0
}

func runAdminTestAdvisor(args []string) int {
	fs := flag.NewFlagSet("admin test-advisor", flag.ContinueOnError)
	target := fs.String("target", "", "dev | staging | local")
	allied := fs.Int("allied", 0, "el id del comercio (allieds.id)")
	asJSON := fs.Bool("json", false, "el resultado en JSON")
	apply := applyFlag(fs)
	if fs.Parse(args) != nil {
		return 2
	}
	if _, err := admin.BaseFor(*target); err != nil {
		return fail(2, "%v", err)
	}
	if *allied <= 0 {
		return fail(2, "falta --allied <id del comercio>")
	}
	t := strings.ToLower(*target)
	ctx := context.Background()
	c, err := admin.Open(ctx, t)
	if err != nil {
		return fail(2, "%v", err)
	}
	plan, err := c.PlanTestAdvisor(ctx, *allied)
	if err != nil {
		return fail(1, "%v", err)
	}
	out := os.Stdout
	if *asJSON {
		out = os.Stderr
	}
	if exists, _ := plan.Summary["exists"].(bool); exists {
		fmt.Fprintf(out, "  El comercio %d ya tiene asesor de prueba en %s: %v · sucursal %v · cognito %v\n", *allied, t,
			plan.Summary["email"], plan.Summary["branchName"], plan.Summary["cognito"])
		fmt.Fprintln(out, "  No hay nada que crear.")
		if *asJSON {
			return printJSON(plan)
		}
		return 0
	}
	fmt.Fprintf(out, "  Va a CREARSE en el admin de %s el asesor de prueba del comercio %d (sucursal b<hash>-fake y asesor c<hash>-fake@)\n", t, *allied)
	fmt.Fprintf(out, "    actúa como %s\n", plan.ActingAs)
	if t != "local" {
		fmt.Fprintln(out, "    ⚠ escribe en la base COMPARTIDA (dev, qa y staging) y crea su cuenta en el pool de comercios de Cognito")
	}
	if !*apply {
		if *asJSON {
			fmt.Fprintln(os.Stderr, "\n  (vista previa: no se escribió nada — repetí con --apply para hacerlo)")
			return 0
		}
		return dryRun()
	}
	f, err := c.CreateTestAdvisor(ctx, *allied)
	if err != nil {
		return fail(1, "no se pudo crear el asesor de prueba: %v", err)
	}
	if *asJSON {
		return printJSON(f)
	}
	fmt.Printf("\n  asesor     %s · sucursal %s\n  cognito    %s%s\n", f.Email, f.BranchName, f.Cognito,
		map[bool]string{true: " · clave compartida del ambiente", false: ""}[f.PasswordFixed])
	for _, n := range f.Notes {
		fmt.Printf("  · %s\n", n)
	}
	return 0
}

func runAdminBranchLenders(args []string) int {
	fs := flag.NewFlagSet("admin branch-lenders", flag.ContinueOnError)
	target := fs.String("target", "", "dev | staging | local")
	allied := fs.Int("allied", 0, "el id del comercio (allieds.id)")
	branch := fs.String("branch", "", "el hash de la sucursal a la que se le asignan")
	copyFrom := fs.String("copy-from", "", "el hash de otra sucursal del comercio: se le copian sus entidades")
	lenders := fs.String("lenders", "", "o los ids de las entidades, separados por coma")
	asJSON := fs.Bool("json", false, "el resultado en JSON")
	apply := applyFlag(fs)
	if fs.Parse(args) != nil {
		return 2
	}
	if _, err := admin.BaseFor(*target); err != nil {
		return fail(2, "%v", err)
	}
	if *allied <= 0 || *branch == "" || (*copyFrom == "") == (*lenders == "") {
		return fail(2, "uso: --allied N --branch <hash> y UNO de --copy-from <hash> o --lenders 1,2,3")
	}
	t := strings.ToLower(*target)
	ctx := context.Background()
	c, err := admin.Open(ctx, t)
	if err != nil {
		return fail(2, "%v", err)
	}
	branchID, err := c.BranchIDByHash(ctx, *allied, *branch)
	if err != nil {
		return fail(1, "%v", err)
	}
	dest, err := c.ReadBranch(ctx, *allied, branchID)
	if err != nil {
		return fail(1, "%v", err)
	}
	var want []int
	source := ""
	if *copyFrom != "" {
		srcID, err := c.BranchIDByHash(ctx, *allied, *copyFrom)
		if err != nil {
			return fail(1, "%v", err)
		}
		src, err := c.ReadBranch(ctx, *allied, srcID)
		if err != nil {
			return fail(1, "%v", err)
		}
		want, source = src.Active(), fmt.Sprintf("las de %s (%s)", src.Hash, src.Name)
	} else {
		for _, s := range strings.Split(*lenders, ",") {
			var n int
			if _, err := fmt.Sscan(strings.TrimSpace(s), &n); err != nil || n <= 0 {
				return fail(2, "--lenders: %q no es un id", s)
			}
			want = append(want, n)
		}
		source = "las pedidas"
	}
	names := map[int]string{}
	for _, l := range dest.Lenders {
		names[l.LenderID] = l.Name
	}
	for _, id := range want {
		if names[id] == "" {
			return fail(1, "la entidad %d no está asignada al comercio %d: primero se asigna al comercio", id, *allied)
		}
	}
	has := map[int]bool{}
	for _, id := range dest.Active() {
		has[id] = true
	}
	wanted := map[int]bool{}
	for _, id := range want {
		wanted[id] = true
	}
	var add, remove []string
	for _, id := range want {
		if !has[id] {
			add = append(add, fmt.Sprintf("%d %s", id, names[id]))
		}
	}
	for _, id := range dest.Active() {
		if !wanted[id] {
			remove = append(remove, fmt.Sprintf("%d %s", id, names[id]))
		}
	}
	out := os.Stdout
	if *asJSON {
		out = os.Stderr
	}
	fmt.Fprintf(out, "  Sucursal %s (%s) del comercio %d en %s · actúa como %s\n", dest.Hash, dest.Name, *allied, t, c.ActingAs())
	fmt.Fprintf(out, "    quedan activas %s: %v\n", source, want)
	if len(add) == 0 && len(remove) == 0 {
		fmt.Fprintln(out, "    ya las tiene: no hay nada que cambiar")
		if *asJSON {
			return printJSON(dest)
		}
		return 0
	}
	for _, a := range add {
		fmt.Fprintf(out, "    + %s\n", a)
	}
	for _, r := range remove {
		fmt.Fprintf(out, "    − %s\n", r)
	}
	fmt.Fprintln(out, "    el admin le copia a la sucursal las reglas duras y las de Datacrédito de cada entidad; el resto de la sucursal se reenvía igual")
	if t != "local" {
		fmt.Fprintln(out, "    ⚠ escribe en la base COMPARTIDA (dev, qa y staging)")
	}
	if !*apply {
		if *asJSON {
			fmt.Fprintln(os.Stderr, "\n  (vista previa: no se escribió nada — repetí con --apply para hacerlo)")
			return 0
		}
		return dryRun()
	}
	if err := c.SetBranchLenders(ctx, *allied, dest, want); err != nil {
		return fail(1, "no se pudo guardar la sucursal: %v", err)
	}
	after, err := c.ReadBranch(ctx, *allied, branchID)
	if err != nil {
		return fail(1, "se guardó, pero no pude volver a leerla: %v", err)
	}
	if *asJSON {
		return printJSON(after)
	}
	fmt.Printf("\n  ✔ la sucursal %s quedó con %v\n", after.Hash, after.Active())
	return 0
}

func runAdminClientDisable(args []string) int {
	fs := flag.NewFlagSet("admin client-disable", flag.ContinueOnError)
	target := fs.String("target", "", "dev | staging | local")
	document := fs.String("document", "", "la cédula del cliente, sólo dígitos")
	id := fs.Int("id", 0, "o el id de la cuenta (users.id), para un registro sin cédula de dígitos (TEMP-…)")
	asJSON := fs.Bool("json", false, "el resultado en JSON")
	apply := applyFlag(fs)
	if fs.Parse(args) != nil {
		return 2
	}
	if (*document == "") == (*id == 0) {
		return fail(2, "pasá --document o --id (uno de los dos)")
	}
	if _, err := admin.BaseFor(*target); err != nil {
		return fail(2, "%v", err)
	}
	t := strings.ToLower(*target)
	ctx := context.Background()
	c, err := admin.Open(ctx, t)
	if err != nil {
		return fail(2, "%v", err)
	}
	var plan *admin.ClientPlan
	if *id > 0 {
		plan, err = c.PlanClientDisableByID(ctx, *id)
	} else {
		plan, err = c.PlanClientDisable(ctx, *document)
	}
	if err != nil {
		return fail(1, "%v", err)
	}
	out := os.Stdout
	if *asJSON {
		out = os.Stderr
	}
	if len(plan.Disabled) > 0 {
		fmt.Fprintf(out, "  bajas anteriores de %s en %s: %d (la última, %s)\n", plan.Document, t, len(plan.Disabled), plan.Disabled[0].Document)
	}
	if plan.Target == nil {
		if *id > 0 {
			fmt.Fprintf(out, "  La cuenta %d (cédula %s) ya no está activa en %s: no hay nada que dar de baja.\n", *id, plan.Document, t)
		} else {
			fmt.Fprintf(out, "  No hay un cliente ACTIVO con la cédula %s en %s: el próximo registro ya crea uno nuevo.\n", plan.Document, t)
		}
		if *asJSON {
			return printJSON(plan)
		}
		return 0
	}
	p := plan.Target
	fmt.Fprintf(out, "  Va a DARSE DE BAJA en el admin de %s el cliente %d · %s · cédula %s%s\n", t, p.ID, p.Name, p.Document,
		map[bool]string{true: " · con celular", false: ""}[p.HasPhone])
	fmt.Fprintf(out, "    actúa como %s\n", plan.ActingAs)
	fmt.Fprintln(out, "    queda con status 0, la cédula con sufijo -t<n> y sin correo, celular ni cognito; sus solicitudes no se tocan")
	if t != "local" {
		fmt.Fprintln(out, "    ⚠ escribe en la base COMPARTIDA (dev, qa y staging)")
	}
	if !*apply {
		if *asJSON {
			fmt.Fprintln(os.Stderr, "\n  (vista previa: no se escribió nada — repetí con --apply para hacerlo)")
			return printJSON(plan)
		}
		return dryRun()
	}
	row, err := c.DisableClient(ctx, plan)
	if err != nil {
		return fail(1, "%v", err)
	}
	if *asJSON {
		return printJSON(row)
	}
	fmt.Printf("\n  ✓ cliente %d dado de baja: cédula %s · status %d. La cédula %s quedó libre.\n", row.ID, row.Document, row.Status, plan.Document)
	return 0
}
