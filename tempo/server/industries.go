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

// QUIÉN PRESTA Y QUÉ TAN CONCENTRADO ESTÁ (2026-11-30, del diagnóstico de RevOps del equipo de growth: su palanca es
// CreditopX —la línea propia del comercio, que atiende a quien las entidades rechazan— y su métrica de riesgo, la
// concentración en los comercios más grandes). Las dos, de la memoria, por los últimos 7 días cerrados contra las 3
// semanas anteriores:
//   - LenderMix: las ventas por riel de la entidad (CreditopX, entidades de terceros, originación delegada);
//   - Concentration: los cinco comercios que más venden y el resto, y qué parte solían llevar los cinco primeros.

// ShareRow: una parte del total, en la semana y en promedio de las 3 anteriores.
type ShareRow struct {
	Name string  `json:"name"`
	Week int     `json:"week"`
	Base float64 `json:"base"`
}

// Concentration: los primeros cinco comercios de la semana y el total.
type Concentration struct {
	Top       []ShareRow `json:"top"`
	Total     int        `json:"total"`
	UsualTop5 float64    `json:"usualTop5"` // la parte (0 a 1) que llevaron los cinco primeros de las 3 semanas anteriores
}

func (m *Memory) setLenderKinds(c map[int64]string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(c) > 0 {
		m.lenderKinds = c
	}
}

func (m *Memory) sharesOf(now time.Time) ([]ShareRow, *Concentration) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	today := startOfDay(now.In(m.zone))
	kinds := map[string]*ShareRow{}
	merchW, merchB := map[int64]int{}, map[int64]int{}
	total, totalB := 0, 0
	for _, r := range m.requests {
		if r.DisbursedAt == nil || !r.DisbursedAt.Before(today) {
			continue
		}
		k := int(today.Sub(startOfDay(r.DisbursedAt.In(m.zone))).Hours()/24 + 0.5)
		if k < 1 || k > 28 {
			continue
		}
		kind := m.lenderKinds[r.LenderID]
		if kind == "" {
			kind = "Entidades"
		}
		if kinds[kind] == nil {
			kinds[kind] = &ShareRow{Name: kind}
		}
		if k <= 7 {
			kinds[kind].Week++
			merchW[r.AlliedID]++
			total++
		} else {
			kinds[kind].Base += 1.0 / 3
			merchB[r.AlliedID]++
			totalB++
		}
	}
	mix := []ShareRow{}
	for _, name := range []string{"Entidades", "CreditopX", "Delegada"} {
		if kinds[name] != nil {
			mix = append(mix, *kinds[name])
		}
	}
	top := func(by map[int64]int) []int64 {
		ids := make([]int64, 0, len(by))
		for id := range by {
			ids = append(ids, id)
		}
		sort.Slice(ids, func(i, j int) bool {
			if by[ids[i]] != by[ids[j]] {
				return by[ids[i]] > by[ids[j]]
			}
			return ids[i] < ids[j]
		})
		if len(ids) > 5 {
			ids = ids[:5]
		}
		return ids
	}
	c := &Concentration{Total: total}
	for _, id := range top(merchW) {
		c.Top = append(c.Top, ShareRow{Name: m.alliedName(id), Week: merchW[id], Base: float64(merchB[id]) / 3})
	}
	if totalB > 0 {
		n := 0
		for _, id := range top(merchB) {
			n += merchB[id]
		}
		c.UsualTop5 = float64(n) / float64(totalB)
	}
	return mix, c
}
