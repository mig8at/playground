package main

import (
	"encoding/base64"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	bo "creditop/my-tools/connectors/backoffice"
)

// Nivel 3 de `pg backoffice`: configurar lo que la salud deja abierto después del alta —reglas de los puntos de venta,
// credenciales, costos, DataCrédito, dirección, logo y extras—, cada uno por la ruta que usa la pantalla
// (Modules/Backoffice/routes/backoffice.php en legacy-backend). Los valores de una credencial y la llave del tenant
// NUNCA se imprimen, tampoco con --dry: se pasan con `@env:VARIABLE` para no escribirlos en la línea de comandos.

func init() {
	for k, v := range map[string]boCmd{
		"rules show": {group: "Configuración", usage: "bo rules show <comercio> [<pdv>]",
			summary: "sin pdv: la frecuencia y el disparador de DataCrédito y cuántas configuraciones tiene cada entidad; con pdv: las reglas de DataCrédito y duras de cada entidad ahí",
			run:     boRulesShow},
		"branch seed": {group: "Puntos de venta", writes: true, usage: "bo branch seed <comercio> <pdv…|all> [--dry]",
			summary: "le copia a uno o varios pdv las entidades del comercio y sus reglas base, como al crearlo (no pisa lo que ya tiene)",
			run:     boBranchSeed},
		"branch update": {group: "Puntos de venta", writes: true,
			usage:   "bo branch update <comercio> <pdv> [--address A] [--city C] [--name N] [--whatsapp +57…] [--confirm-address] [--dry]",
			summary: "cambia la dirección, la ciudad, el nombre o el WhatsApp de un pdv",
			run:     boBranchUpdate},
		"credential show": {group: "Configuración", usage: "bo credential show <comercio> <entidad> [--pdv P]",
			summary: "los campos de la credencial de la entidad en el comercio (o en un pdv): cuáles pide, cuáles están llenos. Nunca los valores",
			run:     boCredentialShow},
		"credential set": {group: "Configuración", writes: true,
			usage:   "bo credential set <comercio> <entidad> [--pdv P] clave=@env:VARIABLE … [--dry]",
			summary: "guarda campos de la credencial, en el comercio o en un pdv. El valor sale de una variable de entorno (@env:X) o, si no es secreto, va escrito (clave=valor); no se imprime",
			run:     boCredentialSet},
		"lender costs": {group: "Entidades", writes: true,
			usage:   "bo lender costs <comercio> <entidad> [--admin-pct N] [--admin-fixed N] [--iva N] [--commission N] [--life-pct N] [--life-fixed N] [--guarantee-pct N] [--dry]",
			summary: "los costos de la entidad en el comercio (la regla «CreditopX sin costo administrativo» pide --admin-pct o --admin-fixed)",
			run:     boLenderCosts},
		"lender behavior": {group: "Entidades", writes: true,
			usage:   "bo lender behavior <comercio> <entidad> [--self-management on|off] [--hide-probability on|off] [--collection on|off] [--app on|off] [--dry]",
			summary: "el «Comportamiento» de la entidad en el comercio. --self-management es «La gestiona el usuario»: apagada en una CreditopX, elegirla desde el asesor no le manda el link al cliente y el front falla",
			run:     boLenderBehavior},
		"datacredito set": {group: "Configuración", writes: true,
			usage:   "bo datacredito set <comercio> [--frequency always|never|<cada N solicitudes>] [--trigger derived] [--dry]",
			summary: "la frecuencia con que el comercio consulta DataCrédito y su disparador (derived: el que se deduce de las reglas duras, como el botón de la pantalla)",
			run:     boDatacreditoSet},
		"merchant logo": {group: "Comercios", writes: true, usage: "bo merchant logo <comercio> <archivo.png|jpg|webp|svg> [--dry]",
			summary: "sube el logo del comercio (el que ve el comprador en el flujo)",
			run:     boMerchantLogo},
		"lender remove": {group: "Entidades", writes: true, usage: "bo lender remove <comercio> <entidad> [--dry]",
			summary: "saca la entidad del comercio: primero dice qué arrastra (pdv, reglas, credenciales); volver a agregarla devuelve lo que se apagó",
			run:     boLenderRemove},
		"extras set": {group: "Extras", writes: true,
			usage:   "bo extras set <comercio> [--device-locking on|off] [--days-past-due N] [--tenant @env:VARIABLE] [--dry]",
			summary: "el bloqueo de equipos y la llave del tenant de Trustonic (la llave no se imprime)",
			run:     boExtrasSet},
	} {
		boCommands[k] = v
	}
}

func boThresholds(v any) string {
	var parts []string
	for _, t := range bo.List(v) {
		parts = append(parts, bo.Str(t["label"])+" "+bo.Str(t["value"]))
	}
	return strings.Join(parts, " · ")
}

func boRulesShow(c *bo.Client, a boArgs) error {
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	if a.arg(1) == "" {
		d, err := c.Must("GET", fmt.Sprintf("%s/%d/rules-overview", boM, id), nil)
		if err != nil {
			return err
		}
		if a.json {
			boPrint(d)
			return nil
		}
		o := bo.Get(d, "overview")
		if o == nil {
			o = d
		}
		f := bo.Get(o, "frequency")
		freq := bo.Str(bo.Get(f, "mode"))
		if freq == "every" {
			freq = "cada " + bo.Str(bo.Get(f, "every")) + " solicitudes"
		}
		fmt.Printf("  DataCrédito en %s: %s · frecuencia: %s\n", orDash(bo.Str(bo.Get(o, "countryName"))), map[bool]string{true: "aplica", false: "NO aplica"}[bo.Truthy(bo.Get(o, "datacreditoApplies"))], orDash(freq))
		tv := bo.Get(o, "trigger", "values")
		if tv != nil {
			fmt.Printf("  disparador: ingreso desde %s · %s a %s años · %s\n", bo.Str(bo.Get(tv, "incomeAmount")), bo.Str(bo.Get(tv, "minAge")), bo.Str(bo.Get(tv, "maxAge")), boJoin(bo.Get(tv, "occupations")))
		} else {
			fmt.Println("  disparador: sin configurar")
		}
		if n := bo.Num(bo.Get(o, "derivedTrigger", "outOfSync")); n > 0 {
			fmt.Printf("  ⚠ %d pdv con un disparador distinto del que se deduce de las reglas (bo datacredito set %d --trigger derived)\n", n, id)
		}
		for _, l := range bo.List(bo.Get(o, "lenders")) {
			confs := bo.List(l["configuraciones"])
			fmt.Printf("  %s %s · prendida en %s pdv · %d configuración(es) de DataCrédito\n", bo.Str(l["lenderId"]), bo.Str(l["lenderName"]), bo.Str(l["branchesOn"]), len(confs))
			for _, cf := range confs {
				fmt.Printf("      %d pdv: %s\n", len(bo.List(cf["branches"])), boThresholds(cf["thresholds"]))
			}
		}
		return nil
	}
	b, err := c.Branch(id, a.arg(1))
	if err != nil {
		return err
	}
	d, err := c.Must("GET", fmt.Sprintf("%s/%d/branches/%s/rules", boM, id, bo.Str(b["id"])), nil)
	if err != nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	for _, l := range bo.List(bo.Get(d, "rules", "lenders")) {
		state := "apagada"
		if bo.Truthy(l["enabled"]) {
			state = "prendida"
		}
		here := "heredadas de la base"
		if bo.Truthy(l["configuredHere"]) {
			here = "propias del pdv"
		}
		fmt.Printf("  %s %s · %s · reglas %s\n", bo.Str(l["lenderId"]), bo.Str(l["lenderName"]), state, here)
		if miss := anyList(l["missing"]); len(miss) > 0 {
			var m []string
			for _, x := range miss {
				m = append(m, bo.Str(x))
			}
			fmt.Printf("      ✗ le falta: %s\n", strings.Join(m, ", "))
		}
		th := boThresholds(bo.Get(l, "bureau", "thresholds"))
		if th == "" {
			th = "sin reglas"
		}
		fmt.Printf("      DataCrédito: %s\n", th)
		hard := bo.List(l["hardRules"])
		if len(hard) == 0 {
			fmt.Println("      duras: sin reglas")
		}
		for _, h := range hard {
			var conds []string
			for _, cd := range bo.List(h["conditions"]) {
				conds = append(conds, bo.Str(cd["label"])+": "+bo.Str(cd["value"]))
			}
			fmt.Printf("      dura «%s»: %s\n", bo.Str(h["name"]), strings.Join(conds, " · "))
		}
	}
	return nil
}

func boJoin(v any) string {
	var out []string
	for _, x := range anyList(v) {
		out = append(out, bo.Str(x))
	}
	return strings.Join(out, ", ")
}

// boBranchRefs son los pdv por id, hash o nombre, o todos con «all».
func boBranchRefs(c *bo.Client, merchant int, refs []string) ([]map[string]any, error) {
	if len(refs) == 1 && refs[0] == "all" {
		return c.Branches(merchant)
	}
	var out []map[string]any
	for _, r := range refs {
		b, err := c.Branch(merchant, r)
		if err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, nil
}

func boBranchSeed(c *bo.Client, a boArgs) error {
	if len(a.pos) < 2 {
		return fmt.Errorf("uso: %s", boCommands["branch seed"].usage)
	}
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	branches, err := boBranchRefs(c, id, a.pos[1:])
	if err != nil {
		return err
	}
	for _, b := range branches {
		d, err := boSend(c, a, "POST", fmt.Sprintf("%s/%d/branches/%s/seed", boM, id, bo.Str(b["id"])), map[string]any{})
		if err != nil {
			return err
		}
		if d == nil {
			continue
		}
		if a.json {
			boPrint(d)
			continue
		}
		if bo.Truthy(bo.Get(d, "seeded")) {
			fmt.Printf("  ✓ %s %s sembrado\n", bo.Str(b["id"]), bo.Str(b["name"]))
		} else {
			fmt.Printf("  · %s %s no se sembró: %s\n", bo.Str(b["id"]), bo.Str(b["name"]), orDash(bo.Str(bo.Get(d, "reason"))))
		}
	}
	return nil
}

func boBranchUpdate(c *bo.Client, a boArgs) error {
	usage := boCommands["branch update"].usage
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	if a.arg(1) == "" {
		return fmt.Errorf("falta el pdv · uso: %s", usage)
	}
	b, err := c.Branch(id, a.arg(1))
	if err != nil {
		return err
	}
	body := map[string]any{}
	if v := a.str("address"); v != "" {
		body["address"] = v
	}
	if v := a.str("name"); v != "" {
		body["name"] = v
	}
	if v := a.str("whatsapp"); v != "" {
		body["whatsappNumber"] = v
	}
	if a.set["confirm-address"] {
		body["addressConfirmed"] = true
	}
	if ref := a.str("city"); ref != "" {
		cd, err := c.Must("GET", fmt.Sprintf("%s/v1/merchants/%d/cities", boMS, id), nil)
		if err != nil {
			return err
		}
		var cities []bo.Option
		for _, x := range bo.List(bo.Get(cd, "cities")) {
			cities = append(cities, bo.Option{Value: bo.Num(x["id"]), Label: bo.Str(x["name"])})
		}
		if body["countryCityId"], err = bo.Pick(cities, ref, "la ciudad"); err != nil {
			return err
		}
	}
	if len(body) == 0 {
		return fmt.Errorf("no hay nada que cambiar · uso: %s", usage)
	}
	d, err := boSend(c, a, "PUT", fmt.Sprintf("%s/%d/branches/%s", boM, id, bo.Str(b["id"])), body)
	if err != nil || d == nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	keys := make([]string, 0, len(body))
	for k := range body {
		keys = append(keys, k)
	}
	fmt.Printf("  ✓ %s %s actualizado: %s\n", bo.Str(b["id"]), bo.Str(b["name"]), strings.Join(keys, ", "))
	return nil
}

// boCredentialPath es la ruta de la credencial de la entidad en el comercio y, si se dio --pdv, el pdv.
func boCredentialTarget(c *bo.Client, a boArgs) (id int, lender bo.Lender, branchID string, err error) {
	if id, err = c.MerchantID(a.arg(0)); err != nil {
		return
	}
	if a.arg(1) == "" {
		err = fmt.Errorf("falta la entidad · uso: %s", boCommands["credential set"].usage)
		return
	}
	if lender, err = c.LenderOf(id, a.arg(1), false); err != nil {
		return
	}
	if p := a.str("pdv"); p != "" {
		var b map[string]any
		if b, err = c.Branch(id, p); err != nil {
			return
		}
		branchID = bo.Str(b["id"])
	}
	return
}

func boCredentialShow(c *bo.Client, a boArgs) error {
	id, l, branchID, err := boCredentialTarget(c, a)
	if err != nil {
		return err
	}
	path := fmt.Sprintf("%s/%d/lenders/%d/credential", boM, id, l.ID)
	if branchID != "" {
		path += "?branchId=" + branchID
	}
	d, err := c.Must("GET", path, nil)
	if err != nil {
		return err
	}
	cr := bo.Get(d, "credential")
	fields := bo.List(bo.Get(cr, "fields"))
	// Lo que se muestra nunca lleva valores: sólo qué campo es y si está lleno.
	for _, f := range fields {
		delete(f, "value")
		delete(f, "values")
	}
	if a.json {
		boPrint(map[string]any{"placement": bo.Get(cr, "placement"), "source": bo.Get(cr, "source"), "fields": fields})
		return nil
	}
	fmt.Printf("  %d %s en el comercio %d · va en: %s · origen: %s\n", l.ID, l.Name, id, bo.Str(bo.Get(cr, "placement")), bo.Str(bo.Get(cr, "source")))
	if len(fields) == 0 {
		fmt.Println("  la entidad no pide credencial")
		return nil
	}
	var rows [][]string
	for _, f := range fields {
		req := ""
		if bo.Truthy(f["required"]) {
			req = "sí"
		}
		rows = append(rows, []string{bo.Str(f["key"]), bo.Str(f["label"]), req, yesNo(f["filled"]), bo.Str(f["state"])})
	}
	boTable([]string{"clave", "campo", "obligatorio", "lleno", "estado"}, rows)
	return nil
}

func boCredentialSet(c *bo.Client, a boArgs) error {
	usage := boCommands["credential set"].usage
	id, l, branchID, err := boCredentialTarget(c, a)
	if err != nil {
		return err
	}
	values := map[string]any{}
	for _, kv := range a.pos[2:] {
		k, v, ok := strings.Cut(kv, "=")
		if !ok || k == "" {
			return fmt.Errorf("«%s» no es clave=valor · uso: %s", kv, usage)
		}
		if name, isEnv := strings.CutPrefix(v, "@env:"); isEnv {
			v = os.Getenv(name)
			if v == "" {
				return fmt.Errorf("la variable %s está vacía o no existe (para %s)", name, k)
			}
		}
		values[k] = v
	}
	if len(values) == 0 {
		return fmt.Errorf("faltan los campos · uso: %s", usage)
	}
	body := map[string]any{"placement": "merchant", "values": values}
	where := "el comercio"
	if branchID != "" {
		n, _ := strconv.Atoi(branchID)
		body["placement"], body["branchId"] = "branch", n
		where = "el pdv " + branchID
	}
	keys := make([]string, 0, len(values))
	for k := range values {
		keys = append(keys, k)
	}
	path := fmt.Sprintf("%s/%d/lenders/%d/credential", boM, id, l.ID)
	if a.dry {
		// El cuerpo no se muestra: lleva los valores.
		fmt.Printf("  (--dry) PUT %s%s · en %s · campos: %s (valores no se muestran)\n", c.Env.Origin, path, where, strings.Join(keys, ", "))
		return nil
	}
	d, err := c.Must("PUT", path, body)
	if err != nil {
		return err
	}
	if a.json {
		boPrint(map[string]any{"saved": keys, "changed": bo.Get(d, "changed")})
		return nil
	}
	fmt.Printf("  ✓ credencial de %s guardada en %s: %s (valores no se muestran)\n", l.Name, where, strings.Join(keys, ", "))
	return nil
}

func boLenderCosts(c *bo.Client, a boArgs) error {
	usage := boCommands["lender costs"].usage
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	if a.arg(1) == "" {
		return fmt.Errorf("falta la entidad · uso: %s", usage)
	}
	l, err := c.LenderOf(id, a.arg(1), false)
	if err != nil {
		return err
	}
	cols := map[string]string{} // --admin-pct → su columna: las claves del archivo de apply, con guión
	for k, col := range boCostKeys {
		cols[strings.ReplaceAll(k, "_", "-")] = col
	}
	values := map[string]any{}
	for flag, col := range cols {
		if s := a.str(flag); s != "" {
			n, err := strconv.ParseFloat(s, 64)
			if err != nil {
				return fmt.Errorf("--%s tiene que ser un número", flag)
			}
			values[col] = n
		}
	}
	if len(values) == 0 {
		return fmt.Errorf("no hay costos que cambiar · uso: %s", usage)
	}
	d, err := boSend(c, a, "PUT", fmt.Sprintf("%s/%d/lenders/%d", boM, id, l.ID), map[string]any{"values": values})
	if err != nil || d == nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	var parts []string
	for k, v := range values {
		parts = append(parts, fmt.Sprintf("%s=%v", k, v))
	}
	fmt.Printf("  ✓ costos de %s en el comercio %d: %s\n", l.Name, id, strings.Join(parts, " · "))
	return nil
}

// boBehaviorKeys: las banderas de `lender behavior` → su columna en lenders_by_allieds (el bloque «Comportamiento»).
var boBehaviorKeys = map[string]string{
	"self-management":  "user_self_management",
	"hide-probability": "hide_probability",
	"collection":       "enable_collection",
	"app":              "is_available_in_app",
}

func boLenderBehavior(c *bo.Client, a boArgs) error {
	usage := boCommands["lender behavior"].usage
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	if a.arg(1) == "" {
		return fmt.Errorf("falta la entidad · uso: %s", usage)
	}
	l, err := c.LenderOf(id, a.arg(1), false)
	if err != nil {
		return err
	}
	values := map[string]any{}
	for _, flag := range boSortedKeys(boBehaviorKeys) {
		switch a.str(flag) {
		case "":
		case "on":
			values[boBehaviorKeys[flag]] = true
		case "off":
			values[boBehaviorKeys[flag]] = false
		default:
			return fmt.Errorf("--%s es on u off · uso: %s", flag, usage)
		}
	}
	if len(values) == 0 {
		return fmt.Errorf("no hay nada que cambiar · uso: %s", usage)
	}
	d, err := boSend(c, a, "PUT", fmt.Sprintf("%s/%d/lenders/%d", boM, id, l.ID), map[string]any{"values": values})
	if err != nil || d == nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	var parts []string
	for _, k := range boSortedKeys(values) {
		parts = append(parts, fmt.Sprintf("%s=%s", k, map[bool]string{true: "on", false: "off"}[values[k].(bool)]))
	}
	fmt.Printf("  ✓ comportamiento de %s en el comercio %d: %s\n", l.Name, id, strings.Join(parts, " · "))
	return nil
}

func boDatacreditoSet(c *bo.Client, a boArgs) error {
	usage := boCommands["datacredito set"].usage
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	freq, trig := a.str("frequency"), a.str("trigger")
	if freq == "" && trig == "" {
		return fmt.Errorf("falta --frequency o --trigger · uso: %s", usage)
	}
	if trig != "" && trig != "derived" {
		return fmt.Errorf("--trigger sólo acepta derived (el que sale de las reglas duras) · uso: %s", usage)
	}
	if freq != "" {
		body := map[string]any{}
		switch freq {
		case "always", "never":
			body["datacreditoFrequency"] = map[string]any{"mode": freq}
		default:
			n, err := strconv.Atoi(freq)
			if err != nil || n < 1 {
				return fmt.Errorf("--frequency es always, never o un número de solicitudes · uso: %s", usage)
			}
			body["datacreditoFrequency"] = map[string]any{"mode": "every", "every": n}
		}
		d, err := boSend(c, a, "PUT", fmt.Sprintf("%s/%d", boM, id), body)
		if err != nil {
			return err
		}
		if d != nil {
			fmt.Printf("  ✓ frecuencia de DataCrédito: %s\n", freq)
		}
	}
	if trig == "derived" {
		d, err := boSend(c, a, "POST", fmt.Sprintf("%s/%d/rules-overview/trigger", boM, id), map[string]any{})
		if err != nil {
			return err
		}
		if d != nil {
			fmt.Println("  ✓ disparador: el que se deduce de las reglas duras, en todos los pdv")
		}
	}
	return nil
}

func boMerchantLogo(c *bo.Client, a boArgs) error {
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	file := a.arg(1)
	if file == "" {
		return fmt.Errorf("falta el archivo · uso: %s", boCommands["merchant logo"].usage)
	}
	types := map[string]string{".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml"}
	ct, ok := types[strings.ToLower(filepath.Ext(file))]
	if !ok {
		return fmt.Errorf("el logo va en png, jpg, webp o svg")
	}
	raw, err := os.ReadFile(file)
	if err != nil {
		return err
	}
	path := fmt.Sprintf("%s/%d/logo", boM, id)
	if a.dry {
		fmt.Printf("  (--dry) POST %s%s · %s, %d bytes\n", c.Env.Origin, path, ct, len(raw))
		return nil
	}
	d, err := c.Must("POST", path, map[string]any{"contentType": ct, "data": base64.StdEncoding.EncodeToString(raw)})
	if err != nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	fmt.Printf("  ✓ logo del comercio %d subido: %s\n", id, bo.Str(bo.Get(d, "imageUrl")))
	return nil
}

func boExtrasSet(c *bo.Client, a boArgs) error {
	usage := boCommands["extras set"].usage
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	body := map[string]any{}
	var said []string
	if v := a.str("tenant"); v != "" {
		name, isEnv := strings.CutPrefix(v, "@env:")
		if !isEnv {
			return fmt.Errorf("la llave del tenant va con @env:VARIABLE, no escrita en la línea de comandos")
		}
		key := os.Getenv(name)
		if key == "" {
			return fmt.Errorf("la variable %s está vacía o no existe", name)
		}
		body["trustonicTenantKey"] = key
		said = append(said, "llave del tenant (no se muestra)")
	}
	if v := a.str("device-locking"); v != "" {
		if v != "on" && v != "off" {
			return fmt.Errorf("--device-locking es on u off · uso: %s", usage)
		}
		dl := map[string]any{"enabled": v == "on"}
		if n := a.str("days-past-due"); n != "" {
			d, err := strconv.Atoi(n)
			if err != nil {
				return fmt.Errorf("--days-past-due tiene que ser un número")
			}
			dl["daysPastDue"] = d
		}
		body["deviceLocking"] = dl
		said = append(said, "bloqueo de equipos "+v)
	}
	if len(body) == 0 {
		return fmt.Errorf("no hay nada que cambiar · uso: %s", usage)
	}
	path := fmt.Sprintf("%s/%d/extras", boM, id)
	if a.dry {
		fmt.Printf("  (--dry) PUT %s%s · %s\n", c.Env.Origin, path, strings.Join(said, " · "))
		return nil
	}
	if _, err := c.Must("PUT", path, body); err != nil {
		return err
	}
	fmt.Printf("  ✓ extras del comercio %d: %s\n", id, strings.Join(said, " · "))
	return nil
}

func boLenderRemove(c *bo.Client, a boArgs) error {
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	if a.arg(1) == "" {
		return fmt.Errorf("falta la entidad · uso: %s", boCommands["lender remove"].usage)
	}
	l, err := c.LenderOf(id, a.arg(1), false)
	if err != nil {
		return err
	}
	p, err := c.Must("GET", fmt.Sprintf("%s/%d/lenders/%d/removal-preview", boM, id, l.ID), nil)
	if err != nil {
		return err
	}
	fmt.Printf("  sacar %d %s del comercio %d apaga: %s pdv prendidos · %s reglas duras · %s de DataCrédito · %s credenciales\n",
		l.ID, l.Name, id, bo.Str(bo.Get(p, "branches")), bo.Str(bo.Get(p, "rules")), bo.Str(bo.Get(p, "datacredito")), bo.Str(bo.Get(p, "credentials")))
	d, err := boSend(c, a, "DELETE", fmt.Sprintf("%s/%d/lenders/%d", boM, id, l.ID), nil)
	if err != nil || d == nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	fmt.Printf("  ✓ %s salió del comercio %d (volver a agregarla devuelve lo que se apagó)\n", l.Name, id)
	return nil
}
