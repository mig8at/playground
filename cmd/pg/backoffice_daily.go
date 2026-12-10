package main

import (
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strings"

	bo "creditop/my-tools/connectors/backoffice"
)

// Lo del día a día que no es configurar un comercio: la puerta genérica (`call`), por qué una entidad dejó afuera a
// una persona (`rules check`), los usuarios de un comercio y la salud de las credenciales y las centrales.

// boCall es la puerta para cualquier ruta del backoffice que todavía no tiene comando: la misma guarda de escritura que
// el resto, y --dry muestra el pedido sin mandarlo.
func boCall(c *bo.Client, a boArgs) error {
	usage := boCommands["call"].usage
	method := strings.ToUpper(a.arg(0))
	path := a.arg(1)
	switch method {
	case "POST", "PUT", "PATCH", "DELETE":
	case "GET":
		return fmt.Errorf("para leer, bo get %s", path)
	default:
		return fmt.Errorf("el método es POST, PUT, PATCH o DELETE · uso: %s", usage)
	}
	if path == "" {
		return fmt.Errorf("falta la ruta · uso: %s", usage)
	}
	var body any
	if src := a.str("body"); src != "" {
		var raw []byte
		var err error
		if src == "-" {
			raw, err = io.ReadAll(os.Stdin)
		} else if strings.HasPrefix(strings.TrimSpace(src), "{") || strings.HasPrefix(strings.TrimSpace(src), "[") {
			raw = []byte(src)
		} else {
			raw, err = os.ReadFile(src)
		}
		if err != nil {
			return err
		}
		if err := json.Unmarshal(raw, &body); err != nil {
			return fmt.Errorf("--body no es JSON: %v", err)
		}
	}
	d, err := boSend(c, a, method, path, body)
	if err != nil || d == nil {
		return err
	}
	boPrint(d)
	return nil
}

// boRulesCheck corre la política de una entidad CreditopX contra lo que está guardado de una persona: lo mismo que el
// simulador de la pantalla de reglas con «Cargar por cédula». No escribe nada (ni consulta centrales ni cuenta en el
// disparador): sirve para saber por qué la entidad no salió o rechazó.
func boRulesCheck(c *bo.Client, a boArgs) error {
	usage := boCommands["rules check"].usage
	lender, doc := a.arg(0), a.str("document")
	if lender == "" || doc == "" {
		return fmt.Errorf("faltan la entidad y --document · uso: %s", usage)
	}
	lid, name, err := boCatalogLender(c, lender)
	if err != nil {
		return err
	}
	pre, err := c.Must("GET", fmt.Sprintf("/api/backoffice/lenders/%d/rules/simulate/by-document/%s", lid, doc), nil)
	if err != nil {
		return err
	}
	body := map[string]any{"applicant": bo.Get(pre, "applicant"), "userId": bo.Num(bo.Get(pre, "user", "id"))}
	if st := a.str("stage"); st != "" {
		body["stage"] = st
	}
	// El simulador va por POST pero no escribe: se llama directo, sin la guarda.
	out, err := c.Must("POST", fmt.Sprintf("/api/backoffice/lenders/%d/rules/simulate", lid), body)
	if err != nil {
		return err
	}
	res := bo.Get(out, "simulation")
	if a.json {
		boPrint(map[string]any{"user": bo.Get(pre, "user"), "applicant": bo.Get(pre, "applicant"), "sources": bo.Get(pre, "sources"), "result": res})
		return nil
	}
	verdicts := map[string]string{"approved": "APRUEBA", "rejected": "RECHAZA", "no_profile": "NO LE CABE NINGÚN PERFIL", "not_simulated": "NO SE PUDO SIMULAR"}
	v := bo.Str(bo.Get(res, "verdict"))
	fmt.Printf("  %d %s · %s (%s) · etapa %s\n", lid, name, bo.Str(bo.Get(pre, "user", "fullName")), doc, orDash(bo.Str(bo.Get(res, "stage"))))
	fmt.Printf("  → %s", orDash(verdicts[v]))
	if mp := bo.Get(res, "matchedProfile"); mp != nil {
		fmt.Printf(" con el perfil «%s»", bo.Str(bo.Get(mp, "name")))
	}
	if r := bo.Str(bo.Get(res, "rejectionReason")); r != "" {
		fmt.Printf(" · %s", r)
	}
	fmt.Println()
	ap := bo.Get(pre, "applicant")
	fmt.Printf("    la persona: %s · %s · ingreso %s · score %s · consultas 6m %s · negativos 12m %s · reportado %s\n",
		orDash(bo.Str(bo.Get(ap, "occupation"))), orDash(bo.Str(bo.Get(ap, "age"))+" años"), orDash(bo.Str(bo.Get(ap, "income"))),
		orDash(bo.Str(bo.Get(ap, "score"))), orDash(bo.Str(bo.Get(ap, "inquiries6m"))), orDash(bo.Str(bo.Get(ap, "negativeReports12m"))),
		orDash(bo.Str(bo.Get(ap, "bureauReported"))))

	check := func(ch map[string]any) (string, bool) {
		mark := "✓"
		failed := false
		switch p := ch["passed"].(type) {
		case bool:
			if !p {
				mark, failed = "✗", true
			}
		default:
			mark = "?"
		}
		line := fmt.Sprintf("%s %s", mark, bo.Str(ch["label"]))
		if e := bo.Str(ch["expected"]); e != "" {
			line += " · pide " + e
		}
		if got := bo.Str(ch["actual"]); got != "" {
			line += " · tiene " + got
		} else if got := bo.Str(ch["value"]); got != "" {
			line += " · tiene " + got
		}
		return line, failed
	}
	all := a.set["all"]
	fmt.Println("\n  política dura")
	shown := 0
	for _, ch := range bo.List(bo.Get(res, "policy", "checks")) {
		if on, ok := ch["on"].(bool); ok && !on {
			continue
		}
		line, failed := check(ch)
		if failed || all {
			fmt.Println("    " + line)
			shown++
		}
	}
	if shown == 0 {
		fmt.Println("    ✓ pasa todo (--all lo muestra entero)")
	}
	fmt.Println("\n  perfiles, en orden")
	if len(bo.List(bo.Get(res, "profiles"))) == 0 {
		fmt.Println("    no se evalúan: la política dura ya la deja afuera")
	}
	for _, p := range bo.List(bo.Get(res, "profiles")) {
		state := "✗"
		if bo.Truthy(p["eligible"]) {
			state = "✓"
		}
		reason := ""
		if r := bo.Str(p["reason"]); r != "" {
			reason = " · " + r
		}
		fmt.Printf("    %s %s. %s%s\n", state, bo.Str(p["position"]), bo.Str(p["name"]), reason)
		// Cada criterio del perfil es true (pasa), false (lo deja afuera) o null (el perfil no lo usa).
		crit, _ := p["criteria"].(map[string]any)
		for _, k := range boSortedKeys(crit) {
			v, isBool := crit[k].(bool)
			label := boCriterionLabels[k]
			if label == "" {
				label = k
			}
			switch {
			case isBool && !v:
				fmt.Printf("        ✗ %s\n", label)
			case isBool && all:
				fmt.Printf("        ✓ %s\n", label)
			}
		}
		for _, n := range bo.List(p["notSimulated"]) {
			fmt.Printf("        ? %s (no se puede simular: %s)\n", bo.Str(n["label"]), bo.Str(n["reason"]))
		}
	}
	if m := anyList(bo.Get(res, "missingData")); len(m) > 0 {
		fmt.Printf("\n  ⚠ faltan datos de la persona: %s\n", boJoin(m))
	}
	return nil
}

// boCriterionLabels: las claves de los criterios de un perfil, como las nombra la pantalla de reglas.
var boCriterionLabels = map[string]string{
	"age": "Edad", "creditCards": "Tarjetas de crédito activas", "currentDelinquencies": "Moras actuales",
	"employmentContinuity": "Continuidad laboral", "financialHistoryLength": "Tiempo en sector financiero",
	"freeCapacity": "Capacidad libre de endeudamiento", "gender": "Género", "gigMonthlyTrips": "Viajes al mes (plataforma)",
	"gigPlatformSeniority": "Antigüedad en la plataforma", "inquiries6m": "Consultas en los últimos 6 meses",
	"licenseValidity": "Vigencia de la licencia", "negativeReports12m": "Negativos en los últimos 12 meses",
	"occupation": "Ocupación", "overdueVector": "Vector de mora", "rejectedAccountStatuses": "Estados de cuenta rechazados",
	"rejectedRatings": "Calificaciones rechazadas", "residenceCity": "Ciudad de residencia", "score": "Score",
	"seizedAccounts": "Cuentas embargadas",
}

// boCatalogLender es una entidad del catálogo de Creditop (no de un comercio) por id o nombre.
// boCatalogRT: el riel de una entidad del catálogo, por id o nombre exacto (0 si no la encuentra).
func boCatalogRT(c *bo.Client, ref string) int {
	d, err := c.Must("GET", "/api/backoffice/lenders/catalog?perPage=500", nil)
	if err != nil {
		return 0
	}
	for _, l := range bo.List(bo.Get(d, "lenders")) {
		if bo.Str(l["lenderId"]) == ref || bo.Fold(bo.Str(l["name"])) == bo.Fold(ref) {
			if rt, ok := l["responseType"].(map[string]any); ok {
				return bo.Num(rt["id"])
			}
			return bo.Num(l["responseType"])
		}
	}
	return 0
}

func boCatalogLender(c *bo.Client, ref string) (int, string, error) {
	d, err := c.Must("GET", "/api/backoffice/lenders/catalog?perPage=500", nil)
	if err != nil {
		return 0, "", err
	}
	var near []string
	for _, l := range bo.List(bo.Get(d, "lenders")) {
		id, name := bo.Num(l["lenderId"]), bo.Str(l["name"])
		if bo.Str(id) == ref || bo.Fold(name) == bo.Fold(ref) {
			return id, name, nil
		}
		if strings.Contains(bo.Fold(name), bo.Fold(ref)) && len(near) < 6 {
			near = append(near, fmt.Sprintf("%d %s", id, name))
		}
	}
	if len(near) == 1 {
		var id int
		fmt.Sscanf(near[0], "%d", &id)
		return id, strings.SplitN(near[0], " ", 2)[1], nil
	}
	if len(near) > 0 {
		return 0, "", fmt.Errorf("«%s» no es una entidad única: %s", ref, strings.Join(near, " · "))
	}
	return 0, "", fmt.Errorf("no conozco la entidad «%s» (bo lender find <texto>)", ref)
}

// boLenderFind busca en el catálogo de entidades de Creditop.
func boLenderFind(c *bo.Client, a boArgs) error {
	d, err := c.Must("GET", "/api/backoffice/lenders/catalog?perPage=500", nil)
	if err != nil {
		return err
	}
	q := bo.Fold(strings.Join(a.pos, " "))
	var rows [][]string
	var hits []map[string]any
	for _, l := range bo.List(bo.Get(d, "lenders")) {
		if q != "" && !strings.Contains(bo.Fold(bo.Str(l["name"])), q) && bo.Str(l["lenderId"]) != q {
			continue
		}
		if rt := a.str("rt"); rt != "" && bo.Str(bo.Get(l, "responseType", "id")) != rt {
			continue
		}
		hits = append(hits, l)
		base := "sí"
		if !bo.Truthy(bo.Get(l, "baseRules", "ok")) {
			base = "FALTAN"
		}
		rows = append(rows, []string{bo.Str(l["lenderId"]), bo.Str(l["name"]), bo.Str(bo.Get(l, "responseType", "id")) + " " + bo.Str(bo.Get(l, "responseType", "name")),
			bo.Str(bo.Get(l, "country", "name")), yesNo(l["status"]), bo.Str(bo.Get(l, "enabledOn", "merchants")), base})
	}
	if a.json {
		boPrint(hits)
		return nil
	}
	boTable([]string{"id", "entidad", "riel", "país", "activa", "comercios", "reglas base"}, rows)
	return nil
}

// boLenderInfo es la ficha de una entidad del catálogo y lo que le falta para operar (la «preparación» de la pantalla).
func boLenderInfo(c *bo.Client, a boArgs) error {
	lid, _, err := boCatalogLender(c, a.arg(0))
	if err != nil {
		return err
	}
	cfg, err := c.Must("GET", fmt.Sprintf("/api/backoffice/lenders/%d/config", lid), nil)
	if err != nil {
		return err
	}
	rd, err := c.Must("GET", fmt.Sprintf("/api/backoffice/lenders/%d/readiness", lid), nil)
	if err != nil {
		return err
	}
	if a.json {
		boPrint(map[string]any{"config": bo.Get(cfg, "config"), "readiness": bo.Get(rd, "readiness")})
		return nil
	}
	l := bo.Get(cfg, "config", "lender")
	cl := bo.Get(cfg, "config", "creditLine")
	fmt.Printf("  %d %s · riel %s · %s · NIT %s\n", lid, bo.Str(bo.Get(l, "name")), bo.Str(bo.Get(l, "responseType")),
		map[bool]string{true: "activa", false: "APAGADA"}[bo.Truthy(bo.Get(l, "active"))], orDash(bo.Str(bo.Get(l, "originatorTaxId"))))
	fmt.Printf("  montos %s a %s · cuotas %s · corte %s\n", orDash(bo.Str(bo.Get(cl, "minAmount"))), orDash(bo.Str(bo.Get(cl, "maxAmount"))),
		orDash(bo.Str(bo.Get(cl, "feeNumbers"))), orDash(bo.Str(bo.Get(cfg, "config", "cutoff", "label"))))
	r := bo.Get(rd, "readiness")
	state := "lista para operar"
	if !bo.Truthy(bo.Get(r, "ready")) {
		state = "NO está lista"
	}
	fmt.Printf("\n  preparación: %s\n", state)
	for _, ch := range bo.List(bo.Get(r, "checks")) {
		if v, ok := ch["applicable"].(bool); ok && !v {
			continue
		}
		mark := "✓"
		if !bo.Truthy(ch["ok"]) {
			mark = "✗"
			if !bo.Truthy(ch["blocking"]) {
				mark = "⚠"
			}
		}
		fmt.Printf("    %s %-26s %s\n", mark, bo.Str(ch["label"]), bo.Str(ch["value"]))
	}
	for _, w := range bo.List(bo.Get(r, "warnings")) {
		fmt.Printf("    ⚠ %s\n", bo.Str(w["detail"]))
	}
	return nil
}

// boUserCreate crea un usuario corporativo del comercio (un asesor de verdad, o un admin), como la pestaña Usuarios.
func boUserCreate(c *bo.Client, a boArgs) error {
	usage := boCommands["user create"].usage
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	profiles := map[string]int{"advisor": 4, "superadmin": 6, "admin": 7}
	prof := strings.ToLower(a.str("profile"))
	if prof == "" {
		prof = "advisor"
	}
	pid, ok := profiles[prof]
	if !ok {
		return fmt.Errorf("--profile es advisor (el «Comercial» de la pantalla), admin o superadmin · uso: %s", usage)
	}
	body := map[string]any{"profileId": pid}
	for flag, key := range map[string]string{"name": "firstName", "surname": "surname", "document": "documentNumber", "email": "email", "phone": "cellPhone"} {
		v, err := a.need(flag, usage)
		if err != nil {
			return err
		}
		body[key] = v
	}
	if t := a.str("document-type"); t != "" {
		body["documentType"] = t
	}
	var branches []string
	if ref := a.str("branch"); ref != "" {
		for _, r := range strings.Split(ref, ",") {
			b, err := c.Branch(id, strings.TrimSpace(r))
			if err != nil {
				return err
			}
			branches = append(branches, bo.Str(b["name"]))
			body["branchIds"] = append(anyList(body["branchIds"]), bo.Num(b["id"]))
		}
	} else if pid == 4 {
		return fmt.Errorf("un asesor atiende en un punto de venta: falta --branch · uso: %s", usage)
	}
	d, err := boSend(c, a, "POST", fmt.Sprintf("%s/%d/corporate-users", boM, id), body)
	if err != nil || d == nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	fmt.Printf("  ✓ %s %s (%s) creado en el comercio %d", bo.Str(body["firstName"]), bo.Str(body["surname"]), prof, id)
	if len(branches) > 0 {
		fmt.Printf(" · en %s", strings.Join(branches, ", "))
	}
	fmt.Println()
	for _, n := range bo.List(bo.Get(d, "notes")) {
		fmt.Printf("  · %s\n", bo.Str(n["message"]))
	}
	return nil
}

// boCredentialsHealth son las credenciales rotas o por vencer de todos los comercios (la pantalla Credenciales → Salud).
func boCredentialsHealth(c *bo.Client, a boArgs) error {
	d, err := c.Must("GET", "/api/backoffice/integrations/health", nil)
	if err != nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	s := bo.Get(d, "summary")
	fmt.Printf("  %s rotas (%s pares comercio·entidad) · %s por vencer · %s sanas\n\n", bo.Str(bo.Get(s, "broken")), bo.Str(bo.Get(s, "brokenPairs")),
		bo.Str(bo.Get(s, "expiring")), bo.Str(bo.Get(s, "healthy")))
	var rows [][]string
	for _, l := range bo.List(bo.Get(d, "byLender")) {
		rows = append(rows, []string{bo.Str(l["lenderId"]), bo.Str(l["lenderName"]), bo.Str(l["broken"]), bo.Str(l["expiring"]), bo.Str(l["merchants"]), orDash(bo.Str(l["firstExpiry"]))})
	}
	boTable([]string{"id", "entidad", "rotas", "por vencer", "comercios", "vence la primera"}, rows)
	if m := a.arg(0); m != "" {
		id, err := c.MerchantID(m)
		if err != nil {
			return err
		}
		fmt.Printf("\n  las del comercio %d\n", id)
		for _, r := range bo.List(bo.Get(d, "rows")) {
			if bo.Num(r["merchantId"]) == id {
				fmt.Printf("    %s %s · %s · %s · vence %s\n", bo.Str(r["state"]), bo.Str(r["lenderName"]), bo.Str(r["key"]), bo.Str(r["reason"]), orDash(bo.Str(r["expiresAt"])))
			}
		}
	}
	return nil
}

// boRiskCentrals es con qué credencial consulta cada central (Ágil Data, Mareigua, Experian, TusDatos, Ábaco…).
func boRiskCentrals(c *bo.Client, a boArgs) error {
	d, err := c.Must("GET", "/api/backoffice/integrations/risk-centrals", nil)
	if err != nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	var rows [][]string
	for _, ce := range bo.List(bo.Get(d, "centrals")) {
		var exc []string
		for _, e := range bo.List(ce["exceptions"]) {
			exc = append(exc, orDash(bo.Str(e["ownerName"]))+" "+bo.Str(e["ownerType"]))
		}
		rows = append(rows, []string{bo.Str(ce["id"]), bo.Str(ce["name"]), yesNo(ce["enabled"]), orDash(strings.Join(exc, ", "))})
	}
	boTable([]string{"id", "central", "prendida", "con credencial propia"}, rows)
	fmt.Printf("\n  lo demás: %s\n", bo.Str(bo.Get(d, "fallback", "label")))
	return nil
}

func init() {
	add := map[string]boCmd{
		"call": {group: "Crudo", writes: true,
			usage:   "bo call POST|PUT|PATCH|DELETE <ruta> [--body archivo.json|-|'{…}'] [--dry]",
			summary: "cualquier ruta del backoffice que todavía no tiene comando, con la misma guarda de escritura (las rutas: Modules/Backoffice/routes/backoffice.php en legacy-backend)",
			run:     boCall},
		"rules check": {group: "Reglas",
			usage:   "bo rules check <entidad> --document <cédula> [--stage initial|extended] [--all]",
			summary: "por qué una entidad CreditopX aprueba o deja afuera a una persona: su política dura y cada perfil contra lo guardado de esa cédula. No escribe ni consulta centrales",
			run:     boRulesCheck},
		"lender find": {group: "Entidades",
			usage:   "bo lender find [texto] [--rt N]",
			summary: "buscar en el catálogo de entidades de Creditop: riel, país, si está activa, en cuántos comercios y si tiene reglas base",
			run:     boLenderFind},
		"lender info": {group: "Entidades",
			usage:   "bo lender info <entidad>",
			summary: "la ficha de una entidad del catálogo (montos, cuotas, corte) y lo que le falta para operar",
			run:     boLenderInfo},
		"user create": {group: "Usuarios", writes: true,
			usage:   "bo user create <comercio> --name N --surname A --document D --email E --phone C [--profile advisor|admin|superadmin] [--branch <pdv>] [--dry]",
			summary: "crea un usuario del comercio: un asesor («Comercial», en un punto de venta) o un admin, como la pestaña Usuarios",
			run:     boUserCreate},
		"credentials health": {group: "Servicios externos",
			usage:   "bo credentials health [<comercio>]",
			summary: "las credenciales rotas o por vencer de todos los comercios, por entidad; con un comercio, las suyas",
			run:     boCredentialsHealth},
		"risk-centrals": {group: "Servicios externos",
			usage:   "bo risk-centrals",
			summary: "las centrales (Ágil Data, Mareigua, Experian, TusDatos, Ábaco…): si están prendidas y quién consulta con credencial propia",
			run:     boRiskCentrals},
	}
	for k, v := range add {
		boCommands[k] = v
	}
}
