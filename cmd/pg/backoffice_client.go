package main

import (
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"

	bo "creditop/my-tools/connectors/backoffice"
)

// Los clientes: la pantalla Usuarios del backoffice (legacy-backend Modules/Backoffice, UsersController). Buscar a una
// persona, ver sus solicitudes y sus códigos (OTP): los que guarda la base (tabla `otps`, con el código) y los del
// otp-service (el historial por teléfono y correo; el código cifrado, que se revela de a uno y queda registrado).

const boUsers = "/api/backoffice/users"

// boClientID resuelve un cliente por id de usuario, cédula o número de solicitud (la búsqueda exacta de la pantalla).
func boClientID(c *bo.Client, ref string) (int, string, error) {
	ref = strings.TrimSpace(ref)
	if ref == "" {
		return 0, "", fmt.Errorf("falta el cliente: su cédula, su id de usuario o una de sus solicitudes")
	}
	d, err := c.Must("GET", boUsers+"/resolve?q="+url.QueryEscape(ref), nil)
	if err != nil {
		return 0, "", err
	}
	matches := bo.List(bo.Get(d, "matches"))
	if len(matches) == 0 {
		return 0, "", fmt.Errorf("«%s» no es la cédula, el id ni una solicitud de nadie (para buscar por nombre, celular o correo: bo client find)", ref)
	}
	// Un mismo número puede ser cédula de uno e id o solicitud de otro: manda la cédula, después el id.
	for _, kind := range []string{"document", "userId", "requestId"} {
		var hit []map[string]any
		for _, m := range matches {
			if bo.Str(m["matchedBy"]) == kind {
				hit = append(hit, m)
			}
		}
		if len(hit) == 0 {
			continue
		}
		if len(hit) > 1 {
			var names []string
			for _, m := range hit {
				names = append(names, bo.Str(m["userId"])+" "+bo.Str(m["displayName"]))
			}
			return 0, "", fmt.Errorf("«%s» es de varios: %s", ref, strings.Join(names, " · "))
		}
		how := map[string]string{"document": "por cédula", "userId": "por id", "requestId": "por la solicitud " + ref}[kind]
		return bo.Num(hit[0]["userId"]), how, nil
	}
	return 0, "", fmt.Errorf("«%s»: el backoffice devolvió algo que no reconozco", ref)
}

func boClientFind(c *bo.Client, a boArgs) error {
	usage := boCommands["client find"].usage
	q := strings.TrimSpace(strings.Join(a.pos, " "))
	if q == "" {
		return fmt.Errorf("falta qué buscar · uso: %s", usage)
	}
	v := url.Values{"q": {q}, "perPage": {"25"}}
	if m := a.str("mode"); m != "" {
		v.Set("mode", m)
	}
	d, err := c.Must("GET", boUsers+"?"+v.Encode(), nil)
	if err != nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	var rows [][]string
	for _, u := range bo.List(bo.Get(d, "users")) {
		rows = append(rows, []string{bo.Str(u["id"]), bo.Str(u["fullName"]), bo.Str(u["documentType"]) + " " + bo.Str(u["documentNumber"]),
			bo.Str(u["cellPhone"]), bo.Str(u["email"]), bo.Str(u["state"]), yesNo(u["validated"])})
	}
	if len(rows) == 0 {
		fmt.Printf("  nadie con «%s»\n", q)
		return nil
	}
	boTable([]string{"id", "nombre", "documento", "celular", "correo", "estado", "validado"}, rows)
	return nil
}

func boClientShow(c *bo.Client, a boArgs) error {
	id, how, err := boClientID(c, a.arg(0))
	if err != nil {
		return err
	}
	u, err := c.Must("GET", fmt.Sprintf("%s/%d", boUsers, id), nil)
	if err != nil {
		return err
	}
	r, err := c.Must("GET", fmt.Sprintf("%s/%d/requests", boUsers, id), nil)
	if err != nil {
		return err
	}
	if a.json {
		boPrint(map[string]any{"user": bo.Get(u, "user"), "requests": bo.Get(r, "requests")})
		return nil
	}
	x := bo.Get(u, "user")
	fmt.Printf("  %d %s · %s %s · %s (%s)\n", id, bo.Str(bo.Get(x, "fullName")), bo.Str(bo.Get(x, "documentType")), bo.Str(bo.Get(x, "documentNumber")),
		bo.Str(bo.Get(x, "profileName")), how)
	fmt.Printf("  celular %s · %s · %s · validado %s · nació %s · expedición %s\n", bo.Str(bo.Get(x, "cellPhone")), orDash(bo.Str(bo.Get(x, "email"))),
		bo.Str(bo.Get(x, "state")), yesNo(bo.Get(x, "validated")), orDash(bo.Str(bo.Get(x, "dateOfBirth"))), orDash(bo.Str(bo.Get(x, "expeditionDate"))))
	reqs := bo.List(bo.Get(r, "requests"))
	if len(reqs) == 0 {
		fmt.Println("\n  sin solicitudes")
	} else {
		fmt.Println()
		var rows [][]string
		for _, q := range reqs {
			rows = append(rows, []string{bo.Str(q["id"]), bo.Str(q["createdAt"])[:min(10, len(bo.Str(q["createdAt"])))], bo.Str(q["status"]),
				bo.Str(q["merchant"]) + " · " + bo.Str(q["pointOfSale"]), orDash(bo.Str(q["lender"])), bo.Str(q["amount"])})
		}
		boTable([]string{"solicitud", "creada", "estado", "comercio · pdv", "entidad", "monto"}, rows)
	}
	fmt.Printf("\n  sus códigos: bo client otps %d\n", id)
	return nil
}

// boWhen pasa una hora de la base (con zona) o del otp-service (UTC con nanosegundos) a la hora de Colombia, al minuto.
func boWhen(v string) string {
	t, err := time.Parse(time.RFC3339Nano, v)
	if err != nil {
		return orDash(v)
	}
	return t.In(time.FixedZone("COT", -5*3600)).Format("2006-01-02 15:04:05")
}

// boOtpCode tapa el código en producción: Claude lee prod, pero el código de un cliente real no se muestra.
func boOtpCode(c *bo.Client, code string) string {
	if c.Env.Name == "prod" && code != "" {
		return "••••"
	}
	return orDash(code)
}

func boClientOtps(c *bo.Client, a boArgs) error {
	id, _, err := boClientID(c, a.arg(0))
	if err != nil {
		return err
	}
	db, err := c.Must("GET", fmt.Sprintf("%s/%d/otps", boUsers, id), nil)
	if err != nil {
		return err
	}
	hist, err := c.Must("GET", fmt.Sprintf("%s/%d/otps/history?limit=10", boUsers, id), nil)
	if err != nil {
		return err
	}
	quota, err := c.Must("GET", fmt.Sprintf("%s/%d/otps/rate-limit", boUsers, id), nil)
	if err != nil {
		return err
	}
	if a.json {
		boPrint(map[string]any{"database": bo.Get(db, "otps"), "service": hist, "rateLimit": quota})
		return nil
	}
	n := 10
	if v, err := strconv.Atoi(a.str("n")); err == nil && v > 0 {
		n = v
	}
	fmt.Printf("  la base (tabla otps), lo último primero\n")
	var rows [][]string
	for i, o := range bo.List(bo.Get(db, "otps")) {
		if i >= n {
			break
		}
		note := bo.Str(o["meaning"])
		if bo.Truthy(o["qaBypass"]) {
			note += " · bypass de QA"
		}
		if bo.Truthy(o["rateLimited"]) {
			note += " · frenado por cupo"
		}
		if e := bo.Str(o["error"]); e != "" {
			note += " · " + e
		}
		rows = append(rows, []string{boWhen(bo.Str(o["createdAt"])), bo.Str(o["identifier"]), orDash(bo.Str(o["source"])), boOtpCode(c, bo.Str(o["otp"])), note})
	}
	if len(rows) == 0 {
		fmt.Println("    ninguno")
	} else {
		boTable([]string{"cuándo (hora de Colombia)", "a", "para qué", "código", "resultado"}, rows)
	}

	fmt.Printf("\n  el otp-service (por teléfono y correo; el código va cifrado)\n")
	recs := bo.List(bo.Get(hist, "records"))
	rows = nil
	for i, rc := range recs {
		rows = append(rows, []string{strconv.Itoa(i + 1), boWhen(bo.Str(rc["createdAt"])), bo.Str(rc["identifier"]), orDash(bo.Str(rc["origin"])),
			orDash(bo.Str(rc["channel"])), orDash(bo.Str(rc["status"])), boWhen(bo.Str(rc["validatedAt"]))})
	}
	if len(rows) == 0 {
		fmt.Println("    ninguno")
	} else {
		boTable([]string{"#", "cuándo", "a", "para qué", "canal", "estado", "validado"}, rows)
		fmt.Printf("    el código de uno: bo client otp-reveal %d [#]\n", id)
	}
	for _, inc := range bo.List(bo.Get(hist, "incomplete")) {
		fmt.Printf("    ⚠ no contestó para %s %s: puede haber más\n", bo.Str(inc["kind"]), bo.Str(inc["identifier"]))
	}

	var q []string
	for _, x := range bo.List(bo.Get(quota, "identifiers")) {
		s := "?"
		if av := bo.Get(x, "available"); av != nil {
			s = map[bool]string{true: "con cupo", false: "SIN cupo"}[bo.Truthy(av)]
		}
		if bo.Get(x, "generate") == nil && bo.Get(x, "validate") == nil {
			s = "sin respuesta del servicio"
		}
		q = append(q, bo.Str(x["identifier"])+" "+s)
	}
	if len(q) > 0 {
		fmt.Printf("\n  cupo para pedir códigos: %s\n", strings.Join(q, " · "))
	}
	return nil
}

func boClientOtpReveal(c *bo.Client, a boArgs) error {
	if c.Env.Name == "prod" && !a.set["yes-prod"] {
		return fmt.Errorf("revelar el código de un cliente real queda registrado a tu nombre: en prod, sólo con --yes-prod puesto a mano")
	}
	id, _, err := boClientID(c, a.arg(0))
	if err != nil {
		return err
	}
	pick := 1
	if v := a.arg(1); v != "" {
		if pick, err = strconv.Atoi(v); err != nil || pick < 1 {
			return fmt.Errorf("el # es el número de la lista de bo client otps %d", id)
		}
	}
	hist, err := c.Must("GET", fmt.Sprintf("%s/%d/otps/history?limit=%d", boUsers, id, max(10, pick)), nil)
	if err != nil {
		return err
	}
	recs := bo.List(bo.Get(hist, "records"))
	if len(recs) < pick {
		if len(bo.List(bo.Get(hist, "incomplete"))) > 0 {
			return fmt.Errorf("el otp-service no contestó: no hay códigos para revelar (en local no corre)")
		}
		return fmt.Errorf("hay %d códigos en el otp-service, no %d", len(recs), pick)
	}
	rc := recs[pick-1]
	d, err := c.Must("POST", fmt.Sprintf("%s/%d/otps/reveal", boUsers, id), map[string]any{"identifier": rc["identifier"], "createdAt": rc["createdAt"]})
	if err != nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	fmt.Printf("  %s · a %s · %s · %s\n", bo.Str(bo.Get(d, "code")), bo.Str(rc["identifier"]), orDash(bo.Str(rc["origin"])), boWhen(bo.Str(rc["createdAt"])))
	fmt.Println("  (queda registrado quién lo miró, no el código)")
	return nil
}

func init() {
	add := map[string]boCmd{
		"client find": {group: "Clientes",
			usage:   "bo client find <cédula, nombre, celular o correo> [--mode document|phone|email|name]",
			summary: "buscar personas como la pantalla Usuarios: id, documento, celular, correo, estado y si está validada",
			run:     boClientFind},
		"client show": {group: "Clientes",
			usage:   "bo client show <cédula, id de usuario o solicitud>",
			summary: "una persona: sus datos y todas sus solicitudes (estado, comercio, entidad, monto)",
			run:     boClientShow},
		"client otps": {group: "Clientes",
			usage:   "bo client otps <cliente> [--n 10]",
			summary: "sus códigos: los de la base (con el código; en prod tapado), los del otp-service y si le queda cupo para pedir más",
			run:     boClientOtps},
		"client otp-reveal": {group: "Clientes",
			usage:   "bo client otp-reveal <cliente> [#]",
			summary: "el código de un envío del otp-service (el # de bo client otps; por defecto el último). Queda registrado quién lo miró; en prod pide --yes-prod",
			run:     boClientOtpReveal},
	}
	for k, v := range add {
		boCommands[k] = v
	}
}
