package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"strings"
	"time"

	"creditop/my-tools/connectors/twilio"
)

// Twilio por su conector, y sólo lectura: lo que hacía `twilio/probe.py`. Crear un template o mandar un
// mensaje no está acá a propósito (cuesta plata y le llega a una persona); la receta a mano vive en
// connectors/twilio/README.md.

func twilioClient(auth string) (*twilio.Client, int) { return twilioClientFor(auth, "") }

// twilioClientFor: con --account (una cuenta con nombre de TWILIO_ACCOUNTS), su credencial; si no, la de --auth sobre
// la cuenta por defecto (la subcuenta «Support»).
func twilioClientFor(auth, account string) (*twilio.Client, int) {
	cfg, err := twilio.LoadConfig()
	if err != nil {
		return nil, fail(2, "%v", err)
	}
	if account != "" && account != twilio.DefaultAccount {
		if auth != "" && auth != "account" {
			return nil, fail(2, "--auth es sólo para la cuenta por defecto; con --account se usa la credencial de esa cuenta")
		}
		cl, _, err := cfg.For(account)
		if err != nil {
			return nil, fail(2, "%v", err)
		}
		return cl, 0
	}
	var cl *twilio.Client
	switch auth {
	case "", "account":
		cl, err = cfg.Account()
	case "key":
		cl, err = cfg.Key()
	case "oauth":
		cl, _, err = cfg.OAuth(context.Background())
	default:
		return nil, fail(2, "--auth es account, key u oauth (no %q)", auth)
	}
	if err != nil {
		return nil, fail(2, "%v", err)
	}
	return cl, 0
}

func probeRows(rows []twilio.Probe) {
	for _, r := range rows {
		fmt.Printf("  %-4d %-40s %s\n", r.Status, r.Label, r.Result)
	}
}

func runTwilioTemplates(args []string) int {
	fs := flag.NewFlagSet("twilio templates", flag.ContinueOnError)
	auth := fs.String("auth", "account", "account o key")
	account := fs.String("account", "", "la cuenta con nombre (pg twilio accounts); sin esto, la por defecto")
	if fs.Parse(args) != nil {
		return 2
	}
	cl, code := twilioClientFor(*auth, *account)
	if cl == nil {
		return code
	}
	items, err := cl.Templates(context.Background())
	if err != nil {
		return fail(1, "%v", err)
	}
	fmt.Printf("%d templates en la cuenta (⚠ son POR CUENTA: los de otra no se ven)\n", len(items))
	fmt.Println("  unsubmitted = creado, sin mandar a Meta · received/pending = en revisión")
	fmt.Println("  approved = sirve para INICIAR una conversación · rejected = mirar el motivo")
	fmt.Println()
	for _, t := range items {
		mark := map[string]string{"approved": "✅", "rejected": "❌", "unsubmitted": "·"}[t.Status]
		if mark == "" {
			mark = "⏳"
		}
		cat := t.Category
		if cat == "" {
			cat = "-"
		}
		fmt.Printf("%s %s  %-12s %-14s %s\n    types: %s\n", mark, t.SID, t.Status, cat, t.Name, strings.Join(t.Types, ", "))
		if t.RejectionReason != "" {
			fmt.Printf("    RECHAZO: %s\n", t.RejectionReason)
		}
	}
	return 0
}

func runTwilioInventory(args []string) int {
	fs := flag.NewFlagSet("twilio inventory", flag.ContinueOnError)
	auth := fs.String("auth", "account", "account o key")
	account := fs.String("account", "", "la cuenta con nombre (pg twilio accounts); sin esto, la por defecto")
	if fs.Parse(args) != nil {
		return 2
	}
	cl, code := twilioClientFor(*auth, *account)
	if cl == nil {
		return code
	}
	ctx := context.Background()
	accts, err := cl.Accounts(ctx)
	if err != nil && *account != "" {
		// Una llave Standard o Restricted no lee el recurso Accounts (Twilio lo reserva a las Main): el inventario sigue
		// con el SID que dice connectors/.env.
		cfg, _ := twilio.LoadConfig()
		fmt.Printf("  (la llave no puede leer la cuenta: %v)\n", err)
		accts, err = []twilio.AccountInfo{{SID: cfg.Named[*account].AccountSID, FriendlyName: cfg.Named[*account].Label}}, nil
	}
	if err != nil {
		return fail(1, "%v", err)
	}
	fmt.Println("la cuenta de la credencial")
	for _, a := range accts {
		owner := ""
		if a.Owner != "" && a.Owner != a.SID {
			owner = "  ⚠ subcuenta de " + a.Owner
		}
		fmt.Printf("  %s  %-9s %-8s %s%s\n", a.SID, a.Status, a.Type, a.FriendlyName, owner)
	}
	if len(accts) == 0 {
		return fail(1, "la credencial no ve ninguna cuenta")
	}
	fmt.Println("\nqué alcanza (⚠ de los mensajes sólo el conteo: sus cuerpos traen OTPs y teléfonos)")
	probeRows(cl.Inventory(ctx, accts[0].SID))
	return 0
}

func runTwilioOAuth(args []string) int {
	cfg, err := twilio.LoadConfig()
	if err != nil {
		return fail(2, "%v", err)
	}
	ctx := context.Background()
	cl, tok, err := cfg.OAuth(ctx)
	if err != nil {
		return fail(1, "%v", err)
	}
	id, err := twilio.IdentityOf(tok)
	if err != nil {
		return fail(1, "%v", err)
	}
	scope := id.Scope
	if scope == "" {
		scope = "(ninguno en el JWT: los resuelve el server)"
	}
	fmt.Println("identidad del token (el payload del JWT, sin el token)")
	fmt.Printf("  app OAuth    %s\n  organización %s\n  audiencia    %s · región %s\n  vence        %s (%ds de vida, sin refresh token)\n  scopes       %s\n",
		id.App, id.Organization, id.Audience, id.Region, id.Expires.Format(time.RFC3339), id.LifetimeSeconds, scope)
	fmt.Println("\nIAM de la organización")
	probeRows(cl.IAMChecks(ctx, id.Organization))
	fmt.Println("\nproductos — el 401 dice el nombre del permiso que pediría cada uno")
	probeRows(cl.Products(ctx))
	return 0
}

func runTwilioGet(args []string) int {
	fs := flag.NewFlagSet("twilio get", flag.ContinueOnError)
	u := fs.String("url", "", "la URL de Twilio")
	auth := fs.String("auth", "account", "account, key u oauth")
	account := fs.String("account", "", "la cuenta con nombre (pg twilio accounts); sin esto, la por defecto")
	if fs.Parse(args) != nil {
		return 2
	}
	if *u == "" {
		return fail(2, "falta --url")
	}
	cl, code := twilioClientFor(*auth, *account)
	if cl == nil {
		return code
	}
	status, body, err := cl.Get(context.Background(), *u)
	if err != nil {
		return fail(1, "%v", err)
	}
	fmt.Printf("%d  %s\n", status, twilio.Why(status, body))
	if status != 200 {
		return 1
	}
	return 0
}

// runTwilioAccounts: las cuentas configuradas y si su credencial autentica (sin mostrarla).
func runTwilioAccounts(args []string) int {
	cfg, err := twilio.LoadConfig()
	if err != nil {
		return fail(2, "%v", err)
	}
	ctx := context.Background()
	bad := 0
	fmt.Println("las cuentas de Twilio configuradas (⚠ los templates son POR CUENTA)")
	for _, name := range cfg.Names() {
		cl, sid, err := cfg.For(name)
		if sid == "" {
			sid = cfg.Named[name].AccountSID
		}
		if err == nil {
			var accts []twilio.AccountInfo
			if accts, err = cl.Accounts(ctx); err == nil && len(accts) > 0 {
				fmt.Printf("  ✓ %-10s %s  %s · %s\n", name, sid, accts[0].FriendlyName, accts[0].Status)
				continue
			}
			// Una llave restringida puede no leer la cuenta y sí los templates, que es para lo que está.
			if items, terr := cl.Templates(ctx); terr == nil {
				fmt.Printf("  ✓ %-10s %s  lee los templates (%d) · la llave no puede leer la cuenta (%v)\n", name, sid, len(items), err)
				continue
			}
		}
		bad++
		fmt.Printf("  ✗ %-10s %s  %v\n", name, sid, err)
	}
	fmt.Println("\notra cuenta: TWILIO_ACCOUNTS=<nombre> y TWILIO_<NOMBRE>_SID + _TOKEN (o _API_KEY + _API_SECRET) en connectors/.env")
	if bad > 0 {
		return 1
	}
	return 0
}

// ---- Las escrituras de templates (connectors/twilio/write.go). Sin --apply sólo muestran. ----

// twilioWriter: la cuenta es OBLIGATORIA para escribir (no hay «la por defecto» cuando se crea o se borra algo).
func twilioWriter(account string) (*twilio.Client, int) {
	if strings.TrimSpace(account) == "" {
		return nil, fail(2, "falta --account (pg twilio accounts): para escribir no hay cuenta por defecto")
	}
	cfg, err := twilio.LoadConfig()
	if err != nil {
		return nil, fail(2, "%v", err)
	}
	cl, _, err := cfg.For(account)
	if err != nil {
		return nil, fail(2, "%v", err)
	}
	return cl, 0
}

func runTwilioCreate(args []string) int {
	fs := flag.NewFlagSet("twilio create", flag.ContinueOnError)
	account := fs.String("account", "", "la cuenta (pg twilio accounts)")
	file := fs.String("file", "", "el template en JSON: friendly_name, language, variables, types (el cuerpo de la Content API)")
	apply := applyFlag(fs)
	if fs.Parse(args) != nil {
		return 2
	}
	if *file == "" {
		return fail(2, "falta --file")
	}
	raw, err := os.ReadFile(*file)
	if err != nil {
		return fail(2, "%v", err)
	}
	var spec map[string]any
	if err := json.Unmarshal(raw, &spec); err != nil {
		return fail(2, "%s no es JSON: %v", *file, err)
	}
	name, _ := spec["friendly_name"].(string)
	if !twilio.TemplateName.MatchString(name) {
		return fail(2, "friendly_name %q: sólo minúsculas, números y _ (hasta 450)", name)
	}
	var kinds []string
	if types, ok := spec["types"].(map[string]any); ok {
		for k := range types {
			kinds = append(kinds, k)
		}
	}
	cl, code := twilioWriter(*account)
	if cl == nil {
		return code
	}
	fmt.Printf("  Va a CREARSE en la cuenta %s el template %s (%s, %s). No se manda a Meta.\n", *account, name, spec["language"], strings.Join(kinds, ", "))
	if !*apply {
		return dryRun()
	}
	sid, err := cl.CreateTemplate(context.Background(), spec)
	if err != nil {
		return fail(1, "%v", err)
	}
	fmt.Printf("\n  creado: %s  %s (sin mandar a Meta: pg twilio submit --account %s --sid %s --category …)\n", sid, name, *account, sid)
	return 0
}

func runTwilioSubmit(args []string) int {
	fs := flag.NewFlagSet("twilio submit", flag.ContinueOnError)
	account := fs.String("account", "", "la cuenta (pg twilio accounts)")
	sid := fs.String("sid", "", "el Content SID (HX…)")
	category := fs.String("category", "", "AUTHENTICATION, UTILITY o MARKETING")
	apply := applyFlag(fs)
	if fs.Parse(args) != nil {
		return 2
	}
	if *sid == "" || *category == "" {
		return fail(2, "faltan --sid y --category")
	}
	cl, code := twilioWriter(*account)
	if cl == nil {
		return code
	}
	ctx := context.Background()
	t, err := cl.TemplateBySID(ctx, *sid)
	if err != nil {
		return fail(1, "%v", err)
	}
	if t.Status != "unsubmitted" {
		return fail(1, "%s ya se mandó (estado %s): un template mandado no se puede volver a mandar; rehacerlo es crear %s_v2", t.Name, t.Status, t.Name)
	}
	fmt.Printf("  Va a MANDARSE a Meta como %s el template %s (%s) de la cuenta %s.\n  ⚠ No tiene vuelta: si Meta lo rechaza o hay que cambiarlo, se crea otro.\n", strings.ToUpper(*category), t.Name, t.SID, *account)
	if !*apply {
		return dryRun()
	}
	status, err := cl.SubmitTemplate(ctx, t.SID, t.Name, *category)
	if err != nil {
		return fail(1, "%v", err)
	}
	fmt.Printf("\n  mandado: %s · estado %s (Meta suele contestar en menos de 48 horas; puede cambiar la categoría)\n", t.Name, status)
	return 0
}

func runTwilioDelete(args []string) int {
	fs := flag.NewFlagSet("twilio delete", flag.ContinueOnError)
	account := fs.String("account", "", "la cuenta (pg twilio accounts)")
	sid := fs.String("sid", "", "el Content SID (HX…)")
	apply := applyFlag(fs)
	if fs.Parse(args) != nil {
		return 2
	}
	if *sid == "" {
		return fail(2, "falta --sid")
	}
	cl, code := twilioWriter(*account)
	if cl == nil {
		return code
	}
	ctx := context.Background()
	t, err := cl.TemplateBySID(ctx, *sid)
	if err != nil {
		return fail(1, "%v", err)
	}
	fmt.Printf("  Va a BORRARSE de la cuenta %s el template %s (%s, estado %s) — IRREVERSIBLE.\n", *account, t.Name, t.SID, t.Status)
	if t.Status == "approved" {
		fmt.Println("  ⚠ Está APROBADO: si algún envío lo usa, deja de salir.")
	}
	if !*apply {
		return dryRun()
	}
	if err := cl.DeleteTemplate(ctx, t.SID); err != nil {
		return fail(1, "%v", err)
	}
	fmt.Printf("\n  borrado: %s (%s)\n", t.Name, t.SID)
	return 0
}
