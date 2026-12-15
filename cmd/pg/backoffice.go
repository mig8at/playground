package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	bo "creditop/my-tools/connectors/backoffice"
	"creditop/my-tools/connectors/env"
)

// `pg backoffice …` (atajo: `bin/bo …`): el backoffice nuevo por consola —comercios, puntos de venta, entidades, flags,
// usuarios— contra la misma API que usa la pantalla, con la sesión de Miguel (`connectors/backoffice`). Lo que escribe
// pasa por `bo.CheckWrite`: producción sólo con --yes-prod a mano, dev con I_KNOW_THIS_TOUCHES_SHARED_DEV, y --dry
// muestra el pedido sin mandarlo.

type boArgs struct {
	pos  []string
	o    map[string]string // --clave valor
	set  map[string]bool   // --clave suelta
	json bool
	dry  bool
}

func (a boArgs) str(k string) string { return a.o[k] }
func (a boArgs) need(k, usage string) (string, error) {
	if v := strings.TrimSpace(a.o[k]); v != "" {
		return v, nil
	}
	return "", fmt.Errorf("falta --%s · uso: %s", k, usage)
}
func (a boArgs) arg(i int) string {
	if i < len(a.pos) {
		return a.pos[i]
	}
	return ""
}

type boCmd struct {
	group, usage, summary string
	writes                bool
	run                   func(c *bo.Client, a boArgs) error
}

const boM = bo.Merchants
const boMS = bo.MerchantAPI

func boPrint(v any) {
	raw, _ := json.MarshalIndent(v, "", "  ")
	fmt.Println(string(raw))
}

func yesNo(v any) string {
	if bo.Truthy(v) {
		return "sí"
	}
	return "no"
}

func orDash(s string) string {
	if s == "" {
		return "—"
	}
	return s
}

// boTable imprime filas en columnas alineadas, sin bordes.
func boTable(cols []string, rows [][]string) {
	if len(rows) == 0 {
		fmt.Println("  (nada)")
		return
	}
	w := make([]int, len(cols))
	for i, c := range cols {
		w[i] = utf8.RuneCountInString(c)
		for _, r := range rows {
			if n := utf8.RuneCountInString(r[i]); n > w[i] {
				w[i] = n
			}
		}
		if w[i] > 48 {
			w[i] = 48
		}
	}
	line := func(vals []string) {
		var b strings.Builder
		b.WriteString("  ")
		for i, v := range vals {
			if v == "" {
				v = "—"
			}
			if utf8.RuneCountInString(v) > w[i] {
				v = string([]rune(v)[:w[i]])
			}
			b.WriteString(v + strings.Repeat(" ", w[i]-utf8.RuneCountInString(v)))
			if i < len(vals)-1 {
				b.WriteString("  ")
			}
		}
		fmt.Println(strings.TrimRight(b.String(), " "))
	}
	line(cols)
	for _, r := range rows {
		line(r)
	}
}

// boSend: con --dry muestra el pedido y no lo manda (devuelve nil); si no, lo manda y devuelve `data`.
func boSend(c *bo.Client, a boArgs, method, path string, body any) (any, error) {
	if a.dry {
		fmt.Printf("  (--dry) %s %s%s\n", method, c.Env.Origin, path)
		if body != nil {
			raw, _ := json.MarshalIndent(body, "  ", "  ")
			fmt.Println("  " + string(raw))
		}
		return nil, nil
	}
	return c.Must(method, path, body)
}

// clipboard deja un secreto en el portapapeles, nunca en la pantalla.
func clipboard(secret string) bool {
	cmd := exec.Command("pbcopy")
	cmd.Stdin = strings.NewReader(secret)
	return cmd.Run() == nil
}

// boRead es una lectura simple del comercio: con --json la respuesta, si no la vista.
func boRead(path func(id int) string, view func(d any)) func(*bo.Client, boArgs) error {
	return func(c *bo.Client, a boArgs) error {
		id, err := c.MerchantID(a.arg(0))
		if err != nil {
			return err
		}
		d, err := c.Must("GET", path(id), nil)
		if err != nil {
			return err
		}
		if a.json {
			boPrint(d)
		} else {
			view(d)
		}
		return nil
	}
}

var boCommands map[string]boCmd

func init() {
	boCommands = map[string]boCmd{
		// ── comercios ────────────────────────────────────────────────────────────────────────────────
		"merchant list": {group: "Comercios", usage: "bo merchant list [texto]", summary: "buscar comercios por nombre (los 25 primeros)",
			run: func(c *bo.Client, a boArgs) error {
				q := url.Values{"perPage": {"25"}, "page": {"1"}}
				if a.arg(0) != "" {
					q.Set("q", a.arg(0))
				}
				d, err := c.Must("GET", boM+"?"+q.Encode(), nil)
				if err != nil {
					return err
				}
				if a.json {
					boPrint(d)
					return nil
				}
				var rows [][]string
				for _, m := range bo.List(bo.Get(d, "merchants")) {
					miss := ""
					if bo.Truthy(m["missingIntegrations"]) {
						miss = bo.Str(m["missingIntegrations"])
					}
					rows = append(rows, []string{bo.Str(m["id"]), bo.Str(m["name"]), bo.Str(m["country"]), bo.Str(m["industry"]), yesNo(m["active"]), bo.Str(m["branchCount"]), bo.Str(m["lenderCount"]), miss})
				}
				boTable([]string{"id", "nombre", "país", "industria", "activo", "pdv", "entidades", "sinIntegración"}, rows)
				return nil
			}},
		"merchant show": {group: "Comercios", usage: "bo merchant show <comercio>", summary: "la ficha: país, NIT, tenant, contadores y los flags prendidos",
			run: boRead(func(id int) string { return fmt.Sprintf("%s/%d", boM, id) }, func(d any) {
				m := bo.Get(d, "merchant")
				active := "INACTIVO"
				if bo.Truthy(bo.Get(m, "active")) {
					active = "activo"
				}
				fmt.Printf("  %s · %s (%s) · %s\n", bo.Str(bo.Get(m, "id")), bo.Str(bo.Get(m, "name")), bo.Str(bo.Get(m, "slug")), active)
				cl := bo.Get(m, "classification")
				fmt.Printf("  %s · %s · %s · NIT %s\n", orDash(bo.Str(bo.Get(cl, "country", "name"))), orDash(bo.Str(bo.Get(cl, "industry", "name"))), orDash(bo.Str(bo.Get(cl, "type", "name"))), orDash(bo.Str(bo.Get(m, "taxIdFormatted"))))
				tenant := "sin poner"
				if bo.Truthy(bo.Get(m, "trustonicTenantKey")) {
					tenant = "puesta"
				}
				fmt.Printf("  tenant de bloqueo: %s · logo: %s\n", tenant, yesNo(bo.Get(m, "logoUrl")))
				k := bo.Get(m, "counters")
				fmt.Printf("  %s pdv (%s ecommerce) · %s entidades · %s usuarios · %s solicitudes · %s sin integración\n",
					bo.Str(bo.Get(k, "branches")), bo.Str(bo.Get(k, "ecommerceBranches")), bo.Str(bo.Get(k, "lenders")), bo.Str(bo.Get(k, "users")), bo.Str(bo.Get(k, "applications")), bo.Str(bo.Get(k, "missingIntegrations")))
				var on []string
				for _, f := range bo.List(bo.Get(m, "flowFlags")) {
					if bo.Truthy(f["value"]) {
						on = append(on, bo.Str(f["label"]))
					}
				}
				if len(on) == 0 {
					on = []string{"ninguno"}
				}
				fmt.Printf("  flags prendidos: %s\n", strings.Join(on, " · "))
			})},
		"merchant health": {group: "Comercios", usage: "bo merchant health <comercio>", summary: "qué le falta configurar (la salud de la ficha), y con qué comando se arregla cada cosa",
			run: boMerchantHealth},
		"merchant flags": {group: "Comercios", usage: "bo merchant flags <comercio>", summary: "todos los flags con su valor, por categoría",
			run: boRead(func(id int) string { return fmt.Sprintf("%s/%d", boM, id) }, func(d any) {
				var rows [][]string
				for _, f := range bo.List(bo.Get(d, "merchant", "flowFlags")) {
					val := "no"
					if bo.Truthy(f["value"]) {
						val = "SÍ"
					}
					locked := ""
					if bo.Truthy(f["locked"]) {
						locked = bo.Str(f["lockReason"])
						if locked == "" {
							locked = "sí"
						}
					}
					rows = append(rows, []string{bo.Str(f["key"]), bo.Str(f["label"]), bo.Str(f["category"]), val, locked})
				}
				boTable([]string{"clave", "flag", "categoría", "valor", "bloqueado"}, rows)
			})},
		// ── puntos de venta ──────────────────────────────────────────────────────────────────────────
		"branch list": {group: "Puntos de venta", usage: "bo branch list <comercio>", summary: "los puntos de venta: hash, ciudad, entidades prendidas",
			run: boRead(func(id int) string { return fmt.Sprintf("%s/%d/branches", boM, id) }, func(d any) {
				var rows [][]string
				for _, b := range bo.List(bo.Get(d, "branches")) {
					rows = append(rows, []string{bo.Str(b["id"]), bo.Str(b["name"]), bo.Str(b["hash"]), bo.Str(b["city"]), yesNo(b["active"]), bo.Str(b["lendersOn"]), yesNo(b["newScreens"])})
				}
				boTable([]string{"id", "nombre", "hash", "ciudad", "activo", "entidades", "frontNuevo"}, rows)
			})},
		// ── entidades ────────────────────────────────────────────────────────────────────────────────
		"lender list": {group: "Entidades", usage: "bo lender list <comercio>", summary: "las entidades del comercio: tipo, en cuántos pdv, credencial",
			run: boRead(func(id int) string { return fmt.Sprintf("%s/%d/lenders", boM, id) }, func(d any) {
				var rows [][]string
				for _, l := range bo.List(bo.Get(d, "lenders")) {
					cred := bo.Str(bo.Get(l, "credential", "state"))
					if cred == "" {
						cred = bo.Str(bo.Get(l, "credential", "status"))
					}
					rows = append(rows, []string{bo.Str(l["lenderId"]), bo.Str(l["lenderName"]), bo.Str(l["responseType"]), yesNo(l["active"]), yesNo(l["globallyActive"]), bo.Str(l["branchesOn"]) + "/" + bo.Str(l["branchesTotal"]), cred})
				}
				boTable([]string{"id", "entidad", "rt", "activa", "global", "pdv", "credencial"}, rows)
			})},
		"lender available": {group: "Entidades", usage: "bo lender available <comercio>", summary: "las entidades que se le pueden agregar",
			run: boRead(func(id int) string { return fmt.Sprintf("%s/%d/lenders/available", boM, id) }, func(d any) {
				list := bo.List(d)
				if len(list) == 0 {
					list = bo.List(bo.Get(d, "lenders"))
				}
				if len(list) == 0 {
					list = bo.List(bo.Get(d, "available"))
				}
				first := func(m map[string]any, keys ...string) string {
					for _, k := range keys {
						if s := bo.Str(m[k]); s != "" {
							return s
						}
					}
					return ""
				}
				var rows [][]string
				for _, l := range list {
					rows = append(rows, []string{first(l, "id", "lenderId"), first(l, "name", "lenderName"), first(l, "responseType", "response_type"), first(l, "country")})
				}
				boTable([]string{"id", "entidad", "rt", "país"}, rows)
			})},
		"activation list": {group: "Entidades", usage: "bo activation list <comercio>", summary: "la matriz entidad × punto de venta: prendida o qué le falta",
			run: boRead(func(id int) string { return fmt.Sprintf("%s/%d/activations", boM, id) }, func(d any) {
				a := bo.Get(d, "activations")
				branch, lender := map[string]string{}, map[string]string{}
				for _, b := range bo.List(bo.Get(a, "branches")) {
					branch[bo.Str(b["id"])] = bo.Str(b["name"])
				}
				for _, l := range bo.List(bo.Get(a, "lenders")) {
					lender[bo.Str(l["id"])] = bo.Str(l["name"])
				}
				var rows [][]string
				for _, x := range bo.List(bo.Get(a, "cells")) {
					on := "no"
					if bo.Truthy(x["on"]) {
						on = "SÍ"
					}
					var miss []string
					for _, m := range anyList(x["missing"]) {
						miss = append(miss, bo.Str(m))
					}
					why := strings.Join(miss, ", ")
					if why == "" {
						why = bo.Str(x["reason"])
					}
					l, b := bo.Str(x["lenderId"]), bo.Str(x["branchId"])
					rows = append(rows, []string{l + " " + lender[l], b + " " + branch[b], on, yesNo(x["canEnable"]), why})
				}
				boTable([]string{"entidad", "pdv", "prendida", "sePuede", "falta"}, rows)
			})},
		// ── usuarios ─────────────────────────────────────────────────────────────────────────────────
		"user list": {group: "Usuarios", usage: "bo user list <comercio>", summary: "los usuarios corporativos: perfil, pdv, si tienen acceso (Cognito)",
			run: boRead(func(id int) string { return fmt.Sprintf("%s/%d/corporate-users", boM, id) }, func(d any) {
				var rows [][]string
				for _, u := range bo.List(bo.Get(d, "users")) {
					test := ""
					if bo.Truthy(u["isTest"]) {
						test = "sí"
					}
					rows = append(rows, []string{bo.Str(u["id"]), bo.Str(u["fullName"]), bo.Str(u["email"]), bo.Str(u["profile"]), bo.Str(u["branch"]), yesNo(u["active"]), test, yesNo(bo.Get(u, "cognito", "hasCognitoId"))})
				}
				boTable([]string{"id", "nombre", "correo", "perfil", "pdv", "activo", "prueba", "acceso"}, rows)
			})},
		"test-advisor show": {group: "Usuarios", usage: "bo test-advisor show <comercio>", summary: "el asesor de prueba: correo, sus dos pdv, si la clave es la compartida",
			run: boRead(func(id int) string { return fmt.Sprintf("%s/%d/test-advisor", boM, id) }, func(d any) {
				t := bo.Get(d, "testAdvisor")
				if !bo.Truthy(bo.Get(t, "exists")) {
					fmt.Println("  el comercio no tiene asesor de prueba (bo test-advisor create)")
					return
				}
				pass := "propia"
				if bo.Truthy(bo.Get(t, "passwordShared")) {
					pass = "COMPARTIDA del ambiente (no se muestra)"
				}
				fmt.Printf("  %s · acceso en Cognito: %s · clave %s\n", bo.Str(bo.Get(t, "email")), yesNo(bo.Get(t, "cognito")), pass)
				ecom := bo.Str(bo.Get(t, "ecommerceBranchName"))
				if ecom == "" {
					ecom = "sin crear"
				}
				if h := bo.Str(bo.Get(t, "ecommerceHash")); h != "" {
					ecom += " (hash " + h + ")"
				}
				fmt.Printf("  pdv físico %s (hash %s) · ecommerce %s\n", bo.Str(bo.Get(t, "branchName")), bo.Str(bo.Get(t, "branchHash")), ecom)
			})},
		// ── extras ───────────────────────────────────────────────────────────────────────────────────
		"extras show": {group: "Extras", usage: "bo extras show <comercio>", summary: "las tarjetas de Extras (bloqueo de equipos, tenant…) y si están prendidas",
			run: boRead(func(id int) string { return fmt.Sprintf("%s/%d/extras", boM, id) }, func(d any) {
				var rows [][]string
				for _, x := range bo.List(bo.Get(d, "cards")) {
					on := "no"
					if bo.Truthy(x["enabled"]) {
						on = "SÍ"
					}
					locked := ""
					if bo.Truthy(x["locked"]) {
						locked = bo.Str(x["lockedReason"])
						if locked == "" {
							locked = "sí"
						}
					}
					rows = append(rows, []string{bo.Str(x["key"]), bo.Str(x["title"]), on, locked})
				}
				boTable([]string{"clave", "extra", "prendido", "bloqueado"}, rows)
			})},

		// ── lo que escribe: el alta de un comercio de prueba ────────────────────────────────────────
		"merchant create": {group: "Comercios", writes: true,
			usage:   "bo merchant create --name N --country C --industry I --type T --nit NIT [--description D] [--kam ID] [--dry]",
			summary: "crea el comercio en merchant-api (sólo la fila: lo demás, con los otros comandos)",
			run: func(c *bo.Client, a boArgs) error {
				usage := boCommands["merchant create"].usage
				fo, err := c.Must("GET", boM+"/filter-options", nil)
				if err != nil {
					return err
				}
				f := bo.Get(fo, "filterOptions")
				get := func(k string) (string, error) { return a.need(k, usage) }
				name, err := get("name")
				if err != nil {
					return err
				}
				nit, err := get("nit")
				if err != nil {
					return err
				}
				ids := map[string]int{}
				for _, x := range []struct{ flag, list, what string }{{"country", "countries", "el país"}, {"type", "types", "el tamaño"}, {"industry", "industries", "la industria"}} {
					ref, err := get(x.flag)
					if err != nil {
						return err
					}
					if ids[x.flag], err = bo.Pick(bo.Options(bo.Get(f, x.list)), ref, x.what); err != nil {
						return err
					}
				}
				taxID := strings.Map(func(r rune) rune {
					if r >= '0' && r <= '9' {
						return r
					}
					return -1
				}, strings.SplitN(nit, "-", 2)[0])
				var kam any
				if k := a.str("kam"); k != "" {
					kam, _ = strconv.Atoi(k)
				}
				body := map[string]any{
					"name": name, "description": strings.TrimSpace(a.str("description")), "tax_id": taxID,
					"country_id": ids["country"], "type_id": ids["type"], "industry_id": ids["industry"],
					"category_id": 1, // la que manda la pantalla (DEFAULT_CATEGORY_ID)
					"kam_id":      kam,
				}
				d, err := boSend(c, a, "POST", boMS+"/v1/merchants", body)
				if err != nil || d == nil {
					return err
				}
				if a.json {
					boPrint(d)
					return nil
				}
				id := bo.Str(bo.Get(d, "id"))
				slug := ""
				if s := bo.Str(bo.Get(d, "slug")); s != "" {
					slug = " (" + s + ")"
				}
				fmt.Printf("  ✓ comercio %s «%s» creado%s\n", id, name, slug)
				fmt.Printf("  sigue: bo branch create %s … · bo lender add %s <entidad> · bo test-advisor create %s\n", id, id, id)
				return nil
			}},
		"branch create": {group: "Puntos de venta", writes: true,
			usage:   "bo branch create <comercio> --name N --whatsapp +57… [--type physical|assisted_sale|both] [--city C --address A] [--phone +57…] [--storefront] [--dry]",
			summary: "crea un punto de venta en merchant-api y lo siembra con las entidades del comercio, como la pantalla",
			run: func(c *bo.Client, a boArgs) error {
				usage := boCommands["branch create"].usage
				id, err := c.MerchantID(a.arg(0))
				if err != nil {
					return err
				}
				typ := a.str("type")
				if typ == "" {
					typ = "physical"
				}
				if typ != "physical" && typ != "assisted_sale" && typ != "both" {
					return fmt.Errorf("--type es physical, assisted_sale o both · uso: %s", usage)
				}
				name, err := a.need("name", usage)
				if err != nil {
					return err
				}
				wa, err := a.need("whatsapp", usage)
				if err != nil {
					return err
				}
				kind := "physical"
				if a.set["storefront"] {
					kind = "storefront"
				}
				body := map[string]any{"kind": kind, "name": name, "whatsapp_number": wa, "point_of_sale_type": typ, "city_id": nil}
				if p := a.str("phone"); p != "" {
					body["public_phone"] = p
				}
				if typ != "assisted_sale" && !a.set["storefront"] {
					cityRef, err := a.need("city", usage)
					if err != nil {
						return err
					}
					cd, err := c.Must("GET", fmt.Sprintf("%s/v1/merchants/%d/cities", boMS, id), nil)
					if err != nil {
						return err
					}
					var cities []bo.Option
					for _, x := range bo.List(bo.Get(cd, "cities")) {
						cities = append(cities, bo.Option{Value: bo.Num(x["id"]), Label: bo.Str(x["name"])})
					}
					if body["city_id"], err = bo.Pick(cities, cityRef, "la ciudad"); err != nil {
						return err
					}
					if body["address"], err = a.need("address", usage); err != nil {
						return err
					}
				}
				d, err := boSend(c, a, "POST", fmt.Sprintf("%s/v1/merchants/%d/branches", boMS, id), body)
				if err != nil {
					return err
				}
				if d == nil {
					fmt.Printf("  (--dry) y después POST %s/%d/branches/<id nuevo>/seed\n", boM, id)
					return nil
				}
				// La sede nueva hereda las entidades activas del comercio y su base (idempotente): la pantalla lo hace igual.
				bid := bo.Str(bo.Get(d, "id"))
				seed, err := c.Call("POST", fmt.Sprintf("%s/%d/branches/%s/seed", boM, id, bid), map[string]any{})
				seeded := err == nil && seed.OK()
				if a.json {
					boPrint(map[string]any{"branch": d, "seeded": seeded})
					return nil
				}
				st := "sí"
				if !seeded {
					st = "NO: reintentá la siembra"
					if seed != nil {
						st = fmt.Sprintf("NO (%d): reintentá la siembra", seed.Status)
					}
				}
				hash := ""
				if h := bo.Str(bo.Get(d, "hash")); h != "" {
					hash = " (hash " + h + ")"
				}
				fmt.Printf("  ✓ punto de venta %s «%s» creado%s · sembrado: %s\n", bid, name, hash, st)
				return nil
			}},
		"lender add": {group: "Entidades", writes: true,
			usage:   "bo lender add <comercio> <entidad> [--mode manual|automatic] [--iva 19] [--admin-pct 0] [--admin-fixed 0] [--with-credential] [--dry]",
			summary: "agrega una entidad al comercio, con costos en cero salvo el IVA",
			run: func(c *bo.Client, a boArgs) error {
				id, err := c.MerchantID(a.arg(0))
				if err != nil {
					return err
				}
				if a.arg(1) == "" {
					return fmt.Errorf("falta la entidad · uso: %s", boCommands["lender add"].usage)
				}
				l, err := c.LenderOf(id, a.arg(1), true)
				if err != nil {
					return err
				}
				mode := a.str("mode")
				if mode == "" {
					mode = "manual"
				}
				if mode != "manual" && mode != "automatic" {
					return errors.New("--mode es manual o automatic")
				}
				num := func(k string, def float64) float64 {
					if v, err := strconv.ParseFloat(a.str(k), 64); err == nil {
						return v
					}
					return def
				}
				body := map[string]any{"lenderId": l.ID, "activationMode": mode, "costs": map[string]any{
					"administrative_costs_percentage": num("admin-pct", 0), "administrative_fixed_value": num("admin-fixed", 0), "iva": num("iva", 19),
				}}
				if a.set["with-credential"] {
					body["withCredential"] = true
				}
				d, err := boSend(c, a, "POST", fmt.Sprintf("%s/%d/lenders", boM, id), body)
				if err != nil || d == nil {
					return err
				}
				if a.json {
					boPrint(d)
					return nil
				}
				fmt.Printf("  ✓ %d %s agregada al comercio %d · sigue: bo activation set %d %d <pdv|all> on\n", l.ID, l.Name, id, id, l.ID)
				return nil
			}},
		"activation set": {group: "Entidades", writes: true,
			usage:   "bo activation set <comercio> <entidad> <pdv…|all> on|off [--dry]",
			summary: "prende o apaga una entidad en uno, varios o todos los puntos de venta",
			run: func(c *bo.Client, a boArgs) error {
				usage := boCommands["activation set"].usage
				if len(a.pos) < 4 {
					return fmt.Errorf("uso: %s", usage)
				}
				state := a.pos[len(a.pos)-1]
				if state != "on" && state != "off" {
					return fmt.Errorf("uso: %s", usage)
				}
				id, err := c.MerchantID(a.arg(0))
				if err != nil {
					return err
				}
				l, err := c.LenderOf(id, a.arg(1), false)
				if err != nil {
					return err
				}
				refs := a.pos[2 : len(a.pos)-1]
				var branchIDs []int
				if len(refs) == 1 && refs[0] == "all" {
					list, err := c.Branches(id)
					if err != nil {
						return err
					}
					for _, b := range list {
						branchIDs = append(branchIDs, bo.Num(b["id"]))
					}
				} else {
					for _, r := range refs {
						b, err := c.Branch(id, r)
						if err != nil {
							return err
						}
						branchIDs = append(branchIDs, bo.Num(b["id"]))
					}
				}
				key := "enable"
				if state == "off" {
					key = "disable"
				}
				body := map[string]any{key: []any{map[string]any{"lenderId": l.ID, "branchIds": branchIDs}}}
				d, err := boSend(c, a, "PUT", fmt.Sprintf("%s/%d/activations", boM, id), body)
				if err != nil || d == nil {
					return err
				}
				if a.json {
					boPrint(d)
					return nil
				}
				verb := "prendida"
				if state == "off" {
					verb = "apagada"
				}
				ids := make([]string, len(branchIDs))
				for i, b := range branchIDs {
					ids[i] = strconv.Itoa(b)
				}
				fmt.Printf("  ✓ %s %s en %s\n", l.Name, verb, strings.Join(ids, ", "))
				for _, k := range []string{"skipped", "rejected", "failed", "blocked"} {
					if arr, ok := bo.Get(d, "result", k).([]any); ok && len(arr) > 0 {
						raw, _ := json.Marshal(arr)
						s := string(raw)
						if len(s) > 300 {
							s = s[:300]
						}
						fmt.Printf("  ⚠ %s: %s\n", k, s)
					}
				}
				return nil
			}},
		"flag set": {group: "Comercios", writes: true,
			usage:   "bo flag set <comercio> <clave> on|off [--dry]",
			summary: "prende o apaga un flag del comercio (las claves: bo merchant flags)",
			run: func(c *bo.Client, a boArgs) error {
				key, state := a.arg(1), a.arg(2)
				if key == "" || (state != "on" && state != "off") {
					return fmt.Errorf("uso: %s", boCommands["flag set"].usage)
				}
				id, err := c.MerchantID(a.arg(0))
				if err != nil {
					return err
				}
				md, err := c.Must("GET", fmt.Sprintf("%s/%d", boM, id), nil)
				if err != nil {
					return err
				}
				var f map[string]any
				var keys []string
				for _, x := range bo.List(bo.Get(md, "merchant", "flowFlags")) {
					keys = append(keys, bo.Str(x["key"]))
					if bo.Str(x["key"]) == key {
						f = x
					}
				}
				if f == nil {
					return fmt.Errorf("el comercio no tiene el flag «%s» (hay: %s)", key, strings.Join(keys, " · "))
				}
				if bo.Truthy(f["locked"]) {
					return fmt.Errorf("«%s» está bloqueado: %s", bo.Str(f["label"]), orDash(bo.Str(f["lockReason"])))
				}
				on := state == "on"
				word := map[bool]string{true: "prendido", false: "apagado"}[on]
				if bo.Truthy(f["value"]) == on {
					fmt.Printf("  «%s» ya está %s: no hay nada que cambiar\n", bo.Str(f["label"]), word)
					return nil
				}
				d, err := boSend(c, a, "PUT", fmt.Sprintf("%s/%d", boM, id), map[string]any{"flowFlags": map[string]any{key: on}})
				if err != nil || d == nil {
					return err
				}
				if a.json {
					boPrint(d)
					return nil
				}
				when := bo.Str(f["whenOff"])
				if on {
					when = bo.Str(f["whenOn"])
				}
				fmt.Printf("  ✓ «%s» %s · %s\n", bo.Str(f["label"]), word, when)
				return nil
			}},
		"test-advisor create": {group: "Usuarios", writes: true,
			usage:   "bo test-advisor create <comercio> [--dry]",
			summary: "crea el asesor de prueba (c<hash>-fake) con sus pdv físico y ecommerce; una clave propia va al portapapeles",
			run: func(c *bo.Client, a boArgs) error {
				id, err := c.MerchantID(a.arg(0))
				if err != nil {
					return err
				}
				d, err := boSend(c, a, "POST", fmt.Sprintf("%s/%d/test-advisor", boM, id), map[string]any{})
				if err != nil || d == nil {
					return err
				}
				t, _ := bo.Get(d, "testAdvisor").(map[string]any)
				if t == nil {
					t, _ = d.(map[string]any)
				}
				secret, token := bo.Str(t["password"]), bo.Str(t["ecommerceToken"])
				delete(t, "password")
				delete(t, "ecommerceToken")
				if a.json {
					boPrint(t)
					return nil
				}
				verb := "creado el"
				if bo.Truthy(t["existed"]) {
					verb = "ya tenía"
				}
				fmt.Printf("  ✓ %s asesor de prueba %s · pdv %s\n", verb, bo.Str(t["email"]), orDash(bo.Str(t["branchName"])))
				if secret != "" {
					fmt.Printf("  la clave %s (no se muestra)\n", map[bool]string{true: "quedó en tu portapapeles", false: "no se pudo copiar"}[clipboard(secret)])
				} else if bo.Truthy(t["passwordFixed"]) {
					fmt.Println("  la clave es la compartida del ambiente: no se muestra")
				}
				if token != "" {
					fmt.Printf("  el token de la sucursal ecommerce se muestra una sola vez y no se imprime acá: pedilo con «bo get %s/%d/ecommerce/<pdv>/credential»\n", boM, id)
				}
				for _, n := range anyList(t["notes"]) {
					fmt.Printf("  · %s\n", bo.Str(n))
				}
				return nil
			}},
		"test-advisor password": {group: "Usuarios", writes: true,
			usage:   "bo test-advisor password <comercio> [--dry]",
			summary: "una clave nueva para el asesor de prueba (al portapapeles; con la compartida, la vuelve a poner)",
			run: func(c *bo.Client, a boArgs) error {
				id, err := c.MerchantID(a.arg(0))
				if err != nil {
					return err
				}
				d, err := boSend(c, a, "POST", fmt.Sprintf("%s/%d/test-advisor/password", boM, id), map[string]any{})
				if err != nil || d == nil {
					return err
				}
				t, _ := bo.Get(d, "testAdvisor").(map[string]any)
				if t == nil {
					t, _ = d.(map[string]any)
				}
				switch {
				case bo.Str(t["password"]) != "":
					fmt.Printf("  ✓ clave nueva para %s: %s (no se muestra)\n", bo.Str(t["email"]), map[bool]string{true: "quedó en tu portapapeles", false: "no se pudo copiar"}[clipboard(bo.Str(t["password"]))])
				case bo.Truthy(t["passwordFixed"]):
					fmt.Printf("  ✓ %s quedó con la clave compartida del ambiente (no se muestra)\n", bo.Str(t["email"]))
				default:
					fmt.Println("  no hubo clave nueva")
				}
				for _, n := range anyList(t["notes"]) {
					fmt.Printf("  · %s\n", bo.Str(n))
				}
				return nil
			}},
		"merchant setup": {group: "Comercios", writes: true,
			usage:   "bo merchant setup [<comercio>] [--name N --country C --industry I --type T --nit NIT] --lender E[,E…] [--branch-name N --branch-type physical|assisted_sale|both --whatsapp +57… --city C --address A] [--dry]",
			summary: "el alta entera en el orden de la salud: comercio, punto de venta, entidades, asesor de prueba, las entidades prendidas en todos los pdv y los dos flags de F-252; con un comercio que ya existe, completa lo que falta",
			run:     boMerchantSetup},
		// ── crudo ────────────────────────────────────────────────────────────────────────────────────
		"get": {group: "Crudo", usage: "bo get <ruta>", summary: "GET a cualquier ruta (/api/backoffice/… o /backoffice/merchant-api-service/…), en JSON",
			run: func(c *bo.Client, a boArgs) error {
				if a.arg(0) == "" {
					return errors.New("uso: bo get <ruta>")
				}
				d, err := c.Must("GET", a.arg(0), nil)
				if err != nil {
					return err
				}
				boPrint(d)
				return nil
			}},
	}
}

func anyList(v any) []any {
	l, _ := v.([]any)
	return l
}

func boHelp() string {
	groups := []string{"Sesión", "Alta por archivo", "Comercios", "Puntos de venta", "Entidades", "Reglas", "Usuarios", "Configuración", "Extras", "Clientes", "Solicitudes", "Cambio de equipo", "Servicios externos", "Crudo"}
	byGroup := map[string][]string{}
	keys := make([]string, 0, len(boCommands))
	for k := range boCommands {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	line := func(usage, summary string) string {
		if utf8.RuneCountInString(usage) > 35 {
			return fmt.Sprintf("    %s\n%s%s", usage, strings.Repeat(" ", 40), summary)
		}
		return fmt.Sprintf("    %-36s%s", usage, summary)
	}
	for _, k := range keys {
		c := boCommands[k]
		mark := ""
		if c.writes {
			mark = "⚠ "
		}
		byGroup[c.group] = append(byGroup[c.group], line(c.usage, mark+c.summary))
	}
	byGroup["Sesión"] = []string{
		line("bo connect [--env dev|prod|local]", "toma la sesión de tu Chrome (por Jarvis) y la guarda en connectors/.auth; en local sólo prueba que conteste"),
		line("bo status [--env …] [--json]", "las sesiones guardadas: de cuándo son y hasta cuándo valen (no imprime la sesión)"),
		line("bo logout --env dev|prod", "borra la sesión guardada de un ambiente"),
	}
	var b strings.Builder
	b.WriteString("bo — el backoffice de Creditop por consola, con tu sesión (lo mismo que bin/pg backoffice …)\n")
	for _, g := range groups {
		b.WriteString("\n  " + g + "\n" + strings.Join(byGroup[g], "\n") + "\n")
	}
	b.WriteString(`
  <comercio> es el id o el nombre (si da uno solo). ⚠ = escribe.
  --env dev (por defecto) · prod · local   dev es la base compartida de dev, qa y staging; local, tu Mac (bo/CLAUDE.md)
                                           (--target es lo mismo)
  --json                                   la respuesta tal cual, para un agente
  --dry                                    en los que escriben: muestra el pedido y no lo manda
  Escribir en dev pide I_KNOW_THIS_TOUCHES_SHARED_DEV=1 exportada a mano; en prod, --yes-prod (sólo Miguel).
`)
	return b.String()
}

// boParse separa el ambiente, las banderas y los posicionales.
func boParse(args []string) (target string, a boArgs, yesProd bool) {
	a = boArgs{o: map[string]string{}, set: map[string]bool{}}
	target = os.Getenv("BO_ENV")
	for i := 0; i < len(args); i++ {
		x := args[i]
		if !strings.HasPrefix(x, "--") {
			a.pos = append(a.pos, x)
			continue
		}
		k := strings.TrimPrefix(x, "--")
		if k2, v, ok := strings.Cut(k, "="); ok {
			k = k2
			a.o[k] = v
		} else if i+1 < len(args) && !strings.HasPrefix(args[i+1], "--") && !boSwitches[k] {
			a.o[k] = args[i+1]
			i++
		} else {
			a.set[k] = true
		}
		switch k {
		case "env", "target":
			target = a.o[k]
		case "json":
			a.json = true
		case "dry":
			a.dry = true
		case "yes-prod":
			yesProd = true
		}
	}
	if target == "" {
		target = "dev"
	}
	return
}

// boHealthFix: la regla de la salud → el comando que la arregla. %d es el comercio; <pdv> y <entidad> se completan con
// los que nombra la regla, un comando por cada uno (esos comandos toman UNO: `branch update 372 2268 2267` arreglaba
// sólo el 2268 sin decirlo); <pdv…> los junta en uno solo (`branch seed` toma varios). Una regla que no está acá se
// arregla en la pantalla, o es un aviso.
var boHealthFix = map[string]string{
	"sin_puntos_de_venta":                "bo branch create %d --name … --whatsapp +57…",
	"sin_entidades":                      "bo lender add %d <entidad>   (las que hay: bo lender available %d)",
	"lender_fuera_del_comercio":          "bo lender add %d <entidad>",
	"lender_sin_credencial":              "bo credential set %d <entidad> clave=@env:VARIABLE   (los campos: bo credential show %d <entidad>)",
	"entidad_sin_claves":                 "bo credential set %d <entidad> clave=@env:VARIABLE   (los campos: bo credential show %d <entidad>)",
	"datacredito_sin_reglas":             "bo branch seed %d <pdv…>",
	"duras_sin_reglas":                   "bo branch seed %d <pdv…>",
	"creditopx_sin_costo_administrativo": "bo lender costs %d <entidad> --admin-pct N",
	"sin_disparador":                     "bo datacredito set %d --trigger derived",
	"sin_frecuencia":                     "bo datacredito set %d --frequency always",
	"sin_usuarios":                       "bo test-advisor create %d",
	"pdv_sin_direccion":                  "bo branch update %d <pdv> --address '…'",
	"sin_logo":                           "bo merchant logo %d <archivo>",
	"imei_sin_bloqueo":                   "bo extras set %d --device-locking on",
	"imei_sin_tenant":                    "bo extras set %d --tenant @env:VARIABLE",
}

func boMerchantHealth(c *bo.Client, a boArgs) error {
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	d, err := c.Must("GET", fmt.Sprintf("%s/%d/health", boM, id), nil)
	if err != nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	fmt.Printf("  %s · %s/%s en orden\n", bo.Str(bo.Get(d, "headline")), bo.Str(bo.Get(d, "passing")), bo.Str(bo.Get(d, "total")))
	for _, r := range bo.List(bo.Get(d, "rules")) {
		where := bo.List(r["branches"])
		extra := ""
		if n := len(where); n > 0 {
			extra = fmt.Sprintf(" (%d)", n)
		}
		fmt.Printf("  ✗ %s — %s%s\n", bo.Str(r["title"]), bo.Str(r["what"]), extra)
		fix := boHealthFix[bo.Str(r["key"])]
		if fix == "" {
			if tab := bo.Str(bo.Get(r, "action", "tab")); tab != "" {
				fmt.Printf("      → en la pantalla, pestaña %s\n", strings.TrimSpace(tab+" "+bo.Str(bo.Get(r, "action", "subtab"))))
			}
			continue
		}
		fix = strings.ReplaceAll(fix, "%d", strconv.Itoa(id))
		// La regla nombra dónde falla: un pdv (con su entidad) o, si es del comercio, la entidad.
		var branchRefs, lenders []string
		seen := map[string]bool{}
		for _, w := range where {
			if l := bo.Num(w["lenderId"]); l != 0 && !seen["l"+strconv.Itoa(l)] {
				seen["l"+strconv.Itoa(l)] = true
				lenders = append(lenders, strconv.Itoa(l))
			}
			if ref := bo.Str(w["id"]); bo.Str(w["scope"]) != "merchant" && ref != "" && !seen["b"+ref] {
				seen["b"+ref] = true
				branchRefs = append(branchRefs, ref)
			}
		}
		lines, more := boHealthLines(fix, branchRefs, lenders)
		for _, l := range lines {
			fmt.Printf("      → %s\n", l)
		}
		if more != "" {
			fmt.Printf("      … %s (todos: bo merchant health %d --json)\n", more, id)
		}
	}
	return nil
}

// boHealthMax: cuántos comandos (o pdv en uno) sugiere cada regla; el resto se cuenta.
const boHealthMax = 6

// boHealthLines completa el comando de una regla con lo que ella nombra: uno por entidad (<entidad>) y por pdv (<pdv>),
// o los pdv juntos (<pdv…>). Sin nada que nombrar, el comando queda con el marcador. more dice lo que quedó afuera
// del tope («y 3 pdv más»), o "".
func boHealthLines(fix string, branches, lenders []string) (lines []string, more string) {
	cut := func(xs []string) ([]string, int) {
		if len(xs) > boHealthMax {
			return xs[:boHealthMax], len(xs) - boHealthMax
		}
		return xs, 0
	}
	var left []string
	if strings.Contains(fix, "<pdv…>") && len(branches) > 0 {
		bs, n := cut(branches)
		fix = strings.ReplaceAll(fix, "<pdv…>", strings.Join(bs, " "))
		if n > 0 {
			left = append(left, fmt.Sprintf("y %d pdv más", n))
		}
	}
	lines = []string{fix}
	expand := func(mark string, xs []string, one, many string) {
		if !strings.Contains(fix, mark) || len(xs) == 0 {
			return
		}
		xs, n := cut(xs)
		var out []string
		for _, l := range lines {
			for _, x := range xs {
				out = append(out, strings.ReplaceAll(l, mark, x))
			}
		}
		lines = out
		if n == 1 {
			left = append(left, "y 1 "+one+" más")
		} else if n > 1 {
			left = append(left, fmt.Sprintf("y %d %s más", n, many))
		}
	}
	expand("<entidad>", lenders, "entidad", "entidades")
	expand("<pdv>", branches, "pdv", "pdv")
	if len(lines) > boHealthMax {
		left = append(left, fmt.Sprintf("y %d comandos más", len(lines)-boHealthMax))
		lines = lines[:boHealthMax]
	}
	return lines, strings.Join(left, ", ")
}

// boSwitches son las banderas que nunca llevan valor: así `--json 550` no se come el comercio.
var boSwitches = map[string]bool{"json": true, "dry": true, "yes-prod": true, "storefront": true, "with-credential": true, "from-env": true, "from-stdin": true, "confirm-address": true, "skip-secrets": true, "all": true, "notify-store": true}

func runBackoffice(args []string) int {
	if len(args) == 0 || args[0] == "help" || args[0] == "-h" || args[0] == "--help" {
		fmt.Print(boHelp())
		return 0
	}
	// El comando: la frase más larga de palabras que esté en la tabla («merchant show» antes que «get»).
	var words []string
	for _, x := range args {
		if strings.HasPrefix(x, "-") {
			break
		}
		words = append(words, x)
	}
	key, n := "", 0
	for i := min(2, len(words)); i > 0; i-- {
		k := strings.Join(words[:i], " ")
		if _, ok := boCommands[k]; ok || k == "connect" || k == "status" || k == "logout" {
			key, n = k, i
			break
		}
	}
	rest := args[n:]
	if key == "" {
		var near []string
		for k := range boCommands {
			if len(words) > 0 && strings.HasPrefix(k, words[0]) {
				near = append(near, k)
			}
		}
		sort.Strings(near)
		hint := ""
		if len(near) > 0 {
			hint = " · ¿quisiste: " + strings.Join(near, " · ") + "?"
		}
		return fail(2, "backoffice: no conozco «%s»%s · bin/bo help", strings.Join(args[:min(2, len(args))], " "), hint)
	}
	for _, x := range rest {
		if x == "-h" || x == "--help" {
			if c, ok := boCommands[key]; ok {
				fmt.Printf("  %s\n    %s\n", c.usage, c.summary)
			} else {
				fmt.Print(boHelp())
			}
			return 0
		}
	}
	target, a, yesProd := boParse(rest)
	// Faltó un argumento: el uso por stderr y 2, antes de la red (tools/CLAUDE.md §«La ayuda de un CLI no arranca nada»).
	if c, ok := boCommands[key]; ok && len(a.pos) < boRequired(key, c.usage) {
		return fail(2, "backoffice: «%s» pide más argumentos · uso: %s", key, c.usage)
	}
	e, err := bo.Resolve(target)
	if err != nil {
		return fail(2, "%v", err)
	}
	switch key {
	case "connect":
		return boConnect(e, a)
	case "status":
		return boStatus(target, a)
	case "logout":
		return boLogout(e)
	}
	cmd := boCommands[key]
	if cmd.writes && !a.dry {
		if err := bo.CheckWrite(e, yesProd); err != nil {
			return fail(2, "«%s» %v", key, err)
		}
	}
	c, err := bo.New(e)
	if err == nil {
		err = cmd.run(c, a)
	}
	if err != nil {
		var nc *bo.NotConnected
		fmt.Fprintf(os.Stderr, "✗ %v\n", err)
		if errors.As(err, &nc) {
			return 3
		}
		return 1
	}
	return 0
}

// boRequired: cuántos posicionales pide el uso de un comando: los que no van entre [] ni son el valor de una --bandera
// («--name N»). Un <…> o un [ … ] con espacios adentro es un solo token.
func boRequired(key, usage string) int {
	usage = strings.TrimPrefix(usage, "bo "+key)
	var tokens []string
	depth, cur := 0, ""
	for _, r := range usage {
		switch {
		case r == '<' || r == '[':
			depth++
		case (r == '>' || r == ']') && depth > 0:
			depth--
		case r == ' ' && depth == 0:
			if cur != "" {
				tokens = append(tokens, cur)
			}
			cur = ""
			continue
		}
		cur += string(r)
	}
	if cur != "" {
		tokens = append(tokens, cur)
	}
	n := 0
	for i := 0; i < len(tokens); i++ {
		t := tokens[i]
		switch {
		case strings.HasPrefix(t, "--"):
			if i+1 < len(tokens) && !strings.HasPrefix(tokens[i+1], "--") && !strings.HasPrefix(tokens[i+1], "[") {
				i++ // su valor
			}
		case strings.HasPrefix(t, "["), t == "…":
		default:
			n++
		}
	}
	return n
}

// boConnect guarda la sesión. Sin banderas abre el backoffice en el Chrome de Miguel por Jarvis
// (`connectors/backoffice/connect.ts`), que vuelve a llamar acá con --from-stdin; --from-env toma la cookie de
// COOKIE_<AMBIENTE> (por ejemplo dentro de `pg vault run`). En local sólo prueba que conteste.
func boConnect(e bo.Env, a boArgs) int {
	if e.Name == "local" {
		if _, err := bo.LocalLogin(e.Origin); err != nil {
			return fail(3, "%v", err)
		}
		fmt.Printf("  ✓ el backoffice local contesta en %s y entra como %s: no hay nada que guardar\n", e.Origin, bo.LocalEmail())
		return 0
	}
	var header string
	switch {
	case a.set["from-env"]:
		header = os.Getenv("COOKIE_" + strings.ToUpper(e.Name))
		if header == "" {
			return fail(2, "no hay COOKIE_%s en el entorno", strings.ToUpper(e.Name))
		}
	case a.set["from-stdin"]:
		raw, err := io.ReadAll(bufio.NewReader(os.Stdin))
		if err != nil {
			return fail(1, "%v", err)
		}
		header = strings.TrimSpace(string(raw))
	default:
		dir, err := env.Dir()
		if err != nil {
			return fail(1, "%v", err)
		}
		cmd := exec.Command("node", filepath.Join(dir, "backoffice", "connect.ts"), e.Name, e.Origin)
		cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
		if err := cmd.Run(); err != nil {
			return 1
		}
		return 0
	}
	var expires time.Time
	if s := a.str("expires"); s != "" {
		if n, err := strconv.ParseFloat(s, 64); err == nil && n > 0 {
			expires = time.Unix(int64(n), 0)
		}
	}
	path, err := bo.WriteSession(e.Name, bo.CookiesFromHeader(header), expires)
	if err != nil {
		return fail(1, "%v", err)
	}
	until := "— (vencimiento desconocido: sin --expires)"
	if !expires.IsZero() {
		until = expires.UTC().Format("2006-01-02 15:04") + " UTC"
	}
	fmt.Printf("  ✓ conectado a %s (%s) · la sesión vale hasta %s · guardada en %s (no se muestra)\n", e.Name, e.Origin, until, path)
	return 0
}

func boStatus(target string, a boArgs) int {
	targets := []string{"dev", "prod"}
	if a.o["env"] != "" || a.o["target"] != "" {
		e, _ := bo.Resolve(target)
		targets = []string{e.Name}
	}
	type row struct {
		Target    string `json:"target"`
		Exists    bool   `json:"exists"`
		Expired   bool   `json:"expired"`
		CreatedAt string `json:"createdAt,omitempty"`
		ExpiresAt string `json:"expiresAt,omitempty"`
	}
	var rows []row
	for _, t := range targets {
		r := row{Target: t}
		if t == "local" {
			rows = append(rows, r)
			continue
		}
		s, err := bo.ReadSession(t)
		if err != nil {
			return fail(1, "%v", err)
		}
		if s != nil {
			r.Exists, r.Expired, r.CreatedAt, r.ExpiresAt = true, s.Expired(), s.CreatedAt, s.ExpiresAt
		}
		rows = append(rows, r)
	}
	if a.json {
		boPrint(rows)
		return 0
	}
	for _, r := range rows {
		switch {
		case r.Target == "local":
			fmt.Println("  local · no guarda sesión: entra solo en cada corrida")
		case !r.Exists:
			fmt.Printf("  %s · sin sesión · bin/bo connect --env %s\n", r.Target, r.Target)
		case r.Expired:
			fmt.Printf("  %s · VENCIDA (desde %s) · bin/bo connect --env %s\n", r.Target, r.ExpiresAt, r.Target)
		case r.ExpiresAt == "":
			// --from-env / --from-stdin sin --expires no guardan vencimiento: se sabe con el primer 401 (sale 3).
			fmt.Printf("  %s · guardada el %s · vencimiento desconocido (cargada sin --expires; bo_session dura ~1 mes: un 401 sale con 3)\n", r.Target, r.CreatedAt)
		default:
			fmt.Printf("  %s · guardada el %s · vale hasta %s\n", r.Target, r.CreatedAt, r.ExpiresAt)
		}
	}
	return 0
}

func boLogout(e bo.Env) int {
	removed, err := bo.RemoveSession(e.Name)
	if err != nil {
		return fail(1, "%v", err)
	}
	if removed {
		fmt.Printf("  ✓ sesión del backoffice en %s borrada\n", e.Name)
	} else {
		fmt.Printf("  · no había sesión del backoffice en %s\n", e.Name)
	}
	return 0
}

// boMerchantSetup arma un comercio de prueba entero, en el orden de bo/CLAUDE.md §«El orden del alta». Cada paso usa el
// mismo comando que se corre a mano, y salta lo que ya está: correrlo dos veces no duplica nada.
func boMerchantSetup(c *bo.Client, a boArgs) error {
	usage := boCommands["merchant setup"].usage
	lenders := strings.FieldsFunc(a.str("lender"), func(r rune) bool { return r == ',' })
	if len(lenders) == 0 {
		return fmt.Errorf("falta --lender (una o varias, separadas por coma) · uso: %s", usage)
	}
	// Es `bo apply` con el archivo armado desde las banderas: el orden, lo que salta y la salud del final son los suyos.
	s := boSpec{Flags: map[string]bool{"collect_expedition_date": true, "collect_employment_info": true}} // F-252
	for _, l := range lenders {
		s.Lenders = append(s.Lenders, boSpecLender{Lender: strings.TrimSpace(l)})
	}
	id := 0
	if ref := a.arg(0); ref != "" {
		var err error
		if id, err = c.MerchantID(ref); err != nil {
			return err
		}
		s.Merchant.ID = id
	} else {
		name, err := a.need("name", usage)
		if err != nil {
			return err
		}
		size := a.str("type")
		if size == "" {
			size = a.str("size")
		}
		s.Merchant = boSpecMerchant{Name: name, Country: a.str("country"), Industry: a.str("industry"), Size: size, NIT: a.str("nit"), Description: a.str("description")}
		if id, _, err = c.FindMerchant(name); err != nil {
			return err
		}
	}
	// Un punto de venta propio: el que se nombra o, si el comercio no tiene ninguno, «Principal» (los del asesor de
	// prueba, p<hash>-fake y e<hash>-fake, no cuentan).
	branch := a.str("branch-name")
	if branch == "" {
		own := 0
		if id != 0 {
			have, err := c.Branches(id)
			if err != nil {
				return err
			}
			for _, b := range have {
				if !boIsFake(bo.Str(b["name"])) {
					own++
				}
			}
		}
		if own == 0 {
			branch = "Principal"
		}
	}
	if branch != "" {
		s.Branches = []boSpecBranch{{Name: branch, Type: a.str("branch-type"), City: a.str("city"), Address: a.str("address"),
			Whatsapp: a.str("whatsapp"), Phone: a.str("phone"), Storefront: a.set["storefront"]}}
	}
	return boApplySpec(c, s, ".", a.dry, false)
}
