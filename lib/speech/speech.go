// Package speech: la voz y la transcripción locales, en la Mac y sin red. Libra-TTS lee un texto en voz alta y
// cohere-transcribe-2.0-nano pasa un audio a texto. Cada modelo vive en su servidor de python (speech/tts_server.py y
// speech/asr_server.py), que se levanta la primera vez que alguien lo pide, queda cargado y se apaga solo cuando nadie
// lo usa (lib/llamaserve). El entorno de cada uno sale del registro de modelos (models/registry.json): si no está en
// esta máquina, Available dice que no y la herramienta usa lo de antes (ElevenLabs, Whisper).
//
// Por qué servidores y no un proceso por pedido: cargar Cohere tarda ~3 s y transcribir, ~0,13 s; Libra carga en ~1 s
// y lee una frase en ~1 s (medido el 2026-12-10, news/favorites.json).
package speech

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"creditop/my-tools/lib/llamaserve"
	"creditop/my-tools/lib/models"
)

// Engine: uno de los dos servidores.
type Engine struct {
	Name   string // el de su carpeta de estado (~/.cache/my-tools/<Name>)
	Model  string // el id en el registro
	Script string // el servidor, relativo a la raíz del repo
	Port   int
	Idle   time.Duration
	Wait   time.Duration // cuánto puede tardar en cargar la primera vez
}

var (
	// TTS: Libra-TTS. Pocos segundos de carga; queda arriba 30 minutos sin uso.
	TTS = Engine{Name: "speech-tts", Model: "Ekam/Libra-TTS", Script: "speech/tts_server.py", Port: 5253,
		Idle: 30 * time.Minute, Wait: 90 * time.Second}
	// ASR: cohere-transcribe-2.0-nano. Importar torch y cargar el modelo ~5 s; queda arriba 30 minutos sin uso.
	ASR = Engine{Name: "speech-asr", Model: "CohereLabs/cohere-transcribe-2.0-nano", Script: "speech/asr_server.py",
		Port: 5255, Idle: 30 * time.Minute, Wait: 120 * time.Second}
)

var ensureMu sync.Map // un candado por motor: dos pedidos a la vez no levantan dos servidores

// commandTTL: cuánto se recuerda el entorno de un modelo. Desde el 2026-12-10 models.For lo busca con Locate, sin
// medir la caché (antes models.Scan tardaba ~13 s, y por eso existe esta caché): hoy sólo ahorra leer el registro y
// mirar el disco en cada pedido. El costo es que un modelo recién instalado o borrado tarda hasta commandTTL en verse.
const commandTTL = 10 * time.Minute

type cachedCommand struct {
	cmd []string
	err error
	at  time.Time
}

var commands sync.Map // motor|herramienta → cachedCommand

// command: el python del entorno del modelo y su script, o por qué no se puede (recordado commandTTL).
func (e Engine) command(tool string) ([]string, error) {
	key := e.Name + "|" + tool
	if c, ok := commands.Load(key); ok && time.Since(c.(cachedCommand).at) < commandTTL {
		return c.(cachedCommand).cmd, c.(cachedCommand).err
	}
	cmd, err := e.findCommand(tool)
	commands.Store(key, cachedCommand{cmd, err, time.Now()})
	return cmd, err
}

func (e Engine) findCommand(tool string) ([]string, error) {
	root := models.FindRoot()
	paths, err := models.For(root, tool, e.Model)
	if err != nil {
		return nil, err
	}
	for _, p := range paths {
		py := filepath.Join(p, ".venv", "bin", "python")
		if _, err := os.Stat(py); err == nil {
			return []string{py, filepath.Join(root, e.Script)}, nil
		}
	}
	return nil, fmt.Errorf("%s: el registro no le da a %s un entorno con .venv", e.Model, tool)
}

func (e Engine) spec(cmd []string) llamaserve.Spec {
	return llamaserve.Spec{Name: e.Name, Port: e.Port, Idle: e.Idle, Command: cmd}
}

// Available: ¿está el modelo en esta máquina para esta herramienta? No arranca nada.
func (e Engine) Available(tool string) bool {
	_, err := e.command(tool)
	return err == nil
}

// Ready: ¿el servidor ya contesta? (cargado: un pedido sale enseguida). No arranca nada.
func (e Engine) Ready() bool { return e.spec(nil).Healthy() }

// Ensure deja el servidor contestando: lo levanta si hace falta y espera a que cargue (hasta e.Wait).
func (e Engine) Ensure(tool string) error {
	if s := e.spec(nil); s.Healthy() {
		s.Touch()
		return nil
	}
	mu, _ := ensureMu.LoadOrStore(e.Name, &sync.Mutex{})
	mu.(*sync.Mutex).Lock()
	defer mu.(*sync.Mutex).Unlock()
	cmd, err := e.command(tool)
	if err != nil {
		return err
	}
	return e.spec(cmd).Ensure(e.Wait)
}

// Warm levanta el servidor de fondo, sin esperar: para que el próximo pedido lo encuentre cargado.
func (e Engine) Warm(tool string) {
	if e.Ready() {
		return
	}
	go func() { _ = e.Ensure(tool) }()
}

func (e Engine) post(ctx context.Context, path string, body any) ([]byte, string, error) {
	raw, _ := json.Marshal(body)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, e.spec(nil).URL()+path, bytes.NewReader(raw))
	if err != nil {
		return nil, "", err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, "", err
	}
	if resp.StatusCode != http.StatusOK {
		var r struct {
			Error string `json:"error"`
		}
		if json.Unmarshal(data, &r) == nil && r.Error != "" {
			return nil, "", fmt.Errorf("%s: %s", e.Name, r.Error)
		}
		return nil, "", fmt.Errorf("%s: HTTP %d", e.Name, resp.StatusCode)
	}
	e.spec(nil).Touch()
	return data, resp.Header.Get("Content-Type"), nil
}

// Synthesize: `text` leído por la voz `voice` de Libra (nina, sofia, aliya, maya, omar, jon, bob, sam), en WAV de
// 24 kHz. Levanta el servidor si hace falta. Pasá el texto por Speakable antes: Libra lee mal los montos con puntos.
func Synthesize(ctx context.Context, tool, text, voice, lang string) ([]byte, error) {
	if err := TTS.Ensure(tool); err != nil {
		return nil, err
	}
	if lang == "" {
		lang = "es"
	}
	data, ctype, err := TTS.post(ctx, "/synthesize", map[string]string{"text": text, "voice": voice, "lang": lang})
	if err != nil {
		return nil, err
	}
	if !strings.HasPrefix(ctype, "audio/") {
		return nil, errors.New("speech-tts no devolvió audio")
	}
	return data, nil
}

// Word: una palabra con su comienzo y su fin en segundos desde el comienzo del audio.
type Word struct {
	Start float64 `json:"s"`
	End   float64 `json:"e"`
	Text  string  `json:"t"`
}

// Transcript: lo que dijo el audio, y con Words pedido, cada palabra con su tiempo.
type Transcript struct {
	Text    string  `json:"text"`
	Words   []Word  `json:"words"`
	Seconds float64 `json:"seconds"` // lo que tardó el modelo
}

// TranscribeOptions: lang es el código ("es"; vacío o "auto" lo detecta el modelo); Clean saca muletillas y
// repeticiones; Words pide el tiempo de cada palabra.
type TranscribeOptions struct {
	Lang  string
	Clean bool
	Words bool
}

// Transcribe pasa a texto el audio de `path` (WAV de 16 kHz mono). Levanta el servidor si hace falta.
func Transcribe(ctx context.Context, tool, path string, o TranscribeOptions) (Transcript, error) {
	if err := ASR.Ensure(tool); err != nil {
		return Transcript{}, err
	}
	abs, err := filepath.Abs(path)
	if err != nil {
		return Transcript{}, err
	}
	mode := "verbatim"
	if o.Clean {
		mode = "clean"
	}
	data, _, err := ASR.post(ctx, "/transcribe", map[string]any{"path": abs, "language": o.Lang, "mode": mode, "words": o.Words})
	if err != nil {
		return Transcript{}, err
	}
	var t Transcript
	if err := json.Unmarshal(data, &t); err != nil {
		return Transcript{}, err
	}
	t.Text = strings.TrimSpace(t.Text)
	return t, nil
}
