package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	bo "creditop/my-tools/connectors/backoffice"
)

// `bo lender create <archivo.json>`: una entidad nueva del catálogo de Creditop, de cualquier riel, y su configuración,
// como la pantalla Entidades → Nueva y después su ficha. Si la entidad ya existe (por su nombre), no la crea otra vez:
// aplica la configuración que difiera. Cierra con `lender info`: lo que le falta para operar.

type boLenderSpec struct {
	Name               string          `json:"name"`
	RT                 int             `json:"rt"` // response_type: 0 UTM · 1 API · 2 CreditopX · 3 cupo rotativo · 4 originación sin manejo de crédito
	Country            string          `json:"country"`
	URL                string          `json:"url"`
	Logo               string          `json:"logo"` // ruta, relativa al JSON
	Description        string          `json:"description,omitempty"`
	DocumentTypes      []string        `json:"document_types,omitempty"`
	Fees               string          `json:"fees"` // las cuotas, «3,6,12»
	Rate               float64         `json:"rate"` // tasa mensual
	RateText           string          `json:"rate_text,omitempty"`
	MinAmount          int             `json:"min_amount"`
	MaxAmount          int             `json:"max_amount"`
	LatePaymentRate    *float64        `json:"late_payment_rate,omitempty"`   // rieles 2 y 3
	WaivedInstallments *int            `json:"waived_installments,omitempty"` // riel 2
	Config             *boLenderConfig `json:"config,omitempty"`
	// RulesFrom copia la política dura y los perfiles de otra entidad CreditopX (id o nombre), como punto de partida.
	// Sólo si la nueva todavía no tiene reglas: nunca pisa una política ya cargada.
	RulesFrom any            `json:"rules_from,omitempty"`
	Extra     map[string]any `json:"-"`
}

type boLenderConfig struct {
	OriginatorTaxID string `json:"originator_tax_id,omitempty"`
	// IdentityValidation son los proveedores en orden (el primero es el principal): aws, questions, ado, crosscore, evidente, none.
	IdentityValidation []string `json:"identity_validation,omitempty"`
	Cutoff             string   `json:"cutoff,omitempty"` // monthly | biweekly | weekly
	CreditLine         *struct {
		Min          int      `json:"min"`
		Max          int      `json:"max"`
		CapacityRate *float64 `json:"capacity_rate,omitempty"`
	} `json:"credit_line,omitempty"`
	Requirements *struct {
		Abaco                    *bool `json:"abaco,omitempty"`
		ManualApproval           *bool `json:"manual_approval,omitempty"`
		MonthlyDisbursementLimit *int  `json:"monthly_disbursement_limit,omitempty"`
		MaxCreditsPerClientMonth *int  `json:"max_credits_per_client_month,omitempty"`
	} `json:"requirements,omitempty"`
	PaymentMethod *struct {
		Mode         string `json:"mode"` // creditop | external
		Name         string `json:"name,omitempty"`
		URL          string `json:"url,omitempty"`
		Instructions string `json:"instructions,omitempty"`
	} `json:"payment_method,omitempty"`
}

var boCutoffIDs = map[string]int{"monthly": 1, "biweekly": 2, "weekly": 3}

func boLogoBody(path string) (map[string]any, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	ct := http.DetectContentType(raw)
	if strings.HasSuffix(strings.ToLower(path), ".svg") {
		ct = "image/svg+xml"
	}
	switch ct {
	case "image/png", "image/jpeg", "image/webp", "image/svg+xml":
	default:
		return nil, fmt.Errorf("el logo tiene que ser png, jpg, webp o svg (%s es %s)", path, ct)
	}
	return map[string]any{"contentType": ct, "data": base64.StdEncoding.EncodeToString(raw)}, nil
}

func boLenderCreate(c *bo.Client, a boArgs) error {
	usage := boCommands["lender create"].usage
	path := a.arg(0)
	if path == "" {
		return fmt.Errorf("falta el archivo · uso: %s", usage)
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var s boLenderSpec
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&s); err != nil {
		return fmt.Errorf("el archivo no es una entidad válida: %v · bin/bo lender create --help", err)
	}
	if strings.TrimSpace(s.Name) == "" {
		return fmt.Errorf("falta «name»")
	}
	if s.Config != nil && s.Config.Cutoff != "" && boCutoffIDs[strings.ToLower(s.Config.Cutoff)] == 0 {
		return fmt.Errorf("config.cutoff es monthly, biweekly o weekly")
	}

	// ¿ya existe? Por el nombre EXACTO: un parecido no cuenta (crearía la configuración sobre otra entidad).
	lid := 0
	cat, err := c.Must("GET", "/api/backoffice/lenders/catalog?perPage=500", nil)
	if err != nil {
		return err
	}
	for _, l := range bo.List(bo.Get(cat, "lenders")) {
		if bo.Fold(bo.Str(l["name"])) == bo.Fold(s.Name) {
			lid = bo.Num(l["lenderId"])
		}
	}
	changed := 0
	if lid != 0 {
		fmt.Printf("  · %d «%s» ya existe: sólo se aplica lo que difiera\n", lid, s.Name)
		if err := boLenderUpdate(c, a, lid, s, path, &changed); err != nil {
			return err
		}
	} else {
		var lacks []string
		for k, v := range map[string]bool{"rt": false, "country": s.Country == "", "url": s.URL == "", "logo": s.Logo == "", "fees": s.Fees == "",
			"rate": s.Rate == 0, "min_amount": false, "max_amount": s.MaxAmount == 0} {
			if v {
				lacks = append(lacks, k)
			}
		}
		if (s.RT == 2 || s.RT == 3) && s.LatePaymentRate == nil {
			lacks = append(lacks, "late_payment_rate (riel 2 y 3)")
		}
		if s.RT == 2 && s.WaivedInstallments == nil {
			lacks = append(lacks, "waived_installments (riel 2)")
		}
		if len(lacks) > 0 {
			return fmt.Errorf("para crear «%s» falta: %s", s.Name, strings.Join(lacks, ", "))
		}
		opts, err := c.Must("GET", "/api/backoffice/lenders/catalog/options", nil)
		if err != nil {
			return err
		}
		country := 0
		var countries []string
		for _, co := range bo.List(bo.Get(opts, "countries")) {
			countries = append(countries, bo.Str(co["name"]))
			if bo.Fold(bo.Str(co["name"])) == bo.Fold(s.Country) {
				country = bo.Num(co["id"])
			}
		}
		if country == 0 {
			return fmt.Errorf("«%s» no es un país donde opera Creditop (%s)", s.Country, strings.Join(countries, ", "))
		}
		rtOK := false
		for _, r := range bo.List(bo.Get(opts, "responseTypes")) {
			rtOK = rtOK || bo.Num(r["id"]) == s.RT
		}
		if !rtOK {
			return fmt.Errorf("el riel %d no está entre los activos", s.RT)
		}
		logoPath := s.Logo
		if !filepath.IsAbs(logoPath) {
			logoPath = filepath.Join(filepath.Dir(path), logoPath)
		}
		logo, err := boLogoBody(logoPath)
		if err != nil {
			return err
		}
		body := map[string]any{"name": s.Name, "description": s.Description, "url": s.URL, "logo": logo, "responseType": s.RT,
			"countryId": country, "rateText": s.RateText, "fees": s.Fees, "rate": s.Rate, "minAmount": s.MinAmount, "maxAmount": s.MaxAmount}
		if len(s.DocumentTypes) > 0 {
			body["documentTypes"] = s.DocumentTypes
		}
		if s.LatePaymentRate != nil {
			body["latePaymentRate"] = *s.LatePaymentRate
		}
		if s.WaivedInstallments != nil {
			body["waivedInstallments"] = *s.WaivedInstallments
		}
		changed++
		if a.dry {
			fmt.Printf("  + crear «%s» · riel %d · %s · %s a %s en %s cuotas · tasa %s\n", s.Name, s.RT, s.Country, strconv.Itoa(s.MinAmount), strconv.Itoa(s.MaxAmount), s.Fees, boNumStr(s.Rate))
		} else {
			d, err := c.Must("POST", "/api/backoffice/lenders/catalog", body)
			if err != nil {
				return err
			}
			lid = bo.Num(bo.Get(d, "lenderId"))
			fmt.Printf("  ✓ entidad %d «%s» creada (riel %d, %s)\n", lid, s.Name, s.RT, s.Country)
		}
	}

	// la configuración
	if s.Config != nil {
		var cfg any
		if lid != 0 {
			d, err := c.Must("GET", fmt.Sprintf("/api/backoffice/lenders/%d/config", lid), nil)
			if err != nil {
				return err
			}
			cfg = bo.Get(d, "config")
		}
		put := func(what, sub string, body map[string]any) error {
			changed++
			if a.dry || lid == 0 {
				fmt.Printf("  + %s\n", what)
				return nil
			}
			if _, err := c.Must("PUT", fmt.Sprintf("/api/backoffice/lenders/%d/config/%s", lid, sub), body); err != nil {
				return fmt.Errorf("%s: %w", what, err)
			}
			fmt.Printf("  ✓ %s\n", what)
			return nil
		}
		same := func(what string) { fmt.Printf("  · %s ya está\n", what) }
		x := s.Config
		if x.OriginatorTaxID != "" {
			if bo.Str(bo.Get(cfg, "lender", "originatorTaxId")) == x.OriginatorTaxID {
				same("NIT del originador")
			} else if err := put("NIT del originador "+x.OriginatorTaxID, "identity", map[string]any{"originatorTaxId": x.OriginatorTaxID}); err != nil {
				return err
			}
		}
		if x.Cutoff != "" {
			want := boCutoffIDs[strings.ToLower(x.Cutoff)]
			switch {
			case bo.Num(bo.Get(cfg, "cutoff", "typeId")) == want:
				same("corte " + x.Cutoff)
			case bo.Truthy(bo.Get(cfg, "cutoff", "locked")):
				fmt.Printf("  ⚠ el corte no se puede cambiar: %s\n", bo.Str(bo.Get(cfg, "cutoff", "lockReason")))
			default:
				if err := put("corte "+x.Cutoff, "cutoff", map[string]any{"cutoffTypeId": want}); err != nil {
					return err
				}
			}
		}
		if cl := x.CreditLine; cl != nil {
			now := bo.Get(cfg, "creditLine")
			if bo.Num(bo.Get(now, "minAmount")) == cl.Min && bo.Num(bo.Get(now, "maxAmount")) == cl.Max && cl.CapacityRate == nil {
				same("montos")
			} else {
				body := map[string]any{"minAmount": cl.Min, "maxAmount": cl.Max}
				if cl.CapacityRate != nil {
					body["capacityRate"] = *cl.CapacityRate
				}
				if err := put(fmt.Sprintf("montos %d a %d", cl.Min, cl.Max), "credit-line", body); err != nil {
					return err
				}
			}
		}
		if r := x.Requirements; r != nil {
			body := map[string]any{}
			if r.Abaco != nil {
				body["abacoEnabled"] = *r.Abaco
			}
			if r.ManualApproval != nil {
				body["manualApproval"] = *r.ManualApproval
			}
			if r.MonthlyDisbursementLimit != nil {
				body["monthlyDisbursementLimit"] = *r.MonthlyDisbursementLimit
			}
			if r.MaxCreditsPerClientMonth != nil {
				body["maxCreditsPerClientMonth"] = *r.MaxCreditsPerClientMonth
			}
			if len(body) > 0 {
				// La pantalla no devuelve el estado de los requisitos en la ficha: se mandan (es un parche, no pisa lo demás).
				if err := put("requisitos: "+strings.Join(boSortedKeys(body), ", ")+" (la ficha no los devuelve: se mandan cada vez)", "requirements", body); err != nil {
					return err
				}
			}
		}
		if pm := x.PaymentMethod; pm != nil {
			if bo.Str(bo.Get(cfg, "paymentMethod", "mode")) == pm.Mode && pm.Mode == "creditop" {
				same("cobro por Creditop")
			} else {
				body := map[string]any{"mode": pm.Mode, "name": pm.Name, "url": pm.URL, "instructions": pm.Instructions}
				if err := put("cobro: "+pm.Mode, "payment-method", body); err != nil {
					return err
				}
			}
		}
	}
	if s.Config != nil && len(s.Config.IdentityValidation) > 0 {
		if err := boLenderIdentityValidation(c, a, lid, s.Config.IdentityValidation, &changed); err != nil {
			return err
		}
	}
	if s.RulesFrom != nil {
		if err := boLenderRulesFrom(c, a, lid, boRef(s.RulesFrom), &changed); err != nil {
			return err
		}
	}
	if a.dry {
		fmt.Printf("\n  (--dry) %d cambios por hacer · no se escribió nada\n", changed)
		return nil
	}
	if changed == 0 {
		fmt.Println("\n  nada que hacer")
	}
	fmt.Println()
	return boLenderInfo(c, boArgs{pos: []string{strconv.Itoa(lid)}, o: map[string]string{}, set: map[string]bool{}})
}

// boLenderUpdate cambia los datos de catálogo de una entidad que ya existe si el archivo dice otra cosa.
func boLenderUpdate(c *bo.Client, a boArgs, lid int, s boLenderSpec, path string, changed *int) error {
	cur, err := c.Must("GET", fmt.Sprintf("/api/backoffice/lenders/catalog/%d", lid), nil)
	if err != nil {
		return err
	}
	var diff []string
	cmp := func(name string, want, now any, set bool) {
		if set && fmt.Sprint(want) != fmt.Sprint(now) {
			diff = append(diff, name)
		}
	}
	num := func(v any) float64 { f, _ := v.(float64); return f }
	cmp("fees", s.Fees, bo.Str(bo.Get(cur, "fees")), s.Fees != "")
	cmp("rate", s.Rate, num(bo.Get(cur, "rate")), s.Rate != 0)
	cmp("min_amount", s.MinAmount, bo.Num(bo.Get(cur, "minAmount")), s.MinAmount != 0)
	cmp("max_amount", s.MaxAmount, bo.Num(bo.Get(cur, "maxAmount")), s.MaxAmount != 0)
	cmp("url", s.URL, bo.Str(bo.Get(cur, "url")), s.URL != "")
	cmp("description", s.Description, bo.Str(bo.Get(cur, "description")), s.Description != "")
	cmp("rate_text", s.RateText, bo.Str(bo.Get(cur, "rateText")), s.RateText != "")
	if s.LatePaymentRate != nil {
		cmp("late_payment_rate", *s.LatePaymentRate, num(bo.Get(cur, "latePaymentRate")), true)
	}
	if s.WaivedInstallments != nil {
		cmp("waived_installments", *s.WaivedInstallments, bo.Num(bo.Get(cur, "waivedInstallments")), true)
	}
	if len(diff) == 0 {
		fmt.Println("  · los datos de la entidad ya están")
		return nil
	}
	pick := func(want, now any, use bool) any {
		if use {
			return want
		}
		return now
	}
	body := map[string]any{
		"name": bo.Str(bo.Get(cur, "name")), "responseType": bo.Num(bo.Get(cur, "responseType", "id")), "countryId": bo.Num(bo.Get(cur, "country", "id")),
		"url":                pick(s.URL, bo.Get(cur, "url"), s.URL != ""),
		"description":        pick(s.Description, bo.Get(cur, "description"), s.Description != ""),
		"rateText":           pick(s.RateText, bo.Get(cur, "rateText"), s.RateText != ""),
		"fees":               pick(s.Fees, bo.Get(cur, "fees"), s.Fees != ""),
		"rate":               pick(s.Rate, bo.Get(cur, "rate"), s.Rate != 0),
		"minAmount":          pick(s.MinAmount, bo.Get(cur, "minAmount"), s.MinAmount != 0),
		"maxAmount":          pick(s.MaxAmount, bo.Get(cur, "maxAmount"), s.MaxAmount != 0),
		"latePaymentRate":    bo.Get(cur, "latePaymentRate"),
		"waivedInstallments": bo.Get(cur, "waivedInstallments"),
		"documentTypes":      bo.Get(cur, "documentTypes"),
	}
	if s.LatePaymentRate != nil {
		body["latePaymentRate"] = *s.LatePaymentRate
	}
	if s.WaivedInstallments != nil {
		body["waivedInstallments"] = *s.WaivedInstallments
	}
	*changed++
	if a.dry {
		fmt.Printf("  + datos de la entidad: %s\n", strings.Join(diff, ", "))
		return nil
	}
	if _, err := c.Must("PUT", fmt.Sprintf("/api/backoffice/lenders/catalog/%d", lid), body); err != nil {
		return fmt.Errorf("datos de la entidad: %w", err)
	}
	fmt.Printf("  ✓ datos de la entidad: %s\n", strings.Join(diff, ", "))
	return nil
}

// boLenderIdentityValidation pone los proveedores de validación de identidad, en orden (el primero es el principal).
func boLenderIdentityValidation(c *bo.Client, a boArgs, lid int, want []string, changed *int) error {
	var cfg any
	if lid != 0 {
		d, err := c.Must("GET", fmt.Sprintf("/api/backoffice/lenders/%d/config", lid), nil)
		if err != nil {
			return err
		}
		cfg = bo.Get(d, "config", "identityValidation")
	}
	ids := map[string]int{"none": 1, "aws": 2, "questions": 3, "ado": 4, "crosscore": 5, "evidente": 6}
	for _, x := range bo.List(bo.Get(cfg, "catalog")) {
		ids[bo.Str(x["slug"])] = bo.Num(x["id"])
	}
	var providers []any
	var now []string
	for _, p := range bo.List(bo.Get(cfg, "providers")) {
		if bo.Truthy(p["active"]) {
			now = append(now, strings.ToLower(bo.Str(p["slug"])))
		}
	}
	for _, w := range want {
		id := ids[strings.ToLower(w)]
		if id == 0 {
			return fmt.Errorf("config.identity_validation: no conozco «%s» (aws, questions, ado, crosscore, evidente, none)", w)
		}
		providers = append(providers, map[string]any{"typeId": id, "active": true})
	}
	if strings.Join(now, ",") == strings.ToLower(strings.Join(want, ",")) {
		fmt.Println("  · validación de identidad ya está")
		return nil
	}
	*changed++
	if a.dry || lid == 0 {
		fmt.Printf("  + validación de identidad: %s\n", strings.Join(want, " → "))
		return nil
	}
	if _, err := c.Must("PUT", fmt.Sprintf("/api/backoffice/lenders/%d/config/identity-validation", lid), map[string]any{"providers": providers}); err != nil {
		return fmt.Errorf("validación de identidad: %w", err)
	}
	fmt.Printf("  ✓ validación de identidad: %s\n", strings.Join(want, " → "))
	return nil
}

// boLenderRulesFrom copia la política dura y los perfiles de otra entidad, si la nueva todavía no tiene. Los guarda por
// la misma API que el editor de reglas: si algo no cabe (un plazo que la entidad nueva no ofrece), la API lo dice.
func boLenderRulesFrom(c *bo.Client, a boArgs, lid int, from string, changed *int) error {
	src, srcName, err := boCatalogLender(c, from)
	if err != nil {
		return fmt.Errorf("rules_from: %w", err)
	}
	if lid != 0 {
		cur, err := c.Must("GET", fmt.Sprintf("/api/backoffice/lenders/%d/rules", lid), nil)
		if err != nil {
			return err
		}
		if len(bo.List(bo.Get(cur, "rules", "profiles"))) > 0 {
			fmt.Println("  · ya tiene política y perfiles: no se copian (para cambiarlos, el editor de reglas)")
			return nil
		}
	}
	*changed++
	if a.dry || lid == 0 {
		fmt.Printf("  + copiar la política dura y los perfiles de %d %s\n", src, srcName)
		return nil
	}
	d, err := c.Must("GET", fmt.Sprintf("/api/backoffice/lenders/%d/rules", src), nil)
	if err != nil {
		return err
	}
	cur, err := c.Must("GET", fmt.Sprintf("/api/backoffice/lenders/%d/rules", lid), nil)
	if err != nil {
		return err
	}
	// Los perfiles copiados son nuevos para esta entidad: sin el id de la otra.
	profiles := bo.List(bo.Get(d, "rules", "profiles"))
	hasPremiumPlus := false
	for _, p := range profiles {
		p["id"] = nil
		hasPremiumPlus = hasPremiumPlus || bo.Str(p["templateKey"]) == "premium_plus"
	}
	// Una entidad de consumo no guarda reglas sin un perfil Premium Plus, y la pantalla lo arma con su propia lógica (lo
	// más estricto entre la plantilla y el primer perfil): no se imita acá.
	if !hasPremiumPlus && bo.Get(cur, "rules", "profileTemplates", "premiumPlus") != nil {
		return fmt.Errorf("%d %s no tiene perfil Premium Plus, y sin él la entidad no guarda reglas: copiá de una que lo tenga, o agregalo en la pantalla (Reglas → Perfiles → «Agregar Premium Plus»)", src, srcName)
	}
	body := map[string]any{"policy": bo.Get(d, "rules", "policy"), "profiles": profiles, "baseVersion": bo.Num(bo.Get(cur, "rules", "version"))}
	if _, err := c.Must("PUT", fmt.Sprintf("/api/backoffice/lenders/%d/rules", lid), body); err != nil {
		return fmt.Errorf("copiar las reglas de %d %s: %w", src, srcName, err)
	}
	fmt.Printf("  ✓ política dura y %d perfiles copiados de %d %s\n", len(bo.List(bo.Get(d, "rules", "profiles"))), src, srcName)
	return nil
}

func init() {
	boCommands["lender create"] = boCmd{group: "Entidades", writes: true,
		usage:   "bo lender create <archivo.json> [--dry]",
		summary: "una entidad nueva del catálogo, de cualquier riel, con su configuración (corte, montos, requisitos, cobro); si ya existe, aplica lo que difiera. El formato: bo/examples/lender.json",
		run:     boLenderCreate}
}
