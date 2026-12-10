package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"creditop/my-tools/connectors/gmail"
)

// Hilos inventados con la forma de los de verdad: un aviso de Zendesk con el historial abajo, una respuesta de Gmail
// con lo citado en dos renglones, y un reenvío con la nota y la firma de quien reenvió.

const ticketNoticeBody = "Hello, miguel@creditop.com.\r\n\r\nYour request #1484435 has been updated. To add other comments, please reply to this email.\r\n\r\n----------------------------------------------\r\n\r\nJuan Alzate, Dec 9, 2026, 20:27 GMT-3\r\n\r\nSure, I'll let you know shortly. See [the guide](https://developers.vtex.com/guide) and ![](https://vtexhelp.zendesk.com/a.png)\r\n\r\nRegards.\r\n\r\n----------------------------------------------\r\n\r\nmiguel@creditop.com, Dec 9, 2026, 17:29 GMT-3\r\n\r\nHola Juan, gracias.\r\n"

const ticketMineBody = "Hello, miguel@creditop.com.\n\nYour request #1484435 has been updated. To add other comments, please reply to this email.\n\n----------------------------------------------\n\nmiguel@creditop.com, Nov 12, 2026, 11:49 GMT-3\n\n**Problem**\nWe ask for homologation.\n"

const gmailReplyBody = "Hola Juan, muy bien, ¡gracias!\n\nQuedamos atentos.\n\nSaludos,\nMiguel\n\nEl mié, 9 dic 2026 a las 14:15, Juan Alzate (VTEX) (<\nsupport@vtexhelp.zendesk.com>) escribió:\n\n> Hello, miguel@creditop.com.\n> Old stuff\n"

const forwardBody = "Psi\n\n---------- Forwarded message ---------\nDe: Shopify App Store <noreply@shopify.com>\nDate: jue, 10 dic 2026 a las 11:15\nSubject: Attention: App submission paused\nTo: <soporte@creditop.com>\n\n\n[image: Shopify Partners]\n<https://mail.shopifysvc.com/logo>\nLog\nin to Partner Dashboard\n<https://mail.shopifysvc.com/login>\n\nHello there,\n\nYour app submission has been paused. See the screencast\n<https://mail.shopifysvc.com/cast>for reference.\n\n\n-- \n*Quedo atenta a sus comentarios*\n\nViviana Gómez\nProduct Manager\n"

func at(h int) time.Time { return time.Date(2026, 12, 9, h, 0, 0, 0, time.UTC) }

func TestTicketNoticeKeepsOnlyTheNewCommentAndItsAuthor(t *testing.T) {
	msgs := chatMessages([]gmail.Message{
		{ID: "a1", From: `"VTEX Support (VTEX)" <support@vtexhelp.zendesk.com>`, Body: ticketMineBody, Date: at(1), MessageID: "<z1@zendesk.com>"},
		{ID: "a2", From: "Miguel Angel Ochoa Torres <miguel@creditop.com>", Body: gmailReplyBody, Date: at(2), MessageID: "<m1@mail.gmail.com>", InReplyTo: "<z1@zendesk.com>"},
		{ID: "a3", From: `"Juan Alzate (VTEX)" <support@vtexhelp.zendesk.com>`, Body: ticketNoticeBody, Date: at(3), MessageID: "<z2@zendesk.com>", InReplyTo: "<old@mail.gmail.com>"},
	}, "miguel@creditop.com")

	// Un comentario tuyo en la web del ticket llega desde Zendesk, pero es tuyo.
	if !msgs[0].Mine || !strings.HasPrefix(msgs[0].Text, "**Problem**") || strings.Contains(msgs[0].Text, "has been updated") {
		t.Errorf("el comentario tuyo por Zendesk: mine=%v %q", msgs[0].Mine, msgs[0].Text)
	}
	if msgs[1].Text != "Hola Juan, muy bien, ¡gracias!\n\nQuedamos atentos.\n\nSaludos,\nMiguel" {
		t.Errorf("la respuesta de Gmail sin lo citado (la cabecera ocupa dos renglones): %q", msgs[1].Text)
	}
	if msgs[1].Lang != "es" || msgs[2].Lang != "en" {
		t.Errorf("idiomas: %s, %s", msgs[1].Lang, msgs[2].Lang)
	}
	j := msgs[2]
	if j.Name != "Juan Alzate (VTEX)" || j.Mine {
		t.Errorf("autor del aviso: %q mine=%v", j.Name, j.Mine)
	}
	if strings.Contains(j.Text, "Hola Juan") || strings.Contains(j.Text, "Juan Alzate, Dec") {
		t.Errorf("se coló el historial o la línea del autor: %q", j.Text)
	}
	if !strings.Contains(j.Text, "See the guide ⟦1⟧ and (imagen ⟦2⟧)") || len(j.Links) != 2 || j.Links[0] != "https://developers.vtex.com/guide" {
		t.Errorf("los enlaces de Markdown: %q %v", j.Text, j.Links)
	}
	// In-Reply-To de Zendesk apunta a otro lado: responde a lo último tuyo.
	if msgs[1].ReplyTo != "a1" || j.ReplyTo != "a2" || msgs[0].ReplyTo != "" {
		t.Errorf("a qué responde: %q %q %q", msgs[0].ReplyTo, msgs[1].ReplyTo, j.ReplyTo)
	}
}

func TestForwardIsShownAsTheOriginalSender(t *testing.T) {
	msgs := chatMessages([]gmail.Message{{ID: "f1", From: `"Erika Viviana Gómez Torres" <viviana@creditop.com>`,
		Subject: "Fwd: Attention: App submission paused", Body: forwardBody, Date: at(4)}}, "miguel@creditop.com")
	m := msgs[0]
	if m.Name != "Shopify App Store" || m.Address != "noreply@shopify.com" || m.Mine {
		t.Fatalf("el remitente original: %q <%s>", m.Name, m.Address)
	}
	if m.Forwarded == nil || m.Forwarded.By != "Viviana" || m.Forwarded.Note != "Psi" || m.Forwarded.Subject != "Attention: App submission paused" {
		t.Fatalf("el reenvío: %+v", m.Forwarded)
	}
	for _, bad := range []string{"Forwarded message", "Quedo atenta", "Product Manager", "[image:", "mail.shopifysvc.com"} {
		if strings.Contains(m.Text, bad) {
			t.Errorf("quedó %q en %q", bad, m.Text)
		}
	}
	if !strings.HasPrefix(m.Text, "Log\nin to Partner Dashboard ⟦2⟧") || !strings.Contains(m.Text, "See the screencast ⟦3⟧for reference") {
		t.Errorf("el texto reenviado y sus enlaces: %q", m.Text)
	}
	if len(m.Links) != 3 {
		t.Errorf("enlaces: %v", m.Links)
	}
}

func TestQuoteHeaderAloneOnTheNextLine(t *testing.T) {
	body := "Thanks,\nMiguel\n\nEl lun, 23 nov 2026 a las 14:33, Danny (Shopify) (<support@shopify.com>)\nescribió:\n\n> old\n"
	if got := ownRaw(body); got != "Thanks,\nMiguel" {
		t.Errorf("quedó la cabecera de lo citado: %q", got)
	}
	body = "Ok\n\nOn Mon, Nov 23, 2026 at 2:33 PM Danny <support@shopify.com>\nwrote:\n> old\n"
	if got := ownRaw(body); got != "Ok" {
		t.Errorf("en inglés: %q", got)
	}
}

func TestShortName(t *testing.T) {
	if got := shortName("Erika Viviana Gómez Torres", "viviana@creditop.com"); got != "Viviana" {
		t.Errorf("shortName: %q", got)
	}
	if got := shortName("José Pérez", "jperez@x.com"); got != "José" {
		t.Errorf("shortName sin coincidencia: %q", got)
	}
}

func TestTranslationIsSavedPerMessageAndNotRepeated(t *testing.T) {
	tr := newTranslator(t.TempDir())
	calls := 0
	tr.ask = func(prompt, model string) (string, string, error) {
		calls++
		if !strings.Contains(prompt, "Your app was paused ⟦1⟧") {
			t.Errorf("no mandó el texto con sus marcas: %s", prompt)
		}
		return `{"messages":[{"id":"aaaaaa01","spanish":"Tu app quedó en pausa ⟦1⟧"}]}`, "claude haiku", nil
	}
	msgs := []ChatMessage{
		{ID: "aaaaaa01", Text: "Your app was paused ⟦1⟧ and we will review it", Lang: "en"},
		{ID: "aaaaaa02", Text: "Hola, gracias", Lang: "es"},
	}
	if err := tr.translate(msgs); err != nil {
		t.Fatal(err)
	}
	if msgs[0].Spanish != "Tu app quedó en pausa ⟦1⟧" || msgs[1].Spanish != "" {
		t.Fatalf("traducciones: %+v", msgs)
	}
	if _, err := os.Stat(filepath.Join(tr.dir, "aaaaaa01.json")); err != nil {
		t.Fatal("no quedó guardada por mensaje")
	}
	again := []ChatMessage{{ID: "aaaaaa01", Text: "Your app was paused ⟦1⟧ and we will review it", Lang: "en"}}
	if err := tr.translate(again); err != nil || again[0].Spanish == "" || calls != 1 {
		t.Fatalf("la segunda vez sale de lo guardado: calls=%d %+v %v", calls, again, err)
	}
	// Si cambia el texto (otra limpieza), se traduce de nuevo.
	changed := []ChatMessage{{ID: "aaaaaa01", Text: "Your app was paused ⟦1⟧", Lang: "en"}}
	if missing := tr.fill(changed); len(missing) != 1 {
		t.Fatalf("con otro texto, la guardada no vale: %v", missing)
	}
}

// Un comentario de Zendesk que empieza pegando el mensaje al que contesta: queda sólo lo que dijo el agente.
const ticketEchoBody = `Hello, miguel@example.com.

Your request #1 has been updated. To add other comments, please reply to this email.

----------------------------------------------

Juan Pérez, Nov 20, 2026, 13:18 GMT-3

Hi Juan,

We tried to open the form, but we don't have access to it.

Thanks,
Miguel


Hi Miguel, good afternoon.

Apologies regarding this form. Let's handle this internally.

Best regards.

----------------------------------------------

miguel@example.com, Nov 20, 2026, 13:06 GMT-3

Hi Juan,

We tried to open the form, but we don't have access to it.
`

func TestTicketCommentDropsTheEchoedMessage(t *testing.T) {
	author, text, ok := ticketComment(ticketEchoBody)
	if !ok || author != "Juan Pérez" {
		t.Fatalf("autor: %q ok=%v", author, ok)
	}
	if !strings.HasPrefix(text, "Hi Miguel, good afternoon.") || strings.Contains(text, "We tried") {
		t.Fatalf("quedó la copia:\n%s", text)
	}
	// Sin un segundo saludo, no se corta nada.
	if got := dropEcho("Juan Pérez", "Hi Juan,\n\nNota para mí."); got != "Hi Juan,\n\nNota para mí." {
		t.Fatalf("cortó sin otro saludo: %q", got)
	}
	// Un comentario que saluda a otro queda entero.
	if got := dropEcho("Juan Pérez", "Hola Miguel,\n\nListo."); got != "Hola Miguel,\n\nListo." {
		t.Fatalf("cortó uno normal: %q", got)
	}
}

// Lo que espera algo tuyo: sólo lo abierto de ellos, sin lo marcado «Ya está», y un desglose viejo se calla si
// escribiste después de lo que vio.
func TestOpenAsks(t *testing.T) {
	st, err := openStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	a := &app{store: st}
	day := time.Date(2026, 11, 20, 10, 0, 0, 0, time.UTC)
	g := Digest{Version: digestVersion, Turns: []Turn{
		{ID: "a", Ask: "Te pide la URL", Open: true, Date: day},
		{ID: "b", Ask: "Te pregunta algo", Open: false, Date: day.Add(time.Hour)},
		{ID: "c", Mine: true, Ask: "no cuenta", Open: true, Date: day.Add(2 * time.Hour)},
		{ID: "d", Ask: "Te pide un archivo", Open: true, Date: day.Add(3 * time.Hour)},
	}}
	got := a.openAsks(g, true, time.Time{})
	if len(got) != 2 || got["a"] == "" || got["d"] == "" {
		t.Fatalf("abiertos: %v", got)
	}
	if err := st.markNoReply([]string{"a"}, false, day); err != nil {
		t.Fatal(err)
	}
	if got := a.openAsks(g, true, time.Time{}); len(got) != 1 || got["d"] == "" {
		t.Fatalf("con «Ya está» en a: %v", got)
	}
	if got := a.openAsks(g, false, day.Add(4*time.Hour)); got != nil {
		t.Fatalf("viejo y escribiste después: %v", got)
	}
	if got := a.openAsks(g, false, day.Add(time.Hour)); len(got) != 1 {
		t.Fatalf("viejo sin nada tuyo después: %v", got)
	}
	g.Version = digestVersion - 1
	if got := a.openAsks(g, true, time.Time{}); got != nil {
		t.Fatalf("versión vieja: %v", got)
	}
}
