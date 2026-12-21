package main

import (
	"errors"
	"strings"
	"testing"
	"time"
)

// Un aviso que no sale queda pendiente, y la pasada siguiente que puede avisar los manda juntos en UNO. Fue lo que
// faltó del 14 al 18/11/2026: el avisador del chat perdió el permiso y 7 alertas quedaron sólo en un archivo.
func TestUnsentNoticesWaitAndGoOutTogether(t *testing.T) {
	broken := true
	var sent []string
	n := &notifier{dry: true, Episodes: map[Signal]*episode{}, deliver: func(title, body, route string, sound bool) (string, error) {
		if broken {
			return "", errors.New("sin permiso de avisos")
		}
		sent = append(sent, title+" | "+body)
		return "prueba", nil
	}}
	rules := immediate(defaultRules())
	at := time.Date(2026, 11, 14, 11, 0, 0, 0, bogota)
	alert := &Overview{Rules: rules, Lenders: []Subject{
		{Signal: "lender:12", Kind: "lender", Name: "Prami", State: "alert", Why: "13 errores"},
		{Signal: "lender:201", Kind: "lender", Name: "Crédito 365", State: "alert", Why: "11 errores"},
	}}
	n.observe(alert, at)
	if u := n.unsent(); u == nil || u.Count != 2 || !strings.Contains(u.Error, "permiso") {
		t.Fatalf("pendientes: %+v", u)
	}
	if len(sent) != 0 {
		t.Fatalf("no debía salir nada: %v", sent)
	}

	// Sigue roto: no se duplican (el episodio ya se dio por avisado) y siguen esperando.
	n.observe(alert, at.Add(10*time.Minute))
	if u := n.unsent(); u == nil || u.Count != 2 {
		t.Fatalf("pendientes después de otra pasada rota: %+v", u)
	}

	// Vuelve el permiso: sale UN aviso con los dos, y no quedan pendientes.
	broken = false
	n.observe(alert, at.Add(20*time.Minute))
	if len(sent) != 1 || !strings.Contains(sent[0], "2 avisos atrasados") || !strings.Contains(sent[0], "Prami") || !strings.Contains(sent[0], "Crédito 365") {
		t.Fatalf("lo que salió: %v", sent)
	}
	if n.unsent() != nil {
		t.Fatal("quedaron pendientes después de salir")
	}
}

// «Volvió a lo normal» atrasado no sirve: no se guarda como pendiente.
func TestRecoveredIsNotKeptWhenItFails(t *testing.T) {
	n := &notifier{dry: true, Episodes: map[Signal]*episode{}, deliver: func(string, string, string, bool) (string, error) {
		return "", errors.New("roto")
	}}
	n.send(Notice{Signal: "lender:6", Name: "Entidad", Level: "recovered", Text: "volvió"}, time.Now(), "", false)
	if n.unsent() != nil {
		t.Fatal("un «volvió a lo normal» no debía quedar pendiente")
	}
}

// Un servicio callado no cierra su episodio aunque la hora salga «normal»: 0 líneas no es haber vuelto.
func TestSilentServiceDoesNotRecover(t *testing.T) {
	n := &notifier{dry: true, Episodes: map[Signal]*episode{}}
	rules := defaultRules()
	at := time.Date(2026, 11, 14, 9, 0, 0, 0, bogota)
	n.observe(&Overview{Rules: rules, Liveness: []Subject{{Signal: "logs:x", Name: "x · líneas", State: "alert"}}}, at)
	for i := 1; i <= 12; i++ { // dos horas «normales», pero sin una línea
		n.observe(&Overview{Rules: rules, Liveness: []Subject{{Signal: "logs:x", Name: "x · líneas", State: "ok"}}}, at.Add(time.Duration(i)*10*time.Minute))
	}
	if n.Episodes["logs:x"] == nil {
		t.Fatal("el episodio se cerró con 0 líneas")
	}
	for _, x := range n.notices {
		if x.Level == "recovered" {
			t.Fatalf("avisó que volvió: %+v", x)
		}
	}
	// Vuelve a escribir: ahora sí se cierra.
	for i := 13; i <= 17; i++ {
		n.observe(&Overview{Rules: rules, Liveness: []Subject{{Signal: "logs:x", Name: "x · líneas", State: "ok", Now: Window{Total: 40}}}}, at.Add(time.Duration(i)*10*time.Minute))
	}
	if n.Episodes["logs:x"] != nil {
		t.Fatal("el episodio no se cerró al volver a escribir")
	}
}

// Cero líneas cuando todos los días comparables escribieron a esa hora es alerta, aunque la dispersión sea tan ancha
// que z no llegue (el «volvió a lo normal: escribió 0 líneas; lo normal es 798,5» del 14/11/2026).
func TestZeroLinesWhenEveryComparableDayWrote(t *testing.T) {
	now := time.Date(2026, 11, 18, 10, 0, 0, 0, bogota) // miércoles
	hourly := []int{900, 50, 1200, 30, 800}             // cinco hábiles anteriores, de 9 a 10
	total := map[string]*[bucketsPerDay]int{}
	have := map[string]bool{}
	put := func(day time.Time, perHour int) {
		key := day.Format("2006-01-02")
		arr := &[bucketsPerDay]int{}
		for m := 0; m < 60; m += 5 {
			arr[bucketOf(day.Add(-time.Hour).Add(time.Duration(m)*time.Minute))] = perHour / 12
		}
		total[key], have[key] = arr, true
	}
	day, i := now, 0
	for i < len(hourly) {
		day = day.AddDate(0, 0, -1)
		if restDay(day) {
			continue
		}
		put(day, hourly[i])
		i++
	}
	put(now, 0)
	// Escribió hasta hace una hora (de 8 a 9): el silencio es de esta hora, no un servicio callado hace días, que
	// tiene su propia regla (silence) y ganaría sobre ésta.
	for m := 0; m < 60; m += 5 {
		total[now.Format("2006-01-02")][bucketOf(now.Add(-2*time.Hour).Add(time.Duration(m)*time.Minute))] = 8
	}
	e := evaluator{rules: defaultRules(), data: map[Signal]*series{"logs:x": {total: total}}, have: have, ceils: map[string]float64{}}
	ev := e.eval("logs:x", now)
	if ev.Level != levelAlert || !strings.Contains(ev.Why, "no escribió una línea") {
		t.Fatalf("nivel %d · %s", ev.Level, ev.Why)
	}

	// Si algún día comparable tampoco escribió a esa hora, no se fuerza nada: queda en lo que diga la estadística.
	day, i = now, 0
	for i < len(hourly) {
		day = day.AddDate(0, 0, -1)
		if !restDay(day) {
			i++
		}
	}
	put(day, 0)
	if ev := e.eval("logs:x", now); strings.Contains(ev.Why, "no escribió una línea") {
		t.Fatalf("con un día comparable en cero no debía forzarse: %s", ev.Why)
	}
}

// Reconocer saca el episodio de «Pide atención» hasta que empeora; si empeora, vuelve y avisa.
func TestAckedUntilItGetsWorse(t *testing.T) {
	n := &notifier{dry: true, Episodes: map[Signal]*episode{}}
	rules := immediate(defaultRules())
	rules.Notify.Level = "warn"
	at := time.Date(2026, 11, 18, 9, 0, 0, 0, bogota)
	warn := &Overview{Rules: rules, Services: []Subject{{Signal: "service:x", Name: "x", State: "warn"}}}
	n.observe(warn, at)
	if err := n.ack("service:y", at); err == nil {
		t.Fatal("sin episodio no hay nada que reconocer")
	}
	if err := n.ack("service:x", at); err != nil {
		t.Fatal(err)
	}
	n.observe(warn, at.Add(10*time.Minute))
	if !n.acked()["service:x"] {
		t.Fatal("se perdió el reconocimiento sin empeorar")
	}
	n.observe(&Overview{Rules: rules, Services: []Subject{{Signal: "service:x", Name: "x", State: "alert"}}}, at.Add(20*time.Minute))
	if n.acked()["service:x"] {
		t.Fatal("empeoró y siguió reconocido")
	}
	if last := n.notices[len(n.notices)-1]; last.Level != "alert" {
		t.Fatalf("al empeorar debía avisar: %+v", last)
	}
}

// El aviso del hueco dice cuánto no miró y qué pasó a alerta (sin los comercios que no se siguen), con sonido sólo si
// hubo alertas, y apaga la espera del «volvió a leer».
func TestGapNoticeSummarizesWhatHappened(t *testing.T) {
	var titles, bodies []string
	var sounds []bool
	n := &notifier{dry: true, Episodes: map[Signal]*episode{}, follows: func(Signal) bool { return false },
		deliver: func(title, body, route string, sound bool) (string, error) {
			titles, bodies, sounds = append(titles, title), append(bodies, body), append(sounds, sound)
			return "prueba", nil
		}}
	n.FailingSince, n.StaleNotified = "2026-11-14T15:43:00-05:00", true
	from := time.Date(2026, 11, 14, 15, 43, 0, 0, bogota)
	to := time.Date(2026, 11, 17, 7, 40, 0, 0, bogota)
	g := Gap{From: from.Format(time.RFC3339), To: to.Format(time.RFC3339)}
	n.gap(g, []GapAlert{
		{Signal: "lender:12", Name: "Prami · errores", At: from.Add(24 * time.Hour)},
		{Signal: "merchant:99", Name: "Comercio que no sigo", At: from.Add(25 * time.Hour)},
	}, immediate(defaultRules()).Notify, false, to)
	if len(bodies) != 1 || !strings.Contains(bodies[0], "No miró 2 d") || !strings.Contains(bodies[0], "Prami") ||
		strings.Contains(bodies[0], "no sigo") || !sounds[0] {
		t.Fatalf("aviso: %q · sonido %v", bodies, sounds)
	}
	if n.StaleNotified || n.FailingSince != "" {
		t.Fatal("después del aviso del hueco no debía quedar esperando el «volvió a leer»")
	}
	n.gap(g, nil, immediate(defaultRules()).Notify, false, to)
	if !strings.Contains(bodies[1], "nada pasó a alerta") || sounds[1] {
		t.Fatalf("sin alertas: %q · sonido %v", bodies[1], sounds[1])
	}
}

// Errores dos horas seguidas sobre el mínimo con lo normal en cero: «para mirar», aunque el techo lo deje pasar.
func TestErrorsSustainedOverZero(t *testing.T) {
	now := time.Date(2026, 11, 18, 10, 0, 0, 0, bogota)
	total := map[string]*[bucketsPerDay]int{}
	have := map[string]bool{}
	day := now
	for i := 0; i < 10; {
		day = day.AddDate(0, 0, -1)
		if restDay(day) {
			continue
		}
		key := day.Format("2006-01-02")
		arr := &[bucketsPerDay]int{}
		if i < 3 { // ráfagas de otros días, de tarde (dos horas a 40 por hora): suben el techo por encima de 29
			for m := 0; m < 120; m += 5 {
				arr[bucketOf(time.Date(day.Year(), day.Month(), day.Day(), 15, m, 0, 0, bogota))] = 40 / 12
			}
		}
		total[key], have[key] = arr, true
		i++
	}
	arr := &[bucketsPerDay]int{}
	for m := 0; m < 120; m += 5 { // 29 por hora, de 8 a 10
		arr[bucketOf(now.Add(-2*time.Hour).Add(time.Duration(m)*time.Minute))] = 29 / 12
	}
	arr[bucketOf(now.Add(-5*time.Minute))] += 29 - 12*(29/12)
	arr[bucketOf(now.Add(-65*time.Minute))] += 29 - 12*(29/12)
	total[now.Format("2006-01-02")], have[now.Format("2006-01-02")] = arr, true
	e := evaluator{rules: defaultRules(), data: map[Signal]*series{"service:x": {total: total}}, have: have, ceils: map[string]float64{}}
	ev := e.eval("service:x", now)
	if ev.Level != levelWarn || !strings.Contains(ev.Why, "en la anterior") {
		t.Fatalf("nivel %d · %s", ev.Level, ev.Why)
	}
}

// immediate: las reglas de antes del 2026-12-21 (todo avisa al instante, también de noche y lo repetido), para las
// pruebas que miran otra cosa que el filtro de lo que vale la pena.
func immediate(r Rules) Rules {
	r.Notify.MinStake, r.Notify.ConfirmMinutes, r.Notify.RenotifyHours, r.Notify.SpacingMinutes = 0, 0, 0, 0
	r.Notify.QuietHours, r.Notify.NewMessageMin, r.Notify.Gaps, r.Notify.Recovered = "", 0, true, true
	return r
}

// cockpit: lo que llegó a Cockpit (lo demás quedó en Sentinel, con Quiet).
func cockpit(n *notifier) []Notice {
	var out []Notice
	for _, x := range n.notices {
		if x.Quiet == "" {
			out = append(out, x)
		}
	}
	return out
}

// Lo de un comercio que mueve poca plata no avisa; queda en Sentinel con el motivo, una vez por episodio.
func TestSmallStakeStaysInSentinel(t *testing.T) {
	n := &notifier{dry: true, Episodes: map[Signal]*episode{}}
	rules := defaultRules()
	at := time.Date(2026, 12, 15, 14, 0, 0, 0, bogota)
	o := &Overview{Rules: rules, Steps: []Subject{{Signal: "step:otp@245", Name: "Crediteame · Código OTP", State: "alert", Stake: &Stake{Share: 0.01}}}}
	for i := 0; i < 6; i++ {
		n.observe(o, at.Add(time.Duration(i)*10*time.Minute))
	}
	if len(cockpit(n)) != 0 || len(n.notices) != 1 || !strings.Contains(n.notices[0].Quiet, "mueve 1 %") {
		t.Fatalf("avisos: %+v", n.notices)
	}
}

// Una alerta espera `confirmMinutes`: si vuelve antes, no avisa (queda en Sentinel); si sigue, avisa una vez con el
// porqué adentro.
func TestAlertWaitsForConfirmation(t *testing.T) {
	var bodies []string
	n := &notifier{dry: true, Episodes: map[Signal]*episode{}, deliver: func(title, body, route string, sound bool) (string, error) {
		bodies = append(bodies, title+" | "+body)
		return "prueba", nil
	}}
	rules := defaultRules()
	at := time.Date(2026, 12, 18, 14, 0, 0, 0, bogota)
	see := func(state string, min int) {
		n.observe(&Overview{Rules: rules, Services: []Subject{{Signal: "service:x", Name: "x", State: state, Why: "300 errores"}}}, at.Add(time.Duration(min)*time.Minute))
	}
	see("alert", 0)
	see("alert", 20)
	see("ok", 30) // volvió antes de los 30 min
	see("ok", 70) // y se cierra
	if len(bodies) != 0 || n.Episodes["service:x"] != nil {
		t.Fatalf("no debía avisar: %v", bodies)
	}
	if last := n.notices[len(n.notices)-1]; last.Quiet != "volvió antes de confirmarse" {
		t.Fatalf("debía quedar anotado en Sentinel: %+v", last)
	}
	see("alert", 100)
	n.explained("service:x", "por el despliegue")
	see("alert", 120)
	see("alert", 130)
	see("alert", 140)
	if len(bodies) != 1 || !strings.Contains(bodies[0], "300 errores") || !strings.Contains(bodies[0], "por el despliegue") {
		t.Fatalf("avisos: %v", bodies)
	}
}

// Lo que mueve mucha plata no espera la confirmación.
func TestUrgentStakeDoesNotWait(t *testing.T) {
	n := &notifier{dry: true, Episodes: map[Signal]*episode{}}
	at := time.Date(2026, 12, 18, 12, 37, 0, 0, bogota)
	n.observe(&Overview{Rules: defaultRules(), Steps: []Subject{{Signal: "step:registration@26", Name: "Sonría · Formulario de registro", State: "alert", Stake: &Stake{Share: 0.48}}}}, at)
	if len(cockpit(n)) != 1 {
		t.Fatalf("avisos: %+v", n.notices)
	}
}

// Una señal que ya avisó no vuelve a avisar en `renotifyHours`, aunque el episodio se cierre y se abra.
func TestRenotifyWaits(t *testing.T) {
	n := &notifier{dry: true, Episodes: map[Signal]*episode{}}
	rules := defaultRules()
	at := time.Date(2026, 12, 18, 9, 0, 0, 0, bogota)
	alert := &Overview{Rules: rules, Lenders: []Subject{{Signal: "lender:23", Name: "Welli", State: "alert", Stake: &Stake{Share: 0.27}}}}
	ok := &Overview{Rules: rules, Lenders: []Subject{{Signal: "lender:23", Name: "Welli", State: "ok", Stake: &Stake{Share: 0.27}}}}
	n.observe(alert, at)
	n.observe(ok, at.Add(time.Hour))
	n.observe(ok, at.Add(2*time.Hour)) // se cierra
	n.observe(alert, at.Add(3*time.Hour))
	if got := cockpit(n); len(got) != 1 {
		t.Fatalf("avisó %d veces: %+v", len(got), got)
	}
	n.observe(ok, at.Add(4*time.Hour))
	n.observe(ok, at.Add(5*time.Hour))
	n.observe(alert, at.Add(25*time.Hour)) // otro día
	if got := cockpit(n); len(got) != 2 {
		t.Fatalf("pasadas las 24 h debía avisar: %+v", got)
	}
}

// De noche no avisa: lo que sigue en alerta a las 7 avisa entonces; lo que se cerró queda en Sentinel.
func TestQuietHoursWaitForMorning(t *testing.T) {
	n := &notifier{dry: true, Episodes: map[Signal]*episode{}}
	rules := defaultRules()
	night := time.Date(2026, 12, 18, 22, 39, 0, 0, bogota)
	tripleten := Subject{Signal: "merchant:191", Name: "Tripleten", State: "alert", Stake: &Stake{Share: 0.10}}
	for m := 0; m <= 120; m += 10 {
		n.observe(&Overview{Rules: rules, Merchants: []Subject{tripleten}}, night.Add(time.Duration(m)*time.Minute))
	}
	if len(cockpit(n)) != 0 {
		t.Fatalf("de noche no debía avisar: %+v", n.notices)
	}
	n.observe(&Overview{Rules: rules, Merchants: []Subject{tripleten}}, time.Date(2026, 12, 19, 7, 0, 0, 0, bogota))
	if got := cockpit(n); len(got) != 1 || got[0].At[11:16] != "07:00" {
		t.Fatalf("a la mañana debía avisar: %+v", got)
	}
}

// Lo que confirma en la misma pasada sale en UN aviso; lo que confirma poco después espera `spacingMinutes`.
func TestBurstGoesOutTogether(t *testing.T) {
	var titles []string
	n := &notifier{dry: true, Episodes: map[Signal]*episode{}, deliver: func(title, body, route string, sound bool) (string, error) {
		titles = append(titles, title)
		return "prueba", nil
	}}
	rules := defaultRules()
	at := time.Date(2026, 12, 10, 19, 10, 0, 0, bogota)
	subj := func(sig string) Subject {
		return Subject{Signal: sig, Name: sig, State: "alert", Why: "muchos errores"}
	}
	first := []Subject{subj("service:legacy-backend"), subj("stage:platform")}
	n.observe(&Overview{Rules: rules, Services: first}, at)
	n.observe(&Overview{Rules: rules, Services: first}, at.Add(30*time.Minute))
	if len(titles) != 1 || titles[0] != "Sentinel · 2 alertas" {
		t.Fatalf("avisos: %v", titles)
	}
	both := append(first, subj("service:form-service"))
	n.observe(&Overview{Rules: rules, Services: both}, at.Add(35*time.Minute))
	n.observe(&Overview{Rules: rules, Services: both}, at.Add(50*time.Minute))
	n.observe(&Overview{Rules: rules, Services: both}, at.Add(65*time.Minute)) // confirmada, pero a 35 min del anterior
	if len(titles) != 2 {
		t.Fatalf("avisos: %v", titles)
	}
}

// Un error nuevo avisa desde `newMessageMin` veces, en el mismo episodio.
func TestNewMessageNeedsVolume(t *testing.T) {
	n := &notifier{dry: true, Episodes: map[Signal]*episode{}}
	rules := defaultRules()
	at := time.Date(2026, 12, 15, 18, 53, 0, 0, bogota)
	msg := func(count int) *Overview {
		return &Overview{Rules: rules, NewMessages: []Subject{{Signal: "newmsg:legacy-backend#7f", Name: "legacy-backend · error nuevo", State: "alert", Now: Window{Total: count}}}}
	}
	n.observe(msg(11), at)
	n.observe(msg(14), at.Add(30*time.Minute))
	if len(cockpit(n)) != 0 {
		t.Fatalf("con 14 no debía avisar: %+v", n.notices)
	}
	n.observe(msg(40), at.Add(40*time.Minute))
	n.observe(msg(60), at.Add(70*time.Minute))
	if len(cockpit(n)) != 1 {
		t.Fatalf("con 60 debía avisar: %+v", n.notices)
	}
}

// El hueco de la noche queda en Sentinel; con `notify.gaps`, va a Cockpit como antes.
func TestGapStaysInSentinelByDefault(t *testing.T) {
	n := &notifier{dry: true, Episodes: map[Signal]*episode{}}
	g := Gap{From: "2026-12-20T22:39:00-05:00", To: "2026-12-21T08:10:00-05:00"}
	n.gap(g, nil, defaultRules().Notify, false, time.Date(2026, 12, 21, 8, 10, 0, 0, bogota))
	if len(cockpit(n)) != 0 || len(n.notices) != 1 || n.notices[0].Level != "gap" {
		t.Fatalf("avisos: %+v", n.notices)
	}
}

func TestQuietHour(t *testing.T) {
	for _, c := range []struct {
		spec string
		hour int
		want bool
	}{{"21-7", 22, true}, {"21-7", 3, true}, {"21-7", 7, false}, {"21-7", 20, false}, {"1-5", 2, true}, {"1-5", 6, false}, {"", 3, false}, {"x", 3, false}} {
		if got := quietHour(c.spec, time.Date(2026, 12, 21, c.hour, 0, 0, 0, bogota)); got != c.want {
			t.Errorf("%q a las %d: %v", c.spec, c.hour, got)
		}
	}
}
