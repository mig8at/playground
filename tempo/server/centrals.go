package main

// LA CASCADA DE LAS CENTRALES (Miguel, 2026-11-28: «algo como una cascada: cuántos pasaron por Agildata, cuántos por
// Mareigua, cuántos por Experian»). Cada consulta a una central queda como una fila en `risk_central_user_data` (con su
// central y su hora); la reusada no deja fila nueva, así que esto cuenta CONSULTAS HECHAS (lo que se paga), no
// solicitudes que usaron el dato. Una consulta cada 5 minutos (~4 s): hoy y el mes, por central.
//
// ⚠ LA CASCADA ES UNA CADENA DE RESPALDO, NO UNA SUMA (Miguel, ese mismo día: «si pasa por Ágil Data, no cae en
// Mareigua ni en TusDatos; si Ágil Data no devuelve datos, el que toma la data es Mareigua, y así»). Al enviar los datos
// personales se consulta Ágil Data; si no trae datos, Mareigua; y si tampoco resuelve (o los nombres no coinciden), la
// cascada sigue a TusDatos (knowledge: origination-paths, identity-name-validation). Experian va aparte: lo decide la
// sucursal. Por eso el canal cuenta PERSONAS por el camino que hicieron hoy (`Chain`), no consultas por central:
//   - Ágil Data «respondió» = su fila trae `additional_info.codRespuesta = '01'` (con respuesta); 99, 16 y 19 vuelven
//     vacías. El contenido (`data`) va cifrado con la llave de la app y no se lee: ni hace falta, ni se debe.
//   - cada persona con una solicitud hoy queda con un camino: A (Ágil Data respondió), a (consultada sin datos), M
//     (Mareigua), T (TusDatos), «-» sin consulta hoy (reusó un dato de menos de un mes o no llegó a los datos).
// Medido a las 14:20: A-- 226, aMT 197, --- 156, aM- 101, A-T 4, -M- 1 (684 personas).
//
// Medido el 2026-11-28 a las 13:40: Agildata 499 hoy (24.344 en noviembre), Mareigua 285, TusDatos identidad 260,
// Experian Acierta 276 y Acierta+Quanto 193, Ado 95, TusDatos AML 51.

import (
	"fmt"
	"time"
)

// CentralCount: las consultas de una central (`risk_centrals`), hoy y en el mes.
type CentralCount struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Today int    `json:"today"`
	Month int    `json:"month"`
}

// Centrals: las consultas de cada central, a la hora en que se leyeron.
type Centrals struct {
	At   time.Time      `json:"at"`
	List []CentralCount `json:"list"`
	// Chain: cuántas personas con una solicitud hoy hicieron cada camino por las centrales de identidad (arriba).
	Chain map[string]int `json:"chain"`
	// ChainNormal: lo mismo, en promedio, los mismos días de la semana del mes en curso y el anterior hasta esta hora.
	ChainNormal map[string]float64 `json:"chainNormal,omitempty"`
}

func loadCentrals(a *app, now time.Time) (int, error) {
	now = now.In(a.zone)
	today := startOfDay(now)
	month := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, a.zone)
	rows, err := a.rows(fmt.Sprintf(`SELECT c.id, c.name, SUM(d.created_at >= '%s') AS today, COUNT(*) AS month
		FROM risk_central_user_data d JOIN risk_centrals c ON c.id = d.risk_central_id
		WHERE d.created_at >= '%s' AND d.created_at < '%s' GROUP BY c.id, c.name`, sqlTime(today), sqlTime(month), sqlTime(now)))
	if err != nil {
		return 0, err
	}
	out := &Centrals{At: now}
	for _, r := range rows {
		name, _ := r["name"].(string)
		out.List = append(out.List, CentralCount{ID: toInt(r["id"]), Name: name, Today: int(toFloat(r["today"])), Month: int(toFloat(r["month"]))})
	}
	chain, err := a.rows(fmt.Sprintf(`SELECT p.path, COUNT(*) AS n FROM (SELECT u.user_id, CONCAT(
		IFNULL(MAX(CASE WHEN d.risk_central_id = 3 THEN IF(JSON_UNQUOTE(JSON_EXTRACT(d.additional_info, '$.codRespuesta')) = '01', 'A', 'a') END), '-'),
		IFNULL(MAX(CASE WHEN d.risk_central_id = 6 THEN 'M' END), '-'), IFNULL(MAX(CASE WHEN d.risk_central_id = 2 THEN 'T' END), '-')) AS path
		FROM (SELECT DISTINCT user_id FROM user_requests WHERE created_at >= '%[1]s' AND created_at < '%[2]s') u
		LEFT JOIN risk_central_user_data d ON d.user_id = u.user_id AND d.created_at >= '%[1]s' AND d.created_at < '%[2]s' AND d.risk_central_id IN (2, 3, 6)
		GROUP BY u.user_id) p GROUP BY p.path`, sqlTime(today), sqlTime(now)))
	if err != nil {
		return 0, err
	}
	out.Chain = map[string]int{}
	for _, r := range chain {
		path, _ := r["path"].(string)
		out.Chain[path] = int(toFloat(r["n"]))
	}
	if days, where := a.normalRanges("created_at", now); len(days) > 0 {
		rows, err := a.rows(fmt.Sprintf(`SELECT p.path, COUNT(*) AS n FROM (SELECT u.d, u.user_id, CONCAT(
			IFNULL(MAX(CASE WHEN d.risk_central_id = 3 THEN IF(JSON_UNQUOTE(JSON_EXTRACT(d.additional_info, '$.codRespuesta')) = '01', 'A', 'a') END), '-'),
			IFNULL(MAX(CASE WHEN d.risk_central_id = 6 THEN 'M' END), '-'), IFNULL(MAX(CASE WHEN d.risk_central_id = 2 THEN 'T' END), '-')) AS path
			FROM (SELECT DISTINCT DATE(created_at) AS d, user_id FROM user_requests WHERE %[1]s) u
			LEFT JOIN risk_central_user_data d ON d.user_id = u.user_id AND d.risk_central_id IN (2, 3, 6)
				AND d.created_at >= u.d AND d.created_at < TIMESTAMP(u.d, '%[2]s')
			GROUP BY u.d, u.user_id) p GROUP BY p.path`, where, now.Format("15:04:05")))
		if err != nil {
			return 0, err
		}
		out.ChainNormal = map[string]float64{}
		for _, r := range rows {
			path, _ := r["path"].(string)
			out.ChainNormal[path] = toFloat(r["n"]) / float64(len(days))
		}
	}
	a.mem.setBoard(func(b *Board) { b.Centrals = out })
	return len(out.List), nil
}
