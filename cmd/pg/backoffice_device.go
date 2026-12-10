package main

import (
	"fmt"
	"net/url"
	"strconv"
	"strings"

	bo "creditop/my-tools/connectors/backoffice"
)

// El cambio de equipo (CORE-654): la pestaña «Equipos» de un comercio con bloqueo de equipos. Un crédito con equipo se
// lista, se revisa el IMEI nuevo, se arranca el cambio (le llega un código al cliente) y se confirma con ese código; si un
// paso con la plataforma de bloqueo quedó a medias, se reintenta. Rutas: legacy-backend
// Modules/Backoffice/routes/backoffice.php, DeviceSwapsController.

func boDevicePath(id int, rest string, args ...any) string {
	return fmt.Sprintf("%s/%d/", boM, id) + fmt.Sprintf(rest, args...)
}

func boDeviceList(c *bo.Client, a boArgs) error {
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	path := boDevicePath(id, "devices")
	if q := a.arg(1); q != "" {
		path += "?q=" + url.QueryEscape(q)
	}
	d, err := c.Must("GET", path, nil)
	if err != nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	var rows [][]string
	for _, x := range bo.List(bo.Get(d, "devices")) {
		last := "—"
		if ls := bo.Get(x, "lastSwap"); ls != nil {
			last = fmt.Sprintf("#%s %s", bo.Str(bo.Get(ls, "id")), bo.Str(bo.Get(ls, "status")))
		}
		rows = append(rows, []string{bo.Str(x["userRequestId"]), bo.Str(x["imei"]), bo.Str(x["deviceName"]), bo.Str(x["clientName"]),
			bo.Str(x["phone"]), orDash(bo.Str(x["lockStatus"])), last})
	}
	if len(rows) == 0 {
		fmt.Printf("  el comercio %d no tiene créditos con equipo (riel IMEI, vigentes)\n", id)
		return nil
	}
	boTable([]string{"solicitud", "imei", "equipo", "cliente", "celular", "bloqueo", "último cambio"}, rows)
	return nil
}

func boDeviceShow(c *bo.Client, a boArgs) error {
	usage := boCommands["device show"].usage
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	ur, err := strconv.Atoi(a.arg(1))
	if err != nil {
		return fmt.Errorf("falta la solicitud · uso: %s", usage)
	}
	d, err := c.Must("GET", boDevicePath(id, "devices/%d", ur), nil)
	if err != nil {
		return err
	}
	h, err := c.Must("GET", boDevicePath(id, "device-swaps?user_request_id=%d", ur), nil)
	if err != nil {
		return err
	}
	if a.json {
		boPrint(map[string]any{"device": bo.Get(d, "device"), "swaps": bo.Get(h, "swaps")})
		return nil
	}
	x := bo.Get(d, "device")
	fmt.Printf("  solicitud %d · %s · IMEI %s · %s · celular %s\n", ur, bo.Str(bo.Get(x, "deviceName")), bo.Str(bo.Get(x, "imei")),
		bo.Str(bo.Get(x, "clientName")), bo.Str(bo.Get(x, "phone")))
	p := bo.Get(x, "platform")
	switch {
	case p == nil:
		fmt.Println("  plataforma de bloqueo: sin datos")
	case !bo.Truthy(bo.Get(p, "reachable")):
		fmt.Printf("  plataforma de bloqueo: NO contesta (%s)\n", orDash(bo.Str(bo.Get(p, "detail"))))
	case !bo.Truthy(bo.Get(p, "found")):
		fmt.Println("  plataforma de bloqueo: no conoce este IMEI")
	default:
		fmt.Printf("  plataforma de bloqueo: %s · %s · enrolado %s · liberado %s", bo.Str(bo.Get(p, "state")), bo.Str(bo.Get(p, "lockStatus")),
			yesNo(bo.Get(p, "enrolled")), yesNo(bo.Get(p, "released")))
		if t := bo.Str(bo.Get(p, "transition")); t != "" {
			fmt.Printf(" · en transición: %s", t)
		}
		fmt.Println()
	}
	swaps := bo.List(bo.Get(h, "swaps"))
	if len(swaps) == 0 {
		fmt.Println("  sin cambios de equipo")
		return nil
	}
	fmt.Println("\n  cambios")
	for _, s := range swaps {
		fmt.Printf("    #%s %s · %s → %s · %s\n", bo.Str(s["id"]), bo.Str(s["status"]), bo.Str(s["oldImei"]), bo.Str(s["newImei"]), bo.Str(s["createdAt"]))
	}
	fmt.Printf("\n  un cambio con sus pasos: bo device swaps %d <id>\n", id)
	return nil
}

// boSwapView imprime un cambio con sus pasos y lo que quedó pendiente.
func boSwapView(id int, s any) {
	fmt.Printf("  cambio #%s · %s · solicitud %s\n", bo.Str(bo.Get(s, "id")), strings.ToUpper(bo.Str(bo.Get(s, "status"))), bo.Str(bo.Get(s, "userRequestId")))
	fmt.Printf("    %s (%s) → %s (%s)\n", bo.Str(bo.Get(s, "oldDeviceName")), bo.Str(bo.Get(s, "oldImei")), orDash(bo.Str(bo.Get(s, "newDeviceName"))), bo.Str(bo.Get(s, "newImei")))
	otp := bo.Str(bo.Get(s, "otpResult"))
	if otp == "" {
		otp = "esperando el código"
	}
	fmt.Printf("    código al %s por %s · %s · intentos %s\n", bo.Str(bo.Get(s, "phone")), strings.Join(boStrs(bo.Get(s, "otpChannels")), " y "), otp, bo.Str(bo.Get(s, "otpAttempts")))
	for _, st := range bo.List(bo.Get(s, "steps")) {
		mark := "✓"
		if !bo.Truthy(st["ok"]) {
			mark = "✗"
		}
		line := fmt.Sprintf("    %s %s", mark, bo.Str(st["step"]))
		if h := bo.Str(st["http"]); h != "" {
			line += " · http " + h
		}
		if det := bo.Str(st["detail"]); det != "" && det != "ok" {
			line += " · " + det
		}
		fmt.Println(line)
	}
	if r := bo.Str(bo.Get(s, "failureReason")); r != "" {
		fmt.Printf("    falló: %s\n", r)
	}
	sid := bo.Str(bo.Get(s, "id"))
	switch bo.Str(bo.Get(s, "status")) {
	case "release_pending":
		fmt.Printf("    → falta liberar el equipo anterior: bo device retry %d %s release\n", id, sid)
	case "undo_pending":
		fmt.Printf("    → falta deshacer el equipo nuevo: bo device retry %d %s undo\n", id, sid)
	case "pending_otp":
		fmt.Printf("    → con el código del cliente: bo device confirm %d %s <código>\n", id, sid)
	case "needs_attention":
		fmt.Println("    → necesita revisión a mano: ni el reintento ni el deshacer lo cierran solos")
	}
	if pend := boStrs(bo.Get(s, "pendingActions")); len(pend) > 0 {
		fmt.Printf("    acciones pendientes: %s\n", strings.Join(pend, ", "))
	}
}

func boStrs(v any) []string {
	var out []string
	if l, ok := v.([]any); ok {
		for _, x := range l {
			out = append(out, bo.Str(x))
		}
	}
	return out
}

func boDeviceSwaps(c *bo.Client, a boArgs) error {
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	if sid := a.arg(1); sid != "" {
		d, err := c.Must("GET", boDevicePath(id, "device-swaps/%s", url.PathEscape(sid)), nil)
		if err != nil {
			return err
		}
		if a.json {
			boPrint(d)
			return nil
		}
		boSwapView(id, bo.Get(d, "swap"))
		return nil
	}
	path := boDevicePath(id, "device-swaps")
	if ur := a.str("ureq"); ur != "" {
		path += "?user_request_id=" + url.QueryEscape(ur)
	}
	d, err := c.Must("GET", path, nil)
	if err != nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	var rows [][]string
	for _, s := range bo.List(bo.Get(d, "swaps")) {
		rows = append(rows, []string{bo.Str(s["id"]), bo.Str(s["userRequestId"]), bo.Str(s["status"]), bo.Str(s["oldImei"]) + " → " + bo.Str(s["newImei"]),
			orDash(bo.Str(s["requestedBy"])), bo.Str(s["createdAt"])})
	}
	if len(rows) == 0 {
		fmt.Printf("  el comercio %d no tiene cambios de equipo\n", id)
		return nil
	}
	boTable([]string{"id", "solicitud", "estado", "imei", "pedido por", "cuándo"}, rows)
	return nil
}

func boDeviceCheck(c *bo.Client, a boArgs) error {
	usage := boCommands["device check"].usage
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	ur, err := strconv.Atoi(a.arg(1))
	imei := a.arg(2)
	if err != nil || imei == "" {
		return fmt.Errorf("faltan la solicitud y el IMEI nuevo · uso: %s", usage)
	}
	out := map[string]any{}
	for _, stage := range []string{"credits", "platform"} {
		d, err := c.Must("GET", boDevicePath(id, "devices/%d/imei-check?imei=%s&stage=%s", ur, url.QueryEscape(imei), stage), nil)
		if err != nil {
			return err
		}
		ch := bo.Get(d, "check")
		out[stage] = ch
		if a.json {
			continue
		}
		label := map[string]string{"credits": "en los créditos", "platform": "en la plataforma de bloqueo"}[stage]
		mark := "✓"
		if !bo.Truthy(bo.Get(ch, "ok")) {
			mark = "✗"
		}
		fmt.Printf("  %s %s: %s", mark, label, bo.Str(bo.Get(ch, "reason")))
		if code := bo.Str(bo.Get(ch, "code")); code != "" {
			fmt.Printf(" (%s)", code)
		}
		fmt.Println()
		if !bo.Truthy(bo.Get(ch, "ok")) {
			break // la pantalla tampoco pregunta a la plataforma si el IMEI ya no sirve en la base
		}
	}
	if a.json {
		boPrint(out)
	}
	return nil
}

func boDeviceSwap(c *bo.Client, a boArgs) error {
	usage := boCommands["device swap"].usage
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	ur, err := strconv.Atoi(a.arg(1))
	imei := a.arg(2)
	if err != nil || imei == "" {
		return fmt.Errorf("faltan la solicitud y el IMEI nuevo · uso: %s", usage)
	}
	d, err := boSend(c, a, "POST", boDevicePath(id, "devices/%d/swap", ur), map[string]any{"new_imei": imei})
	if err != nil || d == nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	s := bo.Get(d, "swap")
	fmt.Printf("  ✓ cambio #%s arrancado: le mandamos el código al cliente (%s)\n", bo.Str(bo.Get(s, "id")), bo.Str(bo.Get(s, "phone")))
	fmt.Printf("  vence %s · con el código: bo device confirm %d %s <código>\n", bo.Str(bo.Get(s, "otpExpiresAt")), id, bo.Str(bo.Get(s, "id")))
	return nil
}

func boDeviceConfirm(c *bo.Client, a boArgs) error {
	usage := boCommands["device confirm"].usage
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	sid, otp := a.arg(1), a.arg(2)
	if sid == "" || otp == "" {
		return fmt.Errorf("faltan el cambio y el código · uso: %s", usage)
	}
	d, err := boSend(c, a, "POST", boDevicePath(id, "device-swaps/%s/confirm", url.PathEscape(sid)), map[string]any{"otp": otp})
	if err != nil || d == nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	boSwapView(id, bo.Get(d, "swap"))
	return nil
}

func boDeviceRetry(c *bo.Client, a boArgs) error {
	usage := boCommands["device retry"].usage
	id, err := c.MerchantID(a.arg(0))
	if err != nil {
		return err
	}
	sid, what := a.arg(1), a.arg(2)
	sub := map[string]string{"release": "retry-release", "undo": "retry-undo"}[what]
	if sid == "" || sub == "" {
		return fmt.Errorf("faltan el cambio y qué reintentar (release: liberar el equipo viejo · undo: deshacer el nuevo) · uso: %s", usage)
	}
	d, err := boSend(c, a, "POST", boDevicePath(id, "device-swaps/%s/%s", url.PathEscape(sid), sub), nil)
	if err != nil || d == nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	boSwapView(id, bo.Get(d, "swap"))
	return nil
}

func init() {
	add := map[string]boCmd{
		"device list": {group: "Cambio de equipo",
			usage:   "bo device list <comercio> [IMEI, solicitud o nombre]",
			summary: "los créditos con equipo del comercio (riel IMEI): IMEI, cliente, si está bloqueado y el último cambio",
			run:     boDeviceList},
		"device show": {group: "Cambio de equipo",
			usage:   "bo device show <comercio> <solicitud>",
			summary: "un equipo y lo que dice AHORA la plataforma de bloqueo (enrolado, bloqueado, en transición), con sus cambios",
			run:     boDeviceShow},
		"device check": {group: "Cambio de equipo",
			usage:   "bo device check <comercio> <solicitud> <imei-nuevo>",
			summary: "si el IMEI nuevo sirve: que no sea de otro crédito vigente y que la plataforma de bloqueo lo acepte. No escribe",
			run:     boDeviceCheck},
		"device swap": {group: "Cambio de equipo", writes: true,
			usage:   "bo device swap <comercio> <solicitud> <imei-nuevo> [--dry]",
			summary: "arranca el cambio: le manda al cliente el código (WhatsApp y SMS) para confirmarlo",
			run:     boDeviceSwap},
		"device confirm": {group: "Cambio de equipo", writes: true,
			usage:   "bo device confirm <comercio> <cambio> <código> [--dry]",
			summary: "confirma el cambio con el código del cliente: enrola el equipo nuevo, libera el viejo y cambia el IMEI del crédito",
			run:     boDeviceConfirm},
		"device retry": {group: "Cambio de equipo", writes: true,
			usage:   "bo device retry <comercio> <cambio> release|undo [--dry]",
			summary: "reintenta lo que quedó a medias con la plataforma: liberar el equipo viejo (release) o deshacer el nuevo (undo)",
			run:     boDeviceRetry},
		"device swaps": {group: "Cambio de equipo",
			usage:   "bo device swaps <comercio> [<cambio>] [--ureq N]",
			summary: "el historial de cambios del comercio; con un cambio, sus pasos uno por uno y lo pendiente",
			run:     boDeviceSwaps},
	}
	for k, v := range add {
		boCommands[k] = v
	}
}

// boRequestStatus muestra el estado de una solicitud y a cuáles se puede mover; con --to la mueve, por la misma regla que
// la pantalla Solicitudes del backoffice (ApplicationStatusService): en QA, en vez de un UPDATE a mano en la base.
func boRequestStatus(c *bo.Client, a boArgs) error {
	usage := boCommands["request status"].usage
	ur, err := strconv.Atoi(a.arg(0))
	if err != nil {
		return fmt.Errorf("falta la solicitud · uso: %s", usage)
	}
	opts, err := c.Must("GET", fmt.Sprintf("/api/backoffice/applications/%d/status-options", ur), nil)
	if err != nil {
		return err
	}
	app := bo.Get(opts, "application")
	to := a.str("to")
	if to == "" {
		if a.json {
			boPrint(opts)
			return nil
		}
		fmt.Printf("  solicitud %d · estado %s %s\n", ur, bo.Str(bo.Get(app, "statusId")), bo.Str(bo.Get(app, "statusName")))
		if mo := bo.Get(opts, "manualOperation"); mo != nil && !bo.Truthy(bo.Get(mo, "allowed")) {
			fmt.Printf("  ⚠ no se mueve a mano (%s): el backoffice sólo opera solicitudes de entidades de riel 0 y 1, que no vengan de una tienda\n", bo.Str(bo.Get(mo, "reason")))
		}
		fmt.Println("\n  se puede mover a")
		for _, s := range bo.List(bo.Get(opts, "statuses")) {
			note := ""
			if bo.Truthy(s["notifiesStore"]) {
				note += " · avisa a la tienda"
			}
			if bo.Truthy(s["freezesDisbursement"]) {
				note += " · congela el desembolso"
			}
			fmt.Printf("    %3s %s%s\n", bo.Str(s["id"]), bo.Str(s["name"]), note)
		}
		fmt.Printf("\n  moverla: bo request status %d --to <id> [--comment '…'] [--notify-store]\n", ur)
		return nil
	}
	status := 0
	for _, s := range bo.List(bo.Get(opts, "statuses")) {
		if bo.Str(s["id"]) == to || bo.Fold(bo.Str(s["name"])) == bo.Fold(to) {
			status = bo.Num(s["id"])
		}
	}
	if status == 0 {
		return fmt.Errorf("«%s» no es un estado al que se pueda mover (bo request status %d los lista)", to, ur)
	}
	body := map[string]any{"statusId": status, "notifyStore": a.set["notify-store"]}
	if v := a.str("comment"); v != "" {
		body["comment"] = v
	}
	if v := a.str("lender"); v != "" {
		lid, _, err := boCatalogLender(c, v)
		if err != nil {
			return err
		}
		body["lenderId"] = lid
	}
	for flag, key := range map[string]string{"amount": "finalAmount", "request-number": "requestNumber", "order-number": "orderNumber"} {
		if v := a.str(flag); v != "" {
			body[key] = v
		}
	}
	d, err := boSend(c, a, "PUT", fmt.Sprintf("/api/backoffice/applications/%d/status", ur), body)
	if err != nil || d == nil {
		return err
	}
	if a.json {
		boPrint(d)
		return nil
	}
	kind := bo.Str(bo.Get(d, "kind"))
	if kind != "" && kind != "changed" {
		why := map[string]string{
			"missing_lender":     "la solicitud no tiene entidad elegida: --lender <entidad>",
			"ecommerce":          "viene de una tienda: su estado lo mueve la tienda",
			"creditop_x":         "es CreditopX: su estado lo mueve el flujo, no se opera a mano",
			"unsupported_lender": "su entidad no se opera a mano (sólo las de riel 0 y 1)",
		}[bo.Str(bo.Get(d, "reason"))]
		if why == "" {
			why = orDash(bo.Str(bo.Get(d, "reason")))
		}
		return fmt.Errorf("no se movió (%s): %s", kind, why)
	}
	fmt.Printf("  ✓ solicitud %d: %s → %d\n", ur, bo.Str(bo.Get(app, "statusName")), status)
	return nil
}

func init() {
	boCommands["request status"] = boCmd{group: "Solicitudes", writes: true,
		usage:   "bo request status <solicitud> [--to <id o nombre> [--lender E] [--amount N] [--comment '…'] [--notify-store] [--dry]]",
		summary: "el estado de una solicitud y a cuáles se puede mover; con --to la mueve, como la pantalla Solicitudes (en QA, en vez de un UPDATE a mano)",
		run:     boRequestStatus}
}
