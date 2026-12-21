package livedata

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	dbsql "creditop/my-tools/connectors/sql"
	"creditop/my-tools/tablero/server/internal/layout"
)

func newStore(t *testing.T, spec string) (*Store, *time.Time, *atomic.Int32) {
	t.Helper()
	root := t.TempDir()
	data := filepath.Join(root, "tablero", "data")
	tasks := filepath.Join(root, "tablero", "tasks")
	if err := os.MkdirAll(filepath.Join(tasks, "demo", "artifacts"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(data, 0o755); err != nil {
		t.Fatal(err)
	}
	if spec != "" {
		if err := os.WriteFile(filepath.Join(tasks, "demo", "artifacts", "board.data.json"), []byte(spec), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	now := time.Date(2026, 12, 21, 10, 0, 0, 0, time.UTC)
	calls := &atomic.Int32{}
	s := &Store{Layout: layout.Layout{Data: data, Tasks: tasks}, Now: func() time.Time { return now }}
	s.Run = func(target, query string) ([]dbsql.Row, []string, string, error) {
		calls.Add(1)
		return []dbsql.Row{{"n": "7"}}, []string{"n"}, "fake:" + target, nil
	}
	return s, &now, calls
}

const oneQuery = `{"queries": {"total": {"target": "prod", "maxAge": "6h", "sql": ["SELECT COUNT(*) AS n", "FROM user_requests"]}}}`

func TestAQueryRunsOnceAndThenOnlyWhenItExpires(t *testing.T) {
	s, now, calls := newStore(t, oneQuery)
	snap, err := s.Read("demo", "board.html")
	if err != nil || !snap.Stale || snap.Measured() {
		t.Fatalf("sin medir tiene que salir vencida y vacía: %+v %v", snap, err)
	}
	snap, err = s.Refresh("demo", "board.html", true)
	if err != nil || snap.Stale || calls.Load() != 1 {
		t.Fatalf("después de correr: %+v %v (corridas %d)", snap, err, calls.Load())
	}
	if got := snap.Queries["total"]; got.Rows[0]["n"] != "7" || got.Source != "fake:prod" || got.MeasuredAt == "" {
		t.Fatalf("resultado: %+v", got)
	}
	if _, err := s.Refresh("demo", "board.html", true); err != nil || calls.Load() != 1 {
		t.Fatalf("sin vencer no se vuelve a correr (corridas %d)", calls.Load())
	}
	*now = now.Add(7 * time.Hour)
	if snap, _ := s.Read("demo", "board.html"); !snap.Stale {
		t.Fatal("a las 7 h de una consulta de 6 h tiene que estar vencida")
	}
	if _, err := s.Refresh("demo", "board.html", true); err != nil || calls.Load() != 2 {
		t.Fatalf("vencida se vuelve a correr (corridas %d)", calls.Load())
	}
}

func TestChangingTheQueryInvalidatesItsMeasurement(t *testing.T) {
	s, _, _ := newStore(t, oneQuery)
	if _, err := s.Refresh("demo", "board.html", false); err != nil {
		t.Fatal(err)
	}
	changed := strings.Replace(oneQuery, "COUNT(*)", "COUNT(id)", 1)
	if err := os.WriteFile(s.SpecPath("demo", "board.html"), []byte(changed), 0o644); err != nil {
		t.Fatal(err)
	}
	snap, _ := s.Read("demo", "board.html")
	if !snap.Stale || snap.Queries["total"].MeasuredAt != "" {
		t.Fatalf("la medición de otra consulta no vale para esta: %+v", snap.Queries["total"])
	}
}

func TestAFailureKeepsTheLastGoodMeasurementAndSaysWhy(t *testing.T) {
	s, now, _ := newStore(t, oneQuery)
	if _, err := s.Refresh("demo", "board.html", false); err != nil {
		t.Fatal(err)
	}
	s.Run = func(string, string) ([]dbsql.Row, []string, string, error) {
		return nil, nil, "", errors.New("¿la VPN está conectada?")
	}
	*now = now.Add(time.Hour)
	snap, err := s.Refresh("demo", "board.html", false)
	got := snap.Queries["total"]
	if err != nil || len(got.Rows) != 1 || got.Error == "" || !got.Stale {
		t.Fatalf("tiene que seguir la medición buena, vencida y con el error: %+v %v", got, err)
	}
}

func TestTwoRequestsAtOnceShareOneRun(t *testing.T) {
	s, _, calls := newStore(t, oneQuery)
	release := make(chan struct{})
	inner := s.Run
	s.Run = func(target, query string) ([]dbsql.Row, []string, string, error) {
		<-release
		return inner(target, query)
	}
	var wg sync.WaitGroup
	for range 3 {
		wg.Add(1)
		go func() { defer wg.Done(); _, _ = s.Refresh("demo", "board.html", false) }()
	}
	time.Sleep(50 * time.Millisecond)
	close(release)
	wg.Wait()
	if calls.Load() != 1 {
		t.Fatalf("tres pedidos a la vez corrieron %d veces", calls.Load())
	}
}

func TestTheSpecIsValidatedBeforeAnythingRuns(t *testing.T) {
	for spec, want := range map[string]string{
		`{"queries": {"x": {"target": "prod", "sql": "DELETE FROM users"}}}`:          "rechazada",
		`{"queries": {"x": {"sql": "SELECT 1"}}}`:                                     "target",
		`{"queries": {"Bad-Name": {"target": "prod", "sql": "SELECT 1"}}}`:            "minúsculas",
		`{"queries": {"x": {"target": "prod", "sql": "SELECT 1", "maxAge": "ayer"}}}`: "maxAge",
		`{"queries": {}}`: "ninguna consulta",
	} {
		s, _, calls := newStore(t, spec)
		_, err := s.Refresh("demo", "board.html", false)
		if err == nil || !strings.Contains(err.Error(), want) || calls.Load() != 0 {
			t.Errorf("%s → %v (corridas %d), quería «%s»", spec, err, calls.Load(), want)
		}
	}
	s, _, _ := newStore(t, "")
	if _, err := s.Read("demo", "board.html"); !errors.Is(err, ErrNoSpec) {
		t.Errorf("sin archivo: %v", err)
	}
	if ValidFile("demo", "../x.html") || ValidFile("../demo", "x.html") || ValidFile("demo", "x.md") {
		t.Error("una ruta que sale de la carpeta, o que no es un HTML, no es válida")
	}
}

func TestAgesReadMinutesHoursAndDays(t *testing.T) {
	for in, want := range map[string]time.Duration{"": DefaultMaxAge, "30m": 30 * time.Minute, "6h": 6 * time.Hour, "7d": 7 * 24 * time.Hour} {
		if got, err := ParseAge(in); err != nil || got != want {
			t.Errorf("%q → %v %v", in, got, err)
		}
	}
	for _, bad := range []string{"0d", "10s", "x"} {
		if _, err := ParseAge(bad); err == nil {
			t.Errorf("%q tendría que fallar", bad)
		}
	}
}
