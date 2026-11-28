package main

// LOS MOMENTOS DE LOS HITOS, EN DISCO (Miguel, 2026-11-28: «guardá en disco lo de los hitos para no rearmarlo al
// reiniciar»). Cada hito que busca su instante en la base (la venta número N del total, la que llevó un día o un mes a
// un escalón, la que hizo pasar un nivel) lo busca UNA vez y lo recuerda: el instante de algo que ya pasó no cambia.
// Esos recuerdos vivían sólo en memoria, así que cada reinicio los volvía a pedir a Redash de a uno: la primera pasada
// de los topes tardaba 41–61 s y la del crecimiento 23–42 s, contra 7 y 15 s después. Ahora se guardan en
// `tempo/.data/milestone-moments.json` al terminar cada pasada (sólo si cambió algo) y se leen al arrancar.
//
// Si un instante quedara mal (la base cambió una fecha de desembolso), se borra el archivo y se rearma solo.

import (
	"encoding/json"
	"log"
	"os"
	"path/filepath"
	"strconv"
	"sync"
	"time"
)

// momentsFile: lo que va al disco, un mapa por clase de hito (las llaves son las de cada caché en memoria).
type momentsFile struct {
	Total         map[string]time.Time `json:"total"`         // tope del total → la venta número N (milestones.go)
	DayRecords    map[string]time.Time `json:"dayRecords"`    // día|escalón (records.go)
	MonthRecords  map[string]time.Time `json:"monthRecords"`  // columna|mes|escalón (request_milestones.go)
	AmountRecords map[string]time.Time `json:"amountRecords"` // mes|escalón, en plata (reach.go)
	Levels        map[string]time.Time `json:"levels"`        // día|nivel (levels.go)
}

var momentsStore = struct {
	sync.Mutex
	path string
	last []byte // lo último que se escribió: si no cambió nada, no se vuelve a escribir
}{}

// copyMoments: una copia de un caché, con su candado.
func copyMoments(mu *sync.Mutex, m map[string]time.Time) map[string]time.Time {
	mu.Lock()
	defer mu.Unlock()
	out := make(map[string]time.Time, len(m))
	for k, v := range m {
		out[k] = v
	}
	return out
}

// fillMoments: suma lo leído del disco a un caché, sin pisar lo que ya tenga.
func fillMoments(mu *sync.Mutex, m map[string]time.Time, from map[string]time.Time) {
	mu.Lock()
	defer mu.Unlock()
	for k, v := range from {
		if _, ok := m[k]; !ok {
			m[k] = v
		}
	}
}

// openMoments: lee los momentos guardados (si hay) y deja anotado dónde guardarlos. Un archivo roto no frena el
// arranque: se ignora y se rearma.
func openMoments(dir string) {
	momentsStore.Lock()
	momentsStore.path = filepath.Join(dir, "milestone-moments.json")
	path := momentsStore.path
	momentsStore.Unlock()
	b, err := os.ReadFile(path)
	if err != nil {
		return
	}
	var f momentsFile
	if err := json.Unmarshal(b, &f); err != nil {
		log.Printf("tempo: %s no se puede leer (%v): se rearma", path, err)
		return
	}
	total := map[string]time.Time{}
	milestoneCache.Lock()
	for k, v := range f.Total {
		if n, err := strconv.Atoi(k); err == nil {
			if _, ok := milestoneCache.found[n]; !ok {
				milestoneCache.found[n] = v
			}
			total[k] = v
		}
	}
	milestoneCache.Unlock()
	fillMoments(&recordMoments.Mutex, recordMoments.at, f.DayRecords)
	fillMoments(&monthRecordMoments.Mutex, monthRecordMoments.at, f.MonthRecords)
	fillMoments(&amountRecordMoments.Mutex, amountRecordMoments.at, f.AmountRecords)
	fillMoments(&levelMoments.Mutex, levelMoments.at, f.Levels)
	momentsStore.Lock()
	momentsStore.last = b
	momentsStore.Unlock()
	log.Printf("tempo: momentos de los hitos leídos de disco: %d topes, %d días, %d meses, %d en plata, %d niveles",
		len(total), len(f.DayRecords), len(f.MonthRecords), len(f.AmountRecords), len(f.Levels))
}

// saveMoments: escribe los momentos si cambió algo desde la última vez. Se llama al terminar una pasada.
func saveMoments() {
	total := map[string]time.Time{}
	milestoneCache.Lock()
	for n, t := range milestoneCache.found {
		total[strconv.Itoa(n)] = t
	}
	milestoneCache.Unlock()
	f := momentsFile{
		Total:         total,
		DayRecords:    copyMoments(&recordMoments.Mutex, recordMoments.at),
		MonthRecords:  copyMoments(&monthRecordMoments.Mutex, monthRecordMoments.at),
		AmountRecords: copyMoments(&amountRecordMoments.Mutex, amountRecordMoments.at),
		Levels:        copyMoments(&levelMoments.Mutex, levelMoments.at),
	}
	b, err := json.MarshalIndent(f, "", " ") // json ordena las llaves: lo mismo da los mismos bytes
	if err != nil {
		return
	}
	momentsStore.Lock()
	defer momentsStore.Unlock()
	if momentsStore.path == "" || string(b) == string(momentsStore.last) {
		return
	}
	tmp := momentsStore.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		log.Printf("tempo: no se pudieron guardar los momentos de los hitos: %v", err)
		return
	}
	if err := os.Rename(tmp, momentsStore.path); err != nil {
		log.Printf("tempo: no se pudieron guardar los momentos de los hitos: %v", err)
		return
	}
	momentsStore.last = b
}
