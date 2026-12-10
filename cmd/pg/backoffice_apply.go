package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	bo "creditop/my-tools/connectors/backoffice"
)

// El alta por archivo: `bo apply <archivo.json>` lleva un comercio al estado que describe el archivo, en el orden de la
// salud, y `bo export <comercio>` saca ese mismo archivo de un comercio que ya existe. Es la forma general de
// `merchant setup` (que arma el archivo con sus banderas y llama a lo mismo).
//
// Tres reglas: sólo hace lo que falta (correrlo dos veces no cambia nada), nunca apaga ni saca (una entidad o un punto
// de venta que el archivo no nombra queda como está), y un secreto nunca va escrito: va como «@env:VARIABLE».

type boSpec struct {
	Merchant    boSpecMerchant     `json:"merchant"`
	Lenders     []boSpecLender     `json:"lenders,omitempty"`
	Branches    []boSpecBranch     `json:"branches,omitempty"`
	Ecommerce   []boSpecEcommerce  `json:"ecommerce,omitempty"`
	TestAdvisor *boSpecAdvisor     `json:"test_advisor,omitempty"`
	Flags       map[string]bool    `json:"flags,omitempty"`
	Datacredito *boSpecDatacredito `json:"datacredito,omitempty"`
	Extras      *boSpecExtras      `json:"extras,omitempty"`
}

type boSpecMerchant struct {
	ID          int    `json:"id,omitempty"`
	Name        string `json:"name,omitempty"`
	Country     string `json:"country,omitempty"`
	Industry    string `json:"industry,omitempty"`
	Size        string `json:"size,omitempty"`
	NIT         string `json:"nit,omitempty"`
	Description string `json:"description,omitempty"`
	Logo        string `json:"logo,omitempty"` // ruta a un archivo, relativa al JSON
}

type boSpecLender struct {
	Lender     any                `json:"lender"`               // id o nombre
	Name       string             `json:"name,omitempty"`       // lo pone export, para leerlo: apply no lo usa
	Costs      map[string]float64 `json:"costs,omitempty"`      // admin_pct, admin_fixed, iva, commission, life_pct, life_fixed, guarantee_pct
	Credential map[string]string  `json:"credential,omitempty"` // campo → «@env:VARIABLE» (o el valor, si no es secreto)
	// «La gestiona el usuario» (autogestión). Sin decir, apply la PRENDE en las CreditopX y el riel 3 y no toca las demás:
	// apagada en una CreditopX, elegirla desde el asesor no manda el link al cliente ni sigue en la pantalla, y el front
	// cae en «Unhandled case in available-lenders.action» (Duncan en CeluTest, solicitud 505621 de qa, 2026-12-10).
	SelfManagement *bool `json:"self_management,omitempty"`
}

type boSpecBranch struct {
	Name       string `json:"name"`
	Type       string `json:"type,omitempty"` // physical | assisted_sale | both
	City       string `json:"city,omitempty"`
	Address    string `json:"address,omitempty"`
	Whatsapp   string `json:"whatsapp,omitempty"`
	Phone      string `json:"phone,omitempty"`
	Storefront bool   `json:"storefront,omitempty"`
	Lenders    any    `json:"lenders,omitempty"` // "all" (por defecto) | "none" | [ids o nombres]
}

// boSpecAdvisor es el asesor de prueba: `true`, `false` o un objeto. Si el archivo no lo nombra, se crea.
type boSpecAdvisor struct {
	Create  bool   `json:"create"`
	Address string `json:"address,omitempty"` // la dirección de su punto de venta (si falta, la del primer pdv del archivo)
	Lenders any    `json:"lenders,omitempty"` // como en un punto de venta
}

func (t *boSpecAdvisor) UnmarshalJSON(b []byte) error {
	var yes bool
	if json.Unmarshal(b, &yes) == nil {
		*t = boSpecAdvisor{Create: yes}
		return nil
	}
	type plain boSpecAdvisor
	p := plain{Create: true}
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&p); err != nil {
		return fmt.Errorf("test_advisor: %w", err)
	}
	*t = boSpecAdvisor(p)
	return nil
}

func (t boSpecAdvisor) MarshalJSON() ([]byte, error) {
	if !t.Create {
		return []byte("false"), nil
	}
	if t.Address == "" && t.Lenders == nil {
		return []byte("true"), nil
	}
	type plain struct {
		Address string `json:"address,omitempty"`
		Lenders any    `json:"lenders,omitempty"`
	}
	return json.Marshal(plain{t.Address, t.Lenders})
}

type boSpecDatacredito struct {
	Frequency any    `json:"frequency,omitempty"` // "always" | "never" | cada N solicitudes
	Trigger   string `json:"trigger,omitempty"`   // "derived": el que se deduce de las reglas duras
}

type boSpecExtras struct {
	DeviceLocking *bool  `json:"device_locking,omitempty"`
	DaysPastDue   int    `json:"days_past_due,omitempty"`
	Tenant        string `json:"tenant,omitempty"` // siempre «@env:VARIABLE»
}

// boCostKeys: el costo como se escribe en el archivo → su columna en la API. Las banderas de `lender costs` son las
// mismas claves con guión.
var boCostKeys = map[string]string{
	"admin_pct": "administrative_costs_percentage", "admin_fixed": "administrative_fixed_value", "iva": "iva",
	"commission": "comission_percentage", "life_pct": "life_insurance_percentage", "life_fixed": "life_insurance_fixed",
	"guarantee_pct": "guarantee_fund_percentage",
}

func boRef(v any) string {
	switch x := v.(type) {
	case float64:
		return strconv.Itoa(int(x))
	case string:
		return strings.TrimSpace(x)
	case int:
		return strconv.Itoa(x)
	}
	return ""
}

func boNumStr(f float64) string { return strconv.FormatFloat(f, 'f', -1, 64) }

func boSortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

// boLoadSpec lee el archivo («-» es la entrada estándar). Una clave que no conoce es un error: un nombre mal escrito
// no puede pasar por «no hacía falta».
func boLoadSpec(path string) (boSpec, string, error) {
	var raw []byte
	var err error
	dir := "."
	if path == "-" {
		raw, err = io.ReadAll(os.Stdin)
	} else {
		raw, err = os.ReadFile(path)
		dir = filepath.Dir(path)
	}
	if err != nil {
		return boSpec{}, "", err
	}
	var s boSpec
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&s); err != nil {
		return boSpec{}, "", fmt.Errorf("el archivo no es un comercio válido: %v · bin/bo apply --help", err)
	}
	return s, dir, nil
}

// boCheckSpec es lo que se puede revisar sin tocar la red, antes de escribir nada.
func boCheckSpec(s *boSpec, dir string, skipSecrets bool) error {
	var bad []string
	if s.Merchant.ID == 0 && strings.TrimSpace(s.Merchant.Name) == "" {
		bad = append(bad, "merchant: falta «id» (uno que existe) o «name»")
	}
	if s.Merchant.Logo != "" {
		if !filepath.IsAbs(s.Merchant.Logo) {
			s.Merchant.Logo = filepath.Join(dir, s.Merchant.Logo)
		}
		if _, err := os.Stat(s.Merchant.Logo); err != nil {
			bad = append(bad, "merchant.logo: no existe "+s.Merchant.Logo)
		}
	}
	seen := map[string]bool{}
	for i, b := range s.Branches {
		if strings.TrimSpace(b.Name) == "" {
			bad = append(bad, fmt.Sprintf("branches[%d]: falta «name»", i))
		}
		if seen[bo.Fold(b.Name)] {
			bad = append(bad, fmt.Sprintf("branches[%d]: «%s» está dos veces", i, b.Name))
		}
		seen[bo.Fold(b.Name)] = true
		if err := boCheckLenderList(b.Lenders); err != nil {
			bad = append(bad, fmt.Sprintf("branches[%d].lenders: %v", i, err))
		}
	}
	if s.TestAdvisor != nil {
		if err := boCheckLenderList(s.TestAdvisor.Lenders); err != nil {
			bad = append(bad, fmt.Sprintf("test_advisor.lenders: %v", err))
		}
	}
	storeBad, storeEnvs := boCheckEcommerce(s.Ecommerce)
	bad = append(bad, storeBad...)
	var missing []string
	if !skipSecrets {
		missing = append(missing, storeEnvs...)
	}
	needEnv := func(v string) {
		if name, ok := strings.CutPrefix(v, "@env:"); ok && os.Getenv(name) == "" {
			missing = append(missing, name)
		}
	}
	for i, l := range s.Lenders {
		if boRef(l.Lender) == "" {
			bad = append(bad, fmt.Sprintf("lenders[%d]: falta «lender» (id o nombre)", i))
		}
		for k := range l.Costs {
			if boCostKeys[k] == "" {
				bad = append(bad, fmt.Sprintf("lenders[%d].costs: no conozco «%s» (van: %s)", i, k, strings.Join(boSortedKeys(boCostKeys), ", ")))
			}
		}
		for _, k := range boSortedKeys(l.Credential) {
			needEnv(l.Credential[k])
		}
	}
	if d := s.Datacredito; d != nil {
		if f := boRef(d.Frequency); f != "" && f != "always" && f != "never" {
			if n, err := strconv.Atoi(f); err != nil || n < 1 {
				bad = append(bad, "datacredito.frequency: es \"always\", \"never\" o un número de solicitudes")
			}
		}
		if d.Trigger != "" && d.Trigger != "derived" {
			bad = append(bad, "datacredito.trigger: sólo \"derived\"")
		}
	}
	if x := s.Extras; x != nil {
		if x.Tenant != "" {
			if !strings.HasPrefix(x.Tenant, "@env:") {
				bad = append(bad, "extras.tenant: la llave va como \"@env:VARIABLE\", nunca escrita")
			}
			needEnv(x.Tenant)
		}
		if x.DaysPastDue != 0 && x.DeviceLocking == nil {
			bad = append(bad, "extras.days_past_due: va junto con «device_locking»")
		}
	}
	if len(missing) > 0 && !skipSecrets {
		bad = append(bad, "variables de entorno vacías: "+strings.Join(missing, ", ")+" (exportalas, o --skip-secrets para dejar esos secretos sin tocar)")
	}
	if len(bad) > 0 {
		return fmt.Errorf("el archivo no se puede aplicar:\n    · %s", strings.Join(bad, "\n    · "))
	}
	return nil
}

func boCheckLenderList(v any) error {
	switch x := v.(type) {
	case nil, []any:
		return nil
	case string:
		if x == "all" || x == "none" {
			return nil
		}
	}
	return fmt.Errorf("es \"all\", \"none\" o una lista de entidades")
}

// boApply lleva la cuenta de una corrida.
type boApply struct {
	c           *bo.Client
	dry         bool
	skipSecrets bool
	id          int
	ids         string
	changed     int
	same        int
	warned      int
}

func (p *boApply) section(title string) { fmt.Printf("\n  %s\n", title) }
func (p *boApply) ok(format string, v ...any) {
	p.same++
	fmt.Printf("    · "+format+"\n", v...)
}
func (p *boApply) warn(format string, v ...any) {
	p.warned++
	fmt.Printf("    ⚠ "+format+"\n", v...)
}

// do hace un cambio con el comando de siempre (que imprime su propia línea). Con --dry sólo lo anuncia.
func (p *boApply) do(what, cmd string, pos []string, o map[string]string, set map[string]bool) error {
	p.changed++
	if p.dry {
		fmt.Printf("    + %s\n", what)
		return nil
	}
	if o == nil {
		o = map[string]string{}
	}
	if set == nil {
		set = map[string]bool{}
	}
	fmt.Print("  ")
	return boCommands[cmd].run(p.c, boArgs{pos: pos, o: o, set: set})
}

func boApplyCmd(c *bo.Client, a boArgs) error {
	if a.arg(0) == "" {
		return fmt.Errorf("falta el archivo · uso: %s", boCommands["apply"].usage)
	}
	s, dir, err := boLoadSpec(a.arg(0))
	if err != nil {
		return err
	}
	if m := a.str("merchant"); m != "" {
		id, err := c.MerchantID(m)
		if err != nil {
			return err
		}
		s.Merchant.ID = id
	}
	return boApplySpec(c, s, dir, a.dry, a.set["skip-secrets"])
}

func boApplySpec(c *bo.Client, s boSpec, dir string, dry, skipSecrets bool) error {
	if err := boCheckSpec(&s, dir, skipSecrets); err != nil {
		return err
	}
	p := &boApply{c: c, dry: dry, skipSecrets: skipSecrets}
	for _, l := range s.Lenders {
		if r := boRef(l.Lender); r == "37" || bo.Fold(r) == "creditop x" {
			p.warn("Creditop X (37) firma el pagaré en Deceval y un comercio nuevo no tiene esa credencial: el crédito cae al firmar (F-253). Para un comercio CreditopX, su propia entidad CreditopX")
		}
	}

	// 1 · el comercio
	p.section("1 · comercio")
	m := s.Merchant
	switch {
	case m.ID != 0:
		d, err := c.Must("GET", fmt.Sprintf("%s/%d", boM, m.ID), nil)
		if err != nil {
			return err
		}
		p.id = m.ID
		p.ok("%d «%s» ya existe", p.id, bo.Str(bo.Get(d, "merchant", "name")))
	default:
		id, found, err := c.FindMerchant(m.Name)
		if err != nil {
			return err
		}
		if found {
			p.id = id
			p.ok("%d «%s» ya existe", id, m.Name)
			break
		}
		var lacks []string
		for k, v := range map[string]string{"country": m.Country, "industry": m.Industry, "size": m.Size, "nit": m.NIT} {
			if v == "" {
				lacks = append(lacks, k)
			}
		}
		if len(lacks) > 0 {
			sort.Strings(lacks)
			return fmt.Errorf("«%s» no existe y para crearlo a merchant le falta: %s", m.Name, strings.Join(lacks, ", "))
		}
		for i, b := range s.Branches {
			if b.Whatsapp == "" {
				return fmt.Errorf("branches[%d] «%s»: para crear un punto de venta hace falta «whatsapp»", i, b.Name)
			}
		}
		o := map[string]string{"name": m.Name, "country": m.Country, "industry": m.Industry, "type": m.Size, "nit": m.NIT, "description": m.Description}
		if err := p.do(fmt.Sprintf("crear el comercio «%s» (%s · %s · %s · NIT %s)", m.Name, m.Country, m.Industry, m.Size, m.NIT), "merchant create", nil, o, nil); err != nil {
			return err
		}
		if dry {
			p.planNew(s)
			return p.close()
		}
		// merchant-api lo crea y legacy lo ve enseguida, pero no siempre en el mismo instante.
		for try := 0; try < 5 && !found; try++ {
			if id, found, err = c.FindMerchant(m.Name); err != nil {
				return err
			}
			if !found {
				time.Sleep(time.Second)
			}
		}
		if !found {
			return fmt.Errorf("el comercio «%s» se creó pero todavía no aparece en la búsqueda: volvé a correr el mismo archivo, sigue desde donde quedó", m.Name)
		}
		p.id = id
	}
	p.ids = strconv.Itoa(p.id)

	steps := []func(boSpec) error{p.branches, p.lenders, p.ecommerce, p.advisor, p.activations, p.flags, p.datacredito, p.logo, p.extras}
	for _, step := range steps {
		if err := step(s); err != nil {
			return err
		}
	}
	if err := p.close(); err != nil {
		return err
	}
	if !dry {
		fmt.Println()
		return boCommands["merchant health"].run(c, boArgs{pos: []string{p.ids}, o: map[string]string{}, set: map[string]bool{}})
	}
	return nil
}

func (p *boApply) close() error {
	fmt.Println()
	switch {
	case p.dry && p.changed == 0:
		fmt.Printf("  (--dry) nada que hacer: las %d cosas del archivo ya están\n", p.same)
	case p.dry:
		fmt.Printf("  (--dry) %d cambios por hacer · %d ya están · no se escribió nada\n", p.changed, p.same)
	case p.changed == 0:
		fmt.Printf("  nada que hacer: las %d cosas del archivo ya estaban\n", p.same)
	default:
		fmt.Printf("  %d cambios hechos · %d ya estaban\n", p.changed, p.same)
	}
	if p.warned > 0 {
		fmt.Printf("  %d avisos (⚠) arriba\n", p.warned)
	}
	return nil
}

// planNew anuncia el resto de un comercio que todavía no existe (con --dry no hay nada que leer).
func (p *boApply) planNew(s boSpec) {
	say := func(format string, v ...any) {
		p.changed++
		fmt.Printf("    + "+format+"\n", v...)
	}
	p.section("2 · puntos de venta")
	for _, b := range s.Branches {
		say("crear «%s» (%s)", b.Name, orDash(strings.TrimSpace(b.City+" · "+b.Address)))
	}
	p.section("3 · entidades")
	for _, l := range s.Lenders {
		say("agregar %s", boRef(l.Lender))
		if len(l.Costs) > 0 {
			say("costos de %s: %s", boRef(l.Lender), strings.Join(boSortedKeys(l.Costs), ", "))
		}
		// el comercio todavía no existe: el riel sale del catálogo
		if on := l.SelfManagement; on != nil {
			say("autogestión de %s → %s", boRef(l.Lender), map[bool]string{true: "on", false: "off"}[*on])
		} else if rt := boCatalogRT(p.c, boRef(l.Lender)); rt == 2 || rt == 3 {
			say("autogestión de %s → on (lo pide el riel %d)", boRef(l.Lender), rt)
		}
		if len(l.Credential) > 0 && !p.skipSecrets {
			say("credencial de %s: %s (valores no se muestran)", boRef(l.Lender), strings.Join(boSortedKeys(l.Credential), ", "))
		}
	}
	if len(s.Ecommerce) > 0 {
		p.section("3b · tiendas")
		for _, e := range s.Ecommerce {
			say("crear la tienda «%s» (%s · %s)", e.Name, e.Platform, e.URL)
		}
	}
	p.section("4 · asesor de prueba")
	if s.TestAdvisor == nil || s.TestAdvisor.Create {
		say("crear el asesor de prueba, con su punto de venta")
	}
	p.section("5 · activaciones")
	say("prender las entidades en los puntos de venta del archivo")
	p.section("6 · flags")
	for _, k := range boSortedKeys(s.Flags) {
		say("%s → %s", k, map[bool]string{true: "on", false: "off"}[s.Flags[k]])
	}
	p.section("7 · DataCrédito")
	if d := s.Datacredito; d != nil {
		say("frecuencia %s · disparador %s", orDash(boRef(d.Frequency)), orDash(d.Trigger))
	}
	p.section("8 · logo y extras")
	if s.Merchant.Logo != "" {
		say("subir el logo %s", filepath.Base(s.Merchant.Logo))
	}
	if s.Extras != nil {
		say("extras: bloqueo de equipos y tenant")
	}
}

func boIsFake(name string) bool { return strings.HasSuffix(name, "-fake") }

func (p *boApply) branches(s boSpec) error {
	p.section("2 · puntos de venta")
	if len(s.Branches) == 0 {
		p.ok("el archivo no trae ninguno")
		return nil
	}
	have, err := p.c.Branches(p.id)
	if err != nil {
		return err
	}
	find := func(name string) map[string]any {
		for _, b := range have {
			if bo.Fold(bo.Str(b["name"])) == bo.Fold(name) {
				return b
			}
		}
		return nil
	}
	for i, b := range s.Branches {
		if find(b.Name) == nil && b.Whatsapp == "" {
			return fmt.Errorf("branches[%d] «%s»: no existe y para crearlo hace falta «whatsapp»", i, b.Name)
		}
	}
	for _, b := range s.Branches {
		cur := find(b.Name)
		if cur == nil {
			o := map[string]string{"name": b.Name, "whatsapp": b.Whatsapp, "type": b.Type, "city": b.City, "address": b.Address, "phone": b.Phone}
			if err := p.do(fmt.Sprintf("crear «%s» (%s)", b.Name, orDash(strings.TrimSpace(b.City+" · "+b.Address))), "branch create", []string{p.ids}, o, map[string]bool{"storefront": b.Storefront}); err != nil {
				return err
			}
			continue
		}
		o := map[string]string{}
		if b.Address != "" && strings.TrimSpace(bo.Str(cur["address"])) != strings.TrimSpace(b.Address) {
			o["address"] = b.Address
		}
		// «Bogotá» y «Bogotá D.C.» son la misma: la ciudad sólo se cambia si no se parece.
		if b.City != "" && !strings.Contains(bo.Fold(bo.Str(cur["city"])), bo.Fold(b.City)) {
			o["city"] = b.City
		}
		if len(o) == 0 {
			p.ok("%s «%s» ya está", bo.Str(cur["id"]), b.Name)
			continue
		}
		if err := p.do(fmt.Sprintf("actualizar «%s»: %s", b.Name, strings.Join(boSortedKeys(o), ", ")), "branch update", []string{p.ids, bo.Str(cur["id"])}, o, nil); err != nil {
			return err
		}
	}
	return nil
}

// merchantLenders son las entidades del comercio, por id.
func (p *boApply) merchantLenders() (map[int]map[string]any, error) {
	d, err := p.c.Must("GET", fmt.Sprintf("%s/%d/lenders", boM, p.id), nil)
	if err != nil {
		return nil, err
	}
	out := map[int]map[string]any{}
	for _, l := range bo.List(bo.Get(d, "lenders")) {
		out[bo.Num(l["lenderId"])] = l
	}
	return out, nil
}

func boFindLender(have map[int]map[string]any, ref string) (int, map[string]any) {
	for id, l := range have {
		if strconv.Itoa(id) == ref || bo.Fold(bo.Str(l["lenderName"])) == bo.Fold(ref) {
			return id, l
		}
	}
	return 0, nil
}

func (p *boApply) lenders(s boSpec) error {
	p.section("3 · entidades")
	if len(s.Lenders) == 0 {
		p.ok("el archivo no trae ninguna")
		return nil
	}
	have, err := p.merchantLenders()
	if err != nil {
		return err
	}
	for _, l := range s.Lenders {
		ref := boRef(l.Lender)
		id, cur := boFindLender(have, ref)
		label := ref
		if cur == nil {
			add, err := p.c.LenderOf(p.id, ref, true)
			if err != nil {
				known := ""
				if l.Name != "" {
					known = " (en el archivo, «" + l.Name + "»)"
				}
				return fmt.Errorf("la entidad %s%s no está entre las que este ambiente le puede agregar al comercio: no existe acá, o está apagada (bo lender available %d). Lo anterior quedó hecho; corregí el archivo y volvé a correrlo, sigue desde acá", ref, known, p.id)
			}
			id, label = add.ID, fmt.Sprintf("%d %s", add.ID, add.Name)
			if err := p.do("agregar "+label, "lender add", []string{p.ids, strconv.Itoa(id)}, nil, nil); err != nil {
				return err
			}
			if !p.dry {
				if have, err = p.merchantLenders(); err != nil {
					return err
				}
				_, cur = boFindLender(have, strconv.Itoa(id))
			}
		} else {
			label = fmt.Sprintf("%d %s", id, bo.Str(cur["lenderName"]))
			p.ok("%s ya está en el comercio", label)
		}
		// los costos: sólo los que difieren
		o := map[string]string{}
		for _, k := range boSortedKeys(l.Costs) {
			want := l.Costs[k]
			now, _ := bo.Get(cur, "values", boCostKeys[k]).(float64)
			if cur == nil || now != want {
				o[strings.ReplaceAll(k, "_", "-")] = boNumStr(want)
			}
		}
		if len(o) > 0 {
			var parts []string
			for _, k := range boSortedKeys(o) {
				parts = append(parts, k+"="+o[k])
			}
			if err := p.do(fmt.Sprintf("costos de %s: %s", label, strings.Join(parts, " · ")), "lender costs", []string{p.ids, strconv.Itoa(id)}, o, nil); err != nil {
				return err
			}
		} else if len(l.Costs) > 0 {
			p.ok("costos de %s ya están", label)
		}
		// la autogestión: la del archivo, o la que pide el riel (ver boSpecLender.SelfManagement)
		rt, why := 0, ""
		if cur != nil {
			rt = bo.Num(cur["responseType"])
		} else if add, err := p.c.LenderOf(p.id, ref, true); err == nil {
			rt = add.RT
		}
		want := l.SelfManagement
		if want == nil && (rt == 2 || rt == 3) {
			on := true
			want, why = &on, fmt.Sprintf(" (lo pide el riel %d)", rt)
		}
		if want != nil {
			now := cur != nil && bo.Truthy(bo.Get(cur, "values", "user_self_management"))
			state := map[bool]string{true: "on", false: "off"}[*want]
			if cur == nil || now != *want {
				if err := p.do(fmt.Sprintf("autogestión de %s → %s%s", label, state, why), "lender behavior", []string{p.ids, strconv.Itoa(id)}, map[string]string{"self-management": state}, nil); err != nil {
					return err
				}
			} else {
				p.ok("autogestión de %s ya está %s", label, state)
			}
		}
		// la credencial: un secreto no se puede comparar, así que se manda cada vez
		if len(l.Credential) > 0 {
			fields := boSortedKeys(l.Credential)
			if p.skipSecrets {
				p.warn("credencial de %s sin tocar (--skip-secrets): %s", label, strings.Join(fields, ", "))
				continue
			}
			pos := []string{p.ids, strconv.Itoa(id)}
			for _, k := range fields {
				pos = append(pos, k+"="+l.Credential[k])
			}
			if err := p.do(fmt.Sprintf("credencial de %s: %s (se manda cada vez; los valores no se muestran)", label, strings.Join(fields, ", ")), "credential set", pos, nil, nil); err != nil {
				return err
			}
		}
	}
	return nil
}

func (p *boApply) advisor(s boSpec) error {
	p.section("4 · asesor de prueba")
	if s.TestAdvisor != nil && !s.TestAdvisor.Create {
		p.ok("el archivo dice que no")
		return nil
	}
	read := func() (map[string]any, error) {
		d, err := p.c.Must("GET", fmt.Sprintf("%s/%d/test-advisor", boM, p.id), nil)
		if err != nil {
			return nil, err
		}
		t, _ := bo.Get(d, "testAdvisor").(map[string]any)
		return t, nil
	}
	t, err := read()
	if err != nil {
		return err
	}
	exists := bo.Truthy(t["exists"])
	if exists {
		p.ok("%s ya existe", bo.Str(t["email"]))
	} else {
		if err := p.do("crear el asesor de prueba, con su punto de venta", "test-advisor create", []string{p.ids}, nil, nil); err != nil {
			return err
		}
		if !p.dry {
			if t, err = read(); err != nil {
				return err
			}
			exists = bo.Truthy(t["exists"])
		}
	}
	// Sus puntos de venta nacen sin dirección, y la salud la pide: el físico (p<hash>-fake) y, donde el ambiente lo crea,
	// el ecommerce (e<hash>-fake; en dev sí, en local no). Al ecommerce le va la URL de la primera tienda del archivo.
	addr, from := "", ""
	if s.TestAdvisor != nil {
		addr = s.TestAdvisor.Address
	}
	if addr == "" {
		for _, b := range s.Branches {
			if b.Address != "" {
				addr, from = b.Address, fmt.Sprintf(" (la de «%s»)", b.Name)
				break
			}
		}
	}
	storeAddr, storeFrom := addr, from
	if len(s.Ecommerce) > 0 {
		storeAddr, storeFrom = s.Ecommerce[0].URL, fmt.Sprintf(" (la URL de «%s»)", s.Ecommerce[0].Name)
	}
	if addr == "" && storeAddr == "" {
		return nil
	}
	if !exists {
		p.changed++
		fmt.Printf("    + dirección de su punto de venta: %s%s\n", addr, from)
		return nil
	}
	have, err := p.c.Branches(p.id)
	if err != nil {
		return err
	}
	want := map[string][2]string{bo.Str(t["branchName"]): {addr, from}}
	if n := bo.Str(t["ecommerceBranchName"]); n != "" {
		want[n] = [2]string{storeAddr, storeFrom}
	}
	for _, b := range have {
		w, ok := want[bo.Str(b["name"])]
		if !ok || w[0] == "" {
			continue
		}
		if strings.TrimSpace(bo.Str(b["address"])) != "" {
			p.ok("su punto de venta %s ya tiene dirección", bo.Str(b["name"]))
			continue
		}
		if err := p.do(fmt.Sprintf("dirección de %s: %s%s", bo.Str(b["name"]), w[0], w[1]), "branch update", []string{p.ids, bo.Str(b["id"])}, map[string]string{"address": w[0]}, nil); err != nil {
			return err
		}
	}
	return nil
}

func (p *boApply) activations(s boSpec) error {
	p.section("5 · activaciones")
	d, err := p.c.Must("GET", fmt.Sprintf("%s/%d/activations", boM, p.id), nil)
	if err != nil {
		return err
	}
	act := bo.Get(d, "activations")
	lenderName := map[int]string{}
	for _, l := range bo.List(bo.Get(act, "lenders")) {
		lenderName[bo.Num(l["id"])] = bo.Str(l["name"])
	}
	branchID := map[string]int{} // nombre plegado → id
	branchName := map[int]string{}
	for _, b := range bo.List(bo.Get(act, "branches")) {
		branchID[bo.Fold(bo.Str(b["name"]))] = bo.Num(b["id"])
		branchName[bo.Num(b["id"])] = bo.Str(b["name"])
	}
	cells := map[string]map[string]any{}
	for _, c := range bo.List(bo.Get(act, "cells")) {
		cells[bo.Str(c["key"])] = c
	}
	// «all» son las entidades del archivo; si el archivo no trae ninguna, las del comercio.
	var all []int
	for _, l := range s.Lenders {
		ref := boRef(l.Lender)
		for id, name := range lenderName {
			if strconv.Itoa(id) == ref || bo.Fold(name) == bo.Fold(ref) {
				all = append(all, id)
			}
		}
	}
	if len(s.Lenders) == 0 {
		for id := range lenderName {
			all = append(all, id)
		}
	}
	sort.Ints(all)
	wanted := func(v any) ([]int, error) {
		switch x := v.(type) {
		case string:
			if x == "none" {
				return nil, nil
			}
		case []any:
			var out []int
			for _, r := range x {
				ref, hit := boRef(r), 0
				for id, name := range lenderName {
					if strconv.Itoa(id) == ref || bo.Fold(name) == bo.Fold(ref) {
						hit = id
					}
				}
				if hit == 0 {
					if p.dry {
						continue // puede ser una entidad que este mismo archivo agrega
					}
					return nil, fmt.Errorf("«%s» no es una entidad del comercio", ref)
				}
				out = append(out, hit)
			}
			return out, nil
		}
		return all, nil
	}
	type target struct {
		branch  string
		lenders any
	}
	var targets []target
	for _, b := range s.Branches {
		targets = append(targets, target{b.Name, b.Lenders})
	}
	if s.TestAdvisor == nil || s.TestAdvisor.Create {
		var l any
		if s.TestAdvisor != nil {
			l = s.TestAdvisor.Lenders
		}
		for id, name := range branchName {
			_ = id
			if strings.HasPrefix(name, "p") && boIsFake(name) {
				targets = append(targets, target{name, l})
			}
		}
	}
	turnOn := map[int][]string{} // entidad → los pdv donde falta
	pending := 0
	for _, t := range targets {
		ids, err := wanted(t.lenders)
		if err != nil {
			return fmt.Errorf("%s: %v", t.branch, err)
		}
		b, ok := branchID[bo.Fold(t.branch)]
		if !ok {
			pending++
			continue
		}
		for _, l := range ids {
			c := cells[fmt.Sprintf("%d:%d", l, b)]
			switch {
			case c != nil && bo.Truthy(c["on"]):
				p.same++
			case c != nil && !bo.Truthy(c["canEnable"]):
				p.warn("%d %s no se puede prender en «%s»: %s %s", l, lenderName[l], t.branch, bo.Str(c["reason"]), boJoin(c["missing"]))
			default:
				turnOn[l] = append(turnOn[l], strconv.Itoa(b))
			}
		}
	}
	if pending > 0 || (p.dry && len(lenderName) < len(s.Lenders)) {
		p.changed++
		fmt.Println("    + prender las entidades en lo que este archivo todavía no creó")
	}
	if len(turnOn) == 0 {
		if pending == 0 {
			fmt.Println("    · todo lo que pide el archivo ya está prendido")
		}
		return nil
	}
	var order []int
	for l := range turnOn {
		order = append(order, l)
	}
	sort.Ints(order)
	for _, l := range order {
		var names []string
		for _, b := range turnOn[l] {
			n, _ := strconv.Atoi(b)
			names = append(names, branchName[n])
		}
		pos := append(append([]string{p.ids, strconv.Itoa(l)}, turnOn[l]...), "on")
		if err := p.do(fmt.Sprintf("prender %d %s en: %s", l, lenderName[l], strings.Join(names, ", ")), "activation set", pos, nil, nil); err != nil {
			return err
		}
	}
	// El pdv del asesor de prueba nace sin entidades, y prenderlas no le copia las reglas base: sin sembrarlo, la salud
	// marca «Sin reglas de DataCrédito» (medido el 2026-12-10 con el comercio 555). La siembra no duplica.
	seed := map[string]bool{}
	for _, bs := range turnOn {
		for _, b := range bs {
			n, _ := strconv.Atoi(b)
			if boIsFake(branchName[n]) {
				seed[b] = true
			}
		}
	}
	if len(seed) > 0 {
		branches := boSortedKeys(seed)
		if err := p.do("sembrar las reglas base en el pdv del asesor de prueba", "branch seed", append([]string{p.ids}, branches...), nil, nil); err != nil {
			return err
		}
	}
	return nil
}

func (p *boApply) flags(s boSpec) error {
	p.section("6 · flags")
	if len(s.Flags) == 0 {
		p.ok("el archivo no trae ninguno")
		return nil
	}
	d, err := p.c.Must("GET", fmt.Sprintf("%s/%d", boM, p.id), nil)
	if err != nil {
		return err
	}
	now := map[string]bool{}
	known := map[string]bool{}
	for _, f := range bo.List(bo.Get(d, "merchant", "flowFlags")) {
		known[bo.Str(f["key"])] = true
		now[bo.Str(f["key"])] = bo.Truthy(f["value"])
	}
	for _, k := range boSortedKeys(s.Flags) {
		if !known[k] {
			return fmt.Errorf("flags: no conozco «%s» (las claves: bo merchant flags %d)", k, p.id)
		}
	}
	turned := false
	for _, k := range boSortedKeys(s.Flags) {
		word := map[bool]string{true: "on", false: "off"}[s.Flags[k]]
		if now[k] == s.Flags[k] {
			p.ok("%s ya está %s", k, word)
			continue
		}
		if err := p.do(k+" → "+word, "flag set", []string{p.ids, k, word}, nil, nil); err != nil {
			return err
		}
		turned = turned || s.Flags[k]
	}
	if turned && !p.dry {
		fmt.Println("    ⚠ el backend tarda un momento en ver un flag recién prendido (F-252): no corras el caso en el mismo segundo")
	}
	return nil
}

func (p *boApply) datacredito(s boSpec) error {
	p.section("7 · DataCrédito")
	if s.Datacredito == nil {
		p.ok("el archivo no lo trae")
		return nil
	}
	d, err := p.c.Must("GET", fmt.Sprintf("%s/%d/rules-overview", boM, p.id), nil)
	if err != nil {
		return err
	}
	if v, ok := bo.Get(d, "datacreditoApplies").(bool); ok && !v {
		p.ok("no aplica en el país del comercio")
		return nil
	}
	o := map[string]string{}
	var parts []string
	if want := boRef(s.Datacredito.Frequency); want != "" {
		now := bo.Str(bo.Get(d, "frequency", "mode"))
		if now == "every" {
			now = bo.Str(bo.Get(d, "frequency", "every"))
		}
		if now != want {
			o["frequency"] = want
			parts = append(parts, "frecuencia "+want)
		} else {
			p.ok("frecuencia ya es %s", want)
		}
	}
	if s.Datacredito.Trigger == "derived" {
		branches, err := p.c.Branches(p.id)
		if err != nil {
			return err
		}
		synced := bo.Num(bo.Get(d, "derivedTrigger", "outOfSync")) == 0 && bo.Num(bo.Get(d, "trigger", "branches")) >= len(branches) && len(branches) > 0
		if synced {
			p.ok("el disparador ya es el que se deduce de las reglas duras, en los %d pdv", len(branches))
		} else {
			o["trigger"] = "derived"
			parts = append(parts, "disparador deducido de las reglas duras")
		}
	}
	if len(o) == 0 {
		return nil
	}
	return p.do(strings.Join(parts, " · "), "datacredito set", []string{p.ids}, o, nil)
}

func (p *boApply) logo(s boSpec) error {
	p.section("8 · logo y extras")
	if s.Merchant.Logo == "" {
		return nil
	}
	d, err := p.c.Must("GET", fmt.Sprintf("%s/%d", boM, p.id), nil)
	if err != nil {
		return err
	}
	if bo.Str(bo.Get(d, "merchant", "logoUrl")) != "" {
		p.ok("ya tiene logo (para cambiarlo: bo merchant logo %d <archivo>)", p.id)
		return nil
	}
	return p.do("subir el logo "+filepath.Base(s.Merchant.Logo), "merchant logo", []string{p.ids, s.Merchant.Logo}, nil, nil)
}

func (p *boApply) extras(s boSpec) error {
	x := s.Extras
	if x == nil {
		return nil
	}
	d, err := p.c.Must("GET", fmt.Sprintf("%s/%d/extras", boM, p.id), nil)
	if err != nil {
		return err
	}
	o := map[string]string{}
	var parts []string
	if x.DeviceLocking != nil {
		on, days := false, ""
		for _, card := range bo.List(bo.Get(d, "cards")) {
			if bo.Str(card["key"]) != "device-locking" {
				continue
			}
			on = bo.Truthy(card["enabled"])
			for _, f := range bo.List(card["fields"]) {
				if bo.Fold(bo.Str(f["label"])) == bo.Fold("Días de mora") {
					days = bo.Str(f["value"])
				}
			}
		}
		sameDays := x.DaysPastDue == 0 || strings.HasPrefix(days, strconv.Itoa(x.DaysPastDue))
		if on == *x.DeviceLocking && sameDays {
			p.ok("bloqueo de equipos ya está %s", map[bool]string{true: "on", false: "off"}[on])
		} else {
			o["device-locking"] = map[bool]string{true: "on", false: "off"}[*x.DeviceLocking]
			parts = append(parts, "bloqueo de equipos "+o["device-locking"])
			if x.DaysPastDue != 0 {
				o["days-past-due"] = strconv.Itoa(x.DaysPastDue)
			}
		}
	}
	if x.Tenant != "" {
		if p.skipSecrets {
			p.warn("llave del tenant sin tocar (--skip-secrets)")
		} else {
			o["tenant"] = x.Tenant
			parts = append(parts, "llave del tenant (se manda cada vez; no se muestra)")
		}
	}
	if len(o) == 0 {
		return nil
	}
	return p.do("extras: "+strings.Join(parts, " · "), "extras set", []string{p.ids}, o, nil)
}

// boExportCmd saca el archivo de un comercio que ya existe: lo mismo que entiende `apply`. Sirve para copiar un comercio
// de un ambiente a otro (`bo export 372 --env dev | bo apply - --env local`) y para guardar uno como ejemplo. No lleva
// secretos: una credencial sale como «@env:VARIABLE» por cada campo, y el logo no sale (va por archivo).
func boExportCmd(c *bo.Client, a boArgs) error {
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	get := func(path string) (any, error) { return c.Must("GET", fmt.Sprintf("%s/%d%s", boM, id, path), nil) }
	note := func(format string, v ...any) { fmt.Fprintf(os.Stderr, "  · "+format+"\n", v...) }

	md, err := get("")
	if err != nil {
		return err
	}
	m := bo.Get(md, "merchant")
	s := boSpec{Merchant: boSpecMerchant{
		Name:        bo.Str(bo.Get(m, "name")),
		Country:     bo.Str(bo.Get(m, "classification", "country", "name")),
		Industry:    bo.Str(bo.Get(m, "classification", "industry", "name")),
		Size:        bo.Str(bo.Get(m, "classification", "type", "name")),
		NIT:         bo.Str(bo.Get(m, "taxId")),
		Description: bo.Str(bo.Get(m, "description")),
	}}
	if bo.Str(bo.Get(m, "logoUrl")) != "" {
		note("el logo no se exporta: bajalo y ponelo en merchant.logo (%s)", bo.Str(bo.Get(m, "logoUrl")))
	}
	s.Flags = map[string]bool{}
	for _, f := range bo.List(bo.Get(m, "flowFlags")) {
		if bo.Truthy(f["value"]) {
			s.Flags[bo.Str(f["key"])] = true
		}
	}

	// entidades, con sus costos distintos de cero y los campos de su credencial
	ld, err := get("/lenders")
	if err != nil {
		return err
	}
	var lenderIDs []int
	for _, l := range bo.List(bo.Get(ld, "lenders")) {
		lid := bo.Num(l["lenderId"])
		lenderIDs = append(lenderIDs, lid)
		sl := boSpecLender{Lender: lid, Name: bo.Str(l["lenderName"])}
		if v := bo.Get(l, "values", "user_self_management"); v != nil {
			on := bo.Truthy(v)
			sl.SelfManagement = &on
		}
		for _, k := range boSortedKeys(boCostKeys) {
			if v, ok := bo.Get(l, "values", boCostKeys[k]).(float64); ok && v != 0 {
				if sl.Costs == nil {
					sl.Costs = map[string]float64{}
				}
				sl.Costs[k] = v
			}
		}
		if state := bo.Str(bo.Get(l, "credential", "state")); state != "" && state != "no_requiere" {
			cd, err := get(fmt.Sprintf("/lenders/%d/credential", lid))
			if err != nil {
				return err
			}
			for _, f := range bo.List(bo.Get(cd, "credential", "fields")) {
				if sl.Credential == nil {
					sl.Credential = map[string]string{}
				}
				key := bo.Str(f["key"])
				sl.Credential[key] = "@env:" + strings.ToUpper(fmt.Sprintf("BO_%d_%s", lid, strings.NewReplacer("-", "_", ".", "_", " ", "_").Replace(key)))
			}
			if len(sl.Credential) > 0 {
				note("la credencial de %d %s sale sin valores: exportá sus variables, o aplicá con --skip-secrets", lid, sl.Name)
			}
		}
		s.Lenders = append(s.Lenders, sl)
	}
	sort.Ints(lenderIDs)

	// puntos de venta, con las entidades prendidas en cada uno
	ad, err := get("/activations")
	if err != nil {
		return err
	}
	on := map[int][]int{}
	for _, cell := range bo.List(bo.Get(ad, "activations", "cells")) {
		if bo.Truthy(cell["on"]) {
			on[bo.Num(cell["branchId"])] = append(on[bo.Num(cell["branchId"])], bo.Num(cell["lenderId"]))
		}
	}
	lendersOf := func(branch int) any {
		ids := on[branch]
		sort.Ints(ids)
		switch {
		case len(ids) == 0:
			return "none"
		case len(ids) == len(lenderIDs):
			return nil // «all», que es el valor por defecto
		}
		out := make([]any, len(ids))
		for i, v := range ids {
			out[i] = v
		}
		return out
	}
	branches, err := c.Branches(id)
	if err != nil {
		return err
	}
	td, err := get("/test-advisor")
	if err != nil {
		return err
	}
	advisor := &boSpecAdvisor{Create: bo.Truthy(bo.Get(td, "testAdvisor", "exists"))}
	// Las tiendas salen aparte: su pdv lo crea la tienda, no se crea como un pdv más. Las del asesor de prueba no.
	ed, err := get("/ecommerce")
	if err != nil {
		return err
	}
	storeBranch := map[int]bool{}
	platformName := map[int]string{}
	for k, v := range boPlatforms {
		platformName[v] = k
	}
	for _, r := range bo.List(bo.Get(ed, "ecommerce", "rows")) {
		storeBranch[bo.Num(r["branchId"])] = true
		name := strings.TrimPrefix(bo.Str(r["branchName"]), "Ecommerce-")
		if boIsFake(name) {
			continue
		}
		e := boSpecEcommerce{Name: name, URL: bo.Str(r["url"]), Platform: platformName[bo.Num(r["typeId"])]}
		if bo.Truthy(r["hasCustomerKey"]) {
			e.CustomerKey, e.CustomerSecret = "@env:WOO_CUSTOMER_KEY", "@env:WOO_CUSTOMER_SECRET"
			note("la tienda «" + name + "» sale con sus llaves sin valor: exportá WOO_CUSTOMER_KEY y WOO_CUSTOMER_SECRET, o aplicá con --skip-secrets")
		}
		s.Ecommerce = append(s.Ecommerce, e)
	}
	for _, b := range branches {
		name := bo.Str(b["name"])
		if storeBranch[bo.Num(b["id"])] {
			continue
		}
		if boIsFake(name) {
			if name == bo.Str(bo.Get(td, "testAdvisor", "branchName")) {
				advisor.Address = bo.Str(b["address"])
				advisor.Lenders = lendersOf(bo.Num(b["id"]))
			}
			continue
		}
		s.Branches = append(s.Branches, boSpecBranch{
			Name: name, Type: bo.Str(b["pointOfSaleType"]), City: bo.Str(b["city"]), Address: bo.Str(b["address"]),
			Whatsapp: bo.Str(b["whatsappNumber"]), Phone: bo.Str(b["publicPhone"]), Lenders: lendersOf(bo.Num(b["id"])),
		})
	}
	s.TestAdvisor = advisor

	// DataCrédito
	rd, err := get("/rules-overview")
	if err != nil {
		return err
	}
	if v, ok := bo.Get(rd, "datacreditoApplies").(bool); !ok || v {
		dc := &boSpecDatacredito{}
		switch mode := bo.Str(bo.Get(rd, "frequency", "mode")); mode {
		case "every":
			dc.Frequency = bo.Num(bo.Get(rd, "frequency", "every"))
		case "always", "never":
			dc.Frequency = mode
		}
		if bo.Num(bo.Get(rd, "derivedTrigger", "outOfSync")) == 0 && bo.Num(bo.Get(rd, "trigger", "branches")) > 0 {
			dc.Trigger = "derived"
		}
		if dc.Frequency != nil || dc.Trigger != "" {
			s.Datacredito = dc
		}
	}

	// extras
	xd, err := get("/extras")
	if err != nil {
		return err
	}
	x := &boSpecExtras{}
	for _, card := range bo.List(bo.Get(xd, "cards")) {
		if bo.Str(card["key"]) == "device-locking" && bo.Truthy(card["enabled"]) {
			yes := true
			x.DeviceLocking = &yes
			for _, f := range bo.List(card["fields"]) {
				if bo.Fold(bo.Str(f["label"])) == bo.Fold("Días de mora") {
					x.DaysPastDue = bo.Num(f["value"])
				}
			}
		}
	}
	if bo.Str(bo.Get(m, "trustonicTenantKey")) != "" {
		x.Tenant = "@env:TRUSTONIC_TENANT_KEY"
		note("la llave del tenant sale sin valor: exportá TRUSTONIC_TENANT_KEY, o aplicá con --skip-secrets")
	}
	if x.DeviceLocking != nil || x.Tenant != "" {
		s.Extras = x
	}

	raw, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return err
	}
	fmt.Println(string(raw))
	return nil
}

func init() {
	boCommands["apply"] = boCmd{group: "Alta por archivo", writes: true,
		usage:   "bo apply <archivo.json|-> [--merchant <comercio>] [--skip-secrets] [--dry]",
		summary: "lleva un comercio a lo que describe el archivo, en el orden de la salud: lo crea si no existe y sólo hace lo que falta (nunca apaga ni saca). --dry dice qué haría. El formato: bo/CLAUDE.md §«El alta por archivo», o el de bo export",
		run:     boApplyCmd}
	boCommands["export"] = boCmd{group: "Alta por archivo",
		usage:   "bo export <comercio>",
		summary: "el archivo de un comercio que ya existe, sin secretos: para copiarlo a otro ambiente (bo export 372 --env dev | bo apply - --env local) o guardarlo de ejemplo",
		run:     boExportCmd}
}
