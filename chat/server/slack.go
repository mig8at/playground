package main

/* SLACK: TUS MENCIONES, COMO UNA CONVERSACIÓN MÁS. No es el chat del playground: es una sección aparte del sidebar
 * que junta lo que te nombra en Slack (`<@tu id>`), en cualquier canal, grupo o directo que puedas ver, y lo muestra
 * como burbujas, la más nueva abajo. Sólo lee: contestar es en Slack («Abrir en Slack» lleva al mensaje).
 *
 * Lo busca este servidor cada 2 minutos con search.messages y el token de USUARIO del conector (SLACK_USER_TOKEN en
 * connectors/.env), que necesita el permiso search:read; sin él, la sección dice qué falta y cómo se agrega. Lo
 * encontrado se guarda en slack-mentions.json, al lado del historial, con hasta dónde leíste. Lo nuevo avisa por
 * lib/notice como una mención del chat (importante), con la misma configuración de avisos del chat.
 */

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	sysnotice "creditop/my-tools/lib/notice"

	"creditop/my-tools/connectors/slack"
)

// slackKeep: cuántas menciones se guardan (las más nuevas).
const slackKeep = 400

type slackMention struct {
	ID        string `json:"id"` // canal/ts
	TS        string `json:"ts"`
	Time      string `json:"time"` // RFC 3339
	Text      string `json:"text"` // ya traducido: @nombres, #canales y enlaces [texto](url)
	Author    string `json:"author"`
	AuthorID  string `json:"authorId,omitempty"`
	Avatar    string `json:"avatar,omitempty"`
	Channel   string `json:"channel"` // «#general», «Ana» (directo) o «grupo directo»
	ChannelID string `json:"channelId"`
	Kind      string `json:"kind"` // channel · private · im · mpim
	Permalink string `json:"permalink,omitempty"`
}

type slackFile struct {
	Me       string         `json:"me,omitempty"`
	Team     string         `json:"team,omitempty"`
	TeamURL  string         `json:"teamUrl,omitempty"`
	ReadTS   string         `json:"readTs,omitempty"`
	Mentions []slackMention `json:"mentions"`
}

type slackStore struct {
	mu        sync.Mutex
	path      string
	data      slackFile
	loaded    bool // ya hubo una búsqueda buena: desde ahí, lo nuevo avisa
	err       string
	needs     string // el permiso que falta
	noToken   bool
	checkedAt time.Time
	people    map[string]*slack.Profile
	busy      sync.Mutex
}

var slackMentions = &slackStore{people: map[string]*slack.Profile{}}

func (s *slackStore) load(dir string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.path = filepath.Join(dir, "slack-mentions.json")
	b, err := os.ReadFile(s.path)
	if err != nil {
		return
	}
	if err := json.Unmarshal(b, &s.data); err != nil {
		log.Printf("slack: %s ilegible: %v", s.path, err)
	}
	// Lo que ya estaba en disco no vuelve a avisar.
	s.loaded = len(s.data.Mentions) > 0
}

func (s *slackStore) saveLocked() {
	if s.path == "" {
		return
	}
	b, err := json.MarshalIndent(s.data, "", " ")
	if err == nil {
		err = writeAtomic(s.path, b)
	}
	if err != nil {
		log.Printf("slack: no pude guardar %s: %v", s.path, err)
	}
}

func slackEvery() time.Duration {
	if d, err := time.ParseDuration(os.Getenv("CHAT_SLACK_EVERY")); err == nil && d >= 30*time.Second {
		return d
	}
	return 2 * time.Minute
}

func (s *slackStore) run() {
	for {
		ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
		s.refresh(ctx)
		cancel()
		time.Sleep(slackEvery())
	}
}

// refresh busca de nuevo; una a la vez (el recolector y el botón «Actualizar» no se pisan).
func (s *slackStore) refresh(ctx context.Context) {
	s.busy.Lock()
	defer s.busy.Unlock()
	fresh, err := s.fetch(ctx)
	s.mu.Lock()
	s.checkedAt = time.Now()
	s.needs, s.noToken, s.err = "", false, ""
	var scope *slack.ScopeError
	switch {
	case errors.As(err, &scope):
		s.needs = scope.Needed
	case errors.Is(err, slack.ErrNoUserToken):
		s.noToken = true
	case err != nil:
		s.err = err.Error()
	}
	s.mu.Unlock()
	if len(fresh) > 0 {
		notifySlack(fresh)
	}
}

// fetch trae las menciones y devuelve las nuevas que hay que avisar.
func (s *slackStore) fetch(ctx context.Context) ([]slackMention, error) {
	cfg, err := slack.LoadConfig()
	if err != nil {
		return nil, err
	}
	c, err := cfg.User()
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	me := s.data.Me
	s.mu.Unlock()
	if me == "" {
		who, err := c.WhoAmI(ctx)
		if err != nil {
			return nil, err
		}
		s.mu.Lock()
		s.data.Me, s.data.Team, s.data.TeamURL = who.UserID, who.Team, who.URL
		me = who.UserID
		s.mu.Unlock()
	}
	matches, err := c.SearchMessages(ctx, "<@"+me+">", 100)
	if err != nil {
		return nil, err
	}
	got := make([]slackMention, 0, len(matches))
	for _, m := range matches {
		if m.User == me {
			continue // lo que escribiste vos nombrándote no es una mención
		}
		got = append(got, s.mention(ctx, c, m))
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	seen := map[string]bool{}
	for _, m := range s.data.Mentions {
		seen[m.ID] = true
	}
	var fresh []slackMention
	byID := map[string]slackMention{}
	for _, m := range s.data.Mentions {
		byID[m.ID] = m
	}
	for _, m := range got {
		if !seen[m.ID] {
			fresh = append(fresh, m)
		}
		byID[m.ID] = m // lo editado se actualiza
	}
	all := make([]slackMention, 0, len(byID))
	for _, m := range byID {
		all = append(all, m)
	}
	sort.Slice(all, func(i, j int) bool { return tsLess(all[i].TS, all[j].TS) })
	if len(all) > slackKeep {
		all = all[len(all)-slackKeep:]
	}
	s.data.Mentions = all
	// La primera vez, lo que ya había queda leído: la sección no arranca con cien menciones viejas sin leer.
	if !s.loaded {
		if s.data.ReadTS == "" && len(all) > 0 {
			s.data.ReadTS = all[len(all)-1].TS
		}
		fresh = nil
		s.loaded = true
	}
	var unread []slackMention
	for _, m := range fresh {
		if tsLess(s.data.ReadTS, m.TS) {
			unread = append(unread, m)
		}
	}
	s.saveLocked()
	return unread, nil
}

// mention traduce un resultado de Slack a lo que muestra la interfaz.
func (s *slackStore) mention(ctx context.Context, c *slack.Client, m slack.SearchMatch) slackMention {
	out := slackMention{ID: m.Channel.ID + "/" + m.TS, TS: m.TS, Time: tsTime(m.TS), ChannelID: m.Channel.ID,
		Permalink: m.Permalink, Author: m.Username, AuthorID: m.User}
	if p := s.person(ctx, c, m.User); p != nil {
		out.Author, out.Avatar = p.Name, p.Image
	}
	switch {
	case m.Channel.IsIM:
		out.Kind = "im"
		out.Channel = "directo"
		if p := s.person(ctx, c, m.Channel.Name); p != nil {
			out.Channel = p.Name
		}
	case m.Channel.IsMPIM:
		out.Kind, out.Channel = "mpim", "grupo directo"
	case m.Channel.IsPrivate || m.Channel.IsGroup:
		out.Kind, out.Channel = "private", "#"+m.Channel.Name
	default:
		out.Kind, out.Channel = "channel", "#"+m.Channel.Name
	}
	out.Text = slackText(m.Text, func(id string) string {
		if p := s.person(ctx, c, id); p != nil {
			return p.Name
		}
		return ""
	})
	return out
}

// person: el nombre y la foto de alguien, con caché (users.info).
func (s *slackStore) person(ctx context.Context, c *slack.Client, id string) *slack.Profile {
	if id == "" || !strings.HasPrefix(id, "U") && !strings.HasPrefix(id, "W") {
		return nil
	}
	s.mu.Lock()
	p, ok := s.people[id]
	s.mu.Unlock()
	if ok {
		return p
	}
	p, err := c.UserProfile(ctx, id)
	if err != nil {
		p = nil
	}
	s.mu.Lock()
	s.people[id] = p
	s.mu.Unlock()
	return p
}

var (
	slackLinkRe = regexp.MustCompile(`<([^<>]+)>`)
)

// slackText pasa el formato de Slack a texto: `<@U1>` → @Ana, `<#C1|general>` → #general, `<!here>` → @here,
// `<https://x|texto>` → [texto](https://x). Lo demás queda como vino (con *negrita* y `código` de Slack).
func slackText(raw string, name func(id string) string) string {
	out := slackLinkRe.ReplaceAllStringFunc(raw, func(tok string) string {
		inner := tok[1 : len(tok)-1]
		target, label, _ := strings.Cut(inner, "|")
		switch {
		case strings.HasPrefix(target, "@"):
			if label != "" {
				return "@" + strings.TrimPrefix(label, "@")
			}
			if n := name(target[1:]); n != "" {
				return "@" + n
			}
			return "@" + target[1:]
		case strings.HasPrefix(target, "#"):
			if label != "" {
				return "#" + label
			}
			return "#canal"
		case strings.HasPrefix(target, "!subteam^"):
			if label != "" {
				return label
			}
			return "@grupo"
		case strings.HasPrefix(target, "!"):
			if label != "" {
				return label
			}
			return "@" + strings.TrimPrefix(target, "!")
		case strings.HasPrefix(target, "mailto:"):
			if label != "" {
				return label
			}
			return strings.TrimPrefix(target, "mailto:")
		case strings.HasPrefix(target, "http://") || strings.HasPrefix(target, "https://"):
			if label != "" && label != target {
				return "[" + label + "](" + target + ")"
			}
			return target
		}
		return tok
	})
	return strings.NewReplacer("&lt;", "<", "&gt;", ">", "&amp;", "&").Replace(out)
}

func tsFloat(ts string) float64 {
	f, _ := strconv.ParseFloat(ts, 64)
	return f
}

func tsLess(a, b string) bool { return tsFloat(a) < tsFloat(b) }

func tsTime(ts string) string {
	f := tsFloat(ts)
	if f == 0 {
		return ""
	}
	sec := int64(f)
	return time.Unix(sec, int64((f-float64(sec))*1e9)).UTC().Format(time.RFC3339)
}

// ── la vista ──

type slackView struct {
	Configured bool           `json:"configured"`
	NeedsScope string         `json:"needsScope,omitempty"`
	Error      string         `json:"error,omitempty"`
	Me         string         `json:"me,omitempty"`
	Team       string         `json:"team,omitempty"`
	TeamURL    string         `json:"teamUrl,omitempty"`
	CheckedAt  string         `json:"checkedAt,omitempty"`
	ReadTS     string         `json:"readTs,omitempty"`
	Unread     int            `json:"unread"`
	Mentions   []slackMention `json:"mentions"`
}

func (s *slackStore) view() slackView {
	s.mu.Lock()
	defer s.mu.Unlock()
	v := slackView{Configured: !s.noToken, NeedsScope: s.needs, Error: s.err, Me: s.data.Me, Team: s.data.Team,
		TeamURL: s.data.TeamURL, ReadTS: s.data.ReadTS, Mentions: s.data.Mentions}
	if v.Mentions == nil {
		v.Mentions = []slackMention{}
	}
	if !s.checkedAt.IsZero() {
		v.CheckedAt = s.checkedAt.UTC().Format(time.RFC3339)
	}
	for _, m := range s.data.Mentions {
		if tsLess(s.data.ReadTS, m.TS) {
			v.Unread++
		}
	}
	return v
}

// markRead corre la marca hasta ts (o hasta la última, si ts está vacío). Nunca la mueve hacia atrás.
func (s *slackStore) markRead(ts string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if ts == "" && len(s.data.Mentions) > 0 {
		ts = s.data.Mentions[len(s.data.Mentions)-1].TS
	}
	if ts != "" && tsLess(s.data.ReadTS, ts) {
		s.data.ReadTS = ts
		s.saveLocked()
	}
}

// notifySlack: cada mención nueva, como una mención del chat (importante). Respeta el «avisar» y la vista previa
// de la configuración del chat; el silencio lo pone Cockpit.
func notifySlack(fresh []slackMention) {
	st := readNotifySettings()
	if !st.Enabled || watching("slack") {
		return
	}
	for _, m := range fresh {
		body := "Te mencionó en Slack"
		if st.Preview {
			body = m.Text
		}
		n := sysnotice.Notice{App: "chat", Title: fmt.Sprintf("%s · %s", m.Author, m.Channel), Body: body,
			URL: slackURL(), Group: "creditop-chat-slack", Important: true, Sound: st.Sound}
		if _, err := sysnotice.Send(n); err != nil {
			log.Printf("aviso de Slack: %v", err)
		}
	}
}

func slackURL() string {
	base := os.Getenv("CHAT_UI_URL")
	if base == "" {
		base = "cockpit://chat/"
	}
	return base + "#/server/slack"
}

func registerSlack(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/slack", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, slackMentions.view())
	})
	mux.HandleFunc("POST /api/slack/refresh", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
		defer cancel()
		slackMentions.refresh(ctx)
		writeJSON(w, http.StatusOK, slackMentions.view())
	})
	mux.HandleFunc("POST /api/slack/read", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			TS string `json:"ts"`
		}
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&body)
		slackMentions.markRead(body.TS)
		writeJSON(w, http.StatusOK, slackMentions.view())
	})
}
