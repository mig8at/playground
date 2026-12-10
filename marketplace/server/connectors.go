package main

// El motor de CONECTORES: lee la base del ambiente por `connectors/sql` (en prod, Redash; sólo lectura) y arma el cupo
// con lo que el motor real ya calculó para esa persona.
//
// De dónde sale cada cosa:
//   - las entidades de cada comercio: `lenders_by_allieds` y `lenders` activos del comercio real (`alliedId` del
//     catálogo), con su línea (`credit_line_by_lenders`: tasa mensual en %, plazos, mínimo y máximo);
//   - el cupo: la última fila de `users_category_log` de la persona con cada entidad. Desde la evaluación por perfiles,
//     legacy-backend guarda en `category_rules_acceptance.available_amount` el monto de `calculateAvailableAmount`
//     (capacidad, cupo del perfil en el mes, `max_amount` y máximo de la línea, llevados a monto con la cuota
//     inicial): `Modules/Loans/App/Services/LenderUserCategoryService.php` en main (líneas ~307 y ~2000, revisado el
//     2026-12-01 contra 276e343a). Perfil 0 es «ningún perfil lo aceptó».
//
// Es una APROXIMACIÓN: es el cupo de la ÚLTIMA vez que el motor evaluó a la persona con esa entidad (la fecha va en la
// razón), no una evaluación nueva. Lo que no considera: lo que el perfil o la entidad colocaron desde entonces, las
// compuertas que corren antes del motor en `available-quota` (crédito activo, tope del mes por cliente, política dura) y
// el recorte final de `max_requestable` (tramos de `creditop_x_conditions_by_amount_by_lender`). Una persona sin fila
// con una entidad queda en «sin evaluar», y una cédula que nunca pasó por Creditop no tiene cupo que leer.

import (
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
	"time"

	dbsql "creditop/my-tools/connectors/sql"
)

func num(v any) float64 {
	switch x := v.(type) {
	case nil:
		return 0
	case float64:
		return x
	case int64:
		return float64(x)
	case int:
		return float64(x)
	case []byte:
		f, _ := strconv.ParseFloat(strings.Trim(string(x), `"`), 64)
		return f
	default:
		f, _ := strconv.ParseFloat(strings.Trim(fmt.Sprint(x), `"`), 64)
		return f
	}
}

func str(v any) string {
	if v == nil {
		return ""
	}
	if b, ok := v.([]byte); ok {
		return string(b)
	}
	return fmt.Sprint(v)
}

func terms(s string) []int {
	var out []int
	for _, p := range strings.Split(s, ",") {
		if n, err := strconv.Atoi(strings.TrimSpace(p)); err == nil && n > 0 {
			out = append(out, n)
		}
	}
	sort.Ints(out)
	// la tarjeta muestra a lo sumo cuatro plazos: los más largos son los que bajan la cuota
	if len(out) > 4 {
		out = out[len(out)-4:]
	}
	return out
}

// day: la fecha de una fila en formato corto (Redash devuelve «2026-12-01T10:22:00» o «2026-12-01 10:22:00»).
func day(s string) string {
	if len(s) >= 10 {
		if t, err := time.Parse("2006-01-02", s[:10]); err == nil {
			return t.Format("02/01/2006")
		}
	}
	return s
}

func evaluateWithConnectors(c client, target string, cat catalog) (evaluation, error) {
	ev := evaluation{Engine: "connectors", Target: target, Evaluated: time.Now().Format(time.RFC3339),
		Profile: profile{ID: "history", Label: "Último perfilamiento en " + target}, MerchantNames: map[string]string{}}
	cfg, _, err := dbsql.LoadConfig(target)
	if err != nil {
		return ev, err
	}
	src, err := dbsql.Open(cfg)
	if err != nil {
		return ev, err
	}
	defer src.Close()
	ev.Source = src.Name()

	var allied []string
	for _, m := range cat.Merchants {
		if m.AlliedID > 0 {
			allied = append(allied, strconv.Itoa(m.AlliedID))
		}
	}
	if len(allied) == 0 {
		return ev, fmt.Errorf("ningún comercio del catálogo tiene alliedId: el motor de conectores no sabe qué comercio real leer")
	}
	in := strings.Join(allied, ",") // sólo dígitos: salen de enteros del catálogo

	names, err := src.Rows(`SELECT id, name FROM allieds WHERE id IN (` + in + `)`)
	if err != nil {
		return ev, err
	}
	realName := map[int]string{}
	for _, r := range names {
		realName[int(num(r["id"]))] = str(r["name"])
	}

	lenderRows, err := src.Rows(`SELECT lba.allied_id, l.id, l.name, l.response_type, cl.rate, cl.fee_numbers, cl.min_amount, cl.max_amount
		FROM lenders_by_allieds lba
		JOIN lenders l ON l.id = lba.lender_id AND l.status = 1
		LEFT JOIN credit_line_by_lenders cl ON cl.lender_id = l.id AND cl.status = 1
		WHERE lba.status = 1 AND lba.allied_id IN (` + in + `)
		ORDER BY lba.allied_id, lba.sort`)
	if err != nil {
		return ev, err
	}

	users, err := src.Rows(`SELECT id FROM users WHERE document_number = ? AND status = 1`, strings.TrimSpace(c.Document))
	if err != nil {
		return ev, err
	}
	type logRow struct {
		category int
		amount   float64
		when     string
	}
	history := map[int]logRow{}
	if len(users) > 0 {
		ids := make([]string, 0, len(users))
		for _, u := range users {
			ids = append(ids, strconv.Itoa(int(num(u["id"]))))
		}
		logs, err := src.Rows(`SELECT c.lender_id, c.lender_users_category_id, c.created_at,
				JSON_EXTRACT(c.category_rules_acceptance, '$.available_amount') AS amount
			FROM users_category_log c
			JOIN (SELECT lender_id, MAX(id) AS mid FROM users_category_log WHERE user_id IN (` + strings.Join(ids, ",") + `) GROUP BY lender_id) x
			  ON x.mid = c.id`)
		if err != nil {
			return ev, err
		}
		for _, r := range logs {
			history[int(num(r["lender_id"]))] = logRow{category: int(num(r["lender_users_category_id"])), amount: num(r["amount"]), when: str(r["created_at"])}
		}
	}

	found := "sin cliente activo con esa cédula: nunca pasó por Creditop o está dado de baja"
	status := "warn"
	if len(users) > 0 {
		found, status = "cliente activo encontrado · "+itoa(len(history))+" entidades con perfilamiento guardado", "ok"
	}
	ev.Steps = append(ev.Steps,
		step{"otp", "Celular verificado", "No se pide en el prototipo", "warn"},
		step{"consent", "Autorización registrada", "Tratamiento de datos y consulta de centrales", "ok"},
		step{"bureaus", "Cliente en " + target, found, status},
	)

	byAllied := map[int]merchant{}
	for _, m := range cat.Merchants {
		if m.AlliedID > 0 {
			byAllied[m.AlliedID] = m
			ev.MerchantNames[m.ID] = realName[m.AlliedID]
		}
	}
	for _, r := range lenderRows {
		m, ok := byAllied[int(num(r["allied_id"]))]
		if !ok {
			continue
		}
		lid := int(num(r["id"]))
		rail := int(num(r["response_type"]))
		o := offer{MerchantID: m.ID, MerchantName: realName[m.AlliedID], LenderID: strconv.Itoa(lid), LenderName: str(r["name"]),
			Rail: rail, MonthlyRate: num(r["rate"]) / 100, Terms: terms(str(r["fee_numbers"]))}
		h, seen := history[lid]
		switch {
		case rail == 0 || rail == 1:
			o.Decision, o.Reason = "own_flow", "La entidad decide en su propio flujo: no hay cupo antes de elegirla"
		case !seen:
			o.Decision, o.Reason = "unknown", "El motor nunca evaluó a esta persona con esta entidad: hace falta una solicitud"
		case h.category == 0:
			o.Decision, o.Reason = "rejected", "Ningún perfil de la entidad la aceptó (evaluada el "+day(h.when)+")"
		case h.amount <= 0:
			o.Decision, o.Reason = "rejected", "Tuvo perfil pero el cupo dio 0 (evaluada el "+day(h.when)+")"
		default:
			amount := h.amount
			if max := num(r["max_amount"]); max > 0 {
				amount = math.Min(amount, max)
			}
			o.MaxAmount = int64(math.Floor(amount))
			o.Decision, o.Reason = "approved", "Cupo del último perfilamiento ("+day(h.when)+"), topado con el máximo de la línea"
			if min := num(r["min_amount"]); min > 0 && amount < min {
				o.Decision, o.MaxAmount, o.Reason = "rejected", 0, "El cupo no llega al mínimo de la línea ("+money(int64(min))+")"
			}
		}
		if o.Decision == "approved" {
			ev.Approved++
			if o.MaxAmount > ev.TopAmount {
				ev.TopAmount = o.MaxAmount
			}
		}
		ev.Offers = append(ev.Offers, o)
	}
	ev.Steps = append(ev.Steps, step{"listing", "Listado de entidades", itoa(len(ev.Offers)) + " entidades activas en " + itoa(len(byAllied)) + " comercios reales", "ok"})
	st := "ok"
	if ev.Approved == 0 {
		st = "bad"
	}
	ev.Steps = append(ev.Steps, step{"preapproval", "Cupo por entidad", itoa(ev.Approved) + " de " + itoa(len(ev.Offers)) + " con cupo, del último perfilamiento guardado", st})
	return ev, nil
}
