# speech — la voz y la transcripción locales

**Para qué existe:** que las herramientas hablen y transcriban EN LA MAC, sin red y sin costo, con los dos modelos que
ganaron la prueba del 2026-12-10 (`news/favorites.json`, «Probados»; decisión de Miguel ese día: «dejarlos por
defecto»):

| | modelo | lo usan | respaldo |
|---|---|---|---|
| la voz | `Ekam/Libra-TTS` (MLX, 8 voces, estilos) | la videollamada y el ▶ del chat (`chat/server/voice_local.go`) | ElevenLabs |
| transcribir | `CohereLabs/cohere-transcribe-2.0-nano` (torch sobre MPS) | el dictado del chat (`chat/server/dictation.go`) y Minutes (`minutes/cohere.go`) | Whisper (`whisper-cli`) |

## Cómo está armado

- **Un servidor de python por modelo**, en 127.0.0.1: `tts_server.py` (:5253) y `asr_server.py` (:5255). Cada uno
  carga su modelo una vez y contesta `GET /health` recién cuando está listo, con un JSON `{"ok": true}`: `lib/llamaserve`
  no acepta otro 200 (desde el 2026-12-12; antes un Vite en el mismo puerto pasaba por el servidor). Los demás puertos
  de modelos: :5250 knowledge, :5251 point, :5254 la visión de Minutes. Corren con el python de su entorno:
  `~/.cache/my-tools/libra-tts/.venv` y `~/.cache/my-tools/cohere-asr/.venv` (claves `env:libra-tts` y
  `env:cohere-asr` del registro), con `HF_HUB_OFFLINE=1`: el modelo ya está bajado y no se consulta la red.
- **Los levanta y los apaga `lib/speech`** (Go), sobre `lib/llamaserve` (con `Command`): el primero que pide algo lo
  arranca desprendido, cada pedido deja la marca de uso y un vigía lo apaga a los 30 min sin uso. Estado y registro en
  `~/.cache/my-tools/speech-tts/` y `speech-asr/` (`server.log`).
- **El entorno sale del registro** (`models/registry.json`, por herramienta): si no está en esta máquina,
  `Available` dice que no y la herramienta usa el respaldo. Se recuerda 10 min (`commandTTL`).

```go
wav, err := speech.Synthesize(ctx, "chat", speech.Speakable(texto), "nina", "es")
t, err := speech.Transcribe(ctx, "minutes", "tramo.wav", speech.TranscribeOptions{Lang: "es", Words: true})
speech.ASR.Warm("chat")   // que vaya cargando, sin esperar
```

Por HTTP directo (para probar): `curl localhost:5253/synthesize -d '{"text":"Hola","voice":"jon","lang":"es"}' -o
hola.wav` · `curl localhost:5255/transcribe -d '{"path":"/ruta/abs.wav","language":"es","words":true}'`.

## Lo medido (2026-12-10, esta Mac)

- **En frío**: Libra carga y lee una frase en ~4 s; Cohere carga y transcribe en ~5–8 s (importar torch).
- **Cargados**: Libra ~1 s por frase de 5 s; Cohere 0,2–0,7 s por audio, con o sin tiempos por palabra. El dictado
  del chat de punta a punta (ffmpeg incluido): 0,2–0,7 s, contra ~7 s de antes (Whisper más la búsqueda del modelo).
- **Precisión** (20 audios de Libra, 254 palabras): Cohere 1 error propio, Whisper 1, fluid-speech-pro 3.

## Trampas

- **Libra lee mal los montos con puntos** («5.000.000 de pesos» → «cinco mil», «$5.000.000» → «5.200 dólares»).
  `speech.Speakable` los pasa a palabras antes («cinco millones de pesos»); los números cortos sin puntos los lee bien
  y quedan como están. Hay que pasarle `lang` (`es`): con `auto` lee el alfabeto latino como inglés.
- **MLX ata sus streams al hilo que los creó**: el servidor de Libra atiende en UN solo hilo (`HTTPServer`). Con
  `ThreadingHTTPServer` cada pedido fallaba con «There is no Stream(cpu, 0) in current thread».
- **Buscar el modelo en el registro no puede medir la caché**: `models.For` usaba `Scan`, que recorre y mide toda la
  caché de Hugging Face (6–13 s): cada dictado y cada pedido de voz lo pagaba. Ahora `For` usa `models.Locate`, que
  sólo mira si está.
- **Cohere no recibe vocabulario** como el `--prompt` de Whisper; con los audios de prueba escribió bien Bancolombia,
  Finandina y Daily, pero «Wompi» salió «Wompy».
- **El dictado sólo usa Cohere si ya está cargado** (cargarlo tarda más que transcribir con Whisper): la interfaz
  avisa al empezar a grabar (`POST /api/dictate/warm`) y Cohere carga mientras se habla. El botón nuevo llega a
  Cockpit con `make cockpit`; sin él, el primer dictado va por Whisper y deja a Cohere cargando para el siguiente.
