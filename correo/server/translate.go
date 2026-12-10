package main

// LA TRADUCCIÓN DE CADA MENSAJE, ENTERA. La conversación se lee en español: cada mensaje que no está en español se
// traduce completo (no se resume: para eso está el desglose) y se guarda por mensaje en
// correo/.data/translations/<id>.json, con la huella del texto que se tradujo. Un mensaje no cambia, así que se traduce
// una sola vez; si cambia la limpieza del texto (otra huella) o translateVersion, se vuelve a traducir.
//
// Con qué: `claude -p` (askClaude, como el desglose), con el modelo CORREO_TRANSLATE_MODEL, por defecto haiku: traducir
// no necesita a sonnet, sale más rápido y gasta menos del asiento. Se eligió sobre el modelo de fondo de Cockpit (Gemini
// por AI Studio en el Chrome de Miguel): ése toma una pestaña de Chrome, va de a una pregunta y se pausa sin cupo, y una
// conversación que se abre tiene que traducirse en segundos, también con Chrome cerrado.
//
// Cuándo: los mensajes NUEVOS de lo que se sigue se traducen de fondo al llegar (queue, desde la lectura de cada
// minuto), así que al abrir la conversación ya están; lo que falte (lo viejo) se traduce al abrirla, en tandas en
// paralelo. ⚠ El texto sale a Anthropic, como el del desglose.

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"creditop/my-tools/connectors/gmail"
)

// translateVersion sube cuando cambian las instrucciones de la traducción: lo guardado con otra se rehace.
const translateVersion = 1

// Translation es lo guardado de un mensaje.
type Translation struct {
	ID      string    `json:"id"`
	Hash    string    `json:"hash"` // la huella del texto original que se tradujo
	Spanish string    `json:"spanish"`
	Model   string    `json:"model"`
	At      time.Time `json:"at"`
	Version int       `json:"version"`
}

type translator struct {
	dir string
	ask func(prompt, model string) (string, string, error) // askClaude; los tests lo cambian

	mu       sync.Mutex
	inflight map[string]chan struct{} // los mensajes que se están traduciendo: otro pedido espera, no repite
	queue    chan string              // hilos para traducir de fondo
}

func newTranslator(dir string) *translator {
	return &translator{dir: filepath.Join(dir, "translations"), ask: askClaude, inflight: map[string]chan struct{}{}, queue: make(chan string, 64)}
}

// translateModel: CORREO_TRANSLATE_MODEL, por defecto haiku.
func translateModel() string {
	if m := os.Getenv("CORREO_TRANSLATE_MODEL"); m != "" {
		return m
	}
	return "haiku"
}

func textHash(s string) string {
	h := sha256.Sum256([]byte(s))
	return hex.EncodeToString(h[:8])
}

var messageIDRe = regexp.MustCompile(`^[0-9a-f]{6,32}$`)

func (t *translator) path(id string) string { return filepath.Join(t.dir, id+".json") }

func (t *translator) load(c ChatMessage) (Translation, bool) {
	var tr Translation
	if !messageIDRe.MatchString(c.ID) {
		return tr, false
	}
	b, err := os.ReadFile(t.path(c.ID))
	if err != nil || json.Unmarshal(b, &tr) != nil {
		return tr, false
	}
	return tr, tr.Hash == textHash(c.Text) && tr.Version == translateVersion && tr.Spanish != ""
}

func (t *translator) save(tr Translation) {
	if !messageIDRe.MatchString(tr.ID) {
		return
	}
	if err := os.MkdirAll(t.dir, 0o700); err != nil {
		return
	}
	b, _ := json.MarshalIndent(tr, "", "  ")
	_ = os.WriteFile(t.path(tr.ID), b, 0o600)
}

// fill pone en cada mensaje la traducción guardada y devuelve los ids de los que faltan.
func (t *translator) fill(msgs []ChatMessage) []string {
	var missing []string
	for i := range msgs {
		if msgs[i].Lang == "es" {
			continue
		}
		if tr, ok := t.load(msgs[i]); ok {
			msgs[i].Spanish = tr.Spanish
			continue
		}
		missing = append(missing, msgs[i].ID)
	}
	return missing
}

// maxBatch: cuánto texto va en una pregunta. Más largo tarda más en volver; las tandas van en paralelo.
const (
	maxBatch     = 9000
	maxParallel  = 3
	maxTranslate = 20000 // un mensaje más largo que esto se traduce hasta acá
)

// translate traduce los que falten y los deja puestos en msgs. Lo que otro pedido ya está traduciendo, lo espera.
func (t *translator) translate(msgs []ChatMessage) error {
	t.fill(msgs)
	var mine []int
	var waits []chan struct{}
	t.mu.Lock()
	for i, m := range msgs {
		if m.Lang == "es" || m.Spanish != "" {
			continue
		}
		if ch, busy := t.inflight[m.ID]; busy {
			waits = append(waits, ch)
			continue
		}
		t.inflight[m.ID] = make(chan struct{})
		mine = append(mine, i)
	}
	t.mu.Unlock()
	defer func() {
		t.mu.Lock()
		for _, i := range mine {
			close(t.inflight[msgs[i].ID])
			delete(t.inflight, msgs[i].ID)
		}
		t.mu.Unlock()
	}()

	// Las tandas: mensajes seguidos hasta maxBatch caracteres.
	var batches [][]int
	size := 0
	for _, i := range mine {
		n := len(msgs[i].Text)
		if len(batches) == 0 || size+n > maxBatch {
			batches = append(batches, nil)
			size = 0
		}
		batches[len(batches)-1] = append(batches[len(batches)-1], i)
		size += n
	}
	errs := make([]error, len(batches))
	sem := make(chan struct{}, maxParallel)
	var wg sync.WaitGroup
	for b, idx := range batches {
		wg.Add(1)
		sem <- struct{}{}
		go func(b int, idx []int) {
			defer wg.Done()
			defer func() { <-sem }()
			errs[b] = t.batch(msgs, idx)
		}(b, idx)
	}
	wg.Wait()
	for _, ch := range waits {
		<-ch
	}
	t.fill(msgs) // lo que tradujo otro pedido
	return errors.Join(errs...)
}

const translateInstructions = `Traducí al español (neutro y claro) cada mensaje de correo que te paso. Es para que Miguel, de Creditop, lea la conversación como un chat.

- Traducí el mensaje ENTERO, frase por frase. No resumas, no omitas, no agregues nada ni comentes.
- Dejá tal cual: las marcas ⟦1⟧, ⟦2⟧… (son enlaces: van pegadas a la palabra que enlazan, en el mismo lugar), las URLs, los correos, el código y lo que está entre comillas invertidas, los nombres de personas, empresas, productos y apps, los números de ticket, ids, versiones, fechas y montos.
- Los correos vienen partidos en renglones cortos: uní los renglones de un mismo párrafo. Conservá los párrafos, las listas (con su número o guion) y las negritas con **.
- Si una parte ya está en español, dejala como está.

Contestá SÓLO con un objeto JSON, sin texto antes ni después ni bloque de código, con esta forma:
{"messages": [{"id": "…", "spanish": "…"}]}`

// batch traduce una tanda con una sola pregunta y guarda cada mensaje.
func (t *translator) batch(msgs []ChatMessage, idx []int) error {
	type in struct {
		ID   string `json:"id"`
		Text string `json:"text"`
	}
	var items []in
	for _, i := range idx {
		txt := msgs[i].Text
		if r := []rune(txt); len(r) > maxTranslate {
			txt = string(r[:maxTranslate])
		}
		items = append(items, in{ID: msgs[i].ID, Text: txt})
	}
	payload, _ := json.MarshalIndent(map[string]any{"messages": items}, "", "  ")
	raw, model, err := t.ask(translateInstructions+"\n\n"+string(payload), translateModel())
	if err != nil {
		return err
	}
	var out struct {
		Messages []struct {
			ID      string `json:"id"`
			Spanish string `json:"spanish"`
		} `json:"messages"`
	}
	if err := json.Unmarshal([]byte(jsonObject(raw)), &out); err != nil {
		return fmt.Errorf("la traducción no volvió en JSON: %v", err)
	}
	got := map[string]string{}
	for _, m := range out.Messages {
		got[m.ID] = strings.TrimSpace(m.Spanish)
	}
	var missing []string
	for _, i := range idx {
		text := got[msgs[i].ID]
		if text == "" {
			missing = append(missing, msgs[i].ID)
			continue
		}
		msgs[i].Spanish = text
		t.save(Translation{ID: msgs[i].ID, Hash: textHash(msgs[i].Text), Spanish: text, Model: model, At: time.Now(), Version: translateVersion})
	}
	if len(missing) > 0 {
		return fmt.Errorf("la traducción no trajo %d de %d mensajes", len(missing), len(idx))
	}
	return nil
}

// enqueue pide traducir un hilo de fondo (sin esperar). Si la fila está llena, se traduce al abrirlo.
func (t *translator) enqueue(thread string) {
	select {
	case t.queue <- thread:
	default:
	}
}

// work traduce de fondo los hilos de la fila, de a uno.
func (t *translator) work(client func() (*gmail.Client, error)) {
	for thread := range t.queue {
		c, err := client()
		if err != nil {
			continue
		}
		ctx, cancel := ctxTimeout(time.Minute)
		raw, err := c.ThreadFull(ctx, thread)
		cancel()
		if err != nil {
			log.Printf("correo: no traduzco el hilo %s: %v", thread, err)
			continue
		}
		if err := t.translate(chatMessages(raw, c.Email())); err != nil {
			log.Printf("correo: la traducción del hilo %s: %v", thread, err)
		}
	}
}
