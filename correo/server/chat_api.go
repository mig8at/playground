package main

// La API de la conversación como chat: el hilo (con su traducción) y los adjuntos.

import (
	"context"
	"fmt"
	"log"
	"mime"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"creditop/my-tools/connectors/gmail"
)

// ChatThread es lo que recibe la interfaz al abrir una conversación.
type ChatThread struct {
	ThreadID      string        `json:"threadId"`
	URL           string        `json:"url"`
	Subject       string        `json:"subject"`
	Messages      []ChatMessage `json:"messages"`
	Pending       []string      `json:"pending"`                  // los que todavía no tienen traducción
	TranslateErr  string        `json:"translateError,omitempty"` // si la traducción falló, por qué
	TranslateWith string        `json:"translateWith"`            // el modelo que traduce
}

func (a *app) serveThread(w http.ResponseWriter, id string, translate bool) {
	if !threadIDRe.MatchString(id) {
		fail(w, http.StatusBadRequest, fmt.Errorf("id de hilo inválido"))
		return
	}
	c, err := a.gmailClient()
	if err != nil {
		fail(w, http.StatusBadGateway, err)
		return
	}
	ctx, cancel := ctxTimeout(time.Minute)
	defer cancel()
	raw, err := c.ThreadFull(ctx, id)
	if err != nil {
		fail(w, http.StatusBadGateway, err)
		return
	}
	t := ChatThread{ThreadID: id, URL: threadURL(c.Email(), id), Messages: chatMessages(raw, c.Email()), TranslateWith: "claude " + translateModel()}
	if len(raw) > 0 {
		t.Subject = raw[0].Subject
	}
	if translate {
		if err := a.translate.translate(t.Messages); err != nil {
			t.TranslateErr = err.Error()
		}
	}
	t.Pending = a.translate.fill(t.Messages)
	if t.Pending == nil {
		t.Pending = []string{}
	}
	writeJSON(w, http.StatusOK, t)
}

func (a *app) serveAttachment(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("message")
	n, err := strconv.Atoi(r.PathValue("n"))
	if !messageIDRe.MatchString(id) || err != nil || n < 0 {
		fail(w, http.StatusBadRequest, fmt.Errorf("adjunto inválido"))
		return
	}
	c, err := a.gmailClient()
	if err != nil {
		fail(w, http.StatusBadGateway, err)
		return
	}
	m, err := a.message(id) // el cuerpo, con la lista de adjuntos (queda en memoria)
	if err != nil {
		fail(w, http.StatusBadGateway, err)
		return
	}
	if n >= len(m.Attachments) {
		fail(w, http.StatusNotFound, fmt.Errorf("el correo no tiene ese adjunto"))
		return
	}
	att := m.Attachments[n]
	ctx, cancel := ctxTimeout(2 * time.Minute)
	defer cancel()
	b, err := c.Attachment(ctx, id, att)
	if err != nil {
		fail(w, http.StatusBadGateway, err)
		return
	}
	ctype := att.MimeType
	if ctype == "" {
		ctype = "application/octet-stream"
	}
	// Lo que puede correr código en este origen (HTML, SVG, XML) siempre se baja; lo demás se abre si se pide.
	disp := "inline"
	if r.URL.Query().Get("download") == "1" || strings.Contains(ctype, "html") || strings.Contains(ctype, "svg") || strings.Contains(ctype, "xml") {
		disp = "attachment"
	}
	w.Header().Set("Content-Type", ctype)
	w.Header().Set("Content-Disposition", mime.FormatMediaType(disp, map[string]string{"filename": att.Filename}))
	// Todo va en un documento aislado, salvo las imágenes y los PDF, que se ven en el panel «Archivos»: Chrome no
	// muestra un PDF con sandbox, y una imagen no corre nada.
	if !strings.HasPrefix(ctype, "image/") && ctype != "application/pdf" || disp == "attachment" {
		w.Header().Set("Content-Security-Policy", "sandbox")
	}
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, max-age=3600")
	_, _ = w.Write(b)
}

// LA LÍNEA DE TIEMPO DE UN SEGUIMIENTO: todos sus hilos juntos, en orden, como un chat de grupo donde cada persona es
// alguien distinto (pedido de Miguel, 2026-12-10: «entrar a Shopify y ver todo lo que se ha hablado»). Cada mensaje
// lleva su hilo; a qué responde se decide dentro de su hilo (chat.go), así que lo que abre una conversación nueva no
// cita nada.

// cachedThread: un hilo entero ya pedido, válido mientras Gmail diga que tiene la misma cantidad de mensajes.
type cachedThread struct {
	count int
	msgs  []gmail.Message
}

// TimelineThread es un hilo de la línea de tiempo: su asunto y su enlace a Gmail.
type TimelineThread struct {
	Subject string `json:"subject"`
	URL     string `json:"url"`
	Count   int    `json:"count"`
}

// Timeline es lo que recibe la interfaz al entrar a un seguimiento.
type Timeline struct {
	Watch         string                    `json:"watch"`
	Name          string                    `json:"name"`
	Messages      []ChatMessage             `json:"messages"`
	Threads       map[string]TimelineThread `json:"threads"`
	Pending       []string                  `json:"pending"`
	TranslateErr  string                    `json:"translateError,omitempty"`
	TranslateWith string                    `json:"translateWith"`
	// Digesting: cuántas conversaciones se están desglosando de fondo para saber qué espera algo tuyo; la interfaz
	// vuelve a pedir el chat al rato.
	Digesting int `json:"digesting"`
}

// fullThread devuelve el hilo entero, del caché si Gmail no dice que cambió.
func (a *app) fullThread(ctx context.Context, c *gmail.Client, id string) ([]gmail.Message, error) {
	n := a.store.threadCount(id)
	a.mu.Lock()
	ct, ok := a.threads[id]
	a.mu.Unlock()
	if ok && n > 0 && ct.count == n {
		return ct.msgs, nil
	}
	msgs, err := c.ThreadFull(ctx, id)
	if err != nil {
		return nil, err
	}
	a.mu.Lock()
	a.threads[id] = cachedThread{count: len(msgs), msgs: msgs}
	a.mu.Unlock()
	return msgs, nil
}

func (a *app) timeline(watch string, translate bool) (Timeline, error) {
	var w *Watch
	for _, x := range a.store.watches() {
		if x.ID == watch {
			w = &x
			break
		}
	}
	if w == nil {
		return Timeline{}, fmt.Errorf("no sigo «%s»", watch)
	}
	c, err := a.gmailClient()
	if err != nil {
		return Timeline{}, err
	}
	t := Timeline{Watch: w.ID, Name: w.Name, Threads: map[string]TimelineThread{}, TranslateWith: "claude " + translateModel()}
	ids := a.store.threadIDs(w.ID)
	results := make([][]gmail.Message, len(ids))
	errs := make([]error, len(ids))
	ctx, cancel := ctxTimeout(time.Minute)
	defer cancel()
	var wg sync.WaitGroup
	sem := make(chan struct{}, 4)
	for i, id := range ids {
		wg.Add(1)
		go func(i int, id string) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			results[i], errs[i] = a.fullThread(ctx, c, id)
		}(i, id)
	}
	wg.Wait()
	for i, id := range ids {
		if errs[i] != nil {
			return Timeline{}, errs[i]
		}
		raw := results[i]
		if len(raw) == 0 {
			continue
		}
		t.Threads[id] = TimelineThread{Subject: raw[0].Subject, URL: threadURL(c.Email(), id), Count: len(raw)}
		msgs := chatMessages(raw, c.Email())
		// Lo que espera algo tuyo, del desglose guardado; si falta o quedó viejo, se arma de fondo.
		g, fresh := a.digest.current(id, raw)
		if !fresh && a.warm(id) {
			t.Digesting++
		}
		var lastMine time.Time
		for _, m := range msgs {
			if m.Mine && m.Date.After(lastMine) {
				lastMine = m.Date
			}
		}
		asks := a.openAsks(g, fresh, lastMine)
		for i := range msgs {
			msgs[i].Attention = asks[msgs[i].ID]
		}
		t.Messages = append(t.Messages, msgs...)
	}
	sort.SliceStable(t.Messages, func(i, j int) bool { return t.Messages[i].Date.Before(t.Messages[j].Date) })
	if translate {
		if err := a.translate.translate(t.Messages); err != nil {
			t.TranslateErr = err.Error()
		}
	}
	t.Pending = a.translate.fill(t.Messages)
	if t.Pending == nil {
		t.Pending = []string{}
	}
	return t, nil
}

func (a *app) serveTimeline(w http.ResponseWriter, watch string, translate bool) {
	t, err := a.timeline(watch, translate)
	if err != nil {
		fail(w, http.StatusBadGateway, err)
		return
	}
	writeJSON(w, http.StatusOK, t)
}

// LO QUE ESPERA ALGO TUYO. El desglose de cada conversación (digest.go) dice, de cada mensaje de ellos, qué te pide y si
// sigue esperando. Acá se lleva al chat (la burbuja con el borde naranja) y al conteo del seguimiento. Se usa sólo lo
// guardado: si falta un desglose o quedó viejo, se arma de fondo (warm) y el chat vuelve a preguntar. Un desglose
// viejo sigue sirviendo mientras no hayas escrito vos después de lo que vio (si escribiste, puede que ya lo hayas
// contestado: sus marcas se callan hasta que se rearme). «Ya está» es la marca «no hace falta responder» del correo.

// openAsks: los mensajes de un desglose guardado que esperan algo tuyo (id → qué te pide). lastMine es la última vez
// que escribiste en el hilo; fresh, si el desglose vale para el hilo tal como está.
func (a *app) openAsks(g Digest, fresh bool, lastMine time.Time) map[string]string {
	if g.Version < digestVersion || len(g.Turns) == 0 {
		return nil
	}
	if !fresh && lastMine.After(g.Turns[len(g.Turns)-1].Date) {
		return nil
	}
	out := map[string]string{}
	for _, t := range g.Turns {
		if t.Open && !t.Mine && t.Ask != "" && !a.store.isNoReply(t.ID) {
			out[t.ID] = t.Ask
		}
	}
	return out
}

// attentionCount: cuántos mensajes del seguimiento esperan algo tuyo, según los desgloses guardados (no gasta modelo).
func (a *app) attentionCount(w WatchView) int {
	n := 0
	seen := map[string]bool{}
	for _, m := range w.Messages {
		if seen[m.ThreadID] {
			continue
		}
		seen[m.ThreadID] = true
		g, ok := a.digest.cached(m.ThreadID)
		if !ok {
			continue
		}
		th := a.store.threadInfo(m.ThreadID)
		fresh := th.Count == 0 || th.Count == g.Count
		n += len(a.openAsks(g, fresh, th.LastMine))
	}
	return n
}

// warmSlots: cuántos desgloses se arman de fondo a la vez (cada uno es un `claude -p` de 20 a 45 s).
var warmSlots = make(chan struct{}, 2)

// warm arma de fondo el desglose de un hilo que no lo tiene al día; devuelve si quedó armándose.
func (a *app) warm(thread string) bool {
	a.mu.Lock()
	if a.warming[thread] {
		a.mu.Unlock()
		return true
	}
	a.warming[thread] = true
	a.mu.Unlock()
	go func() {
		defer func() { a.mu.Lock(); delete(a.warming, thread); a.mu.Unlock() }()
		warmSlots <- struct{}{}
		defer func() { <-warmSlots }()
		c, err := a.gmailClient()
		if err != nil {
			return
		}
		if _, err := a.digest.get(c, thread, false); err != nil {
			log.Printf("correo: el desglose de fondo de %s no salió: %v", thread, err)
		}
	}()
	return true
}
