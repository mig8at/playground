package main

// LA VOZ LOCAL (desde el 2026-12-10, decisión de Miguel): la videollamada y el ▶ de un mensaje hablan con Libra-TTS,
// en la Mac y sin costo (lib/speech, el servidor de speech/tts_server.py). ElevenLabs queda de respaldo: si Libra no
// está instalada o falla, la frase va por ElevenLabs como antes, con su tope diario.
//
// Las voces: cada personaje tiene su voz de ElevenLabs por nombre (voice_top.go). Libra trae ocho (cuatro de mujer y
// cuatro de hombre), así que cada nombre se lleva a una de Libra de su mismo género, siempre la misma (por su hash):
// dos personajes pueden compartir voz, como ya pasaba entre animales de la misma especie.
//
// Lo que se guarda: la frase en WAV junto a las de ElevenLabs («l-<hash>.wav»), por voz de Libra y texto; repetirla
// no la vuelve a generar.

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"hash/fnv"
	"log"
	"os"
	"path/filepath"
	"strings"
	"time"

	"creditop/my-tools/lib/speech"
)

var (
	libraFemale = []string{"nina", "sofia", "maya", "aliya"}
	libraMale   = []string{"jon", "omar", "sam", "bob"}
)

// libraVoiceFor: la voz de Libra para una voz de ElevenLabs (por nombre), del mismo género si se conoce.
func libraVoiceFor(eleven string) string {
	pool := append(append([]string{}, libraFemale...), libraMale...)
	switch genderOf(eleven) {
	case "female":
		pool = libraFemale
	case "male":
		pool = libraMale
	}
	h := fnv.New32a()
	h.Write([]byte(eleven))
	return pool[int(h.Sum32())%len(pool)]
}

func genderOf(name string) string {
	for _, list := range [][]topVoice{topVoices, characterVoices} {
		for _, v := range list {
			if v.Name == name || v.ID == name {
				return v.Gender
			}
		}
	}
	return ""
}

// localVoiceReady: ¿está Libra en esta Mac? (no la arranca)
func localVoiceReady() bool { return speech.TTS.Available("chat") }

func localCacheFile(voice, text string) string {
	sum := sha256.Sum256([]byte("libra|" + libraVoiceFor(voice) + "|" + text))
	return filepath.Join(voiceCacheDir(), "l-"+hex.EncodeToString(sum[:12])+".wav")
}

// synthesizeLocal devuelve la ruta del WAV de `text` con la voz de Libra que le toca a `voice`, generándolo si no
// estaba. Los montos van en palabras (speech.Speakable): Libra lee mal «5.000.000».
func synthesizeLocal(voice, text string) (string, error) {
	file := localCacheFile(voice, text)
	if _, err := os.Stat(file); err == nil {
		return file, nil
	}
	return voiceOnce(file, func() (string, error) {
		if _, err := os.Stat(file); err == nil {
			return file, nil
		}
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
		defer cancel()
		wav, err := speech.Synthesize(ctx, "chat", speech.Speakable(text), libraVoiceFor(voice), "es")
		if err != nil {
			return "", err
		}
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			return "", err
		}
		tmp := file + ".tmp"
		if err := os.WriteFile(tmp, wav, 0o644); err != nil {
			return "", err
		}
		return file, os.Rename(tmp, file)
	})
}

// synthesizeVoice: la frase con Libra y, si no está o falla, con ElevenLabs.
func synthesizeVoice(voice, text string) (string, error) {
	if localVoiceReady() {
		file, err := synthesizeLocal(voice, text)
		if err == nil {
			return file, nil
		}
		log.Printf("voz local: %v (va por ElevenLabs)", err)
		if !elevenReady() {
			return "", err
		}
	}
	return synthesizeEleven(voice, text)
}

// paidVoice: ¿este archivo salió de ElevenLabs? (lo de Libra no cuenta en el gasto)
func paidVoice(file string) bool { return strings.HasPrefix(filepath.Base(file), "e-") }

// voiceContentType: el tipo del audio guardado, por su extensión.
func voiceContentType(file string) string {
	if strings.HasSuffix(file, ".wav") {
		return "audio/wav"
	}
	return "audio/mpeg"
}
