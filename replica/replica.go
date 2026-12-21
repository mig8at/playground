// Package replica arma en el MySQL local una base con la CONFIGURACIÓN de prod o de la compartida (comercios,
// sucursales, entidades, reglas, catálogos, interruptores) y el resto de las tablas vacías, y cambia de una a otra a
// todo lo que en la Mac nombra la base local. Lee los orígenes sólo por el conector (`bin/pg sql --json`): prod por
// Redash, la compartida por su MySQL. Nada se escribe fuera de la Mac.
package replica

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	// MySQL es el contenedor de la base local; Backend, el de legacy-backend.
	MySQL   = "legacy-backend-mysql-1"
	Backend = "legacy-backend-laravel.test-1"
	// Local es la base de siempre: de ella sale la ESTRUCTURA de cada réplica (la del código que corre en la Mac).
	Local = "creditop"
	// hidden marca, dentro de la consulta al origen, un valor de settings que no es un interruptor: así el valor de
	// verdad nunca sale del origen. Al cargar se reemplaza por el local o por vacío.
	hidden = "__replica_hidden__"
)

// Schemas: cada réplica es una base aparte del mismo MySQL.
var Schemas = map[string]string{"local": Local, "shared": "creditop_shared", "prod": "creditop_prod"}

// Sources: de qué ambiente del conector sale cada réplica. La compartida se lee por dev (dev, qa y staging comparten
// la base).
var Sources = map[string]string{"shared": "dev", "prod": "prod"}

// Labels: cómo se nombra cada una en la pantalla y en la consola.
var Labels = map[string]string{"local": "la base local", "shared": "réplica de la compartida", "prod": "réplica de prod"}

// NameOf devuelve la réplica de un esquema («creditop_prod» → «prod»), o "" si no es ninguna.
func NameOf(schema string) string {
	for n, s := range Schemas {
		if s == schema {
			return n
		}
	}
	return ""
}

// Manifest dice qué tablas van llenas; las demás quedan vacías. Vive en replica/tables.json.
type Manifest struct {
	About     string              `json:"about"`
	Full      []string            `json:"full"`
	Filtered  map[string]string   `json:"filtered"`
	Settings  SettingsRule        `json:"settings"`
	KeepLocal []string            `json:"keep_local"`
	Mask      map[string][]string `json:"mask"`
}

// SettingsRule: settings se trae con el valor filtrado EN el origen; sólo pasa lo que calza con SafeValue.
type SettingsRule struct {
	Table      string   `json:"table"`
	About      string   `json:"about"`
	AllowKeys  []string `json:"allow_keys"`
	SafeValue  string   `json:"safe_value"`
	DenyKeys   string   `json:"deny_keys"`
	DenyValues string   `json:"deny_values"`
}

// Built es lo que quedó de una construcción.
type Built struct {
	Name      string              `json:"name"`
	Schema    string              `json:"schema"`
	Source    string              `json:"source"`
	At        time.Time           `json:"at"`
	Seconds   float64             `json:"seconds"`
	Tables    int                 `json:"tables"`          // todas las tablas de la réplica
	Full      int                 `json:"full"`            // las que se llenaron
	Rows      int                 `json:"rows"`            // filas traídas
	Hidden    int                 `json:"hidden"`          // valores de settings que no salieron del origen
	FromLocal int                 `json:"from_local"`      // de esos, los que tomaron el valor local
	Drift     map[string][]string `json:"drift,omitempty"` // columnas del origen que la base local no tiene
	Counts    map[string]int      `json:"counts"`
}

// State es replica/.state.json: cuál está activa y qué hay construido.
type State struct {
	Format  string            `json:"format"`
	Active  string            `json:"active"`
	Updated time.Time         `json:"updated"`
	Built   map[string]*Built `json:"built"`
}

// Paths ubica el repo y lo que la réplica toca.
type Paths struct {
	Root       string
	BackendDir string
}

// Root encuentra my-tools: MY_TOOLS_ROOT o el primer padre con replica/tables.json.
func Root() (Paths, error) {
	root := os.Getenv("MY_TOOLS_ROOT")
	if root == "" {
		dir, _ := os.Getwd()
		for d := dir; d != "/" && d != "."; d = filepath.Dir(d) {
			if _, err := os.Stat(filepath.Join(d, "replica", "tables.json")); err == nil {
				root = d
				break
			}
		}
	}
	if root == "" {
		return Paths{}, fmt.Errorf("no encuentro my-tools (MY_TOOLS_ROOT o replica/tables.json)")
	}
	home, _ := os.UserHomeDir()
	backend := os.Getenv("LEGACY_BACKEND_DIR")
	if backend == "" {
		backend = filepath.Join(home, "Desktop", "CREDITOP", "github", "legacy-backend")
	}
	return Paths{Root: root, BackendDir: backend}, nil
}

func (p Paths) statePath() string { return filepath.Join(p.Root, "replica", ".state.json") }

// StatePath es el archivo que el servidor de Ariete vigila.
func (p Paths) StatePath() string { return p.statePath() }

// LoadManifest lee replica/tables.json.
func (p Paths) LoadManifest() (*Manifest, error) {
	raw, err := os.ReadFile(filepath.Join(p.Root, "replica", "tables.json"))
	if err != nil {
		return nil, err
	}
	var m Manifest
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil, fmt.Errorf("replica/tables.json: %w", err)
	}
	for name, re := range map[string]string{"safe_value": m.Settings.SafeValue, "deny_keys": m.Settings.DenyKeys, "deny_values": m.Settings.DenyValues} {
		if re == "" {
			return nil, fmt.Errorf("settings.%s está vacío: sin él un secreto podría salir del origen", name)
		}
		if _, err := regexp.Compile(re); err != nil {
			return nil, fmt.Errorf("settings.%s no es una expresión válida: %w", name, err)
		}
	}
	for _, k := range m.Settings.AllowKeys {
		if !identRe.MatchString(k) {
			return nil, fmt.Errorf("clave rara en settings.allow_keys: %q", k)
		}
	}
	for _, t := range m.Full {
		if !identRe.MatchString(t) {
			return nil, fmt.Errorf("tabla con nombre raro en el manifiesto: %q", t)
		}
	}
	return &m, nil
}

// LoadState lee el estado; sin archivo, la local activa y nada construido.
func (p Paths) LoadState() *State {
	s := &State{Format: "replica.state/v1", Active: "local", Built: map[string]*Built{}}
	raw, err := os.ReadFile(p.statePath())
	if err == nil {
		_ = json.Unmarshal(raw, s)
	}
	if s.Built == nil {
		s.Built = map[string]*Built{}
	}
	if s.Active == "" {
		s.Active = "local"
	}
	return s
}

func (p Paths) saveState(s *State) error {
	s.Format, s.Updated = "replica.state/v1", time.Now()
	raw, _ := json.MarshalIndent(s, "", "  ")
	tmp := p.statePath() + ".tmp"
	if err := os.WriteFile(tmp, append(raw, '\n'), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, p.statePath())
}

var identRe = regexp.MustCompile(`^[A-Za-z0-9_]+$`)

// ---- MySQL local ----

// mysql corre SQL en la base local como root; la clave nunca sale del contenedor.
func mysql(ctx context.Context, db, sql string) (string, error) {
	cmd := exec.CommandContext(ctx, "docker", "exec", "-i", MySQL, "sh", "-c",
		`MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot -N -B --default-character-set=utf8mb4 `+db)
	cmd.Stdin = strings.NewReader(sql)
	var out, errb bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &errb
	if err := cmd.Run(); err != nil {
		return out.String(), fmt.Errorf("%v: %s", err, lastLine(errb.String()))
	}
	return out.String(), nil
}

func shell(ctx context.Context, script string) error {
	out, err := exec.CommandContext(ctx, "docker", "exec", MySQL, "sh", "-c", script).CombinedOutput()
	if err != nil {
		return fmt.Errorf("%v: %s", err, lastLine(string(out)))
	}
	return nil
}

func lastLine(s string) string {
	lines := strings.Split(strings.TrimSpace(s), "\n")
	return lines[len(lines)-1]
}

// Exists dice si la base de una réplica está en el MySQL local.
func Exists(ctx context.Context, schema string) bool {
	out, err := mysql(ctx, "", "SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name='"+schema+"'")
	return err == nil && strings.TrimSpace(out) == "1"
}

// ---- el origen, por el conector ----

type sourceResult struct {
	Columns []string
	Rows    []map[string]any
}

// fetch corre una consulta de sólo lectura en el origen por `bin/pg sql --json` (prod: Redash).
func (p Paths) fetch(ctx context.Context, target, q string) (*sourceResult, error) {
	cmd := exec.CommandContext(ctx, filepath.Join(p.Root, "bin", "pg"), "sql", "--target", target, "--json", "--query", q)
	var out, errb bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &errb
	if err := cmd.Run(); err != nil {
		return nil, fmt.Errorf("%s: %s", target, lastLine(errb.String()+out.String()))
	}
	var raw struct {
		Columns json.RawMessage  `json:"columns"`
		Rows    []map[string]any `json:"rows"`
	}
	dec := json.NewDecoder(&out)
	dec.UseNumber()
	if err := dec.Decode(&raw); err != nil {
		return nil, fmt.Errorf("%s: la respuesta no es JSON: %w", target, err)
	}
	res := &sourceResult{Rows: raw.Rows}
	// columns llega como nombres o como objetos {name}.
	var names []string
	if json.Unmarshal(raw.Columns, &names) != nil {
		var objs []struct {
			Name string `json:"name"`
		}
		_ = json.Unmarshal(raw.Columns, &objs)
		for _, o := range objs {
			names = append(names, o.Name)
		}
	}
	res.Columns = names
	return res, nil
}

// ---- la construcción ----

// Build arma la réplica `name` (shared|prod) desde cero. say cuenta lo que va pasando.
func (p Paths) Build(ctx context.Context, name string, say func(string)) (*Built, error) {
	schema, target := Schemas[name], Sources[name]
	if target == "" {
		return nil, fmt.Errorf("réplica desconocida %q: shared o prod", name)
	}
	m, err := p.LoadManifest()
	if err != nil {
		return nil, err
	}
	st := p.LoadState()
	if st.Active == name {
		return nil, fmt.Errorf("la %s está activa: primero bin/replica use local", Labels[name])
	}
	start := time.Now()
	b := &Built{Name: name, Schema: schema, Source: target, Counts: map[string]int{}, Drift: map[string][]string{}}

	// 1. La estructura de la base local, sin triggers (se ponen al final: si no, cada fila cargada dispararía los de
	//    auditoría) y sin vistas (alguna referencia tablas que no existen, como en la arena).
	say("estructura: la de " + Local + ", todas las tablas vacías")
	views, _ := mysql(ctx, "", "SELECT table_name FROM information_schema.views WHERE table_schema='"+Local+"'")
	ignore := ""
	for _, v := range strings.Fields(views) {
		ignore += " --ignore-table=" + Local + "." + v
	}
	keep := ""
	for _, t := range m.KeepLocal {
		if identRe.MatchString(t) {
			keep += " " + t
		}
	}
	script := fmt.Sprintf(`set -e; export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; `+
		`mysql -uroot -e 'DROP DATABASE IF EXISTS %[1]s; CREATE DATABASE %[1]s CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci'; `+
		`mysqldump -uroot --no-data --routines --skip-triggers --set-gtid-purged=OFF%[3]s %[2]s | sed -E 's/DEFINER=[^ *]+//g' | mysql -uroot %[1]s`,
		schema, Local, ignore)
	if keep != "" {
		script += fmt.Sprintf(`; mysqldump -uroot --no-create-info --skip-triggers --set-gtid-purged=OFF %s%s | mysql -uroot %s`, Local, keep, schema)
	}
	cctx, cancel := context.WithTimeout(ctx, 20*time.Minute)
	defer cancel()
	if err := shell(cctx, script); err != nil {
		return nil, fmt.Errorf("la estructura falló: %w", err)
	}

	// El usuario con el que entra el backend (DB_USERNAME de su .env) tiene que ver la réplica: sin esto, cada pedido
	// daba «Access denied for user 'creditop' to database 'creditop_shared'» (medido el 2026-12-20).
	if user, err := readKey(filepath.Join(p.BackendDir, ".env"), "DB_USERNAME"); err == nil && identRe.MatchString(user) && user != "root" {
		if _, err := mysql(ctx, "", fmt.Sprintf("GRANT ALL PRIVILEGES ON `%s`.* TO '%s'@'%%'", schema, user)); err != nil {
			return nil, fmt.Errorf("no pude darle la réplica a %s: %w", user, err)
		}
	}

	// 2. Las columnas de cada tabla, del lado local y del origen (las del origen, para armar las consultas que no
	//    sacan secretos ni contactos).
	localCols, err := columns(ctx, schema)
	if err != nil {
		return nil, err
	}
	b.Tables = len(localCols)
	special := append([]string{m.Settings.Table}, keysOf(m.Mask)...)
	srcCols := map[string][]string{}
	if len(special) > 0 {
		r, err := p.fetch(ctx, target, "SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name IN ("+quoteList(special)+") ORDER BY table_name, ordinal_position")
		if err != nil {
			return nil, err
		}
		for _, row := range r.Rows {
			t, c := fmt.Sprint(row["t"]), fmt.Sprint(row["c"])
			srcCols[t] = append(srcCols[t], c)
		}
	}

	// 3. Las consultas: enteras, filtradas, settings con el valor filtrado y las tablas con columnas enmascaradas.
	type job struct{ table, query string }
	var jobs []job
	for _, t := range m.Full {
		if localCols[t] == nil {
			say("⚠ " + t + " no existe en la base local: queda afuera")
			continue
		}
		jobs = append(jobs, job{t, selectFor(t, srcCols[t], m.Mask[t], "")})
	}
	for _, t := range sortedKeys(m.Filtered) {
		if localCols[t] == nil {
			continue
		}
		jobs = append(jobs, job{t, selectFor(t, srcCols[t], m.Mask[t], m.Filtered[t])})
	}
	if st := m.Settings; st.Table != "" && localCols[st.Table] != nil {
		jobs = append(jobs, job{st.Table, settingsQuery(st, srcCols[st.Table])})
	}

	say(fmt.Sprintf("traigo %d tablas de %s por el conector", len(jobs), target))
	var mu sync.Mutex
	var firstErr error
	sem := make(chan struct{}, 4)
	var wg sync.WaitGroup
	for _, j := range jobs {
		wg.Add(1)
		sem <- struct{}{}
		go func(j job) {
			defer wg.Done()
			defer func() { <-sem }()
			n, drift, err := p.copyTable(ctx, target, schema, j.table, j.query, localCols[j.table])
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				if firstErr == nil {
					firstErr = fmt.Errorf("%s: %w", j.table, err)
				}
				return
			}
			b.Counts[j.table], b.Rows = n, b.Rows+n
			if len(drift) > 0 {
				b.Drift[j.table] = drift
			}
		}(j)
	}
	wg.Wait()
	if firstErr != nil {
		return nil, firstErr
	}
	b.Full = len(b.Counts)

	// 4. settings: lo que no salió del origen toma el valor local si la clave existe; si no, vacío.
	if st := m.Settings; st.Table != "" && localCols[st.Table] != nil {
		t := st.Table
		out, err := mysql(ctx, schema, fmt.Sprintf("SELECT COUNT(*) FROM `%s` WHERE value = '%s'", t, hidden))
		if err == nil {
			fmt.Sscan(strings.TrimSpace(out), &b.Hidden)
		}
		out, err = mysql(ctx, schema, fmt.Sprintf("UPDATE `%[1]s` r JOIN `%[2]s`.`%[1]s` l ON l.`key` = r.`key` SET r.value = l.value WHERE r.value = '%[3]s'; SELECT ROW_COUNT(); UPDATE `%[1]s` SET value = '' WHERE value = '%[3]s';", t, Local, hidden))
		if err != nil {
			return nil, fmt.Errorf("settings: %w", err)
		}
		fmt.Sscan(strings.TrimSpace(out), &b.FromLocal)
	}

	// 5. Los triggers, ahora que los datos están.
	say("triggers de " + Local)
	if err := shell(cctx, fmt.Sprintf(`set -e; export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; mysqldump -uroot --no-create-info --no-data --triggers --skip-routines --set-gtid-purged=OFF%[3]s %[2]s | sed -E 's/DEFINER=[^ *]+//g' | mysql -uroot %[1]s`, schema, Local, ignore)); err != nil {
		return nil, fmt.Errorf("los triggers fallaron: %w", err)
	}

	b.At, b.Seconds = time.Now(), time.Since(start).Seconds()
	if len(b.Drift) == 0 {
		b.Drift = nil
	}
	st = p.LoadState()
	st.Built[name] = b
	return b, p.saveState(st)
}

// selectFor arma la consulta de una tabla. Con columnas enmascaradas, las nombra una por una y pone NULL en esas: el
// contacto no sale del origen.
func selectFor(table string, src []string, mask []string, where string) string {
	cols := "*"
	if len(mask) > 0 && len(src) > 0 {
		masked := map[string]bool{}
		for _, c := range mask {
			masked[c] = true
		}
		var parts []string
		for _, c := range src {
			if masked[c] {
				parts = append(parts, "NULL AS `"+c+"`")
			} else {
				parts = append(parts, "`"+c+"`")
			}
		}
		cols = strings.Join(parts, ", ")
	}
	q := "SELECT " + cols + " FROM `" + table + "`"
	if where != "" {
		q += " WHERE " + where
	}
	return q
}

// settingsQuery trae settings con el valor reemplazado por la marca cuando no puede salir: el filtro corre EN el
// origen, así que un secreto guardado en claro nunca viaja. Sale si la clave está en la lista o el valor es un
// interruptor, y nunca si la clave o el valor huelen a secreto, correo o teléfono.
func settingsQuery(st SettingsRule, src []string) string {
	lit := func(s string) string {
		s = strings.ReplaceAll(s, `\`, `\\`)
		return "'" + strings.ReplaceAll(s, `'`, `\'`) + "'"
	}
	allowed := "FALSE"
	if len(st.AllowKeys) > 0 {
		allowed = "`key` IN (" + quoteList(st.AllowKeys) + ")"
	}
	expr := fmt.Sprintf("CASE WHEN (%s OR `value` REGEXP %s) AND LOWER(`key`) NOT REGEXP %s AND LOWER(`value`) NOT REGEXP %s THEN `value` ELSE '%s' END AS `value`",
		allowed, lit(st.SafeValue), lit(st.DenyKeys), lit(st.DenyValues), hidden)
	if len(src) == 0 {
		return "SELECT `id`, `key`, " + expr + " FROM `" + st.Table + "`"
	}
	var parts []string
	for _, c := range src {
		if c == "value" {
			parts = append(parts, expr)
		} else {
			parts = append(parts, "`"+c+"`")
		}
	}
	return "SELECT " + strings.Join(parts, ", ") + " FROM `" + st.Table + "`"
}

func columns(ctx context.Context, schema string) (map[string]map[string]string, error) {
	out, err := mysql(ctx, "", "SELECT table_name, column_name, IF(extra LIKE '%GENERATED%', 'generated', data_type) FROM information_schema.columns WHERE table_schema='"+schema+"'")
	if err != nil {
		return nil, err
	}
	res := map[string]map[string]string{}
	for _, line := range strings.Split(strings.TrimSpace(out), "\n") {
		f := strings.Split(line, "\t")
		if len(f) != 3 {
			continue
		}
		if res[f[0]] == nil {
			res[f[0]] = map[string]string{}
		}
		res[f[0]][f[1]] = strings.ToLower(f[2])
	}
	return res, nil
}

// copyTable trae una tabla del origen y la carga en la réplica por las columnas que existen en las dos. Devuelve
// cuántas filas cargó y las columnas del origen que la base local no tiene.
func (p Paths) copyTable(ctx context.Context, target, schema, table, query string, local map[string]string) (int, []string, error) {
	res, err := p.fetch(ctx, target, query)
	if err != nil {
		return 0, nil, err
	}
	var cols, drift []string
	for _, c := range res.Columns {
		if typ, ok := local[c]; ok {
			if typ != "generated" { // la calcula MySQL: no acepta un valor
				cols = append(cols, c)
			}
		} else {
			drift = append(drift, c)
		}
	}
	if len(res.Rows) == 0 {
		return 0, drift, nil
	}
	if len(cols) == 0 {
		return 0, drift, fmt.Errorf("ninguna columna en común")
	}
	var sql strings.Builder
	sql.WriteString("SET FOREIGN_KEY_CHECKS=0; SET UNIQUE_CHECKS=0; SET SESSION sql_mode='NO_AUTO_VALUE_ON_ZERO';\n")
	head := "INSERT INTO `" + table + "` (`" + strings.Join(cols, "`, `") + "`) VALUES\n"
	for i, row := range res.Rows {
		if i%500 == 0 {
			if i > 0 {
				sql.WriteString(";\n")
			}
			sql.WriteString(head)
		} else {
			sql.WriteString(",\n")
		}
		sql.WriteByte('(')
		for k, c := range cols {
			if k > 0 {
				sql.WriteString(", ")
			}
			sql.WriteString(Literal(row[c], local[c]))
		}
		sql.WriteByte(')')
	}
	sql.WriteString(";\nSELECT COUNT(*) FROM `" + table + "`;\n")
	out, err := mysql(ctx, schema, sql.String())
	if err != nil {
		return 0, drift, err
	}
	var n int
	fmt.Sscan(strings.TrimSpace(lastLine(out)), &n)
	if n != len(res.Rows) {
		return n, drift, fmt.Errorf("llegaron %d filas y quedaron %d", len(res.Rows), n)
	}
	return n, drift, nil
}

var isoRe = regexp.MustCompile(`^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2}(\.\d+)?)(Z|[+-]00:?00)?$`)

// Literal escribe un valor del conector como literal de MySQL, según el tipo de la columna local.
func Literal(v any, typ string) string {
	switch x := v.(type) {
	case nil:
		return "NULL"
	case bool:
		if x {
			return "1"
		}
		return "0"
	case json.Number:
		return x.String()
	case float64:
		return strings.TrimRight(strings.TrimRight(fmt.Sprintf("%f", x), "0"), ".")
	case string:
		switch typ {
		case "datetime", "timestamp", "date", "time":
			if m := isoRe.FindStringSubmatch(x); m != nil {
				x = m[1] + " " + m[2]
				if typ == "date" {
					x = m[1]
				}
			}
		}
		return quote(x)
	default: // un objeto o una lista: una columna JSON
		raw, _ := json.Marshal(x)
		return quote(string(raw))
	}
}

func quote(s string) string {
	var b strings.Builder
	b.WriteByte('\'')
	for _, r := range s {
		switch r {
		case 0:
			b.WriteString(`\0`)
		case '\'':
			b.WriteString(`\'`)
		case '\\':
			b.WriteString(`\\`)
		case '\n':
			b.WriteString(`\n`)
		case '\r':
			b.WriteString(`\r`)
		case 0x1a:
			b.WriteString(`\Z`)
		default:
			b.WriteRune(r)
		}
	}
	b.WriteByte('\'')
	return b.String()
}

func quoteList(xs []string) string {
	var parts []string
	for _, x := range xs {
		if identRe.MatchString(x) {
			parts = append(parts, "'"+x+"'")
		}
	}
	return strings.Join(parts, ", ")
}

func keysOf(m map[string][]string) []string {
	var out []string
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func sortedKeys(m map[string]string) []string {
	var out []string
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

// ---- el cambio de base ----

// Consumer es un lugar que nombra la base local.
type Consumer struct {
	Name string `json:"name"`
	File string `json:"file"`
	Key  string `json:"key"`
}

// Consumers: lo que en la Mac nombra la base local. Ariete no está: lee la del backend.
func (p Paths) Consumers() []Consumer {
	return []Consumer{
		{"el backend local", filepath.Join(p.BackendDir, ".env"), "DB_DATABASE"},
		{"el conector local (bin/pg)", filepath.Join(p.Root, "connectors", ".env.local"), "E2E_DB_NAME"},
		{"el harness", filepath.Join(p.Root, "harness", ".env.local"), "E2E_DB_NAME"},
		{"ecommerce", filepath.Join(p.Root, "ecommerce", ".env"), "LOCAL_DB_NAME"},
	}
}

// Seen es lo que dice cada lugar.
type Seen struct {
	Consumer
	Schema string `json:"schema"`
	Error  string `json:"error,omitempty"`
}

// Look lee qué base nombra cada lugar.
func (p Paths) Look() []Seen {
	var out []Seen
	for _, c := range p.Consumers() {
		s := Seen{Consumer: c}
		v, err := readKey(c.File, c.Key)
		if err != nil {
			s.Error = err.Error()
		} else {
			s.Schema = v
		}
		out = append(out, s)
	}
	return out
}

func readKey(file, key string) (string, error) {
	f, err := os.Open(file)
	if err != nil {
		return "", err
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		k, v, ok := strings.Cut(strings.TrimSpace(sc.Text()), "=")
		if ok && k == key {
			return strings.Trim(strings.TrimSpace(v), `"'`), nil
		}
	}
	return "", fmt.Errorf("no tiene %s", key)
}

// SetKey reemplaza el valor de una clave en un .env, sin tocar el resto del archivo.
func SetKey(raw []byte, key, value string) ([]byte, bool) {
	lines := strings.Split(string(raw), "\n")
	found := false
	for i, l := range lines {
		k, _, ok := strings.Cut(strings.TrimSpace(l), "=")
		if ok && k == key && !strings.HasPrefix(strings.TrimSpace(l), "#") {
			lines[i], found = key+"="+value, true
		}
	}
	return []byte(strings.Join(lines, "\n")), found
}

// Use deja activa la réplica `name` en todos los lugares que nombran la base local, con copia de cada archivo, y le
// pide al backend que olvide la configuración y la caché de la anterior.
func (p Paths) Use(ctx context.Context, name string, say func(string)) error {
	schema := Schemas[name]
	if schema == "" {
		return fmt.Errorf("réplica desconocida %q: local, shared o prod", name)
	}
	if !Exists(ctx, schema) {
		return fmt.Errorf("%s no está construida: bin/replica build %s", Labels[name], name)
	}
	backups := filepath.Join(p.Root, "replica", ".backups", time.Now().Format("20060102-150405"))
	if err := os.MkdirAll(backups, 0o755); err != nil {
		return err
	}
	for _, c := range p.Consumers() {
		raw, err := os.ReadFile(c.File)
		if err != nil {
			say("⚠ " + c.Name + ": " + err.Error())
			continue
		}
		next, found := SetKey(raw, c.Key, schema)
		if !found {
			say("⚠ " + c.Name + ": no tiene " + c.Key)
			continue
		}
		if bytes.Equal(raw, next) {
			continue
		}
		bk := filepath.Join(backups, strings.ReplaceAll(strings.TrimPrefix(c.File, "/"), "/", "_"))
		if err := os.WriteFile(bk, raw, 0o600); err != nil {
			return err
		}
		if err := os.WriteFile(c.File, next, 0o644); err != nil {
			return err
		}
		say(c.Name + ": " + c.Key + "=" + schema)
	}
	for _, args := range [][]string{{"config:clear"}, {"cache:clear"}} {
		cmd := append([]string{"exec", "-w", "/var/www/html", Backend, "php", "artisan"}, args...)
		if out, err := exec.CommandContext(ctx, "docker", cmd...).CombinedOutput(); err != nil {
			say("⚠ artisan " + args[0] + ": " + lastLine(string(out)))
		}
	}
	st := p.LoadState()
	st.Active = name
	return p.saveState(st)
}

// Drop borra la base de una réplica (nunca la local).
func (p Paths) Drop(ctx context.Context, name string) error {
	if name == "local" || Schemas[name] == "" {
		return fmt.Errorf("sólo se borran shared o prod")
	}
	st := p.LoadState()
	if st.Active == name {
		return fmt.Errorf("está activa: primero bin/replica use local")
	}
	if _, err := mysql(ctx, "", "DROP DATABASE IF EXISTS "+Schemas[name]); err != nil {
		return err
	}
	delete(st.Built, name)
	return p.saveState(st)
}

// Report es lo que la consola y la pantalla muestran.
type Report struct {
	Format   string            `json:"format"`
	Active   string            `json:"active"`
	Schema   string            `json:"schema"` // la base de la activa
	Label    string            `json:"label"`
	Coherent bool              `json:"coherent"`
	Seen     []Seen            `json:"seen"`
	Built    map[string]*Built `json:"built"`
	At       time.Time         `json:"at"`
}

// Status junta el estado con lo que dice cada lugar. Coherente: todos nombran la base de la réplica activa.
func (p Paths) Status() Report {
	st := p.LoadState()
	r := Report{Format: "replica.status/v1", Active: st.Active, Schema: Schemas[st.Active], Label: Labels[st.Active], Built: st.Built, Seen: p.Look(), At: time.Now(), Coherent: true}
	for _, s := range r.Seen {
		if s.Error == "" && s.Schema != Schemas[st.Active] {
			r.Coherent = false
		}
	}
	return r
}
