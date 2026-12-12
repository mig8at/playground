package main

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// `GET /api/topics?q=…` filtra en el servidor, y cada tema trae las fuentes cambiadas que da preguntar fuente por
// fuente (el camino viejo, que tardaba 24-80 s con todos los temas).
func TestListTopicsFilteredAndChanged(t *testing.T) {
	root, _ := filepath.Abs("../..")
	a := &app{root: root}
	start := time.Now()
	rec := httptest.NewRecorder()
	a.listTopics(rec, httptest.NewRequest("GET", "/api/topics?q=KYC", nil))
	var got struct {
		Topics []struct {
			ID      string `json:"id"`
			Title   string `json:"title"`
			Changed int    `json:"changed"`
		} `json:"topics"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	t.Logf("%d temas con «kyc» en %v", len(got.Topics), time.Since(start))
	if len(got.Topics) == 0 {
		t.Fatal("ningún tema con «kyc»: ¿cambió knowledge/?")
	}
	for _, tp := range got.Topics {
		if !strings.Contains(tp.ID, "kyc") && !strings.Contains(strings.ToLower(tp.Title), "kyc") {
			t.Errorf("%s no contiene «kyc»", tp.ID)
		}
		sources, _ := a.topicSources(tp.ID)
		want := 0
		for _, s := range sources {
			dir, ref, err := a.repoDir(s.Repo)
			if err != nil {
				continue
			}
			blob, err := git(context.Background(), dir, "rev-parse", ref+":"+s.Path)
			if err != nil || strings.TrimSpace(blob) != s.Blob {
				want++
			}
		}
		if tp.Changed != want {
			t.Errorf("%s: %d cambiadas, uno a uno %d", tp.ID, tp.Changed, want)
		}
	}
}
