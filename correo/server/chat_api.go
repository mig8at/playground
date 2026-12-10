package main

// La API de la conversación como chat: el hilo (con su traducción) y los adjuntos.

import (
	"context"
	"fmt"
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
		t.Messages = append(t.Messages, chatMessages(raw, c.Email())...)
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
