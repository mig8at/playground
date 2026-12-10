package main

// LA CONVERSACIÓN COMO CHAT. Gmail da cada correo entero: lo que escribió esa persona, más lo citado del anterior, más
// (en Zendesk) el historial completo del ticket, más firmas y bloques de reenvío. Para leerlo como un chat hace falta,
// de cada correo, SÓLO lo que dijo quien lo escribió, quién lo dijo de verdad y a qué contesta:
//
//   - el texto propio (ownText): sin lo citado («El … escribió:», «On … wrote:», líneas con «>»), sin la firma («-- »)
//     y, en los avisos de un ticket (Zendesk de VTEX, el soporte de Shopify), sólo el comentario nuevo, que va entre
//     las primeras dos rayas, sin el encabezado «Your request # has been updated».
//   - el autor: en un aviso de ticket lo dice la línea «Nombre, fecha» del comentario (un comentario tuyo hecho en la
//     web del ticket llega desde Zendesk, pero es tuyo); en un reenvío («---------- Forwarded message ---------»), el
//     «De:» de adentro (Shopify App Store), con quien lo reenvió aparte (Viviana) y sin su firma.
//   - a qué responde (replyTo): por In-Reply-To si apunta a un mensaje del hilo que tiene sentido; si no, el último
//     mensaje de la otra parte. Zendesk pone en In-Reply-To siempre el mismo correo viejo tuyo, así que ahí no sirve.
//   - los enlaces: Gmail los deja como «texto <https://…>»; se sacan del texto a una lista y quedan marcas ⟦n⟧ en su
//     lugar, que la interfaz pinta como un enlace y la traducción respeta.

import (
	"regexp"
	"strings"
	"time"
	"unicode"

	"golang.org/x/text/unicode/norm"

	"creditop/my-tools/connectors/gmail"
)

// Forward dice que el mensaje llegó reenviado: quién lo reenvió y lo que escribió arriba, si algo.
type Forward struct {
	By      string `json:"by"`      // el nombre corto de quien lo reenvió («Viviana»)
	ByFull  string `json:"byFull"`  // el remitente entero del correo de Gmail
	Note    string `json:"note"`    // lo que escribió al reenviarlo («Psi»), sin firma
	Subject string `json:"subject"` // el asunto original
}

// ChatMessage es un mensaje de la conversación, listo para una burbuja.
type ChatMessage struct {
	ID       string `json:"id"`
	ThreadID string `json:"threadId"`
	// Attention: lo que este mensaje te pide y sigue esperando (del desglose, chat_api.go); vacío si no espera nada.
	Attention   string             `json:"attention,omitempty"`
	Name        string             `json:"name"`    // quién lo dijo, para la burbuja
	Address     string             `json:"address"` // su correo, si se sabe
	From        string             `json:"from"`    // el From de Gmail, tal cual
	Mine        bool               `json:"mine"`
	Date        time.Time          `json:"date"`
	Subject     string             `json:"subject"`
	Text        string             `json:"text"`  // lo que dijo, con marcas ⟦n⟧ en los enlaces
	Links       []string           `json:"links"` // los enlaces de esas marcas, desde ⟦1⟧
	Lang        string             `json:"lang"`  // «es» o «en»: el español no se traduce
	ReplyTo     string             `json:"replyTo,omitempty"`
	Forwarded   *Forward           `json:"forwarded,omitempty"`
	Attachments []gmail.Attachment `json:"attachments,omitempty"`
	// La traducción al español (translate.go): vacía si ya está en español o si todavía no se tradujo.
	Spanish string `json:"spanish,omitempty"`
}

var (
	// «El mié, 9 dic 2026 a las 14:15, Juan Alzate (VTEX) (<\nsupport@…>) escribió:» puede ocupar dos líneas.
	quoteHeadRe = regexp.MustCompile(`(?m)^(On [^\n]{3,200}(\n[^\n]{0,200})?wrote:|El [^\n]{3,200}(\n[^\n]{0,200})?escribió:|-{3,} ?Original Message ?-{3,}|De: [^\n]+\n(Enviado|Sent|Fecha|Date): )`)
	quotedRe    = regexp.MustCompile(`(?m)^>.*$\n?`)
	sigRe       = regexp.MustCompile(`(?m)^-- ?$`)
	ruleRe      = regexp.MustCompile(`(?m)^[ \t]*-{20,}[ \t]*$`)
	forwardRe   = regexp.MustCompile(`(?m)^[ \t]*-{5,} ?(Forwarded message|Mensaje reenviado) ?-{5,}[ \t]*$`)
	fwdFieldRe  = regexp.MustCompile(`^(De|From|Date|Fecha|Subject|Asunto|To|Para|Cc|CC):\s*(.*)$`)
	// La línea del autor de un comentario de ticket: «Juan Alzate, Dec 9, 2026, 20:27 GMT-3».
	ticketAuthorRe = regexp.MustCompile(`^(.{1,80}?), [A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2}`)
	linkBreakRe    = regexp.MustCompile(`[ \t]*\n[ \t]*(<https?://[^>\s]+>)`)
	anyLinkRe      = regexp.MustCompile(`!\[[^\]\n]*\]\((https?://[^)\s]+)\)|\[([^\]\n]{1,200})\]\((https?://[^)\s]+)\)|<(https?://[^>\s]+)>`)
	imageTagRe     = regexp.MustCompile(`(?m)^\[image: [^\]]*\]\s*$\n?`)
	htmlTailRe     = regexp.MustCompile(`(?m)^\s*<(div|p|table|span|strong)[\s>]`)
	blankRunRe     = regexp.MustCompile(`\n[ \t]*\n[ \t\n]*`)
	markOnlyRe     = regexp.MustCompile(`(?m)^[ \t]*(⟦\d+⟧[ \t.,]*)+$`)
)

// cleanQuoted saca lo citado de una respuesta: desde «El … escribió:» (o «On … wrote:») hacia abajo, y las líneas «>».
func cleanQuoted(s string) string {
	if loc := quoteHeadRe.FindStringIndex(s); loc != nil {
		s = s[:loc[0]]
	}
	return quotedRe.ReplaceAllString(s, "")
}

// cutSignature corta en el separador de firma («-- » solo en su línea).
func cutSignature(s string) string {
	if loc := sigRe.FindStringIndex(s); loc != nil {
		return s[:loc[0]]
	}
	return s
}

// ticketComment: si el correo es un aviso de ticket (un encabezado corto, una raya larga, el comentario nuevo, otra
// raya y el historial), devuelve el comentario nuevo y su autor. Si no, ok es false.
func ticketComment(body string) (author, text string, ok bool) {
	locs := ruleRe.FindAllStringIndex(body, -1)
	if len(locs) == 0 || locs[0][0] > 400 {
		return "", "", false
	}
	end := len(body)
	if len(locs) > 1 {
		end = locs[1][0]
	}
	text = strings.TrimSpace(body[locs[0][1]:end])
	if first, rest, found := strings.Cut(text, "\n"); found || first != "" {
		if m := ticketAuthorRe.FindStringSubmatch(strings.TrimSpace(first)); m != nil {
			author, text = strings.TrimSpace(m[1]), strings.TrimSpace(rest)
		}
	}
	// El soporte de Shopify cola el comentario anterior en HTML crudo («<div style=…>») y su número de ticket.
	if loc := htmlTailRe.FindStringIndex(text); loc != nil {
		text = text[:loc[0]]
	}
	return author, dropEcho(author, strings.TrimSpace(text)), true
}

// greetingRe: el saludo que abre un mensaje («Hi Juan,», «Hola Miguel, ¿cómo estás?»), con el nombre saludado.
var greetingRe = regexp.MustCompile(`(?i)^(?:hi|hello|hey|dear|hola|buen[oa]s(?:\s+(?:días|tardes|noches))?|good\s+(?:morning|afternoon|evening))[\s,]+([\p{L}]+)`)

var paragraphRe = regexp.MustCompile(`\n[ \t]*\n`)

// dropEcho: un agente de Zendesk a veces pega arriba de su comentario el mensaje al que contesta (medido en VTEX, el
// 2026-11-20: Juan empezó con «Hi Juan, We tried to open…», una copia del correo de Miguel, y abajo «Hi Miguel, good
// afternoon…»). Si el comentario abre saludando a su propio autor, se corta hasta el primer párrafo que saluda a otro.
// Si no hay un segundo saludo, queda entero: mejor la copia que perder lo que dijo.
func dropEcho(author, text string) string {
	words := strings.Fields(author)
	if len(words) == 0 {
		return text
	}
	first := fold(words[0])
	m := greetingRe.FindStringSubmatch(strings.TrimSpace(text))
	if m == nil || fold(m[1]) != first {
		return text
	}
	paras := paragraphRe.Split(text, -1)
	for i := 1; i < len(paras); i++ {
		if g := greetingRe.FindStringSubmatch(strings.TrimSpace(paras[i])); g != nil && fold(g[1]) != first {
			return strings.TrimSpace(strings.Join(paras[i:], "\n\n"))
		}
	}
	return text
}

// unwrapForward: si el correo es un reenvío, separa la nota de quien reenvió, los datos del original y su texto.
func unwrapForward(body string) (note, from, subject, inner string, ok bool) {
	loc := forwardRe.FindStringIndex(body)
	if loc == nil {
		return "", "", "", "", false
	}
	note = strings.TrimSpace(cutSignature(body[:loc[0]]))
	lines := strings.Split(strings.TrimLeft(body[loc[1]:], "\r\n"), "\n")
	i := 0
	for ; i < len(lines); i++ {
		l := strings.TrimSpace(lines[i])
		if l == "" {
			break
		}
		m := fwdFieldRe.FindStringSubmatch(l)
		if m == nil {
			break
		}
		switch m[1] {
		case "De", "From":
			from = m[2]
		case "Subject", "Asunto":
			subject = m[2]
		}
	}
	inner = strings.Join(lines[i:], "\n")
	// La firma de quien reenvió queda al final, después de lo reenviado.
	inner = cutSignature(inner)
	return note, from, subject, inner, true
}

// ownRaw deja sólo lo que dijo quien escribió el correo, con los enlaces como vinieron.
func ownRaw(body string) string {
	s := strings.ReplaceAll(body, "\r\n", "\n")
	if note, from, _, inner, ok := unwrapForward(s); ok {
		head := "[Reenviado de " + from + "]"
		if note != "" {
			head = note + "\n\n" + head
		}
		return head + "\n\n" + strings.TrimSpace(inner)
	}
	if _, t, ok := ticketComment(s); ok {
		return t
	}
	return strings.TrimSpace(cutSignature(cleanQuoted(s)))
}

// ownText es ownRaw con los enlaces sacados a una lista (marcas ⟦n⟧).
func ownText(body string) (string, []string) { return tidy(ownRaw(body)) }

// tidy saca las imágenes y pasa a marcas ⟦n⟧ los enlaces que Gmail escribe aparte («texto <https://…>») y los de
// Markdown de Zendesk («[texto](https://…)», «![](https://…)»). Una URL escrita a la vista se queda como está: es
// contenido (la interfaz la vuelve enlace). Una línea que es sólo marcas (el logo, los iconos del pie) se va.
func tidy(s string) (string, []string) {
	s = imageTagRe.ReplaceAllString(s, "")
	var links []string
	index := map[string]int{}
	mark := func(u string) string {
		n, seen := index[u]
		if !seen {
			links = append(links, u)
			n = len(links)
			index[u] = n
		}
		return "⟦" + itoa(n) + "⟧"
	}
	// «texto\n<https://…>»: Gmail parte la línea antes del enlace; la marca vuelve a quedar pegada al texto.
	s = linkBreakRe.ReplaceAllString(s, " $1")
	// Una sola pasada, para que las marcas queden numeradas en el orden en que aparecen.
	s = anyLinkRe.ReplaceAllStringFunc(s, func(m string) string {
		g := anyLinkRe.FindStringSubmatch(m)
		switch {
		case g[1] != "": // ![](url): una imagen de Zendesk
			return "(imagen " + mark(g[1]) + ")"
		case g[3] != "": // [texto](url)
			if g[2] == g[3] {
				return g[3] // [https://x](https://x): la URL a la vista
			}
			return g[2] + " " + mark(g[3])
		default: // <url>
			return mark(g[4])
		}
	})
	s = markOnlyRe.ReplaceAllString(s, "")
	s = blankRunRe.ReplaceAllString(s, "\n\n")
	return strings.TrimSpace(s), links
}

// displayName: «"Juan Alzate (VTEX)" <support@…>» → «Juan Alzate (VTEX)» y «support@…».
func displayName(from string) (name, addr string) {
	from = strings.TrimSpace(from)
	if i := strings.LastIndex(from, "<"); i >= 0 {
		name = strings.Trim(strings.TrimSpace(from[:i]), `"`)
		addr = strings.TrimSuffix(strings.TrimSpace(from[i+1:]), ">")
	} else {
		addr = from
	}
	if name == "" {
		name = addr
	}
	return name, strings.ToLower(addr)
}

// shortName: el nombre por el que se conoce a alguien. «Erika Viviana Gómez Torres» con viviana@… es «Viviana».
func shortName(name, addr string) string {
	local := fold(strings.SplitN(addr, "@", 2)[0])
	words := strings.Fields(name)
	for _, w := range words {
		if fold(w) == local {
			return w
		}
	}
	if len(words) > 0 {
		return words[0]
	}
	return name
}

// fold pasa a minúsculas sin tildes, para comparar nombres.
func fold(s string) string {
	var b strings.Builder
	for _, r := range norm.NFD.String(strings.ToLower(s)) {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}

var (
	spanishWords = wordSet("el la de que y para con los las por gracias una es en del se no su hola saludos")
	englishWords = wordSet("the and you to is we your please of for this that with it are thanks hi hello")
	wordRe       = regexp.MustCompile(`\p{L}+`)
)

func wordSet(words string) map[string]bool {
	set := map[string]bool{}
	for _, w := range strings.Fields(words) {
		set[w] = true
	}
	return set
}

// language: «es» si tiene más palabras comunes del español que del inglés; si no, «en». Lo que no es español se
// traduce, así que con poco texto se prefiere «en» sólo si hay alguna palabra inglesa.
func language(s string) string {
	spanish, english := 0, 0
	for _, w := range wordRe.FindAllString(strings.ToLower(s), 2000) {
		if spanishWords[w] {
			spanish++
		}
		if englishWords[w] {
			english++
		}
	}
	if english > spanish {
		return "en"
	}
	return "es"
}

// chatMessages arma la conversación a partir del hilo de Gmail (con cuerpos).
func chatMessages(msgs []gmail.Message, me string) []ChatMessage {
	me = strings.ToLower(me)
	out := make([]ChatMessage, 0, len(msgs))
	for _, m := range msgs {
		body := strings.ReplaceAll(m.Body, "\r\n", "\n")
		name, addr := displayName(m.From)
		c := ChatMessage{ID: m.ID, ThreadID: m.ThreadID, From: m.From, Name: name, Address: addr, Date: m.Date, Subject: m.Subject,
			Mine: me != "" && addr == me, Attachments: m.Attachments}
		if note, from, subject, inner, ok := unwrapForward(body); ok && !c.Mine {
			byName := shortName(name, addr)
			c.Forwarded = &Forward{By: byName, ByFull: m.From, Subject: subject}
			c.Forwarded.Note, _ = tidy(note)
			if from != "" {
				c.Name, c.Address = displayName(from)
				c.Mine = me != "" && c.Address == me
			}
			c.Text, c.Links = tidy(inner)
		} else if author, text, ok := ticketComment(body); ok {
			// Un comentario de ticket: el autor de verdad es el de la línea del comentario.
			if author != "" {
				if me != "" && strings.EqualFold(author, me) {
					c.Mine, c.Name, c.Address = true, "Vos", me
				} else if !strings.HasPrefix(fold(name), fold(author)) {
					c.Name = author
				}
			}
			c.Text, c.Links = tidy(text)
		} else {
			c.Text, c.Links = ownText(body)
		}
		if c.Text == "" {
			c.Text = strings.TrimSpace(m.Snippet)
		}
		c.Lang = language(c.Text)
		out = append(out, c)
	}
	linkReplies(out, msgs)
	return out
}

// linkReplies decide a qué responde cada mensaje. In-Reply-To vale si apunta a un mensaje del hilo que es el último
// de la otra parte antes de éste, o el inmediatamente anterior; si no (Zendesk lo apunta siempre al mismo correo viejo),
// se toma el último mensaje de la otra parte. El primero no responde a nada.
func linkReplies(out []ChatMessage, msgs []gmail.Message) {
	byMID := map[string]int{}
	for i, m := range msgs {
		if m.MessageID != "" {
			byMID[m.MessageID] = i
		}
	}
	for i := 1; i < len(out); i++ {
		lastOther := -1
		for j := i - 1; j >= 0; j-- {
			if out[j].Mine != out[i].Mine {
				lastOther = j
				break
			}
		}
		if j, ok := byMID[msgs[i].InReplyTo]; ok && j < i && (j == i-1 || j == lastOther) {
			out[i].ReplyTo = out[j].ID
			continue
		}
		if lastOther >= 0 {
			out[i].ReplyTo = out[lastOther].ID
		}
	}
}
