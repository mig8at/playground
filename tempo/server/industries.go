package main

// LAS INDUSTRIAS (Miguel, 2026-11-30: «gráficas por tipo de comercio»; la idea salió del paquete de RevOps del equipo de
// growth, que tuvo que deducir el sector por el nombre del comercio: la base ya lo trae). Cada comercio tiene su
// industria (`allieds.allied_industry_id` → `allied_industries`), y los 13 que venden la tienen puesta.
//
// Todo va por LOS ÚLTIMOS 7 DÍAS CERRADOS (hasta ayer) contra el promedio de las 3 semanas anteriores, que es lo que
// cubre la memoria: por día, una industria chica es ruido. La conversión se mide sobre las solicitudes que ENTRARON en
// esos 7 días (cuántas ya se vendieron), no sobre las ventas de la semana: así no se mezclan cohortes. Las de ayer
// todavía pueden venderse (el 12 % de las ventas tarda más de un día), así que la de la semana sale apenas baja.
//
// Medido en noviembre de 2026: Odontología 1.986 ventas (convierte 24,3 %), Hogar y Descanso 1.195 (26,2 %), Celulares
// 923 (10,2 %), Retail 707 (7,8 %), Educación 258 (9,8 %), Movilidad 98 (5,3 %, con el ticket más alto, $7,89 M).

import (
	"sort"
	"time"
)

// IndustryRow: una industria en los últimos 7 días cerrados.
type IndustryRow struct {
	Name      string  `json:"name"`
	Week      int     `json:"week"`      // ventas de los 7 días
	WeekBase  float64 `json:"weekBase"`  // el promedio semanal de las 3 semanas anteriores
	Requests  int     `json:"requests"`  // solicitudes que entraron en los 7 días
	Sold      int     `json:"sold"`      // de ésas, las que ya se vendieron
	ConvUsual float64 `json:"convUsual"` // la conversión (0 a 1) de las que entraron en las 3 semanas anteriores
}

func (m *Memory) setIndustries(c map[int64]string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(c) > 0 {
		m.industries = c
	}
}

func (m *Memory) industriesOf(now time.Time) []IndustryRow {
	m.mu.RLock()
	defer m.mu.RUnlock()
	today := startOfDay(now.In(m.zone))
	daysAgo := func(t time.Time) int { return int(today.Sub(startOfDay(t.In(m.zone))).Hours()/24 + 0.5) }
	type acc struct {
		row         IndustryRow
		reqB, soldB int
	}
	by := map[string]*acc{}
	get := func(id int64) *acc {
		name := m.industries[id]
		if name == "" {
			return nil
		}
		if by[name] == nil {
			by[name] = &acc{row: IndustryRow{Name: name}}
		}
		return by[name]
	}
	for _, r := range m.requests {
		a := get(r.AlliedID)
		if a == nil {
			continue
		}
		sold := r.DisbursedAt != nil && !r.DisbursedAt.After(now)
		if r.CreatedAt.Before(today) {
			switch k := daysAgo(r.CreatedAt); {
			case k >= 1 && k <= 7:
				a.row.Requests++
				if sold {
					a.row.Sold++
				}
			case k >= 8 && k <= 28:
				a.reqB++
				if sold {
					a.soldB++
				}
			}
		}
		if sold && r.DisbursedAt.Before(today) {
			switch k := daysAgo(*r.DisbursedAt); {
			case k >= 1 && k <= 7:
				a.row.Week++
			case k >= 8 && k <= 28:
				a.row.WeekBase += 1.0 / 3
			}
		}
	}
	out := make([]IndustryRow, 0, len(by))
	for _, a := range by {
		if a.reqB > 0 {
			a.row.ConvUsual = float64(a.soldB) / float64(a.reqB)
		}
		if a.row.Week > 0 || a.row.Requests > 0 {
			out = append(out, a.row)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Week != out[j].Week {
			return out[i].Week > out[j].Week
		}
		return out[i].Name < out[j].Name
	})
	return out
}
