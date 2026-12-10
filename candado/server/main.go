// Candado: el laboratorio del bloqueo de equipos (candado/CLAUDE.md).
//
// Un solo proceso con dos caras:
//
//   - /integration/api/v2/* imita a LB One, la API que está delante de Trustonic, CON ESTADO: cada IMEI tiene su
//     ciclo (enrolado, bloqueado, liberado) y lo que no sabemos de Trustonic es una perilla (`knobs`).
//     merchant-gateways (el real, corriendo en local con candado/gateway.sh) le habla a esto como si fuera LB One.
//   - /api/* es la herramienta: el estado, las perillas, las fallas inyectadas y el ensayo del cambio de IMEI, que
//     le habla al GATEWAY (no al mock) como lo haría legacy-backend, para ver la traducción real de cada respuesta.
//
// Todo vive en memoria y se guarda en candado/.data/state.json para sobrevivir a un reinicio. Nada sale de la Mac.
package main

import (
	"bytes"
	crand "crypto/rand"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"math/big"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// ---------------------------------------------------------------------------------------------------------------
// El estado

type Device struct {
	IMEI         string    `json:"imei"`
	Tenant       string    `json:"tenant"`
	Enrollment   string    `json:"enrollment"` // enrolled · released
	Locked       bool      `json:"locked"`
	MarketName   string    `json:"marketName"`
	Model        string    `json:"model"`
	Manufacturer string    `json:"manufacturer"`
	CreatedAt    time.Time `json:"createdAt"`
	ChangedAt    time.Time `json:"changedAt"`
	// Una acción aceptada por la plataforma que el teléfono todavía no aplicó (lock · unlock): hasta que se aplica,
	// el equipo está «en transición» y la plataforma rechaza otra acción sobre él.
	Transition      string    `json:"transition,omitempty"`
	TransitionUntil time.Time `json:"transitionUntil,omitempty"`
	// Ready: enrolado por la API y el teléfono todavía no se configuró (READY_FOR_USE). Medido el 2026-12-04 en el modo
	// QA con un IMEI sin teléfono: stateInfo Idle, «Ready For Use» en la cola, serviceDetails INVENTORY, y liberarlo pide
	// un motivo que el gateway no manda. Se le pasa cuando el teléfono se conecta (checkin).
	Ready bool `json:"ready,omitempty"`
	// Queued: enrolado pero con «Ready For Use» todavía EN COLA (Idle). Medido el 2026-12-04 con 81 IMEI virtuales en la
	// tenant de lab: ~1 de cada 5 llega a listo (stateInfo «Ready For Use», sin cola) y los demás se quedan en cola; uno
	// en cola no se desenrola (DEVICE_INVALID_STATE), así que no sirve como equipo actual de un cambio. La hipótesis
	// `shelf` decide qué le toca a cada enrolado, y `bin/candado shelf <imei> ready|queue` lo fija a mano.
	Queued bool `json:"queued,omitempty"`
}

// Knobs son las hipótesis: lo que Trustonic hace y no está documentado en ningún lado.
type Knobs struct {
	// Qué pasa al liberar un equipo BLOQUEADO.
	//   release_unlocked      lo libera y el equipo queda desbloqueado (sale de la gestión, libre)
	//   reject_request        rechaza el pedido ENTERO con HTTP 422 y DEVICE_STATE_NOT_PERMIT_ACTION (48): lo que
	//                         documenta la colección de Postman del gateway para `release` (por defecto desde el 2026-12-02)
	//   reject                lo rechaza equipo por equipo (HTTP 200, `success: false`) con DEVICE_NOT_ALLOWED_DEREGISTER
	//   release_still_locked  lo libera pero el equipo queda bloqueado y ya nadie lo puede desbloquear
	ReleaseLocked string `json:"releaseLocked"`
	// Si un IMEI liberado se puede volver a enrolar: allow · reject (DEVICE_UID_EXIST).
	Reenroll string `json:"reenroll"`
	// Cuándo aplica el teléfono un bloqueo o un desbloqueo:
	//   instant  al instante (el valor por defecto hasta el 2026-12-03)
	//   delay    a los transitionDelay segundos: mientras tanto, otra acción sobre el equipo se rechaza
	//   checkin  recién cuando el teléfono «se conecta» (POST /api/checkin o el botón del celular). Por defecto desde
	//            el 2026-12-03: es la premisa P1 de la documentación pública de Knox Guard (ver candado/CLAUDE.md)
	// En la plataforma real la consulta trae `transitionState` y `transitionQueue`, y en producción el resultado más
	// común de `device_locks` es DEVICE_INVALID_STATE, que es como el gateway traduce ASSIGNED_ACTION_INVALID.
	Transitions string `json:"transitions"`
	// Qué le pasa a un equipo recién enrolado (sin teléfono que se conecte):
	//   ready   llega a listo (stateInfo «Ready For Use»): el camino feliz, por defecto
	//   queue   se queda con «Ready For Use» en cola, como 4 de cada 5 en la plataforma real
	//   random  1 de cada 5 llega a listo, como se midió el 2026-12-04
	Shelf string `json:"shelf"`
}

var defaultKnobs = Knobs{ReleaseLocked: "reject_request", Reenroll: "allow", Transitions: "checkin", Shelf: "ready"}

// Cuánto tarda el teléfono en aplicar una acción con la hipótesis `delay`.
const transitionDelay = 10 * time.Second

var knobChoices = map[string][]string{
	"releaseLocked": {"reject_request", "reject", "release_unlocked", "release_still_locked"},
	"reenroll":      {"allow", "reject"},
	"transitions":   {"instant", "delay", "checkin"},
	"shelf":         {"ready", "queue", "random"},
}

// Fault es una falla inyectada: las próximas `Times` llamadas a `Op` responden con `Code`.
// Status 200 la pone en el resultado del equipo (como un rechazo de negocio); otro status, en toda la respuesta.
type Fault struct {
	Op     string `json:"op"` // upload · query · lock · unlock · release
	Status int    `json:"status"`
	Code   string `json:"code"`
	Times  int    `json:"times"`
}

type Event struct {
	Seq    int       `json:"seq"`
	At     time.Time `json:"at"`
	Source string    `json:"source"` // lbone (lo que recibió el mock) · swap (el ensayo) · seed (a mano)
	Op     string    `json:"op"`
	IMEI   string    `json:"imei,omitempty"`
	Tenant string    `json:"tenant,omitempty"`
	Code   string    `json:"code,omitempty"`
	Detail string    `json:"detail,omitempty"`
	Before string    `json:"before,omitempty"`
	After  string    `json:"after,omitempty"`
	Fault  bool      `json:"fault,omitempty"`
	// Sólo en los pasos del ensayo (source swap): si el paso salió bien y de qué tipo es (check, action, …).
	OK   *bool  `json:"ok,omitempty"`
	Kind string `json:"kind,omitempty"`
}

// Message es lo que legacy-backend le pidió a la mensajería y el buzón de Candado se quedó (no sale de la Mac).
type Message struct {
	Seq    int       `json:"seq"`
	At     time.Time `json:"at"`
	Method string    `json:"method"`
	Path   string    `json:"path"`
	To     string    `json:"to,omitempty"`
	Kind   string    `json:"kind,omitempty"` // sms · whatsapp · email, según lo que traiga el pedido
	Text   string    `json:"text,omitempty"`
	Body   any       `json:"body,omitempty"`
}

type State struct {
	Messages []Message          `json:"messages"`
	Devices  map[string]*Device `json:"devices"`
	Knobs    Knobs              `json:"knobs"`
	Faults   []Fault            `json:"faults"`
	Events   []Event            `json:"events"`
	Seq      int                `json:"seq"`
	// El celular de la vista simple: el IMEI que tiene hoy y los que fue teniendo (el primero, el original).
	// Cuando un cambio sale bien desde el IMEI en foco, el foco pasa al nuevo.
	Focus   string   `json:"focus"`
	Lineage []string `json:"lineage"`
	// El teléfono de pruebas que es hoy «el celular» del modo QA (qa.go): cambia cuando un cambio en qa sale bien.
	QAFocus string `json:"qaFocus,omitempty"`
	// El IMEI que dejó sin liberar el último cambio en qa (falló liberar después de guardar): sólo ése se puede
	// reintentar liberar (/api/qa/retry-release), como el retry-release del backoffice.
	QAReleasePending string `json:"qaReleasePending,omitempty"`
	// Cómo se vendió el celular (IMEI, tenant y si estaba bloqueado): «empezar de cero» lo vuelve a dejar así.
	PhoneStart *PhoneStart `json:"phoneStart,omitempty"`
	// Los pasos marcados para fallar (los puntos del flujo). Valen también para un cambio que viene de afuera (el
	// backoffice por el gateway real): mientras un paso está marcado, toda llamada que le corresponde falla con un 500.
	FailAt []string `json:"failAt"`
	// La pausa antes de contestar cada llamada a la plataforma, para ver un cambio de afuera avanzar paso a paso.
	PaceMs int `json:"paceMs"`
	// Cada pedido que llegó a la plataforma simulada (wire.go), para la consola de abajo. «Empezar de cero» la borra.
	Wire []WireCall `json:"wire"`
	// Los IMEI que son el equipo de otro crédito vigente (simulado, rules.go). «Empezar de cero» los borra.
	OtherCredits []string `json:"otherCredits"`
	// Los cambios de equipo pedidos con el código del cliente, para auditoría (record.go). «Empezar de cero» los borra.
	Swaps []SwapRecord `json:"swaps"`
	// El pedido de cambio esperando el código del cliente (otp.go). «Empezar de cero» lo borra.
	OTP *OTPChallenge `json:"otp,omitempty"`
}

// followReplacement: cuando se libera el celular en foco y en la misma tenant hay un equipo más nuevo enrolado (el
// que lo reemplazó, como en un cambio desde el backoffice), el celular pasa a ser ese. Con el candado tomado.
func (s *Server) followReplacement(old, tenant string) {
	var next *Device
	for _, d := range s.st.Devices {
		if d.IMEI == old || d.Tenant != tenant || d.Enrollment == "released" {
			continue
		}
		if next == nil || d.CreatedAt.After(next.CreatedAt) {
			next = d
		}
	}
	if next == nil {
		return
	}
	s.st.Focus = next.IMEI
	s.st.Lineage = append(s.st.Lineage, next.IMEI)
	s.event(Event{Source: "seed", Op: "focus", IMEI: next.IMEI, Tenant: tenant, Detail: "el celular ahora es " + next.IMEI})
}

// markedStep dice a qué paso del cambio corresponde una llamada, si ese paso está marcado para fallar. Se reconoce
// por la operación y por el equipo: el celular en foco es el actual, cualquier otro es el nuevo. Las compensaciones
// (liberar el nuevo, volver a bloquear el actual) no tienen punto: no se marcan. Con el candado tomado.
func (s *Server) markedStep(op, imei string) string {
	isOld := imei != "" && imei == s.st.Focus
	step := ""
	switch {
	case op == "upload":
		step = "enroll_new"
	case op == "query" && isOld:
		step = "status_old"
	case op == "query":
		step = "status_new"
	case op == "lock" && !isOld:
		step = "lock_new"
	case op == "unlock" && isOld:
		step = "unlock_old"
	case op == "release" && isOld:
		step = "release_old"
	}
	for _, f := range s.st.FailAt {
		if f == step {
			return step
		}
	}
	return ""
}

type PhoneStart struct {
	IMEI   string `json:"imei"`
	Tenant string `json:"tenant"`
	Locked bool   `json:"locked"`
}

// Las tenants. El gateway guarda en Secrets Manager una llave por tenant (candado/gateway.sh): la llave de la tenant
// X es «candado-key:X», y el token que da LB One es «candado-token:X». Siempre están las dos de prueba; además, las
// que gateway.sh declara en candado/.data/tenants.json (los alias de los comercios de la base local, p. ej.
// local-270: la tenant real del comercio queda en el secreto y nunca llega acá).
var baseTenants = []string{"candado-tenant-a", "candado-tenant-b"}

const keyPrefix, tokenPrefix = "candado-key:", "candado-token:"

// knownTenants: las de prueba más las declaradas. Se lee en cada llamada: gateway.sh puede escribirlo después.
func (s *Server) knownTenants() []string {
	set := map[string]bool{}
	for _, t := range baseTenants {
		set[t] = true
	}
	if b, err := os.ReadFile(filepath.Join(filepath.Dir(s.file), "tenants.json")); err == nil {
		var extra []string
		if json.Unmarshal(b, &extra) == nil {
			for _, t := range extra {
				if t != "" {
					set[t] = true
				}
			}
		}
	}
	out := make([]string, 0, len(set))
	for t := range set {
		out = append(out, t)
	}
	sort.Strings(out)
	return out
}

func (s *Server) isTenant(t string) bool {
	for _, k := range s.knownTenants() {
		if k == t {
			return true
		}
	}
	return false
}

type Server struct {
	mu          sync.Mutex
	st          State
	file        string
	gatewayAt   string
	client      *http.Client
	messagingAt string
	qaGatewayAt string // el gateway del modo QA, contra la plataforma REAL (qa.go, gateway-qa.sh)
	// La falla de negocio de la llamada en curso: se aplica al primer equipo. Sólo con el candado tomado.
	pendingItemFault *Fault
}

func (s *Server) save() {
	if s.file == "" {
		return
	}
	b, err := json.MarshalIndent(s.st, "", " ")
	if err != nil {
		return
	}
	_ = os.MkdirAll(filepath.Dir(s.file), 0o755)
	_ = os.WriteFile(s.file, b, 0o644)
}

func (s *Server) load() {
	s.st = State{Devices: map[string]*Device{}, Knobs: defaultKnobs}
	b, err := os.ReadFile(s.file)
	if err != nil {
		return
	}
	var st State
	if json.Unmarshal(b, &st) == nil {
		if st.Devices == nil {
			st.Devices = map[string]*Device{}
		}
		if st.Knobs.ReleaseLocked == "" {
			st.Knobs = defaultKnobs
		}
		s.st = st
	}
}

// event deja una línea en la historia. Se llama con el candado tomado.
func (s *Server) event(e Event) {
	s.st.Seq++
	e.Seq = s.st.Seq
	e.At = time.Now()
	s.st.Events = append(s.st.Events, e)
	if len(s.st.Events) > 500 {
		s.st.Events = s.st.Events[len(s.st.Events)-500:]
	}
}

func describe(d *Device) string {
	if d == nil {
		return "no existe"
	}
	lock := "desbloqueado"
	if d.Locked {
		lock = "bloqueado"
	}
	pending := ""
	switch d.Transition {
	case "lock":
		pending = " · bloqueo pendiente"
	case "unlock":
		pending = " · desbloqueo pendiente"
	}
	if d.Enrollment == "released" {
		return "desenrolado · " + lock + pending
	}
	if d.Ready && d.Queued {
		return "enrolado · en cola"
	}
	if d.Ready {
		return "enrolado · listo"
	}
	return "enrolado · " + lock + pending
}

// applyTransition hace que el teléfono aplique la acción pendiente. Con el candado tomado.
func (s *Server) applyTransition(d *Device, why string) {
	if d == nil || d.Transition == "" {
		return
	}
	before := describe(d)
	op := d.Transition
	d.Locked = op == "lock"
	d.Transition, d.TransitionUntil, d.ChangedAt = "", time.Time{}, time.Now()
	s.event(Event{Source: "phone", Op: "checkin", IMEI: d.IMEI, Tenant: d.Tenant, Code: "REQUEST_SUCCESS",
		Before: before, After: describe(d), Detail: why})
}

// settle aplica las transiciones vencidas (hipótesis `delay`). Con el candado tomado.
func (s *Server) settle() {
	if s.st.Knobs.Transitions != "delay" {
		return
	}
	now := time.Now()
	for _, d := range s.st.Devices {
		if d.Transition != "" && !d.TransitionUntil.IsZero() && !now.Before(d.TransitionUntil) {
			s.applyTransition(d, "el teléfono aplicó la acción (pasaron los segundos de la hipótesis)")
		}
	}
}

// takeFault devuelve la falla pendiente de esa operación, si hay, y la gasta. Con el candado tomado.
func (s *Server) takeFault(op string) *Fault {
	for i := range s.st.Faults {
		f := &s.st.Faults[i]
		if f.Op == op && f.Times > 0 {
			f.Times--
			out := *f
			if f.Times == 0 {
				s.st.Faults = append(s.st.Faults[:i], s.st.Faults[i+1:]...)
			}
			return &out
		}
	}
	return nil
}

// ---------------------------------------------------------------------------------------------------------------
// Los equipos que conoce el mock: el nombre sale del TAC (los 8 primeros dígitos), como en la plataforma.

var catalog = map[string][3]string{
	"35332711": {"Samsung", "SM-A515F", "Galaxy A51"},
	"35438011": {"Samsung", "SM-A515F", "Galaxy A51"},
	"35003246": {"Samsung", "SM-S936B", "Galaxy S26 Plus"},
	"35663009": {"Samsung", "SM-N960F", "Galaxy Note 9"},
	"35209632": {"Infinix", "X6880", "HOT 50 Pro"},
	"86657207": {"Samsung", "SM-G9006V", "Galaxy S5"},
}

func modelOf(imei string) [3]string {
	if m, ok := catalog[imei[:8]]; ok {
		return m
	}
	return [3]string{"Genérico", "TEST-" + imei[11:], "Equipo de prueba " + imei[11:]}
}

func luhnOK(imei string) bool {
	if len(imei) != 15 {
		return false
	}
	sum := 0
	for i := 0; i < 15; i++ {
		c := imei[14-i]
		if c < '0' || c > '9' {
			return false
		}
		d := int(c - '0')
		if i%2 == 1 {
			d *= 2
			if d > 9 {
				d -= 9
			}
		}
		sum += d
	}
	return sum%10 == 0
}

// ---------------------------------------------------------------------------------------------------------------
// LB One

var messages = map[string]string{
	"REQUEST_SUCCESS":           "Request is successful",
	"DEVICE_UID_NOT_FOUND":      "Device UID not found",
	"DEVICE_UID_EXIST":          "Device UID already exists",
	"DEVICE_UID_OWNED_BY_OTHER": "Device UID is owned by another tenant",
	"DEVICE_UID_ARCHIVED":       "Device UID is archived",
	// El mensaje es el real (modo QA, 2026-12-04); el código crudo no se vio: el gateway lo devolvió como
	// external_service_error.
	"RELEASE_REASON_REQUIRED":        "Releasing a device in READY_FOR_USE state under POSTPAID requires reason='SOLD_FOR_CASH' to confirm the device was sold for cash.",
	"DEVICE_IS_IDLE_RELEASE_STATE":   "Device is in idle release state",
	"DEVICE_IS_ALREADY_UNLOCKED":     "Device is already unlocked",
	"DEVICE_NOT_ALLOWED_DEREGISTER":  "Device is not allowed to deregister",
	"DEVICE_STATE_NOT_PERMIT_ACTION": "Device state does not permit this action",
	"ASSIGNED_ACTION_INVALID":        "Assigned action is invalid: the device is in a state transition",
	"DEVICE_UID_NOT_VALID_LUHN":      "Device UID is not valid (Luhn)",
	"BATCH_ACTION_ID_NOT_FOUND":      "Batch action ID not found",
	"AUTHENTICATION":                 "Unauthorized",
	"INTERNAL_ERROR":                 "An unexpected error occurred",
}

func msg(code string) string {
	if m, ok := messages[code]; ok {
		return m
	}
	return code
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func lboneError(w http.ResponseWriter, status int, code string) {
	writeJSON(w, status, map[string]string{"resultCode": code, "resultMessage": msg(code)})
}

// tenantOf lee la tenant del token. El token lo da /authorization/token a cambio de la llave de la tenant.
func (s *Server) tenantOf(r *http.Request) string {
	t := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	if strings.HasPrefix(t, tokenPrefix) && s.isTenant(strings.TrimPrefix(t, tokenPrefix)) {
		return strings.TrimPrefix(t, tokenPrefix)
	}
	return ""
}

type item = map[string]any

func result(uid, code string) item {
	return item{"deviceUid": uid, "resultCode": code, "resultMessage": msg(code)}
}

func (s *Server) lbone(rw http.ResponseWriter, r *http.Request) {
	op := strings.TrimPrefix(r.URL.Path, "/integration/api/v2/")
	var body map[string]any
	if r.Body != nil {
		_ = json.NewDecoder(r.Body).Decode(&body)
	}
	// La consola: la llamada aparece en curso al llegar y se completa con lo que se contestó (después de soltar el
	// candado: los defer corren al revés).
	started := time.Now()
	w := &recorder{ResponseWriter: rw}
	seq := s.startWire(r, op, body, started)
	defer s.finishWire(seq, w, started)

	// Cada servicio tarda lo que tarda la plataforma real (wire.go), y «Con pausas» le suma lo suyo, como para ver
	// avanzar un cambio que viene del backoffice.
	time.Sleep(latencyOf(op))
	s.mu.Lock()
	pace := s.st.PaceMs
	s.mu.Unlock()
	if pace > 0 && op != "authorization/token" {
		time.Sleep(time.Duration(pace) * time.Millisecond)
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	defer s.save()

	if op == "authorization/token" {
		key, _ := body["apiKey"].(string)
		if t := strings.TrimPrefix(key, keyPrefix); strings.HasPrefix(key, keyPrefix) && s.isTenant(t) {
			s.event(Event{Source: "lbone", Op: "token", Tenant: t, Code: "REQUEST_SUCCESS"})
			writeJSON(w, 200, map[string]string{"token": tokenPrefix + t, "expireTime": time.Now().Add(time.Hour).UTC().Format(time.RFC3339)})
			return
		}
		s.event(Event{Source: "lbone", Op: "token", Code: "AUTHENTICATION", Detail: "llave desconocida"})
		lboneError(w, 401, "AUTHENTICATION")
		return
	}

	s.settle()
	tenant := s.tenantOf(r)
	if tenant == "" {
		lboneError(w, 401, "AUTHENTICATION")
		return
	}

	short := map[string]string{"device/upload": "upload", "query/devices": "query", "device/lock": "lock",
		"device/unlock": "unlock", "device/release": "release", "device/pinunlock": "pinunlock", "device/notify": "notify"}[op]
	// El IMEI al que iba la llamada, para que la caída aparezca en el paso a paso de ese equipo.
	callIMEI, _ := body["imei"].(string)
	for _, key := range []string{"lockList", "unLockList", "deviceReleaseList", "deviceList"} {
		if l := listOf(body, key); callIMEI == "" && len(l) > 0 {
			callIMEI = l[0]
		}
	}
	if callIMEI == "" {
		callIMEI = r.URL.Query().Get("deviceUid")
	}
	if step := s.markedStep(short, callIMEI); step != "" {
		d := s.st.Devices[callIMEI]
		s.event(Event{Source: "lbone", Op: short, IMEI: callIMEI, Tenant: tenant, Code: "INTERNAL_ERROR",
			Detail: "falla marcada en el paso «" + step + "»", Before: describe(d), After: describe(d), Fault: true})
		lboneError(w, 500, "INTERNAL_ERROR")
		return
	}
	if f := s.takeFault(short); f != nil && f.Status != 200 {
		imei := callIMEI
		d := s.st.Devices[imei]
		s.event(Event{Source: "lbone", Op: short, IMEI: imei, Tenant: tenant, Code: f.Code, Detail: "falla inyectada",
			Before: describe(d), After: describe(d), Fault: true})
		lboneError(w, f.Status, f.Code)
		return
	} else if f != nil {
		// La falla de negocio se aplica abajo, al primer equipo.
		s.pendingItemFault = f
	}
	defer func() { s.pendingItemFault = nil }()

	switch op {
	case "device/upload":
		s.upload(w, tenant, body)
	case "query/devices":
		s.query(w, tenant, body)
	case "device/lock":
		s.perDevice(w, tenant, "lock", listOf(body, "lockList"), "lockResponseList", nil)
	case "device/unlock":
		s.perDevice(w, tenant, "unlock", listOf(body, "unLockList"), "unlockResponseList", nil)
	case "device/release":
		// La variante del pedido entero: si algún equipo está bloqueado, LB One rechaza todo con 422 y el gateway
		// contesta 422 «Device state does not permit this action» (su errorStatusMap), no un resultado por equipo.
		if s.st.Knobs.ReleaseLocked == "reject_request" {
			uids := listOf(body, "deviceReleaseList")
			for _, uid := range uids {
				if d := s.st.Devices[uid]; d != nil && d.Tenant == tenant && d.Enrollment != "released" && d.Locked && d.Transition == "" {
					s.event(Event{Source: "lbone", Op: "release", IMEI: strings.Join(uids, ","), Tenant: tenant,
						Code: "DEVICE_STATE_NOT_PERMIT_ACTION", Before: describe(d), After: describe(d),
						Detail: "hipótesis: rechaza el pedido entero (HTTP 422) porque un equipo está bloqueado"})
					lboneError(w, 422, "DEVICE_STATE_NOT_PERMIT_ACTION")
					return
				}
			}
		}
		s.perDevice(w, tenant, "release", listOf(body, "deviceReleaseList"), "releaseResponseList", releaseReasons(body))
	case "device/pinunlock", "device/notify":
		s.event(Event{Source: "lbone", Op: short, Tenant: tenant, Code: "REQUEST_SUCCESS"})
		writeJSON(w, 200, map[string]any{"resultCode": "REQUEST_SUCCESS", "resultMessage": msg("REQUEST_SUCCESS")})
	case "query/batchAction":
		lboneError(w, 404, "BATCH_ACTION_ID_NOT_FOUND")
	default:
		http.NotFound(w, r)
	}
}

func listOf(body map[string]any, key string) []string {
	var out []string
	if arr, ok := body[key].([]any); ok {
		for _, x := range arr {
			if m, ok := x.(map[string]any); ok {
				if uid, ok := m["deviceUid"].(string); ok {
					out = append(out, uid)
				}
			}
		}
	}
	return out
}

func (s *Server) upload(w http.ResponseWriter, tenant string, body map[string]any) {
	imei, _ := body["imei"].(string)
	before := describe(s.st.Devices[imei])
	fail := func(code string) {
		s.event(Event{Source: "lbone", Op: "upload", IMEI: imei, Tenant: tenant, Code: code, Before: before, After: before, Fault: s.pendingItemFault != nil})
		lboneError(w, 400, code)
	}
	if f := s.pendingItemFault; f != nil {
		fail(f.Code)
		return
	}
	if !luhnOK(imei) {
		fail("DEVICE_UID_NOT_VALID_LUHN")
		return
	}
	d := s.st.Devices[imei]
	switch {
	case d != nil && d.Enrollment == "enrolled" && d.Tenant != tenant:
		fail("DEVICE_UID_OWNED_BY_OTHER")
		return
	case d != nil && d.Enrollment == "enrolled":
		fail("DEVICE_UID_EXIST")
		return
	case d != nil && d.Enrollment == "released" && s.st.Knobs.Reenroll == "reject":
		fail("DEVICE_UID_EXIST")
		return
	}
	now := time.Now()
	m := modelOf(imei)
	if d == nil {
		d = &Device{IMEI: imei, CreatedAt: now, Manufacturer: m[0], Model: m[1], MarketName: m[2]}
		s.st.Devices[imei] = d
	}
	d.Tenant, d.Enrollment, d.ChangedAt = tenant, "enrolled", now
	d.Ready = true // hasta que el teléfono se configure (se conecte)
	switch s.st.Knobs.Shelf {
	case "queue":
		d.Queued = true
	case "random":
		n, _ := crand.Int(crand.Reader, big.NewInt(5))
		d.Queued = n.Int64() != 0
	default:
		d.Queued = false
	}
	// Un equipo liberado que seguía bloqueado (release_still_locked) vuelve a la gestión bloqueado.
	s.event(Event{Source: "lbone", Op: "upload", IMEI: imei, Tenant: tenant, Code: "REQUEST_SUCCESS", Before: before, After: describe(d)})
	writeJSON(w, 200, map[string]any{"resultCode": "REQUEST_SUCCESS", "resultMessage": msg("REQUEST_SUCCESS"),
		"uploadId": s.st.Seq, "uploadStatus": "COMPLETED", "deviceUid": imei, "serviceName": "LockService", "serviceStatus": "ACTIVE"})
}

func (s *Server) query(w http.ResponseWriter, tenant string, body map[string]any) {
	list := listOf(body, "deviceList")
	out := []item{}
	for _, uid := range list {
		d := s.st.Devices[uid]
		if d == nil || d.Tenant != tenant {
			// Como la plataforma real con un IMEI que no tiene (modo QA, 2026-12-04): un ítem con el IMEI y la tenant, sin
			// estado. El gateway lee el enrollmentStatus vacío como 0 y lo traduce COMPLETED: «no está» se distingue
			// porque no trae createdAt ni stateInfo.
			out = append(out, item{"deviceUid": uid, "tenantName": tenant})
			continue
		}
		// Como contesta la plataforma real (medido el 2026-12-03 con el teléfono de pruebas de qa, modo QA): el estado
		// va en stateInfo (Active o Locked) y lo que el teléfono no aplicó, en transitionState y transitionQueue con los
		// mismos valores. lockStatus llega 0 siempre: el gateway lo traduce `unlocked` también con el equipo bloqueado.
		enrollment, lockStatus, stateInfo := 0, 0, "Active"
		if d.Locked {
			stateInfo = "Locked"
		}
		transition := ""
		switch d.Transition {
		case "lock":
			transition = "Locked"
		case "unlock":
			transition = "Active"
		}
		var queue []string
		if transition != "" {
			queue = []string{transition}
		}
		if d.Enrollment == "released" {
			enrollment = 3 // stateInfo de un liberado: sin medir (liberar no se prueba con el teléfono real)
		}
		service := "POSTPAID"
		if d.Ready && d.Enrollment != "released" {
			if d.Queued {
				// En cola (medido): Idle, con «Ready For Use» en transitionState y en la cola, servicio INVENTORY.
				stateInfo, transition, queue, service = "Idle", "Ready For Use", []string{"Ready For Use"}, "INVENTORY"
			} else {
				// Listo (medido): stateInfo «Ready For Use», sin nada en la cola, servicio POSTPAID.
				stateInfo, transition, queue = "Ready For Use", "", nil
			}
		}
		out = append(out, item{"deviceUid": d.IMEI, "imei": d.IMEI, "stateInfo": stateInfo, "enrollmentStatus": enrollment, "serviceDetails": service,
			"lockStatus": lockStatus, "deviceModel": d.Model, "deviceManufacturer": d.Manufacturer, "deviceMarketName": d.MarketName,
			"tenantName": d.Tenant, "tac": d.IMEI[:8], "lastCheckIn": d.ChangedAt.UTC().Format(time.RFC3339),
			"lastChanged": d.ChangedAt.UTC().Format(time.RFC3339), "createdTimeStamp": d.CreatedAt.UTC().Format(time.RFC3339),
			"transitionState": transition, "transitionQueue": queue})
	}
	s.event(Event{Source: "lbone", Op: "query", IMEI: strings.Join(list, ","), Tenant: tenant, Code: "REQUEST_SUCCESS",
		Detail: fmt.Sprintf("%d de %d encontrados", len(out), len(list))})
	writeJSON(w, 200, map[string]any{"resultCode": "REQUEST_SUCCESS", "resultMessage": msg("REQUEST_SUCCESS"), "deviceResponseList": out})
}

// perDevice resuelve lock, unlock y release, equipo por equipo, como responde la plataforma.
// releaseReasons: el motivo de cada equipo de un pedido de liberación (`deviceReleaseList[].reason`).
func releaseReasons(body map[string]any) map[string]string {
	out := map[string]string{}
	l, _ := body["deviceReleaseList"].([]any)
	for _, x := range l {
		if m, ok := x.(map[string]any); ok {
			uid, _ := m["deviceUid"].(string)
			reason, _ := m["reason"].(string)
			out[uid] = reason
		}
	}
	return out
}

// perDevice resuelve lock, unlock y release; `reasons` es el motivo de cada equipo al liberar (nil en lo demás).
func (s *Server) perDevice(w http.ResponseWriter, tenant, op string, uids []string, listKey string, reasons map[string]string) {
	results := []item{}
	for i, uid := range uids {
		d := s.st.Devices[uid]
		before := describe(d)
		code, note := "REQUEST_SUCCESS", ""
		switch {
		case i == 0 && s.pendingItemFault != nil:
			code, note = s.pendingItemFault.Code, "falla inyectada"
		case d == nil || d.Tenant != tenant:
			code = "DEVICE_UID_NOT_FOUND"
		case d.Enrollment == "released":
			code = "DEVICE_UID_ARCHIVED"
		case d.Transition != "":
			code, note = "ASSIGNED_ACTION_INVALID", "hipótesis: el equipo está en transición ("+d.Transition+" pendiente) y la plataforma rechaza otra acción"
		case op == "lock" && d.Locked:
			code = "DEVICE_IS_IDLE_RELEASE_STATE"
		case op == "unlock" && !d.Locked:
			code = "DEVICE_IS_ALREADY_UNLOCKED"
		case op == "release" && d.Ready && d.Queued:
			code, note = "ASSIGNED_ACTION_INVALID", "medido: un equipo con «Ready For Use» en cola no se desenrola (el gateway lo traduce DEVICE_INVALID_STATE)"
		case op == "release" && d.Ready && reasons[uid] != "SOLD_FOR_CASH":
			code, note = "RELEASE_REASON_REQUIRED", "medido: un equipo que no se configuró (READY_FOR_USE) sólo se desenrola con reason SOLD_FOR_CASH"
		case op == "release" && d.Locked && s.st.Knobs.ReleaseLocked == "reject":
			code, note = "DEVICE_NOT_ALLOWED_DEREGISTER", "hipótesis: no se desenrola un equipo bloqueado"
		}
		if code == "REQUEST_SUCCESS" {
			d.ChangedAt = time.Now()
			switch op {
			case "lock", "unlock":
				if s.st.Knobs.Transitions == "instant" || s.st.Knobs.Transitions == "" {
					d.Locked = op == "lock"
				} else {
					// La plataforma acepta, pero el teléfono lo aplica después.
					d.Transition = op
					if s.st.Knobs.Transitions == "delay" {
						d.TransitionUntil = time.Now().Add(transitionDelay)
						note = fmt.Sprintf("hipótesis: el teléfono lo aplica en %d s", int(transitionDelay.Seconds()))
					} else {
						note = "hipótesis: el teléfono lo aplica cuando se conecte"
					}
				}
			case "release":
				d.Enrollment = "released"
				if d.Locked && s.st.Knobs.ReleaseLocked == "release_unlocked" {
					d.Locked, note = false, "hipótesis: desenrolar lo desbloquea"
				} else if d.Locked {
					note = "hipótesis: queda bloqueado y fuera de la gestión"
				}
				if uid == s.st.Focus {
					s.followReplacement(uid, tenant)
				}
			}
		}
		s.event(Event{Source: "lbone", Op: op, IMEI: uid, Tenant: tenant, Code: code, Detail: note, Before: before,
			After: describe(s.st.Devices[uid]), Fault: note == "falla inyectada"})
		results = append(results, result(uid, code))
	}
	writeJSON(w, 200, map[string]any{"resultCode": "REQUEST_SUCCESS", "resultMessage": msg("REQUEST_SUCCESS"), listKey: results})
}

// ---------------------------------------------------------------------------------------------------------------
// La herramienta

func (s *Server) snapshot() map[string]any {
	s.settle()
	devices := make([]*Device, 0, len(s.st.Devices))
	for _, d := range s.st.Devices {
		cp := *d
		devices = append(devices, &cp)
	}
	sort.Slice(devices, func(i, j int) bool { return devices[i].CreatedAt.Before(devices[j].CreatedAt) })
	tl := s.knownTenants()
	// Listas vacías, nunca null: la interfaz las recorre sin preguntar.
	events := append([]Event{}, s.st.Events...)
	faults := append([]Fault{}, s.st.Faults...)
	messages := append([]Message{}, s.st.Messages...)
	return map[string]any{"messages": messages, "messaging": s.messagingAt, "devices": devices, "knobs": s.st.Knobs, "knobChoices": knobChoices, "faults": faults,
		"tenants": tl, "events": events, "gateway": s.gatewayAt,
		"focus": s.st.Focus, "lineage": append([]string{}, s.st.Lineage...), "phoneStart": s.st.PhoneStart,
		"failAt": append([]string{}, s.st.FailAt...), "paceMs": s.st.PaceMs, "otp": s.st.OTP.public(), "wire": append([]WireCall{}, s.st.Wire...), "swaps": append([]SwapRecord{}, s.st.Swaps...)}
}

func (s *Server) gatewayUp() bool {
	// Sin la cabecera de tenant: el gateway contesta 400 desde su middleware, sin llegar a LB One, así que
	// preguntar si está arriba no ensucia la lista de llamadas.
	req, _ := http.NewRequest("GET", s.gatewayAt+"/api/v1/device-locking/devices/status", nil)
	c := &http.Client{Timeout: 3 * time.Second}
	resp, err := c.Do(req)
	if err != nil {
		return false
	}
	resp.Body.Close()
	return true
}

func (s *Server) api(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api")
	if s.qaAPI(w, r, path) {
		return
	}
	if s.creditsAPI(w, r, path) {
		return
	}
	if s.otpAPI(w, r, path) {
		return
	}
	if s.rulesAPI(w, r, path) {
		return
	}
	switch {
	case path == "/state" && r.Method == "GET":
		s.mu.Lock()
		snap := s.snapshot()
		s.mu.Unlock()
		snap["gatewayUp"] = s.gatewayUp()
		writeJSON(w, 200, snap)

	case path == "/fail-at" && r.Method == "POST":
		// Los puntos del flujo marcados para fallar: reemplaza la lista entera.
		var in struct {
			Steps []string `json:"steps"`
		}
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			writeJSON(w, 400, map[string]string{"error": "esperaba {steps: [...]}"})
			return
		}
		s.mu.Lock()
		s.st.FailAt = append([]string{}, in.Steps...)
		s.save()
		s.mu.Unlock()
		writeJSON(w, 200, map[string]any{"failAt": in.Steps})

	case path == "/pace" && r.Method == "POST":
		var in struct {
			Ms int `json:"ms"`
		}
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil || in.Ms < 0 || in.Ms > 5000 {
			writeJSON(w, 400, map[string]string{"error": "esperaba {ms: 0..5000}"})
			return
		}
		s.mu.Lock()
		s.st.PaceMs = in.Ms
		s.save()
		s.mu.Unlock()
		writeJSON(w, 200, map[string]int{"paceMs": in.Ms})

	case path == "/shelf" && r.Method == "POST":
		// Fija si un enrolado está listo o en cola, para que una prueba no dependa del azar.
		var in struct {
			IMEI  string `json:"imei"`
			State string `json:"state"` // ready · queue
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		s.mu.Lock()
		d := s.st.Devices[in.IMEI]
		if d == nil || d.Enrollment != "enrolled" || !d.Ready || (in.State != "ready" && in.State != "queue") {
			s.mu.Unlock()
			writeJSON(w, 409, map[string]string{"error": "sólo un enrolado sin teléfono configurado pasa a ready o queue"})
			return
		}
		before := describe(d)
		d.Queued = in.State == "queue"
		d.ChangedAt = time.Now()
		s.event(Event{Source: "seed", Op: "shelf", IMEI: d.IMEI, Tenant: d.Tenant, Before: before, After: describe(d)})
		s.save()
		cp := *d
		s.mu.Unlock()
		writeJSON(w, 200, cp)

	case path == "/checkin" && r.Method == "POST":
		// «El teléfono se conectó»: aplica la acción pendiente (hipótesis `checkin`, o adelanta la de `delay`).
		var in struct {
			IMEI string `json:"imei"`
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		s.mu.Lock()
		d := s.st.Devices[in.IMEI]
		if d == nil || (d.Transition == "" && !d.Ready) {
			s.mu.Unlock()
			writeJSON(w, 409, map[string]string{"error": "ese equipo no tiene ninguna acción pendiente"})
			return
		}
		if d.Ready {
			// El teléfono se configuró: deja READY_FOR_USE y queda activo.
			d.Ready, d.Queued = false, false
			d.ChangedAt = time.Now()
			s.event(Event{Source: "phone", Op: "checkin", IMEI: d.IMEI, Tenant: d.Tenant, Detail: "el teléfono se configuró: deja de estar listo para usar y queda activo"})
		}
		if d.Transition != "" {
			s.applyTransition(d, "el teléfono se conectó y aplicó la acción")
		}
		s.save()
		cp := *d
		s.mu.Unlock()
		writeJSON(w, 200, cp)

	case path == "/phone" && r.Method == "POST":
		// El celular de la vista simple: lo inscribe (como un equipo ya vendido a crédito) y lo pone en foco.
		var in struct {
			IMEI   string `json:"imei"`
			Tenant string `json:"tenant"`
			Locked bool   `json:"locked"`
		}
		if json.NewDecoder(r.Body).Decode(&in) != nil || !luhnOK(in.IMEI) {
			writeJSON(w, 400, map[string]string{"error": "el IMEI tiene que tener 15 dígitos y pasar Luhn"})
			return
		}
		if !s.isTenant(in.Tenant) {
			in.Tenant = "candado-tenant-a"
		}
		s.mu.Lock()
		d := s.putPhone(PhoneStart{IMEI: in.IMEI, Tenant: in.Tenant, Locked: in.Locked})
		s.save()
		s.mu.Unlock()
		writeJSON(w, 200, d)

	case path == "/phone/reset" && r.Method == "POST":
		// Empezar de cero con el mismo celular: se borran los equipos, las llamadas, los mensajes y las fallas, y el
		// celular vuelve al estado limpio de uno recién vendido: ENROLADO Y DESBLOQUEADO (decisión de Miguel,
		// 2026-12-02; la mora se arma encima con «Bloquear»). Las hipótesis se quedan: son la condición de la prueba.
		s.mu.Lock()
		start := s.st.PhoneStart
		if start == nil {
			s.mu.Unlock()
			writeJSON(w, 409, map[string]string{"error": "no hay celular para volver a empezar: poné uno primero"})
			return
		}
		knobs := s.st.Knobs
		clean := *start
		clean.Locked = false
		s.st = State{Devices: map[string]*Device{}, Knobs: knobs}
		d := s.putPhone(clean)
		s.save()
		s.mu.Unlock()
		writeJSON(w, 200, d)

	case path == "/devices" && r.Method == "POST":
		var in struct {
			IMEI   string `json:"imei"`
			Tenant string `json:"tenant"`
			Locked bool   `json:"locked"`
		}
		if json.NewDecoder(r.Body).Decode(&in) != nil || !luhnOK(in.IMEI) {
			writeJSON(w, 400, map[string]string{"error": "el IMEI tiene que tener 15 dígitos y pasar Luhn"})
			return
		}
		if !s.isTenant(in.Tenant) {
			in.Tenant = "candado-tenant-a"
		}
		s.mu.Lock()
		before := describe(s.st.Devices[in.IMEI])
		m := modelOf(in.IMEI)
		now := time.Now()
		d := &Device{IMEI: in.IMEI, Tenant: in.Tenant, Enrollment: "enrolled", Locked: in.Locked, Manufacturer: m[0], Model: m[1], MarketName: m[2], CreatedAt: now, ChangedAt: now}
		s.st.Devices[in.IMEI] = d
		s.event(Event{Source: "seed", Op: "seed", IMEI: in.IMEI, Tenant: in.Tenant, Before: before, After: describe(d), Detail: "puesto a mano, sin pasar por el gateway"})
		s.save()
		s.mu.Unlock()
		writeJSON(w, 200, d)

	case strings.HasPrefix(path, "/devices/") && r.Method == "DELETE":
		imei := strings.TrimPrefix(path, "/devices/")
		s.mu.Lock()
		delete(s.st.Devices, imei)
		s.event(Event{Source: "seed", Op: "delete", IMEI: imei, Detail: "borrado de la simulación"})
		s.save()
		s.mu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})

	case path == "/knobs" && r.Method == "POST":
		var in map[string]string
		_ = json.NewDecoder(r.Body).Decode(&in)
		s.mu.Lock()
		for k, v := range in {
			ok := false
			for _, c := range knobChoices[k] {
				ok = ok || c == v
			}
			if !ok {
				s.mu.Unlock()
				writeJSON(w, 400, map[string]any{"error": fmt.Sprintf("%s no acepta %q", k, v), "choices": knobChoices})
				return
			}
			switch k {
			case "releaseLocked":
				s.st.Knobs.ReleaseLocked = v
			case "reenroll":
				s.st.Knobs.Reenroll = v
			case "shelf":
				s.st.Knobs.Shelf = v
			case "transitions":
				s.st.Knobs.Transitions = v
				if v == "instant" {
					// Lo que estaba en transición se aplica: con la hipótesis instantánea no hay cola.
					for _, d := range s.st.Devices {
						s.applyTransition(d, "las transiciones pasaron a instantáneas")
					}
				}
			}
			s.event(Event{Source: "seed", Op: "knob", Detail: k + " = " + v})
		}
		s.save()
		k := s.st.Knobs
		s.mu.Unlock()
		writeJSON(w, 200, k)

	case path == "/faults" && r.Method == "POST":
		var f Fault
		_ = json.NewDecoder(r.Body).Decode(&f)
		if f.Times <= 0 {
			f.Times = 1
		}
		if f.Status == 0 {
			f.Status = 500
		}
		if f.Code == "" {
			f.Code = "INTERNAL_ERROR"
		}
		s.mu.Lock()
		s.st.Faults = append(s.st.Faults, f)
		s.event(Event{Source: "seed", Op: "fault", Detail: fmt.Sprintf("%s: %d vez(es) %s (HTTP %d)", f.Op, f.Times, f.Code, f.Status)})
		s.save()
		s.mu.Unlock()
		writeJSON(w, 200, f)

	case path == "/faults" && r.Method == "DELETE":
		s.mu.Lock()
		s.st.Faults = nil
		s.save()
		s.mu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})

	case path == "/messages" && r.Method == "DELETE":
		s.mu.Lock()
		s.st.Messages = nil
		s.save()
		s.mu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})

	case path == "/reset" && r.Method == "POST":
		s.mu.Lock()
		s.st = State{Devices: map[string]*Device{}, Knobs: defaultKnobs}
		s.save()
		s.mu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})

	case path == "/swap" && r.Method == "POST":
		var in SwapInput
		_ = json.NewDecoder(r.Body).Decode(&in)
		writeJSON(w, 200, s.swap(in))

	case path == "/gateway" && r.Method == "POST":
		// Una llamada suelta al gateway, como la haría legacy-backend: {method, path, tenant, body}.
		var in struct {
			Method string `json:"method"`
			Path   string `json:"path"`
			Tenant string `json:"tenant"`
			Body   any    `json:"body"`
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		call := s.callGateway(in.Method, in.Path, in.Tenant, in.Body)
		writeJSON(w, 200, call)

	default:
		writeJSON(w, 404, map[string]string{"error": "no existe " + r.Method + " " + r.URL.Path})
	}
}

// putPhone inscribe el celular de la vista simple, como un equipo ya vendido a crédito, y lo pone en foco. Con el
// candado tomado.
func (s *Server) putPhone(p PhoneStart) *Device {
	before := describe(s.st.Devices[p.IMEI])
	m := modelOf(p.IMEI)
	now := time.Now()
	d := &Device{IMEI: p.IMEI, Tenant: p.Tenant, Enrollment: "enrolled", Locked: p.Locked, Manufacturer: m[0], Model: m[1], MarketName: m[2], CreatedAt: now, ChangedAt: now}
	s.st.Devices[p.IMEI] = d
	s.st.Focus, s.st.Lineage = p.IMEI, []string{p.IMEI}
	start := p
	s.st.PhoneStart = &start
	s.event(Event{Source: "seed", Op: "phone", IMEI: p.IMEI, Tenant: p.Tenant, Before: before, After: describe(d), Detail: "el celular del crédito, vendido y enrolado"})
	return d
}

// ---------------------------------------------------------------------------------------------------------------
// El ensayo del cambio de IMEI, contra el gateway

type SwapInput struct {
	Tenant string `json:"tenant"`
	Old    string `json:"old"`
	New    string `json:"new"`
	// safe: enrolar el nuevo, desbloquear el viejo si hace falta, liberar el viejo (lo irreversible al final).
	// release_first: liberar el viejo primero (el orden ingenuo, para ver qué se rompe).
	Order string `json:"order"`
	// Desbloquear el viejo antes de liberarlo si está bloqueado (en el orden safe).
	UnlockFirst *bool `json:"unlockFirst"`
	// Bloquear el nuevo si el viejo estaba bloqueado (el crédito sigue en mora).
	RelockNew bool `json:"relockNew"`
	// Pausa entre pasos, para verlo como en la realidad (la interfaz lee los pasos mientras corren). Máximo 5 s.
	StepDelayMs int `json:"stepDelayMs"`
	// Los pasos donde la plataforma (o la red) se cae una vez: status_old · enroll_new · status_new · lock_new ·
	// unlock_old · save · release_old. Son caídas; los rechazos por reglas salen de las hipótesis.
	FailAt []string `json:"failAt"`
	// Pedido con el código del cliente (otp.go): primero se revalida el crédito y al final queda el registro del
	// cambio. Con `revalidate` en FailAt, la revalidación encuentra el crédito cambiado.
	FromOTP bool `json:"fromOtp"`
	// En el modo QA (qa.go): contra la plataforma REAL por el gateway QA, con la tenant `qa`. Sin fallas marcadas, sin
	// código del cliente y sólo en el orden seguro; cada llamada queda en qa-calls.jsonl. Lo pone /api/qa/swap, nunca
	// /api/swap.
	QA bool `json:"qa"`
}

type Call struct {
	Method string `json:"method"`
	Path   string `json:"path"`
	Status int    `json:"status"`
	Body   any    `json:"body"`
	Error  string `json:"error,omitempty"`
	OK     bool   `json:"ok"`
	Code   string `json:"code,omitempty"`
}

type Step struct {
	N        int    `json:"n"`
	Name     string `json:"name"`
	Kind     string `json:"kind"` // check · action · compensation · save · stop
	Call     *Call  `json:"call,omitempty"`
	OK       bool   `json:"ok"`
	Note     string `json:"note"`
	OldAfter string `json:"oldAfter"`
	NewAfter string `json:"newAfter"`
}

type SwapResult struct {
	Input   SwapInput `json:"input"`
	OK      bool      `json:"ok"`
	Outcome string    `json:"outcome"`
	Steps   []Step    `json:"steps"`
	Old     *Device   `json:"old"`
	New     *Device   `json:"new"`
	// El registro para auditoría, si el cambio se pidió con el código del cliente (record.go).
	Record *SwapRecord `json:"record,omitempty"`
}

func (s *Server) callGateway(method, path, tenant string, body any) *Call {
	return s.callGatewayAt(s.gatewayAt, method, path, tenant, body)
}

// callGatewayAt le habla a un gateway dado: el de la simulación (gatewayAt) o el del modo QA (qaGatewayAt, qa.go).
func (s *Server) callGatewayAt(base, method, path, tenant string, body any) *Call {
	c := &Call{Method: method, Path: path}
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, base+"/api/v1/device-locking"+path, rd)
	if err != nil {
		c.Error = err.Error()
		return c
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("X-Lb-Tenant-Id", tenant)
	resp, err := s.client.Do(req)
	if err != nil {
		c.Error = "el gateway no contesta: " + err.Error()
		return c
	}
	defer resp.Body.Close()
	c.Status = resp.StatusCode
	raw, _ := io.ReadAll(resp.Body)
	var parsed any
	if json.Unmarshal(raw, &parsed) != nil {
		parsed = string(raw)
	}
	c.Body = parsed
	c.OK = resp.StatusCode < 400
	if m, ok := parsed.(map[string]any); ok {
		if e, ok := m["error"].(string); ok && !c.OK {
			c.Code = e
		}
		if rs, ok := m["results"].([]any); ok && len(rs) > 0 {
			if r0, ok := rs[0].(map[string]any); ok {
				if succ, ok := r0["success"].(bool); ok && !succ {
					c.OK = false
				}
				if code, ok := r0["resultCode"].(string); ok {
					c.Code = code
				}
			}
		}
	}
	return c
}

// statusOf lee del gateway si el equipo está enrolado y bloqueado (bloqueado: stateInfo, como DeviceProviderState).
func statusOf(c *Call) (found, enrolled, locked bool, name string) {
	m, _ := c.Body.(map[string]any)
	devs, _ := m["devices"].([]any)
	if len(devs) == 0 {
		return
	}
	d, _ := devs[0].(map[string]any)
	// Un IMEI que la plataforma no tiene vuelve igual, con enrollmentStatus COMPLETED (el gateway traduce el vacío):
	// sin createdAt ni stateInfo no existe (medido en el modo QA el 2026-12-04).
	if d["createdAt"] == nil && d["stateInfo"] == nil {
		return
	}
	found = true
	// liberado sigue con COMPLETED pero stateInfo Released, y no se puede volver a enrolar (medido el 2026-12-04)
	enrolled = fmt.Sprint(d["enrollmentStatus"]) == "COMPLETED" && fmt.Sprint(d["stateInfo"]) != "Released"
	// el estado real es stateInfo: el lockStatus del gateway dice `unlocked` también con el equipo bloqueado
	locked = fmt.Sprint(d["stateInfo"]) == "Locked"
	if n, ok := d["marketName"].(string); ok && n != "" {
		name = n
	} else if n, ok := d["model"].(string); ok {
		name = n
	}
	return
}

// readyForUse: la consulta de estado dice Ready For Use (enrolado y nunca activado).
func readyForUse(c *Call) bool {
	m, _ := c.Body.(map[string]any)
	devs, _ := m["devices"].([]any)
	if len(devs) == 0 {
		return false
	}
	d, _ := devs[0].(map[string]any)
	return fmt.Sprint(d["stateInfo"]) == "Ready For Use"
}

// gwBase: el gateway de la simulación o el del modo QA.
func gwBase(s *Server, qa bool) string {
	if qa {
		return s.qaGatewayAt
	}
	return s.gatewayAt
}

func (s *Server) swap(in SwapInput) SwapResult {
	if in.Tenant == "" {
		in.Tenant = "candado-tenant-a"
	}
	if in.Order == "" {
		in.Order = "safe"
	}
	unlockFirst := in.UnlockFirst == nil || *in.UnlockFirst
	res := SwapResult{Input: in}
	steps := &res.Steps
	add := func(name, kind string, call *Call, ok bool, note string) bool {
		s.mu.Lock()
		st := Step{N: len(*steps) + 1, Name: name, Kind: kind, Call: call, OK: ok, Note: note}
		if !in.QA { // en qa no hay equipos simulados: lo que quedó lo dice la plataforma, en el paso a paso
			st.OldAfter, st.NewAfter = describe(s.st.Devices[in.Old]), describe(s.st.Devices[in.New])
		}
		code := ""
		if call != nil {
			code = call.Code
		}
		okCopy := ok
		s.event(Event{Source: "swap", Op: name, IMEI: in.Old + " → " + in.New, Tenant: in.Tenant, Code: code, Detail: note, OK: &okCopy, Kind: kind})
		s.save()
		s.mu.Unlock()
		*steps = append(*steps, st)
		// La pausa va sin el candado: mientras tanto la interfaz lee el estado y ve el paso recién hecho.
		if d := in.StepDelayMs; d > 0 {
			time.Sleep(time.Duration(min(d, 5000)) * time.Millisecond)
		}
		return ok
	}
	stop := func(outcome string) SwapResult {
		res.Outcome = outcome
		s.mu.Lock()
		if in.QA {
			// Se marca acá y se borra sólo al liberarlo (retry-release): un cambio que no llegó a liberar no la toca.
			if res.OK && strings.Contains(res.Outcome, "falta desenrolarlo") {
				s.st.QAReleasePending = in.Old
			}
			if res.OK {
				s.st.QAFocus = in.New
				s.event(Event{Source: "qa", Op: "focus", IMEI: in.New, Tenant: in.Tenant, Detail: "el teléfono de pruebas ahora es " + in.New})
				s.save()
			}
			s.mu.Unlock()
			return res
		}
		if res.OK && in.Old == s.st.Focus {
			s.st.Focus = in.New
			s.st.Lineage = append(s.st.Lineage, in.New)
			s.event(Event{Source: "seed", Op: "focus", IMEI: in.New, Tenant: in.Tenant, Detail: "el celular ahora es " + in.New})
			s.save()
		}
		if d := s.st.Devices[in.Old]; d != nil {
			cp := *d
			res.Old = &cp
		}
		if d := s.st.Devices[in.New]; d != nil {
			cp := *d
			res.New = &cp
		}
		if in.FromOTP {
			s.record(in, &res)
			s.save()
		}
		s.mu.Unlock()
		return res
	}
	// gw: el gateway de la simulación o, en el modo QA, el de la plataforma real (y la llamada queda en su registro).
	gw := func(op, imei, method, path string, body any) *Call {
		if in.QA {
			return s.qaSwapCall(op, imei, method, path, body)
		}
		return s.callGateway(method, path, in.Tenant, body)
	}
	enroll := func() *Call {
		return gw("enroll", in.New, "POST", "/devices/enroll", map[string]string{"imei": in.New})
	}
	// Como el backend: antes de liberar mira el estado y, sólo en Ready For Use, manda el motivo SOLD_FOR_CASH (el
	// gateway lo reenvía desde merchant-gateways#7; uno anterior lo ignora y la plataforma lo rechaza igual que antes).
	release := func(imei string) *Call {
		body := map[string]any{"deviceIds": []string{imei}}
		if readyForUse(s.callGatewayAt(gwBase(s, in.QA), "GET", "/devices/status?deviceIds="+url.QueryEscape(imei), in.Tenant, nil)) {
			body["reason"] = "SOLD_FOR_CASH"
		}
		return gw("release", imei, "PUT", "/devices/release", body)
	}
	unlock := func(imei string) *Call {
		return gw("unlock", imei, "POST", "/devices/unlock", map[string][]string{"deviceIds": {imei}})
	}
	lock := func(imei string) *Call {
		return gw("lock", imei, "POST", "/devices/lock", map[string]any{"devices": []map[string]string{{"deviceId": imei, "title": "Pago Vencido"}}})
	}
	status := func(imei string) *Call {
		return gw("status", imei, "GET", "/devices/status?deviceIds="+imei, nil)
	}

	if in.Old == in.New || !luhnOK(in.Old) || !luhnOK(in.New) {
		add("Validar los IMEI", "stop", nil, false, "los dos IMEI tienen que ser distintos, de 15 dígitos y pasar Luhn")
		return stop("no empezó")
	}

	// failHere: si el paso está marcado, la próxima llamada de esa operación a la plataforma falla con un 500.
	failSet := map[string]bool{}
	for _, f := range in.FailAt {
		failSet[f] = true
	}
	failHere := func(step, op string) {
		if !failSet[step] {
			return
		}
		s.mu.Lock()
		s.st.Faults = append([]Fault{{Op: op, Status: 500, Code: "INTERNAL_ERROR", Times: 1}}, s.st.Faults...)
		s.event(Event{Source: "seed", Op: "fault", Detail: "falla marcada en el paso «" + step + "»"})
		s.mu.Unlock()
	}

	// 0. Con el código del cliente: el crédito sigue como cuando se pidió el cambio (CORE-654: «validar nuevamente que
	// el crédito y el IMEI actual se encuentren asociados al tenant»). No llama a la plataforma.
	if in.FromOTP {
		s.mu.Lock()
		why := s.revalidate(in)
		s.mu.Unlock()
		if why == "" && failSet["revalidate"] {
			why = "falla marcada: el crédito cambió de equipo o de tenant mientras se esperaba el código"
		}
		if why != "" {
			add("Revalidar el crédito y el tenant", "stop", nil, false, why)
			return stop("no empezó: " + why + "; no se tocó la plataforma")
		}
		add("Revalidar el crédito y el tenant", "check", nil, true, "el crédito sigue con el IMEI "+in.Old+" en la tenant "+in.Tenant)
	}

	// 1. El IMEI actual tiene que estar enrolado en esta tenant.
	failHere("status_old", "query")
	c := status(in.Old)
	if c.Error == "" && !c.OK {
		add("Consultar el IMEI actual", "stop", c, false, explain(c, ""))
		return stop("no empezó: no se pudo consultar el IMEI actual, nada cambió")
	}
	if c.Error != "" {
		add("Consultar el IMEI actual", "stop", c, false, c.Error)
		return stop("el gateway no contesta")
	}
	found, enrolled, oldLocked, oldName := statusOf(c)
	if !found || !enrolled {
		add("Consultar el IMEI actual", "stop", c, false, "el IMEI actual no está enrolado en esta tenant: no se puede cambiar")
		return stop("no empezó: el IMEI actual no está enrolado")
	}
	lk := "desbloqueado"
	if oldLocked {
		lk = "bloqueado"
	}
	add("Consultar el IMEI actual", "check", c, true, fmt.Sprintf("%s, enrolado y %s", oldName, lk))

	if in.Order == "release_first" {
		c = release(in.Old)
		if !add("Desenrolar el IMEI actual", "action", c, c.OK, explain(c, "desenrolado: ya no se puede gestionar")) {
			return stop("falló al desenrolar: nada cambió afuera")
		}
		c = enroll()
		if !add("Enrolar el IMEI nuevo", "action", c, c.OK, explain(c, "enrolado")) {
			c2 := gw("enroll", in.Old, "POST", "/devices/enroll", map[string]string{"imei": in.Old})
			add("Volver a enrolar el IMEI actual", "compensation", c2, c2.OK, explain(c2, "re-enrolado"))
			if c2.OK {
				return stop("falló el enrolamiento del nuevo; el actual se re-enroló (depende de la hipótesis de re-enrolar)")
			}
			return stop("⚠ INCONSISTENTE: el IMEI actual quedó desenrolado y el nuevo no se enroló: el crédito no tiene equipo gestionado")
		}
		add("Guardar el cambio en la base", "save", nil, true, "user_request_products con el IMEI nuevo, el anterior al historial")
		res.OK = true
		return stop("cambiado (en este orden, una falla al enrolar habría dejado el crédito sin equipo)")
	}

	// Orden seguro: lo irreversible (liberar el viejo) va último.
	failHere("enroll_new", "upload")
	c = enroll()
	if !add("Enrolar el IMEI nuevo", "action", c, c.OK, enrollNote(c)) {
		return stop("no se pudo enrolar el IMEI nuevo: " + enrollProblem(c) + ". No se cambió nada: el actual sigue como estaba")
	}
	failHere("status_new", "query")
	c = status(in.New)
	f2, _, _, newName := statusOf(c)
	if !add("Consultar el IMEI nuevo", "check", c, f2 && newName != "", fmt.Sprintf("el gateway lo reporta como %q", newName)) {
		c2 := release(in.New)
		add("Desenrolar el IMEI nuevo", "compensation", c2, c2.OK, explain(c2, "el nuevo vuelve a quedar libre"))
		return stop("el gateway no devolvió el equipo nuevo: se deshizo el enrolamiento")
	}
	// El mismo orden que el backend del cambio (DeviceSwapService, CORE-654): con el viejo bloqueado, primero se
	// bloquea el nuevo (el crédito sigue en mora) y después se desbloquea el viejo para poder liberarlo.
	unlocked := false
	undoNew := func() bool {
		c2 := release(in.New)
		return add("Desenrolar el IMEI nuevo", "compensation", c2, c2.OK, explain(c2, "el nuevo vuelve a quedar libre"))
	}
	stuckNew := "⚠ INCONSISTENTE: no se pudo deshacer: el nuevo quedó enrolado en la plataforma sin crédito"
	if oldLocked && in.RelockNew {
		failHere("lock_new", "lock")
		c = lock(in.New)
		if !add("Bloquear el IMEI nuevo", "action", c, c.OK, explain(c, "bloqueado: el crédito sigue en mora")) {
			if !undoNew() {
				return stop(stuckNew)
			}
			return stop("no se pudo bloquear el nuevo: se deshizo su enrolamiento")
		}
	}
	if oldLocked && unlockFirst {
		failHere("unlock_old", "unlock")
		c = unlock(in.Old)
		if !add("Desbloquear el IMEI actual", "action", c, c.OK, explain(c, "desbloqueado para poder desenrolarlo")) {
			if !undoNew() {
				return stop(stuckNew + " (y bloqueado: con la hipótesis 422 no se puede desenrolar un equipo bloqueado)")
			}
			return stop("no se pudo desbloquear el actual: se deshizo el enrolamiento del nuevo")
		}
		unlocked = true
	}
	// Como el backend: la base pasa al nuevo ANTES de liberar el viejo, y liberar va último. Si liberar falla, el crédito
	// ya está bien y el viejo sigue gestionado: el backend lo deja en `release_pending` y lo reintenta.
	if failSet["save"] {
		// La base es simulada en Candado; el backend, si la transacción falla, deshace lo hecho en la plataforma.
		add("Guardar el cambio en la base", "save", nil, false, "falla marcada: la base no guardó (en el backend, la transacción se revierte)")
		okNew := undoNew()
		okOld := true
		if unlocked {
			c3 := lock(in.Old)
			okOld = add("Volver a bloquear el IMEI actual", "compensation", c3, c3.OK, explain(c3, "bloqueado como estaba"))
		}
		if !okNew || !okOld {
			return stop(stuckNew)
		}
		return stop("no se pudo guardar en la base: se deshizo lo hecho en la plataforma, el actual sigue como estaba")
	}
	saveNote := "user_request_products con el IMEI nuevo, el anterior al historial, device_locks del anterior cerrados"
	if in.QA {
		saveNote = "en qa no hay crédito: no se guarda nada (en el backoffice, acá la base pasa al IMEI nuevo)"
	}
	add("Guardar el cambio en la base", "save", nil, true, saveNote)
	failHere("release_old", "release")
	c = release(in.Old)
	if !add("Desenrolar el IMEI actual", "action", c, c.OK, explain(c, "desenrolado: ya no se puede gestionar")) {
		res.OK = true
		return stop("⚠ cambiado, pero el anterior sigue enrolado: falta desenrolarlo (el backend lo deja release_pending y lo reintenta)")
	}
	// Lo que quedó del equipo anterior: liberado, sí, pero ¿desbloqueado? Si no, el cliente se queda con un teléfono
	// que nadie puede desbloquear.
	stuck := false
	if oldLocked && !unlocked {
		c = status(in.Old)
		f3, _, stillLocked, _ := statusOf(c)
		stuck = f3 && stillLocked
		note := "el equipo anterior quedó desenrolado y desbloqueado"
		if stuck {
			note = "⚠ el equipo anterior quedó desenrolado pero BLOQUEADO: ya no se puede desbloquear desde la gestión"
		} else if !f3 {
			note = "el gateway ya no devuelve el equipo anterior: no se puede saber si quedó bloqueado"
		}
		add("Consultar el IMEI actual después de desenrolarlo", "check", c, !stuck, note)
	}
	res.OK = !stuck
	if stuck {
		return stop("⚠ cambiado, pero el equipo anterior quedó bloqueado para siempre: había que desbloquearlo antes de desenrolarlo")
	}
	return stop("cambiado")
}

// enrollProblem dice en palabras por qué la plataforma no enroló el IMEI nuevo. Si dice que es de otro cliente
// (DEVICE_UID_OWNED_BY_OTHER, que el gateway traduce a HTTP 403 «Device belongs to another customer»), se dice eso; si
// no, un motivo genérico que explica lo probable.
func enrollProblem(c *Call) string {
	switch {
	case c.Error != "" || c.Status >= 500:
		return "la plataforma de bloqueo no contestó bien; intentalo en unos minutos"
	case c.Status == 403 || strings.Contains(strings.ToLower(c.Code), "another customer"):
		return "ese IMEI ya está registrado con otro cliente de la plataforma de bloqueo y no se puede usar"
	case strings.Contains(c.Code, "DEVICE_UID_EXIST") || strings.Contains(strings.ToLower(c.Code), "already"):
		return "ese IMEI ya está registrado en la plataforma de bloqueo"
	default:
		return "la plataforma de bloqueo no aceptó ese IMEI: puede estar en uso por otro equipo o no ser válido"
	}
}

func enrollNote(c *Call) string {
	if c.OK {
		return "enrolado"
	}
	return enrollProblem(c) + " (" + explain(c, "") + ")"
}

func explain(c *Call, okText string) string {
	if c.Error != "" {
		return c.Error
	}
	if c.OK {
		return okText
	}
	if c.Code != "" {
		return fmt.Sprintf("el gateway respondió HTTP %d · %s", c.Status, c.Code)
	}
	return fmt.Sprintf("el gateway respondió HTTP %d", c.Status)
}

// ---------------------------------------------------------------------------------------------------------------

// ---------------------------------------------------------------------------------------------------------------
// El buzón: imita al messaging-service (cualquier ruta contesta 200) y guarda lo que le pidieron mandar. Con
// `bin/candado backend on`, MESSAGING_SERVICE_HOST de legacy-backend local apunta acá: probar el wizard no le manda
// nada a nadie.

// firstString busca, a cualquier profundidad, el primer valor de texto de alguna de esas claves.
func firstString(v any, keys ...string) string {
	switch t := v.(type) {
	case map[string]any:
		for _, k := range keys {
			if x, ok := t[k]; ok {
				if str, ok := x.(string); ok && str != "" {
					return str
				}
			}
		}
		for _, x := range t {
			if str := firstString(x, keys...); str != "" {
				return str
			}
		}
	case []any:
		for _, x := range t {
			if str := firstString(x, keys...); str != "" {
				return str
			}
		}
	}
	return ""
}

func (s *Server) messaging(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/health" {
		writeJSON(w, 200, map[string]string{"status": "ok"})
		return
	}
	if r.Method == http.MethodGet {
		writeJSON(w, 200, map[string]any{"success": true, "data": []any{}, "messages": []any{}})
		return
	}
	var body any
	_ = json.NewDecoder(r.Body).Decode(&body)
	kind := strings.ToLower(firstString(body, "channel", "type", "messageType", "message_type"))
	if strings.Contains(r.URL.Path, "email") {
		kind = "email"
	}
	s.mu.Lock()
	s.st.Seq++
	m := Message{Seq: s.st.Seq, At: time.Now(), Method: r.Method, Path: r.URL.Path, Kind: kind, Body: body,
		To:   firstString(body, "to", "phone", "phone_number", "phoneNumber", "recipient", "cellphone", "email"),
		Text: firstString(body, "message", "body", "text", "content", "template", "template_name", "templateName")}
	s.st.Messages = append(s.st.Messages, m)
	if len(s.st.Messages) > 200 {
		s.st.Messages = s.st.Messages[len(s.st.Messages)-200:]
	}
	s.event(Event{Source: "message", Op: "message", Detail: fmt.Sprintf("%s %s → %s", r.Method, r.URL.Path, m.To)})
	s.save()
	s.mu.Unlock()
	id := fmt.Sprintf("candado-%d", m.Seq)
	writeJSON(w, 200, map[string]any{"success": true, "status": "queued", "id": id, "message_id": id, "sid": id,
		"data": map[string]any{"id": id, "message_id": id, "status": "queued"}})
}

func main() {
	serve := flag.String("serve", "127.0.0.1:5273", "dónde escucha")
	gateway := flag.String("gateway", "http://127.0.0.1:5274", "el merchant-gateways local")
	data := flag.String("data", "candado/.data/state.json", "dónde se guarda el estado")
	msgAt := flag.String("messaging", "127.0.0.1:5275", "dónde escucha el buzón que imita al messaging-service (vacío: no)")
	qaGateway := flag.String("qa-gateway", "http://127.0.0.1:5276", "el merchant-gateways del modo QA, contra la plataforma real (gateway-qa.sh)")
	flag.Parse()
	if v := os.Getenv("CANDADO_QA_PHONES"); v != "" {
		qaPhonesFile = v
	}

	s := &Server{file: *data, gatewayAt: strings.TrimRight(*gateway, "/"), qaGatewayAt: strings.TrimRight(*qaGateway, "/"),
		messagingAt: *msgAt, client: &http.Client{Timeout: 20 * time.Second}}
	s.load()

	mux := http.NewServeMux()
	mux.HandleFunc("/integration/api/v2/", s.lbone)
	mux.HandleFunc("/api/", s.api)
	mux.HandleFunc("/relay-qa/", s.relayQA)
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, 200, map[string]string{"status": "ok"}) })
	if *msgAt != "" {
		go func() {
			mm := http.NewServeMux()
			mm.HandleFunc("/", s.messaging)
			log.Printf("candado: buzón de mensajería en http://%s", *msgAt)
			if err := http.ListenAndServe(*msgAt, mm); err != nil {
				log.Printf("candado: el buzón no pudo escuchar en %s: %v", *msgAt, err)
			}
		}()
	}
	log.Printf("candado: LB One simulado y API en http://%s · gateway en %s", *serve, s.gatewayAt)
	if err := http.ListenAndServe(*serve, mux); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}
