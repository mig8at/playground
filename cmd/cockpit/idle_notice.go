// bin/cockpit top --notify: un aviso en la campana por lo que lleva DÍAS sin uso (Miguel, 2026-12-17: el Monitor ya lo
// detecta, pero sólo si lo abrís; ese día un vite de legacy-application llevaba diez días quemando CPU sin que nadie lo
// viera). Lo llama Cockpit cada hora (main.rs, `idle_watch`). Avisa UNA vez por cosa y la vuelve a nombrar recién a la
// semana si sigue ahí: lo avisado queda en `monitor/notified.json`, al lado de lo que mide el monitor.
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"creditop/my-tools/lib/notice"
)

const (
	idleNoticeAfter = 3 * 24 * time.Hour // desde cuándo merece un aviso
	idleNoticeAgain = 7 * 24 * time.Hour // cuándo se vuelve a nombrar lo que sigue ahí
)

func idleNoticeFile() string {
	return filepath.Join(filepath.Dir(usageDir()), "monitor", "notified.json")
}

func idleKey(i topIdle) string { return i.Kind + "|" + i.Group + "|" + i.Name }

// idleToNotify: de lo que está sin uso, lo que lleva 3 días o más y no se avisó en la última semana. Devuelve también
// el estado nuevo: sólo lo que sigue sin uso (lo que volvió a usarse o se apagó se olvida, y si vuelve, se avisa).
func idleToNotify(list []topIdle, sent map[string]int64, now time.Time) ([]topIdle, map[string]int64) {
	next := map[string]int64{}
	var out []topIdle
	for _, i := range list {
		if time.Duration(i.ForMs)*time.Millisecond < idleNoticeAfter {
			continue
		}
		k := idleKey(i)
		if at, ok := sent[k]; ok && now.Sub(time.UnixMilli(at)) < idleNoticeAgain {
			next[k] = at
			continue
		}
		next[k] = now.UnixMilli()
		out = append(out, i)
	}
	sort.Slice(out, func(a, b int) bool { return out[a].ForMs > out[b].ForMs })
	return out, next
}

func idleNoticeText(list []topIdle) (title, body string) {
	if len(list) == 1 {
		title = fmt.Sprintf("%s lleva %s sin uso", list[0].Name, ago(list[0].ForMs))
	} else {
		title = fmt.Sprintf("%d cosas llevan días sin uso", len(list))
	}
	var lines []string
	for _, i := range list {
		what := "sin tráfico"
		if i.Kind == "process" {
			what = "suelto"
		}
		line := fmt.Sprintf("%s (%s) · %s %s", i.Name, i.Group, what, ago(i.ForMs))
		if i.MemMB >= 1 {
			line += " · " + mem(i.MemMB)
		}
		lines = append(lines, line)
	}
	return title, strings.Join(lines, "\n")
}

func notifyIdle(list []topIdle) int {
	path := idleNoticeFile()
	sent := map[string]int64{}
	if b, err := os.ReadFile(path); err == nil {
		_ = json.Unmarshal(b, &sent)
	}
	out, next := idleToNotify(list, sent, time.Now())
	if len(out) > 0 {
		title, body := idleNoticeText(out)
		via, err := notice.Send(notice.Notice{App: "monitor", Title: title, Body: body, URL: "cockpit://monitor/",
			Group: "monitor-idle", Replace: true})
		if err != nil {
			fmt.Fprintln(os.Stderr, "cockpit top --notify:", err)
			return 1
		}
		fmt.Printf("%s %s: %s\n", time.Now().Format("2006-01-02 15:04"), via, title)
	}
	if b, err := json.Marshal(next); err == nil {
		_ = os.MkdirAll(filepath.Dir(path), 0o755)
		tmp := path + ".tmp"
		if os.WriteFile(tmp, b, 0o644) == nil {
			_ = os.Rename(tmp, path)
		}
	}
	return 0
}
