package main

import (
	"testing"
	"time"

	"creditop/my-tools/connectors/atlassian"
)

// Sin sprint activo ni uno cuya ventana contenga hoy, el tablero abre en la ventana de 30 días (recentView), no en
// el último sprint cerrado.
func TestIsCurrent(t *testing.T) {
	today := time.Now()
	day := func(d int) string { return today.AddDate(0, 0, d).Format("2006-01-02") + "T10:00:00.000Z" }
	cases := []struct {
		name string
		sp   atlassian.Sprint
		want bool
	}{
		{"activo", atlassian.Sprint{State: "active"}, true},
		{"future que contiene hoy", atlassian.Sprint{State: "future", StartDate: day(-2), EndDate: day(3)}, true},
		{"cerrado hace meses", atlassian.Sprint{State: "closed", StartDate: day(-60), EndDate: day(-55)}, false},
		{"future sin fechas", atlassian.Sprint{State: "future"}, false},
	}
	for _, c := range cases {
		if got := isCurrent(c.sp); got != c.want {
			t.Errorf("%s: isCurrent = %v, want %v", c.name, got, c.want)
		}
	}
	closed := []atlassian.Sprint{cases[2].sp}
	if anyCurrent(closed) {
		t.Error("anyCurrent con sólo sprints cerrados debería ser false")
	}
	if v := recentView(); v.ID != 0 || v.State != "active" || v.StartDate != "" {
		t.Errorf("recentView = %+v: el front la reconoce por id 0, estado active y sin fechas", v)
	}
}
