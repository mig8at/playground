package main

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"

	"creditop/my-tools/tablero/server/internal/livedata"
)

/* LOS DATOS VIVOS de un HTML de los artifacts (internal/livedata; Miguel, 2026-12-21):

	GET /api/live-data?task=<slug>&file=<nombre>.html             lo guardado; si nunca corrió, corre ahora
	                                                               y si venció, devuelve lo de antes y corre de fondo
	GET /api/live-data?task=<slug>&file=<nombre>.html&wait=1      corre lo vencido y espera (o se suma a la corrida
	                                                               que ya está en curso)
	GET /api/live-data?task=<slug>&file=<nombre>.html&refresh=1   corre todo ahora

⚠ A DIFERENCIA DEL RESTO DE LA API, NO CONTESTA A CUALQUIER ORIGEN. Las demás rutas llevan `allow-origin: *`; ésta
devuelve cifras de producción, y con `*` cualquier página abierta en el navegador podría leerlas de localhost (y hacer
correr consultas). Contesta sólo a la interfaz del tablero (:5191) y a sí misma (un HTML abierto directo en :8787). Un
HTML adentro del tablero corre en un iframe aislado, de origen `null`, así que no llama acá: le pide los datos al
tablero por mensaje (`charts.data`, tools/ui/charts.js), y el tablero le pasa SÓLO los del archivo que tiene abierto en
ese iframe (App.vue, `onLiveDataRequest`). */

// liveDataOrigins: la interfaz del tablero, como la abre Cockpit (cockpit/apps.json) y como la abre Vite.
var liveDataOrigins = map[string]bool{"http://localhost:5191": true, "http://127.0.0.1:5191": true}

func registerLiveData(mux *http.ServeMux, store *livedata.Store) {
	mux.HandleFunc("/api/live-data", func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		allowed := liveDataOrigins[origin]
		same := origin == "" || origin == "http://"+r.Host
		// Un `<img>` o un fetch `no-cors` de otra página no mandan Origin: no leerían nada, pero harían correr las
		// consultas contra producción. El navegador marca esos pedidos como `cross-site`.
		if r.Header.Get("Sec-Fetch-Site") == "cross-site" || (!allowed && !same) {
			http.Error(w, "origen no permitido", http.StatusForbidden)
			return
		}
		if allowed {
			w.Header().Set("access-control-allow-origin", origin)
			w.Header().Set("vary", "Origin")
		}
		w.Header().Set("content-type", "application/json")
		w.Header().Set("cache-control", "no-store")
		if r.Method == http.MethodOptions {
			return
		}
		q := r.URL.Query()
		slug, file := q.Get("task"), q.Get("file")
		if !livedata.ValidFile(slug, file) {
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(map[string]string{"error": "task y file tienen que ser una tarea y un HTML de sus artifacts"})
			return
		}
		snap, err := liveDataSnapshot(store, slug, file, q.Get("refresh") == "1", q.Get("wait") == "1")
		if errors.Is(err, livedata.ErrNoSpec) {
			w.WriteHeader(http.StatusNotFound)
		} else if err != nil {
			w.WriteHeader(http.StatusUnprocessableEntity)
		}
		if err != nil {
			json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
			return
		}
		json.NewEncoder(w).Encode(snap)
	})
}

func liveDataSnapshot(store *livedata.Store, slug, file string, refresh, wait bool) (livedata.Snapshot, error) {
	if refresh {
		return store.Refresh(slug, file, false)
	}
	snap, err := store.Read(slug, file)
	if err != nil || !snap.Stale {
		return snap, err
	}
	// Nunca corrió, o se pidió esperar: se corre ahora lo vencido.
	if wait || !snap.Measured() {
		return store.Refresh(slug, file, true)
	}
	// Venció: se devuelve lo de antes (que dice cuándo se midió) y se pone al día de fondo. Quien pidió vuelve con
	// wait=1 y se suma a esta misma corrida.
	go func() {
		if _, err := store.Refresh(slug, file, true); err != nil {
			log.Printf("datos vivos de %s/%s: %v", slug, file, err)
		}
	}()
	snap.Refreshing = true
	return snap, nil
}
