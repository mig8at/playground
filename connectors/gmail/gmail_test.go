package gmail

import (
	"encoding/base64"
	"strings"
	"testing"
)

func b64(s string) string { return base64.URLEncoding.EncodeToString([]byte(s)) }

func TestParseTakesHeadersDateAndThePlainTextBody(t *testing.T) {
	r := rawMessage{ID: "m1", ThreadID: "t1", Snippet: "Hi &amp; bye", InternalDate: "1794595059000"}
	r.Payload.MimeType = "multipart/alternative"
	r.Payload.Headers = append(r.Payload.Headers,
		struct {
			Name  string `json:"name"`
			Value string `json:"value"`
		}{"From", "Patrick Elder (Shopify) <support@shopify.com>"},
		struct {
			Name  string `json:"name"`
			Value string `json:"value"`
		}{"Subject", "[Shopify] Update"})
	plain := part{MimeType: "text/plain"}
	plain.Body.Data = b64("Ticket 72090155")
	htm := part{MimeType: "text/html"}
	htm.Body.Data = b64("<p>no</p>")
	r.Payload.Parts = []part{htm, plain}

	m := parse(r, true)
	if m.From != "Patrick Elder (Shopify) <support@shopify.com>" || m.Subject != "[Shopify] Update" {
		t.Fatalf("encabezados: %+v", m)
	}
	if m.Snippet != "Hi & bye" {
		t.Errorf("el snippet viene con entidades HTML: %q", m.Snippet)
	}
	if m.Body != "Ticket 72090155" {
		t.Errorf("el cuerpo es el text/plain: %q", m.Body)
	}
	if m.Date.UnixMilli() != 1794595059000 {
		t.Errorf("la fecha sale de internalDate: %v", m.Date)
	}
	if parse(r, false).Body != "" {
		t.Error("sin pedir el cuerpo no se decodifica")
	}
}

func TestHTMLOnlyMailBecomesReadableText(t *testing.T) {
	got := htmlToText("<html><head><style>p{}</style></head><body><p>Hola&nbsp;Juan</p><div>Línea 2</div><script>x()</script></body></html>")
	if strings.Contains(got, "<") || strings.Contains(got, "x()") || strings.Contains(got, "p{}") {
		t.Fatalf("quedaron etiquetas o scripts: %q", got)
	}
	if !strings.Contains(got, "Hola Juan") || !strings.Contains(got, "Línea 2") {
		t.Fatalf("se perdió el texto: %q", got)
	}
}

func TestAttachmentsSkipInlineImagesAndHeadersAreRead(t *testing.T) {
	type hdr = struct {
		Name  string `json:"name"`
		Value string `json:"value"`
	}
	r := rawMessage{ID: "m2", InternalDate: "1794595059000"}
	r.Payload.MimeType = "multipart/mixed"
	r.Payload.Headers = []hdr{{"Message-ID", "<b@x>"}, {"In-Reply-To", "<a@x>"}, {"References", "<z@x> <a@x>"}}
	body := part{MimeType: "text/plain"}
	body.Body.Data = b64("Adjunto el contrato")
	pdf := part{PartID: "1", MimeType: "application/pdf", Filename: "MPA.pdf"}
	pdf.Body.AttachmentID, pdf.Body.Size = "att-1", 271451
	logo := part{PartID: "2", MimeType: "image/png", Filename: "logo.png", Headers: []hdr{{"Content-ID", "<logo>"}, {"Content-Disposition", "inline"}}}
	logo.Body.AttachmentID = "att-2"
	txt := part{PartID: "3", MimeType: "text/plain", Filename: "notas.txt"}
	txt.Body.Data = b64("no soy el cuerpo")
	r.Payload.Parts = []part{body, pdf, logo, txt}

	m := parse(r, true)
	if m.Body != "Adjunto el contrato" {
		t.Errorf("un .txt adjunto no es el cuerpo: %q", m.Body)
	}
	if m.MessageID != "<b@x>" || m.InReplyTo != "<a@x>" || len(m.References) != 2 {
		t.Errorf("cabeceras de respuesta: %+v", m)
	}
	if len(m.Attachments) != 2 || m.Attachments[0].Filename != "MPA.pdf" || m.Attachments[0].Size != 271451 || m.Attachments[1].Filename != "notas.txt" {
		t.Errorf("adjuntos (sin el logo incrustado): %+v", m.Attachments)
	}
}
