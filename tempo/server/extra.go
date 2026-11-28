package main

// MÁS PANELES CON LO QUE SALE DE LA BASE (Miguel, 2026-11-27: «haz más paneles con lo que sí sale de la base»). Todo se
// calcula con la memoria (las solicitudes y sus ventas), así que funciona solo con la línea de tiempo: el día de
// cualquier momento, contra ayer a esa misma hora.
//
//   - la venta más grande del día (monto, comercio, entidad, hora);
//   - el ticket promedio: el monto de las ventas del día entre cuántas son (contra ayer a esta hora y contra el mes);
//   - las ventas del día por ciudad (la ciudad de la sucursal: `allied_branches.country_city_id`);
//   - cuántas entidades y comercios vendieron en el día, contra ayer a esta hora;
//   - el mes día por día: las ventas de cada día del mes (la memoria guarda 32 días: alcanza para el mes en curso).

import (
	"sort"
	"strings"
	"time"
)

// DayExtra: lo de esos paneles.
type DayExtra struct {
	Biggest   *BigSale    `json:"biggest,omitempty"`
	Cities    []CityCount `json:"cities"`
	Active    Active      `json:"active"`
	MonthDays []int       `json:"monthDays"` // ventas de cada día del mes, del 1 hasta el día de ese momento
}

type BigSale struct {
	Amount   float64   `json:"amount"`
	Merchant string    `json:"merchant"`
	Lender   string    `json:"lender"`
	At       time.Time `json:"at"`
}

type CityCount struct {
	Name      string `json:"name"`
	Today     int    `json:"today"`
	Yesterday int    `json:"yesterday"` // ayer a esta misma hora
	// Week y WeekBase: los últimos 7 días cerrados y el promedio de las 3 semanas anteriores (lo que cubre la memoria)
	Week     int     `json:"week"`
	WeekBase float64 `json:"weekBase"`
}

type Active struct {
	Lenders            int `json:"lenders"`
	Merchants          int `json:"merchants"`
	LendersYesterday   int `json:"lendersYesterday"`
	MerchantsYesterday int `json:"merchantsYesterday"`
}

func (m *Memory) setCities(c map[int64]string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(c) > 0 {
		m.cities = c
	}
}

func (m *Memory) extraOf(now time.Time) *DayExtra {
	m.mu.RLock()
	defer m.mu.RUnlock()
	now = now.In(m.zone)
	today := startOfDay(now)
	yesterday, sameTimeYesterday := today.AddDate(0, 0, -1), now.AddDate(0, 0, -1)
	first := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, m.zone)
	out := &DayExtra{MonthDays: make([]int, now.Day())}
	cityT, cityY := map[string]int{}, map[string]int{}
	cityW, cityB := map[string]int{}, map[string]float64{}
	lT, mT, lY, mY := map[int64]bool{}, map[int64]bool{}, map[int64]bool{}, map[int64]bool{}
	for _, r := range m.requests {
		if r.DisbursedAt == nil {
			continue
		}
		d := *r.DisbursedAt
		if !d.Before(first) && !d.After(now) {
			out.MonthDays[d.In(m.zone).Day()-1]++
		}
		city := m.cities[r.BranchID]
		if city != "" && d.Before(today) {
			if k := int(today.Sub(startOfDay(d.In(m.zone))).Hours()/24 + 0.5); k >= 1 && k <= 7 {
				cityW[city]++
			} else if k >= 8 && k <= 28 {
				cityB[city] += 1.0 / 3
			}
		}
		if !d.Before(today) && !d.After(now) {
			if out.Biggest == nil || r.Amount > out.Biggest.Amount {
				out.Biggest = &BigSale{Amount: r.Amount, Merchant: m.alliedName(r.AlliedID), Lender: m.lenderName(r.LenderID), At: d}
			}
			if city != "" && !strings.EqualFold(city, "TODAS LAS CIUDADES") { // un comodín de los datos, no una ciudad
				cityT[city]++
			}
			if r.LenderID != 0 {
				lT[r.LenderID] = true
			}
			if r.AlliedID != 0 {
				mT[r.AlliedID] = true
			}
		} else if !d.Before(yesterday) && !d.After(sameTimeYesterday) {
			if city != "" {
				cityY[city]++
			}
			if r.LenderID != 0 {
				lY[r.LenderID] = true
			}
			if r.AlliedID != 0 {
				mY[r.AlliedID] = true
			}
		}
	}
	for name, n := range cityT {
		out.Cities = append(out.Cities, CityCount{Name: name, Today: n, Yesterday: cityY[name], Week: cityW[name], WeekBase: cityB[name]})
	}
	sort.Slice(out.Cities, func(i, j int) bool {
		if out.Cities[i].Today != out.Cities[j].Today {
			return out.Cities[i].Today > out.Cities[j].Today
		}
		return out.Cities[i].Name < out.Cities[j].Name
	})
	if len(out.Cities) > 5 {
		out.Cities = out.Cities[:5]
	}
	out.Active = Active{Lenders: len(lT), Merchants: len(mT), LendersYesterday: len(lY), MerchantsYesterday: len(mY)}
	return out
}
