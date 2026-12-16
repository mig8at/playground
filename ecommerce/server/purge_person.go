package main

/* Borrar DEL TODO a una persona de prueba: todos sus usuarios, sus solicitudes y todo lo que cuelga de ellos,
 * para que el próximo registro con ese celular, correo o cédula empiece de cero.
 *
 * Se busca por UNO de los tres (celular, correo o cédula) y la búsqueda se EXPANDE: de cada usuario encontrado se
 * toman su cédula (sin el -t<n> de una baja), su celular y su correo, y se vuelve a buscar, hasta que no aparezca
 * nadie nuevo. Así caen juntas las bajas viejas de la misma cédula (`1000000077-t3`), los registros a medias del
 * mismo celular (`TEMP-<n>-<celular>`) y la cuenta de otra cédula que usó el mismo correo. Sólo se borran CLIENTES
 * (perfil 1): una cuenta de asesor o de admin con el mismo celular (`4-3208088778`) aparece en el plan, protegida.
 *
 * Qué se borra no se escribe a mano, se descubre en cada base:
 *   · toda tabla con `user_id` (de esos usuarios) o `user_request_id` (de sus solicitudes);
 *   · las NIETAS: una tabla cuya columna `<algo>_id` apunta a una de las anteriores (`promissory_notes.otp_id` →
 *     `otps`, `device_locks.user_request_product_id` → `user_request_products`), hasta que no aparezcan filas
 *     nuevas. El padre se deduce del nombre (plural, o el final del nombre: `experian_risk_central_user_data_id` →
 *     `risk_central_user_data`), más los alias que el nombre no dice (`aliasParents`);
 *   · las referencias de OTRAS filas a la persona o a sus solicitudes por una columna que no es `user_id` /
 *     `user_request_id` (la persona como codeudor de otro, quien generó un voucher) se VACÍAN, no se borran: la
 *     fila es de otro. Si la columna no admite vacío, la fila se borra con el resto.
 *
 * Lo que guarda la cédula sin `user_id` y es CONFIGURACIÓN de pruebas, no datos de la persona, se queda y se
 * cuenta: la lista negra (`creditop_x_blacklisted_documents`) y los dictados de centrales (`risk_central_overrides`).
 * Tampoco se tocan Cognito (la cuenta del pool queda, como con la papelera del admin) ni los archivos en S3.
 *
 * Las guardas son las del resto de los borrados de ecommerce (delete.go): sólo local y qa, la confirmación es el
 * mismo dato buscado, un tope de usuarios y de solicitudes, una copia de cada fila en .backups/ antes de tocarla y
 * todo en UNA transacción. Antes de confirmarla se CUENTAN LOS HUÉRFANOS —filas que todavía apuntan a algo
 * borrado—: si queda uno, se deshace todo y se dice dónde. */

import (
	stdsql "database/sql"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/go-sql-driver/mysql"
)

// MaxPurgeUsers y MaxPurgeRequests: una persona de prueba que junta más que esto suele ser un error de la búsqueda.
// Son variables porque una cédula fija de la automatización de QA junta decenas de bajas (-t1…-t56) y es la misma
// persona: -max-users y -max-requests los suben a mano, después de leer el plan.
var (
	MaxPurgeUsers    = 30
	MaxPurgeRequests = 300
)

const inBatch = 1000

// aliasParents son las columnas cuyo padre el nombre no dice. Verificado en legacy-backend (qa, 2026-12-16):
// `CreditopXPayment::request_history_id` → `CreditopXRequestHistory`.
var aliasParents = map[string]string{
	"request_history_id":            "creditop_x_requests_history",
	"creditop_x_request_history_id": "creditop_x_requests_history",
	"creditop_request_id":           "user_requests",
}

// keptByDocument son las tablas que guardan la cédula sin `user_id` y son configuración de pruebas: se cuentan, no se borran.
var keptByDocument = []string{"creditop_x_blacklisted_documents", "risk_central_overrides"}

var (
	reDisabledSuffix = regexp.MustCompile(`-t\d+$`)
	reDigits         = regexp.MustCompile(`^\d{5,15}$`)
	reTokenID        = regexp.MustCompile(`^[0-9A-Za-z]{1,100}$`)
)

// PersonPlan dice qué se borraría de una persona, sin borrar nada.
type PersonPlan struct {
	Target    string       `json:"target"`
	Key       string       `json:"key"`
	Kind      string       `json:"kind"` // phone · email · document
	Users     []PlanUser   `json:"users"`
	Requests  int          `json:"requests"`
	Tables    []TableCount `json:"tables"`    // filas que se borran, por tabla (users y user_requests incluidas)
	Nullified []TableCount `json:"nullified"` // referencias de otras filas que se vacían, por tabla.columna
	Kept      []TableCount `json:"kept"`      // lo que se queda: la configuración de pruebas por cédula y la auditoría
	Total     int          `json:"total"`
	Confirm   string       `json:"confirm"`
	Blocked   string       `json:"blocked,omitempty"`

	tree *personTree
}

type columnInfo struct{ nullable bool }

type schemaInfo struct {
	cols  map[string]map[string]columnInfo
	hasID map[string]bool
	audit map[string]map[string]columnInfo // las tablas de auditoría: se quedan (ver isAuditTable)
}

// isAuditTable: las tablas de auditoría (`users_audit`, `applications_audit`, `device_lock_audits`…) se quedan. En qa
// las llenan triggers: al borrar una solicitud o un usuario, el trigger escribe una fila con la foto de lo borrado,
// que es la constancia del borrado. Si se las tratara como hijas, esas filas nuevas quedarían «huérfanas» y el
// control lo deshace todo (medido en qa el 2026-12-16); borrarlas sería borrar el registro de lo que hizo esta
// herramienta. No se borran, no se vacían, no entran al control de huérfanos, y el plan las cuenta en `kept`.
func isAuditTable(t string) bool {
	return strings.HasSuffix(t, "_audit") || strings.HasSuffix(t, "_audits")
}

func (s *schemaInfo) has(table, col string) bool { _, ok := s.cols[table][col]; return ok }

// relation: `table.column` apunta a una fila de `parent`.
type relation struct{ table, column, parent string }

// personTree son las filas de la persona: los ids por tabla (las que tienen `id`), y las condiciones de las que no.
type personTree struct {
	users, requests []int
	ids             map[string]map[int]bool
	noID            map[string][]string // tabla sin id → condiciones (se unen con OR)
	roots           map[string]string   // tabla → la condición por user_id / user_request_id, para los huérfanos
	nullify         []relation          // referencias de otras filas que se vacían
	relations       []relation          // las que se borran con el árbol, para contar huérfanos
}

// classifyKey dice si lo buscado es un celular, un correo o una cédula, y lo normaliza.
func classifyKey(key string) (kind, norm string, err error) {
	key = strings.TrimSpace(key)
	switch {
	case reEmail.MatchString(strings.ToLower(key)):
		return "email", strings.ToLower(key), nil
	case strings.Contains(key, "@"):
		return "", "", fmt.Errorf("%q no parece un correo", key)
	}
	digits := onlyDigits(key)
	if digits == "" || len(digits) != len(strings.NewReplacer(" ", "", "+", "", "-", "").Replace(key)) {
		return "", "", fmt.Errorf("%q no es un celular, un correo ni una cédula (sólo dígitos)", key)
	}
	// Un celular colombiano son 10 dígitos que empiezan por 3 (con el 57 adelante, 12).
	if len(digits) == 12 && strings.HasPrefix(digits, "573") {
		digits = digits[2:]
	}
	if len(digits) == 10 && strings.HasPrefix(digits, "3") {
		return "phone", digits, nil
	}
	if !reDigits.MatchString(digits) {
		return "", "", fmt.Errorf("la cédula %q tiene que tener entre 5 y 15 dígitos", digits)
	}
	return "document", digits, nil
}

// baseDocument es la cédula sin el sufijo de una baja; "" si no es una cédula de dígitos (TEMP-…, o una cuenta
// interna con el perfil de prefijo).
func baseDocument(doc string) string {
	doc = reDisabledSuffix.ReplaceAllString(strings.TrimSpace(doc), "")
	if reDigits.MatchString(doc) {
		return doc
	}
	return ""
}

// readSchema lee las columnas de esta base: cada vez, como el plan de un borrado (sin caché).
func readSchema(src Source) (*schemaInfo, error) {
	list, err := rows(src, `SELECT c.TABLE_NAME AS t, c.COLUMN_NAME AS c, c.COLUMN_KEY AS k, c.IS_NULLABLE AS n, c.DATA_TYPE AS dt
		FROM information_schema.COLUMNS c JOIN information_schema.TABLES tb
			ON tb.TABLE_SCHEMA = c.TABLE_SCHEMA AND tb.TABLE_NAME = c.TABLE_NAME AND tb.TABLE_TYPE = 'BASE TABLE'
		WHERE c.TABLE_SCHEMA = DATABASE()
			AND c.EXTRA NOT LIKE '%STORED GENERATED%' AND c.EXTRA NOT LIKE '%VIRTUAL GENERATED%'`)
	// Sin las columnas calculadas: MySQL no deja escribirlas (no se pueden vaciar) y salen de otra columna de la misma
	// fila, que sí se sigue (en qa, device_lock_grace_periods.active_user_request_id sale de user_request_id). La
	// copia en .backups/ las trae igual: para volver a insertar una fila a mano, se sacan. «DEFAULT_GENERATED» (un
	// default CURRENT_TIMESTAMP) es una columna común y se queda.
	if err != nil {
		return nil, fmt.Errorf("el esquema: %w", err)
	}
	s := &schemaInfo{cols: map[string]map[string]columnInfo{}, hasID: map[string]bool{}, audit: map[string]map[string]columnInfo{}}
	for _, r := range list {
		t, c := cell(r, "t"), cell(r, "c")
		if !reTable.MatchString(t) || !reTable.MatchString(c) {
			continue
		}
		if isAuditTable(t) {
			if s.audit[t] == nil {
				s.audit[t] = map[string]columnInfo{}
			}
			s.audit[t][c] = columnInfo{}
			continue
		}
		if s.cols[t] == nil {
			s.cols[t] = map[string]columnInfo{}
		}
		s.cols[t][c] = columnInfo{nullable: cell(r, "n") == "YES"}
		// Sólo un id numérico sirve para borrar por llave: las de Passport (`oauth_access_tokens`…) y `sessions`
		// llevan un id de texto y se borran por condición, como una tabla sin id.
		if c == "id" && cell(r, "k") == "PRI" && strings.HasSuffix(cell(r, "dt"), "int") {
			s.hasID[t] = true
		}
	}
	if !s.hasID["users"] || !s.has("user_requests", "user_id") {
		return nil, errors.New("el esquema no tiene users ni user_requests: ¿es la base de Creditop?")
	}
	return s, nil
}

// parentOf deduce la tabla a la que apunta una columna `<algo>_id`: un alias, el plural del nombre, o el plural del
// final del nombre (`agildata_risk_central_user_data_id` → `risk_central_user_data`). "" si no hay una con `id`.
func (s *schemaInfo) parentOf(col string) string {
	if p, ok := aliasParents[col]; ok {
		if s.hasID[p] {
			return p
		}
		return ""
	}
	if !strings.HasSuffix(col, "_id") || col == "user_id" || col == "user_request_id" {
		return ""
	}
	parts := strings.Split(strings.TrimSuffix(col, "_id"), "_")
	for i := range parts {
		base := strings.Join(parts[i:], "_")
		cands := []string{base + "s", base + "es", base}
		if strings.HasSuffix(base, "y") {
			cands = append(cands, strings.TrimSuffix(base, "y")+"ies")
		}
		for _, c := range cands {
			if s.hasID[c] {
				return c
			}
		}
	}
	return ""
}

// relations son todas las columnas `<algo>_id` de la base cuyo padre se puede deducir.
func (s *schemaInfo) relations() []relation {
	var out []relation
	for t, cols := range s.cols {
		for c := range cols {
			if p := s.parentOf(c); p != "" {
				out = append(out, relation{t, c, p})
			}
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].table != out[j].table {
			return out[i].table < out[j].table
		}
		return out[i].column < out[j].column
	})
	return out
}

// inList arma `col IN (…)`, o FALSE si no hay ids (un `IN ()` es un error de sintaxis).
func inList(col string, ids []int) string {
	if len(ids) == 0 {
		return "FALSE"
	}
	return fmt.Sprintf("`%s` IN (%s)", col, intList(ids))
}

func sortedIDs(set map[int]bool) []int {
	out := make([]int, 0, len(set))
	for id := range set {
		out = append(out, id)
	}
	sort.Ints(out)
	return out
}

func batches(ids []int) [][]int {
	var out [][]int
	for start := 0; start < len(ids); start += inBatch {
		out = append(out, ids[start:min(start+inBatch, len(ids))])
	}
	return out
}

// findPerson busca los usuarios de la persona, expandiendo por cédula, celular y correo hasta que no aparezca nadie nuevo.
func findPerson(src Source, kind, key string) ([]PlanUser, map[int]Row, error) {
	docs, phones, emails := map[string]bool{}, map[string]bool{}, map[string]bool{}
	switch kind {
	case "phone":
		phones[key] = true
	case "email":
		emails[key] = true
	default:
		docs[key] = true
	}
	found := map[int]Row{}
	for round := 0; round < 5; round++ {
		var conds []string
		var args []any
		for d := range docs {
			conds = append(conds, "document_number = ? OR document_number LIKE CONCAT(?, '-t%')")
			args = append(args, d, d)
		}
		for p := range phones {
			conds = append(conds, "cell_phone LIKE CONCAT('%', ?) OR document_number LIKE CONCAT('TEMP-%', ?, '%')")
			args = append(args, p, p)
		}
		// El correo va escrito en la consulta (la fuente sólo acepta argumentos de dígitos): sólo uno que pase
		// reEmail, que no deja pasar comillas ni espacios. Uno raro de la base no expande la búsqueda.
		for e := range emails {
			if reEmail.MatchString(e) {
				conds = append(conds, "email = '"+e+"'")
			}
		}
		list, err := rows(src, `SELECT id, TRIM(CONCAT(COALESCE(first_name, ''), ' ', COALESCE(surname, ''))) AS name, document_number,
			cell_phone, email, is_test, user_profile_id, status FROM users WHERE `+strings.Join(conds, " OR ")+` ORDER BY id`, args...)
		if err != nil {
			return nil, nil, fmt.Errorf("buscar a la persona: %w", err)
		}
		grew := false
		for _, u := range list {
			id, _ := strconv.Atoi(cell(u, "id"))
			if _, seen := found[id]; seen {
				continue
			}
			found[id], grew = u, true
			if cell(u, "user_profile_id") != "1" {
				continue // una cuenta interna no expande la búsqueda
			}
			if d := baseDocument(cell(u, "document_number")); d != "" {
				docs[d] = true
			}
			if p := lastN(onlyDigits(cell(u, "cell_phone")), 10); len(p) == 10 {
				phones[p] = true
			}
			if e := strings.ToLower(strings.TrimSpace(cell(u, "email"))); e != "" {
				emails[e] = true
			}
		}
		if !grew {
			break
		}
	}
	var users []PlanUser
	for _, id := range sortedRowIDs(found) {
		u := found[id]
		pu := PlanUser{ID: id, Name: cell(u, "name"), Document: cell(u, "document_number"), Email: cell(u, "email"), IsTest: cell(u, "is_test") == "1"}
		switch {
		case cell(u, "user_profile_id") != "1":
			pu.Protected = "no es un cliente (perfil " + cell(u, "user_profile_id") + "): no se borra"
		case !pu.IsTest:
			pu.Warning = "no está marcado de prueba"
		}
		users = append(users, pu)
	}
	return users, found, nil
}

func sortedRowIDs(m map[int]Row) []int {
	out := make([]int, 0, len(m))
	for id := range m {
		out = append(out, id)
	}
	sort.Ints(out)
	return out
}

// buildTree junta las filas de esos usuarios y sus solicitudes en toda la base, nietas incluidas. Sólo lee.
func buildTree(src Source, s *schemaInfo, users, requests []int) (*personTree, error) {
	tree := &personTree{users: users, requests: requests, ids: map[string]map[int]bool{}, noID: map[string][]string{}, roots: map[string]string{}}
	add := func(table string, ids []int) int {
		if tree.ids[table] == nil {
			tree.ids[table] = map[int]bool{}
		}
		n := 0
		for _, id := range ids {
			if !tree.ids[table][id] {
				tree.ids[table][id], n = true, n+1
			}
		}
		return n
	}
	selectIDs := func(table, where string) ([]int, error) {
		list, err := rows(src, fmt.Sprintf("SELECT id FROM `%s` WHERE %s", table, where))
		if err != nil {
			return nil, fmt.Errorf("%s: %w", table, err)
		}
		out := make([]int, 0, len(list))
		for _, r := range list {
			if id, err := strconv.Atoi(cell(r, "id")); err == nil {
				out = append(out, id)
			}
		}
		return out, nil
	}
	add("users", users)
	add("user_requests", requests)

	// Las raíces: toda tabla con user_id o user_request_id. El pedido de la tienda, además, por su vínculo.
	for t := range s.cols {
		if t == "users" || t == "user_requests" {
			continue
		}
		var conds []string
		if s.has(t, "user_id") {
			conds = append(conds, inList("user_id", users))
		}
		if s.has(t, "user_request_id") {
			conds = append(conds, inList("user_request_id", requests))
		}
		if t == "ecommerce_requests" && len(requests) > 0 {
			conds = append(conds, fmt.Sprintf("id IN (SELECT ecommerce_request_id FROM user_requests_by_ecommerce_request WHERE %s)", inList("user_request_id", requests)))
		}
		if len(conds) == 0 {
			continue
		}
		where := strings.Join(conds, " OR ")
		tree.roots[t] = where
		if !s.hasID[t] {
			tree.noID[t] = append(tree.noID[t], where)
			continue
		}
		ids, err := selectIDs(t, where)
		if err != nil {
			return nil, err
		}
		add(t, ids)
	}

	// Las nietas, hasta que no aparezcan filas nuevas. Las referencias a la persona o a sus solicitudes por otra
	// columna se vacían (la fila es de otro), salvo que la columna no admita vacío.
	rels := s.relations()
	for _, r := range rels {
		if (r.parent == "users" || r.parent == "user_requests") && s.cols[r.table][r.column].nullable {
			tree.nullify = append(tree.nullify, r)
		} else {
			tree.relations = append(tree.relations, r)
		}
	}
	// Passport: el refresh token cuelga del access token por su id de texto, que no entra en la clausura de ids
	// numéricos. Se leen los ids ahora (el access token se borra antes, en orden alfabético) y se inlinean validados.
	if where, ok := tree.roots["oauth_access_tokens"]; ok && s.has("oauth_refresh_tokens", "access_token_id") {
		list, err := rows(src, "SELECT id FROM `oauth_access_tokens` WHERE "+where)
		if err != nil {
			return nil, fmt.Errorf("oauth_access_tokens: %w", err)
		}
		var quoted []string
		for _, r := range list {
			if id := cell(r, "id"); reTokenID.MatchString(id) {
				quoted = append(quoted, "'"+id+"'")
			}
		}
		for len(quoted) > 0 {
			n := min(len(quoted), inBatch)
			tree.noID["oauth_refresh_tokens"] = append(tree.noID["oauth_refresh_tokens"], "`access_token_id` IN ("+strings.Join(quoted[:n], ",")+")")
			quoted = quoted[n:]
		}
	}
	for pass := 0; pass < 20; pass++ {
		grew := 0
		for _, r := range tree.relations {
			parents := sortedIDs(tree.ids[r.parent])
			if len(parents) == 0 {
				continue
			}
			for _, b := range batches(parents) {
				where := inList(r.column, b)
				if !s.hasID[r.table] {
					tree.noID[r.table] = appendUnique(tree.noID[r.table], where)
					continue
				}
				ids, err := selectIDs(r.table, where)
				if err != nil {
					return nil, err
				}
				grew += add(r.table, ids)
			}
		}
		if grew == 0 {
			return tree, nil
		}
	}
	return nil, errors.New("las nietas no terminan de crecer después de 20 pasadas: hay una relación circular que revisar")
}

func containsStr(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

func appendUnique(list []string, s string) []string {
	if containsStr(list, s) {
		return list
	}
	return append(list, s)
}

// PlanPerson lee qué se borraría de la persona con ese celular, correo o cédula. Sólo lee.
func PlanPerson(target, key string) (*PersonPlan, error) {
	if !validTarget(target) {
		return nil, fmt.Errorf("ambiente %q: ecommerce borra sólo en %s", target, strings.Join(Targets, " o "))
	}
	kind, norm, err := classifyKey(key)
	if err != nil {
		return nil, err
	}
	src, err := source(target)
	if err != nil {
		return nil, err
	}
	plan := &PersonPlan{Target: target, Key: norm, Kind: kind, Confirm: norm, Users: []PlanUser{}, Tables: []TableCount{},
		Nullified: []TableCount{}, Kept: []TableCount{}}
	users, found, err := findPerson(src, kind, norm)
	if err != nil {
		return nil, err
	}
	plan.Users = append(plan.Users, users...)
	var ids []int
	docs := map[string]bool{}
	for _, u := range users {
		if u.Protected == "" {
			ids = append(ids, u.ID)
			if d := baseDocument(cell(found[u.ID], "document_number")); d != "" {
				docs[d] = true
			}
		}
	}
	switch {
	case len(ids) == 0:
		plan.Blocked = "no hay ningún cliente con ese dato"
		return plan, nil
	case len(ids) > MaxPurgeUsers:
		plan.Blocked = fmt.Sprintf("son %d usuarios y el tope es %d: si son la misma persona, -max-users lo sube", len(ids), MaxPurgeUsers)
		return plan, nil
	}
	reqRows, err := rows(src, "SELECT id FROM user_requests WHERE "+inList("user_id", ids)+" ORDER BY id")
	if err != nil {
		return nil, err
	}
	var requests []int
	for _, r := range reqRows {
		n, _ := strconv.Atoi(cell(r, "id"))
		requests = append(requests, n)
	}
	plan.Requests = len(requests)
	if len(requests) > MaxPurgeRequests {
		plan.Blocked = fmt.Sprintf("son %d solicitudes y el tope es %d: si son de la misma persona, -max-requests lo sube", len(requests), MaxPurgeRequests)
		return plan, nil
	}
	if err := annotateCredits(src, plan, ids); err != nil {
		return nil, err
	}

	s, err := readSchema(src)
	if err != nil {
		return nil, err
	}
	tree, err := buildTree(src, s, ids, requests)
	if err != nil {
		return nil, err
	}
	plan.tree = tree
	for t, set := range tree.ids {
		if len(set) > 0 {
			plan.Tables = append(plan.Tables, TableCount{t, len(set)})
			plan.Total += len(set)
		}
	}
	for t, conds := range tree.noID {
		got, err := first(src, fmt.Sprintf("SELECT COUNT(*) AS n FROM `%s` WHERE %s", t, strings.Join(conds, " OR ")))
		if err != nil {
			return nil, fmt.Errorf("%s: %w", t, err)
		}
		if n, _ := strconv.Atoi(cell(got, "n")); n > 0 {
			plan.Tables = append(plan.Tables, TableCount{t, n})
			plan.Total += n
		}
	}
	for _, r := range tree.nullify {
		parents := sortedIDs(tree.ids[r.parent])
		got, err := first(src, fmt.Sprintf("SELECT COUNT(*) AS n FROM `%s` WHERE %s", r.table, inList(r.column, parents)))
		if err != nil {
			return nil, fmt.Errorf("%s.%s: %w", r.table, r.column, err)
		}
		if n, _ := strconv.Atoi(cell(got, "n")); n > 0 {
			plan.Nullified = append(plan.Nullified, TableCount{r.table + "." + r.column, n})
		}
	}
	for _, t := range keptByDocument {
		if !s.has(t, "document_number") || len(docs) == 0 {
			continue
		}
		var list []string
		for d := range docs {
			list = append(list, "'"+d+"'") // sólo dígitos: baseDocument lo garantiza
		}
		got, err := first(src, fmt.Sprintf("SELECT COUNT(*) AS n FROM `%s` WHERE document_number IN (%s)", t, strings.Join(list, ",")))
		if err != nil {
			return nil, fmt.Errorf("%s: %w", t, err)
		}
		if n, _ := strconv.Atoi(cell(got, "n")); n > 0 {
			plan.Kept = append(plan.Kept, TableCount{t, n})
		}
	}
	auditTables := make([]string, 0, len(s.audit))
	for t := range s.audit {
		auditTables = append(auditTables, t)
	}
	sort.Strings(auditTables)
	for _, t := range auditTables {
		cols := s.audit[t]
		var conds []string
		if _, ok := cols["user_id"]; ok {
			conds = append(conds, inList("user_id", ids))
		}
		if _, ok := cols["user_request_id"]; ok {
			conds = append(conds, inList("user_request_id", requests))
		}
		if _, ok := cols["record_id"]; ok && t == "users_audit" {
			conds = append(conds, inList("record_id", ids))
		}
		if len(conds) == 0 {
			continue
		}
		got, err := first(src, fmt.Sprintf("SELECT COUNT(*) AS n FROM `%s` WHERE %s", t, strings.Join(conds, " OR ")))
		if err != nil {
			return nil, fmt.Errorf("%s: %w", t, err)
		}
		if n, _ := strconv.Atoi(cell(got, "n")); n > 0 {
			plan.Kept = append(plan.Kept, TableCount{t + " (auditoría)", n})
		}
	}
	sort.SliceStable(plan.Tables, func(i, j int) bool { return plan.Tables[i].Rows > plan.Tables[j].Rows })
	plan.Blocked = writeBlocked(target)
	return plan, nil
}

// annotateCredits avisa, por usuario, si tuvo solicitudes que pasaron la aprobación: se borran igual (es lo que se
// pide), pero conviene saber que un crédito de prueba de alguien desaparece.
func annotateCredits(src Source, plan *PersonPlan, ids []int) error {
	list, err := rows(src, `SELECT q.user_id, COUNT(*) AS n FROM user_requests q JOIN user_request_statuses s ON s.id = q.user_request_status_id
		WHERE `+inList("user_id", ids)+` AND s.name IN ('Desembolsada', 'Pendiente de autorización', 'Autorizada', 'Aprobada no desembolsada',
			'Pendiente de facturación', 'Facturado', 'Pendiente desembolso', 'Autorizado pendiente desembolso') GROUP BY q.user_id`)
	if err != nil {
		return fmt.Errorf("créditos de la persona: %w", err)
	}
	for _, r := range list {
		id, _ := strconv.Atoi(cell(r, "user_id"))
		for i := range plan.Users {
			if plan.Users[i].ID != id {
				continue
			}
			note := cell(r, "n") + " solicitud(es) que pasaron la aprobación"
			if plan.Users[i].Warning != "" {
				plan.Users[i].Warning += " · " + note
			} else {
				plan.Users[i].Warning = note
			}
		}
	}
	return nil
}

// PurgePerson borra lo que dice el plan. Vuelve a armarlo (no le cree a uno viejo), exige que la confirmación sea el
// mismo dato buscado y, antes de confirmar la transacción, cuenta los huérfanos. Con rollback=true hace todo y lo
// deshace al final: así se prueba el camino entero sin borrar nada.
func PurgePerson(target, key, confirm string, rollback bool) (*Deleted, error) {
	plan, err := PlanPerson(target, key)
	if err != nil {
		return nil, err
	}
	if plan.Blocked != "" {
		return nil, errors.New(plan.Blocked)
	}
	if _, norm, err := classifyKey(confirm); err != nil || norm != plan.Confirm {
		return nil, fmt.Errorf("la confirmación no coincide: hay que mandar %s", plan.Confirm)
	}
	tree := plan.tree
	db, err := openWrite(target)
	if err != nil {
		return nil, err
	}
	defer db.Close()
	tx, err := db.Begin()
	if err != nil {
		return nil, err
	}
	done := false
	defer func() {
		if !done {
			_ = tx.Rollback()
		}
	}()
	backup, keep := newBackup(tx)
	d := &txDeleter{tx: tx, keep: keep, counts: map[string]int{}}

	// 1. Las referencias de otras filas, vacías (con copia de la fila tal como estaba).
	for _, r := range tree.nullify {
		for _, b := range batches(sortedIDs(tree.ids[r.parent])) {
			where := inList(r.column, b)
			if err := keep(r.table+" ("+r.column+")", fmt.Sprintf("SELECT * FROM `%s` WHERE %s", r.table, where)); err != nil {
				return nil, fmt.Errorf("copia de %s.%s: %w", r.table, r.column, err)
			}
			if err := d.exec(r.table+"."+r.column+" (vaciada)", fmt.Sprintf("UPDATE `%s` SET `%s` = NULL WHERE %s", r.table, r.column, where)); err != nil {
				return nil, fmt.Errorf("vaciar %s.%s: %w", r.table, r.column, err)
			}
		}
	}

	// 2. Las filas, por llave primaria y de a tandas. Las llaves foráneas sin cascada (1451) se reintentan en otra
	// pasada, cuando ya cayó lo que las sostenía; users y user_requests van al final.
	var pending []string
	for t := range tree.ids {
		if t != "users" && t != "user_requests" {
			pending = append(pending, t)
		}
	}
	for t := range tree.noID {
		pending = append(pending, t)
	}
	sort.Strings(pending)
	pending = append(pending, "user_requests", "users")
	// Primero la copia de TODO y después el borrado: una llave con ON DELETE CASCADE se lleva filas de otra tabla
	// antes de que el bucle llegue a ella (en qa, risk_central_user_data → user_request_risk_central_user_data), y
	// esas filas no quedaban en la copia.
	for _, t := range pending {
		if conds, ok := tree.noID[t]; ok {
			if err := keep(t, fmt.Sprintf("SELECT * FROM `%s` WHERE %s", t, strings.Join(conds, " OR "))); err != nil {
				return nil, fmt.Errorf("copia de %s: %w", t, err)
			}
			continue
		}
		for _, b := range batches(sortedIDs(tree.ids[t])) {
			if err := keep(t, fmt.Sprintf("SELECT * FROM `%s` WHERE id IN (%s)", t, intList(b))); err != nil {
				return nil, fmt.Errorf("copia de %s: %w", t, err)
			}
		}
	}
	for len(pending) > 0 {
		var retry []string
		var lastErr error
		for _, t := range pending {
			var err error
			if conds, ok := tree.noID[t]; ok {
				err = d.exec(t, fmt.Sprintf("DELETE FROM `%s` WHERE %s", t, strings.Join(conds, " OR ")))
			} else {
				for _, b := range batches(sortedIDs(tree.ids[t])) {
					if err = d.exec(t, fmt.Sprintf("DELETE FROM `%s` WHERE id IN (%s)", t, intList(b))); err != nil {
						break
					}
				}
			}
			var me *mysql.MySQLError
			if errors.As(err, &me) && me.Number == 1451 {
				retry, lastErr = append(retry, t), fmt.Errorf("%s: %w", t, err)
				continue
			}
			if err != nil {
				return nil, fmt.Errorf("%s: %w", t, err)
			}
		}
		if len(retry) == len(pending) {
			return nil, fmt.Errorf("no se pudo borrar por una llave foránea sin cascada, no se borró nada: %w", lastErr)
		}
		pending = retry
	}

	// 3. Los huérfanos: nada puede seguir apuntando a la persona, a sus solicitudes ni a una fila borrada.
	if orphans, err := countOrphans(tx, tree); err != nil {
		return nil, err
	} else if len(orphans) > 0 {
		return nil, fmt.Errorf("quedarían huérfanos, no se borró nada: %s", strings.Join(orphans, " · "))
	}

	out := &Deleted{Target: target, Requests: tree.requests, Users: tree.users, Tables: []TableCount{}, RolledBack: rollback,
		At: time.Now().Format("2006-01-02 15:04:05"), Label: "persona-" + plan.Key}
	if out.Requests == nil {
		out.Requests = []int{}
	}
	for t, n := range d.counts {
		if n > 0 {
			out.Tables = append(out.Tables, TableCount{t, n})
			out.Total += n
		}
	}
	sort.SliceStable(out.Tables, func(i, j int) bool { return out.Tables[i].Rows > out.Tables[j].Rows })
	if out.Backup, err = writeBackup(out, backup); err != nil {
		return nil, fmt.Errorf("no se pudo guardar la copia, no se borró nada: %w", err)
	}
	if rollback {
		err = tx.Rollback()
	} else {
		err = tx.Commit()
	}
	done = true
	if err != nil {
		return nil, err
	}
	if !rollback {
		journal(out)
	}
	return out, nil
}

// countOrphans cuenta, dentro de la transacción y después de borrar, las filas que todavía apuntan a la persona, a
// sus solicitudes o a una fila borrada. Devuelve `tabla.columna: n` por cada una que no dio cero.
func countOrphans(tx *stdsql.Tx, tree *personTree) ([]string, error) {
	return countOrphansWith(func(q string) (int, error) {
		var n int
		err := tx.QueryRow(q).Scan(&n)
		return n, err
	}, tree)
}

func countOrphansWith(count func(query string) (int, error), tree *personTree) ([]string, error) {
	var out []string
	check := func(label, table, where string) error {
		n, err := count(fmt.Sprintf("SELECT COUNT(*) FROM `%s` WHERE %s", table, where))
		if err != nil {
			return fmt.Errorf("contar huérfanos en %s: %w", label, err)
		}
		if n > 0 {
			out = append(out, fmt.Sprintf("%s: %d", label, n))
		}
		return nil
	}
	refs := append(append([]relation{}, tree.relations...), tree.nullify...)
	for _, r := range refs {
		for _, b := range batches(sortedIDs(tree.ids[r.parent])) {
			if err := check(r.table+"."+r.column, r.table, inList(r.column, b)); err != nil {
				return nil, err
			}
		}
	}
	for t, set := range tree.ids {
		for _, b := range batches(sortedIDs(set)) {
			if err := check(t, t, inList("id", b)); err != nil {
				return nil, err
			}
		}
	}
	for t, conds := range tree.noID {
		if err := check(t, t, strings.Join(conds, " OR ")); err != nil {
			return nil, err
		}
	}
	// Las raíces otra vez: una fila de la persona que apareció mientras se borraba (otra prueba corriendo) también
	// quedaría huérfana.
	for t, where := range tree.roots {
		if err := check(t+" (de la persona)", t, where); err != nil {
			return nil, err
		}
	}
	return out, nil
}
