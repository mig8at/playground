package main

// Generar IMEI virtuales y quitar de la lista los que quedaron en cola: lo que pide conseguir un equipo «listo» para el
// cambio sin copiar números de imei.info. Un IMEI es el TAC del modelo (8 dígitos, lo asigna la GSMA), 6 de serie y el
// dígito de Luhn; imei.info hace lo mismo. Medido el 2026-12-04: la plataforma acepta los generados igual que los de
// imei.info (201) y llegan a Ready For Use en la misma proporción, ~1 de cada 5, sin que el modelo parezca decidir.
//
// Esto SÍ escribe candado/qa-phones.json (lo demás del modo QA sólo lo lee). Se edita sin pasar por el struct, para no
// perder los campos ni el orden de cada teléfono: la lista va como JSON crudo.

import (
	"crypto/rand"
	"encoding/json"
	"fmt"
	"math/big"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Los TAC de los modelos que ya se probaron en la tenant de lab (sacados de los IMEI de imei.info).
var qaTACs = []struct{ Model, TAC string }{
	{"S26", "35003045"},
	{"S26+", "35003246"},
	{"S26 Ultra", "35000977"},
	{"Z Flip 8", "35925786"},
	{"S25 Edge", "35200732"},
}

var qaPhonesMu sync.Mutex

func luhnDigit(n14 string) string {
	t := 0
	for i := len(n14) - 1; i >= 0; i-- {
		d := int(n14[i] - '0')
		if (len(n14)-1-i)%2 == 0 {
			d *= 2
			if d > 9 {
				d -= 9
			}
		}
		t += d
	}
	return strconv.Itoa((10 - t%10) % 10)
}

func randDigits(n int) string {
	var b strings.Builder
	for i := 0; i < n; i++ {
		v, _ := rand.Int(rand.Reader, big.NewInt(10))
		b.WriteString(v.String())
	}
	return b.String()
}

// qaDoc es qa-phones.json con los teléfonos crudos: se reescribe con las claves de arriba en su orden de siempre.
type qaDoc struct {
	top     map[string]json.RawMessage
	phones  []json.RawMessage
	retired []json.RawMessage
}

func readQADoc() (*qaDoc, error) {
	b, err := os.ReadFile(qaPhonesFile)
	if err != nil {
		return nil, err
	}
	d := &qaDoc{}
	if err := json.Unmarshal(b, &d.top); err != nil {
		return nil, err
	}
	_ = json.Unmarshal(d.top["phones"], &d.phones)
	_ = json.Unmarshal(d.top["retired"], &d.retired)
	return d, nil
}

func (d *qaDoc) write() error {
	var b strings.Builder
	b.WriteString("{\n")
	keys := []string{"_doc", "phones", "release", "releaseWhy", "retired"}
	for k := range d.top {
		if !contains(keys, k) {
			keys = append(keys, k)
		}
	}
	first := true
	for _, k := range keys {
		var v any
		switch k {
		case "phones":
			v = d.phones
		case "retired":
			if len(d.retired) == 0 {
				continue
			}
			v = d.retired
		default:
			raw, ok := d.top[k]
			if !ok {
				continue
			}
			v = raw
		}
		out, err := json.MarshalIndent(v, "  ", "  ")
		if err != nil {
			return err
		}
		if !first {
			b.WriteString(",\n")
		}
		first = false
		kk, _ := json.Marshal(k)
		b.WriteString("  " + string(kk) + ": " + string(out))
	}
	b.WriteString("\n}\n")
	tmp := qaPhonesFile + ".tmp"
	if err := os.WriteFile(tmp, []byte(b.String()), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, qaPhonesFile)
}

func contains(xs []string, s string) bool {
	for _, x := range xs {
		if x == s {
			return true
		}
	}
	return false
}

func phoneField(raw json.RawMessage, key string) string {
	var m map[string]any
	_ = json.Unmarshal(raw, &m)
	s, _ := m[key].(string)
	return s
}

type qaGenerated struct {
	IMEI  string `json:"imei"`
	Name  string `json:"name"`
	Model string `json:"model"`
	TAC   string `json:"tac"`
}

// qaCandidates arma `count` IMEI virtuales que no están en la lista (ni en `skip`), repartidos entre los modelos de
// qaTACs. No escribe nada: la búsqueda los usa antes de saber cuáles quedan.
func qaCandidates(count int, skip map[string]bool) ([]qaGenerated, error) {
	d, err := readQADoc()
	if err != nil {
		return nil, err
	}
	have := map[string]bool{}
	for k := range skip {
		have[k] = true
	}
	for _, raw := range append(append([]json.RawMessage{}, d.phones...), d.retired...) {
		have[phoneField(raw, "imei")] = true
	}
	start, _ := rand.Int(rand.Reader, big.NewInt(int64(len(qaTACs))))
	var out []qaGenerated
	for k := 0; k < count; k++ {
		t := qaTACs[(int(start.Int64())+k)%len(qaTACs)]
		var imei string
		for {
			n14 := t.TAC + randDigits(6)
			imei = n14 + luhnDigit(n14)
			if !have[imei] {
				break
			}
		}
		have[imei] = true
		out = append(out, qaGenerated{IMEI: imei, Model: t.Model, TAC: t.TAC})
	}
	return out, nil
}

// qaLastN es el número más alto de «Generado <modelo> · N» por modelo, para seguir la numeración.
func qaLastN(d *qaDoc) map[string]int {
	lastN := map[string]int{}
	for _, raw := range append(append([]json.RawMessage{}, d.phones...), d.retired...) {
		name := phoneField(raw, "name")
		if i := strings.LastIndex(name, " · "); i > 0 && strings.HasPrefix(name, "Generado ") {
			if n, err := strconv.Atoi(name[i+len(" · "):]); err == nil && n > lastN[name[:i]] {
				lastN[name[:i]] = n
			}
		}
	}
	return lastN
}

// qaAddGenerated nombra los IMEI («Generado <modelo> · N») y los agrega a la lista con su nota; con `retired` no
// vacío, van a `retired` con ese motivo.
func qaAddGenerated(gs []qaGenerated, note, retired string) ([]qaGenerated, error) {
	qaPhonesMu.Lock()
	defer qaPhonesMu.Unlock()
	d, err := readQADoc()
	if err != nil {
		return nil, err
	}
	lastN := qaLastN(d)
	out := make([]qaGenerated, 0, len(gs))
	for _, g := range gs {
		prefix := "Generado " + g.Model
		lastN[prefix]++
		g.Name = fmt.Sprintf("%s · %d", prefix, lastN[prefix])
		m := map[string]any{"imei": g.IMEI, "name": g.Name, "virtual": true, "note": note + " · TAC " + g.TAC}
		if retired != "" {
			m["retired"] = retired
		}
		// map → JSON ordena las claves; se arma a mano para dejar imei, name, virtual, note, retired en ese orden.
		var b strings.Builder
		b.WriteString("{")
		for i, k := range []string{"imei", "name", "virtual", "note", "retired"} {
			v, ok := m[k]
			if !ok {
				continue
			}
			if i > 0 {
				b.WriteString(",")
			}
			kk, _ := json.Marshal(k)
			vv, _ := json.Marshal(v)
			b.WriteString(string(kk) + ":" + string(vv))
		}
		b.WriteString("}")
		if retired != "" {
			d.retired = append(d.retired, json.RawMessage(b.String()))
		} else {
			d.phones = append(d.phones, json.RawMessage(b.String()))
		}
		out = append(out, g)
	}
	return out, d.write()
}

// qaGenerate agrega `count` IMEI virtuales libres a la lista, repartidos entre los modelos de qaTACs. No los enrola.
func qaGenerate(count int) ([]qaGenerated, error) {
	gs, err := qaCandidates(count, nil)
	if err != nil {
		return nil, err
	}
	note := fmt.Sprintf("generado desde Candado el %s (TAC del modelo, serie al azar y dígito de Luhn)", time.Now().Format("2006-01-02 15:04"))
	return qaAddGenerated(gs, note, "")
}

// qaRetire saca un virtual de la lista y lo deja en `retired` con el motivo. Sólo uno en cola: lo comprueba la consulta.
func (s *Server) qaRetire(imei string) (int, map[string]any) {
	if !qaIsVirtual(imei) {
		return 403, map[string]any{"error": "sólo se quita un IMEI virtual de la lista"}
	}
	if imei == s.qaFocus() {
		return 409, map[string]any{"error": "es el equipo actual: elegí otro antes de quitarlo"}
	}
	c := s.callGatewayAt(s.qaGatewayAt, "GET", "/devices/status?deviceIds="+url.QueryEscape(imei), qaTenant, nil)
	kind, state, _, queue := qaKind(c)
	if kind != "transition" {
		return 409, map[string]any{"error": "sólo se quita uno que quedó en cola; este está «" + kind + "»", "state": state}
	}
	qaPhonesMu.Lock()
	defer qaPhonesMu.Unlock()
	d, err := readQADoc()
	if err != nil {
		return 500, map[string]any{"error": err.Error()}
	}
	for i, raw := range d.phones {
		if phoneField(raw, "imei") != imei {
			continue
		}
		var m map[string]any
		_ = json.Unmarshal(raw, &m)
		reason := fmt.Sprintf("%s: quitado desde Candado; quedó enrolado en la plataforma con «%s» en cola y no se puede desenrolar ni volver a usar como nuevo",
			time.Now().Format("2006-01-02 15:04"), strings.Join(queue, ", "))
		// El motivo va al final, sin reordenar lo demás: se agrega a mano al objeto crudo.
		r := strings.TrimSpace(string(raw))
		rv, _ := json.Marshal(reason)
		raw = json.RawMessage(r[:len(r)-1] + `,"retired":` + string(rv) + "}")
		d.phones = append(d.phones[:i], d.phones[i+1:]...)
		d.retired = append(d.retired, raw)
		if err := d.write(); err != nil {
			return 500, map[string]any{"error": err.Error()}
		}
		qaInventoryForget()
		return 200, map[string]any{"imei": imei, "name": m["name"], "queue": queue}
	}
	return 404, map[string]any{"error": "no está en la lista"}
}

func (s *Server) qaGenerateAPI(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Count int `json:"count"`
	}
	_ = json.NewDecoder(r.Body).Decode(&in)
	if in.Count <= 0 {
		in.Count = 3
	}
	if in.Count > 10 {
		writeJSON(w, 400, map[string]string{"error": "de a 10 como mucho"})
		return
	}
	out, err := qaGenerate(in.Count)
	if err != nil {
		writeJSON(w, 500, map[string]string{"error": err.Error()})
		return
	}
	qaInventoryForget()
	s.mu.Lock()
	s.event(Event{Source: "qa", Op: "generate", Detail: fmt.Sprintf("%d IMEI virtuales generados en %s", len(out), qaPhonesFile)})
	s.mu.Unlock()
	writeJSON(w, 200, map[string]any{"generated": out})
}

func (s *Server) qaRetireAPI(w http.ResponseWriter, r *http.Request) {
	var in struct {
		IMEI    string `json:"imei"`
		Confirm string `json:"confirm"`
	}
	_ = json.NewDecoder(r.Body).Decode(&in)
	if in.IMEI == "" || in.Confirm != in.IMEI {
		writeJSON(w, 400, map[string]string{"error": "falta confirmar: `confirm` tiene que ser el IMEI"})
		return
	}
	code, out := s.qaRetire(in.IMEI)
	if code == 200 {
		s.mu.Lock()
		s.event(Event{Source: "qa", Op: "retire", Detail: in.IMEI + " quitado de la lista: quedó en cola"})
		s.mu.Unlock()
	}
	writeJSON(w, code, out)
}
