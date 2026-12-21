package atlassian

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
)

// La búsqueda CQL ignora `start`: la segunda tanda sale del cursor de `_links.next`. Si se pagina con `start`,
// se repite la primera tanda para siempre (pasó el 2026-12-21 en el primer barrido).
func TestModifiedSinceFollowsTheCursorAndStopsWhenNothingIsNew(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Path != "/wiki/rest/api/content/search" {
			w.WriteHeader(500)
			return
		}
		hit := func(id string, v int) string {
			return fmt.Sprintf(`{"id":"%s","title":"t%s","space":{"key":"K"},"version":{"number":%d,"when":"2026-12-0%dT00:00:00Z","by":{"displayName":"A"}}}`, id, id, v, v)
		}
		switch r.URL.Query().Get("cursor") {
		case "":
			if q := r.URL.Query().Get("cql"); q != `type=page and lastmodified >= "2026-12-01" and space = "K" order by lastmodified desc` {
				t.Errorf("cql = %q", q)
			}
			fmt.Fprintf(w, `{"results":[%s,%s],"_links":{"next":"/rest/api/content/search?next=true&cursor=c1&limit=100"}}`, hit("1", 3), hit("2", 2))
		case "c1":
			fmt.Fprintf(w, `{"results":[%s],"_links":{"next":"/rest/api/content/search?next=true&cursor=c2&limit=100"}}`, hit("3", 1))
		default: // un cursor que devuelve lo ya visto: se corta ahí
			fmt.Fprintf(w, `{"results":[%s],"_links":{"next":"/rest/api/content/search?next=true&cursor=c3"}}`, hit("3", 1))
		}
	}))
	defer srv.Close()
	pages, err := New(srv.URL, "a@b.c", "t").ModifiedSince(context.Background(), "2026-12-01", "K")
	if err != nil || len(pages) != 3 || pages[2].ID != "3" || pages[0].Version != 3 || pages[0].Author != "A" {
		t.Fatalf("ModifiedSince = %+v, %v; quería 1, 2 y 3", pages, err)
	}
	if calls != 3 {
		t.Errorf("hizo %d pedidos; quería 3 (el tercero sin nada nuevo corta)", calls)
	}
}

func TestModifiedSinceRefusesAMalformedDate(t *testing.T) {
	if _, err := New("http://127.0.0.1:1", "a", "t").ModifiedSince(context.Background(), "1 dic", ""); err == nil {
		t.Fatal("una fecha que no es AAAA-MM-DD tiene que fallar antes de salir a la red")
	}
}

// La huella es la del registro (Python, 2026-12-21): sin los espacios al final de cada línea ni al final del todo.
// Un retoque que sólo agrega espacios no la cambia; una palabra, sí.
func TestPageTextHashIgnoresTrailingSpaceButNotWords(t *testing.T) {
	a := PageTextHash("Título", "<p>uno</p><p>dos</p>")
	if b := PageTextHash("Título", "<p>uno   </p><p>dos</p>"); a != b {
		t.Errorf("espacios al final cambiaron la huella")
	}
	if c := PageTextHash("Título", "<p>uno</p><p>tres</p>"); a == c {
		t.Errorf("otra palabra no cambió la huella")
	}
	if d := PageTextHash("Otro", "<p>uno</p><p>dos</p>"); a == d {
		t.Errorf("otro título no cambió la huella")
	}
}

// El valor fijo es el sha256 que da Python para «# T\n\nhola»: si StorageToText cambia de formato, este test
// avisa que las huellas del registro dejaron de compararse (habría que recalcularlas todas).
func TestPageTextHashMatchesTheLedgerFormula(t *testing.T) {
	const want = "d3f2e8ae68b2b90c9390dd5c82e3624333e5ff12b64ee9c41700af1a8a0da710"
	if got := PageTextHash("T", "<p>hola</p>"); got != want {
		t.Errorf("PageTextHash = %s; quería %s", got, want)
	}
}
