package main

// La API de la conversación como chat: el hilo (con su traducción) y los adjuntos.

import (
	"fmt"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"time"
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
	w.Header().Set("Content-Security-Policy", "sandbox")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, max-age=3600")
	_, _ = w.Write(b)
}
