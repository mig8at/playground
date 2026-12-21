// Package arena levanta y mide la ARENA de Ariete: una copia de legacy-application de `main` corriendo adentro del
// encierro del sumidero, para atacarla sin que nada salga de la Mac.
//
// POR QUÉ EXISTE (2026-12-20). Cuatro de los seis hallazgos de la tarea #160 viven en legacy-application, que no corre
// en la Mac: el laboratorio del harness encierra sólo a legacy-backend. En la #160 se armó a mano una copia de `main` en
// una red sin salida; esto es esa receta, hecha herramienta.
//
// CÓMO, y por qué cada pieza:
//   - el código es `git archive` del clon sólo-main (`~/Desktop/CREDITOP/main-clones/legacy-application`), así que no
//     se toca la rama de ningún clon de trabajo. El `vendor` se monta, de sólo lectura, del clon de trabajo, y SÓLO si
//     su `composer.lock` es el mismo de `main`;
//   - el contenedor está conectado ÚNICAMENTE a `harness-egress-net`, que es `--internal`: no tiene ruta afuera. Su
//     único DNS es el sumidero, que ataja y anota cada nombre de afuera. Es más cerrado que el backend local;
//   - la base es una COPIA de la local (`creditop_ariete`) y la app entra con un usuario que sólo tiene permisos sobre
//     ella: por construcción no puede tocar `creditop`;
//   - el `.env` sale del clon de trabajo con toda llave, token o clave reemplazada por una de mentira, salvo APP_KEY.
//
// Sólo `Up` y `Down` escriben; `Evaluate` mide.
package arena

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"creditop/my-tools/ariete/lock"
)

const (
	Container = "ariete-app"
	IP        = "172.31.253.80" // en la red del sumidero (172.31.253.0/24)
	DBIP      = "172.31.253.33" // la MySQL local, conectada también a esa red
	MySQL     = "legacy-backend-mysql-1"
	Database  = "creditop_ariete"
	Source    = "creditop" // la base local de la que sale la copia
	DBUser    = "ariete"
	Port      = "8000"
	APIHost   = "api.localhost" // RouteServiceProvider monta routes/api.php en `api.` + APP_HOST
	Label     = "owner=ariete"
)

// Paths dice dónde vive cada pieza, con las rutas que se pueden cambiar por entorno (para las pruebas).
type Paths struct {
	Dir       string // ariete/.arena
	MainClone string // el clon sólo-main de legacy-application
	WorkClone string // el clon de trabajo: de ahí salen el vendor y la base del .env
}

func DefaultPaths(root string) Paths {
	home, _ := os.UserHomeDir()
	p := Paths{
		Dir:       filepath.Join(root, "ariete", ".arena"),
		MainClone: filepath.Join(home, "Desktop", "CREDITOP", "main-clones", "legacy-application"),
		WorkClone: filepath.Join(home, "Desktop", "CREDITOP", "github", "legacy-application"),
	}
	if v := os.Getenv("ARIETE_APP_MAIN_CLONE"); v != "" {
		p.MainClone = v
	}
	if v := os.Getenv("ARIETE_APP_WORK_CLONE"); v != "" {
		p.WorkClone = v
	}
	return p
}

// State es lo que se sabe de la arena: si está arriba, si está sellada y contra qué código corre.
type State struct {
	Format string       `json:"format"` // ariete.arena/v1
	At     time.Time    `json:"at"`
	Up     bool         `json:"up"`
	Sealed bool         `json:"sealed"`
	Ref    string       `json:"ref,omitempty"` // el commit de main de legacy-application
	Env    string       `json:"app_env,omitempty"`
	Checks []lock.Check `json:"checks"`
}

// Evaluate mide la arena: corre, sólo en la red sin salida, con el sumidero de DNS, contra la copia de la base y con un
// usuario que no ve otra.
func Evaluate(ctx context.Context, env lock.Env, p Paths) State {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	st := State{Format: "ariete.arena/v1", At: time.Now()}
	up := lock.Check{ID: "arena-up", Name: "Arena arriba", Fix: "bin/ariete arena up"}
	running, _ := env.Run(ctx, "docker", "inspect", "-f", "{{.State.Running}}", Container)
	if running != "true" {
		up.Detail = "la copia de legacy-application no está corriendo"
		st.Checks = []lock.Check{up}
		return st
	}
	st.Up = true
	up.OK = true
	st.Ref = readRef(p)
	up.Detail = "legacy-application de main " + orDash(st.Ref)
	st.Checks = append(st.Checks, up, checkNetwork(ctx, env), checkResolv(ctx, env), checkDB(ctx, env, p, &st))
	st.Sealed = true
	for _, c := range st.Checks {
		st.Sealed = st.Sealed && c.OK
	}
	return st
}

func checkNetwork(ctx context.Context, env lock.Env) lock.Check {
	c := lock.Check{ID: "arena-net", Name: "Arena sin salida", Fix: "bin/ariete arena up (la vuelve a crear)"}
	nets, err := env.Run(ctx, "docker", "inspect", "-f", "{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}", Container)
	if err != nil {
		c.Detail = "no pude leer sus redes"
		return c
	}
	got := strings.Fields(nets)
	if len(got) != 1 || got[0] != lock.Network {
		c.Detail = "está en " + strings.Join(got, ", ") + ": tiene que estar SÓLO en " + lock.Network
		return c
	}
	internal, _ := env.Run(ctx, "docker", "network", "inspect", "-f", "{{.Internal}}", lock.Network)
	if internal != "true" {
		c.Detail = lock.Network + " no es --internal: tendría ruta afuera"
		return c
	}
	c.OK, c.Detail = true, "sólo en "+lock.Network+", que no tiene ruta afuera"
	return c
}

func checkResolv(ctx context.Context, env lock.Env) lock.Check {
	c := lock.Check{ID: "arena-dns", Name: "Arena con el sumidero de DNS", Fix: "bin/ariete arena up"}
	rc, err := env.Run(ctx, "docker", "exec", Container, "cat", "/etc/resolv.conf")
	if err != nil {
		c.Detail = "no pude leer su resolv.conf"
		return c
	}
	ok, why := lock.ResolvSealed(rc)
	c.OK, c.Detail = ok, why
	return c
}

func checkDB(ctx context.Context, env lock.Env, p Paths, st *State) lock.Check {
	c := lock.Check{ID: "arena-db", Name: "Arena contra su copia", Fix: "bin/ariete arena up"}
	vars, err := lock.ReadEnvFile(env, filepath.Join(p.Dir, "app.env"))
	if err != nil {
		c.Detail = "no encontré su .env"
		return c
	}
	st.Env = vars["APP_ENV"]
	if vars["DB_DATABASE"] != Database || vars["DB_USERNAME"] != DBUser || vars["DB_HOST"] != DBIP {
		c.Detail = fmt.Sprintf("su .env apunta a %s@%s/%s: tiene que ser %s@%s/%s", vars["DB_USERNAME"], vars["DB_HOST"], vars["DB_DATABASE"], DBUser, DBIP, Database)
		return c
	}
	grants, err := rootSQL(ctx, env, "SHOW GRANTS FOR '"+DBUser+"'@'%'")
	if err != nil {
		c.Detail = "no pude leer los permisos del usuario " + DBUser
		return c
	}
	if bad := foreignGrants(grants); len(bad) > 0 {
		c.Detail = "el usuario " + DBUser + " ve más que la copia: " + strings.Join(bad, "; ")
		return c
	}
	c.OK, c.Detail = true, "la base "+Database+", con un usuario que no ve otra"
	return c
}

// foreignGrants devuelve los permisos que no son sobre la copia (USAGE no da acceso a nada).
func foreignGrants(grants string) []string {
	var bad []string
	for _, g := range strings.Split(grants, "\n") {
		g = strings.TrimSpace(g)
		if g == "" || strings.HasPrefix(g, "GRANT USAGE ON *.*") || strings.Contains(g, "`"+Database+"`.*") {
			continue
		}
		bad = append(bad, g)
	}
	return bad
}

// ---- levantar y bajar ----

// Options cambian cómo se levanta: el modo de la app y variables puestas a mano (para deshacer una causa y ver que la
// prueba la distingue, p. ej. cargar los secretos del webhook de Crédito365).
type Options struct {
	AppEnv  string            // local (por defecto) o production
	Set     map[string]string // variables que pisan las del .env generado
	FreshDB bool              // volver a copiar la base aunque ya exista
	Say     func(string)      // cada paso, para la pantalla
}

// Up deja la arena arriba y sellada. Es idempotente: vuelve a crear el contenedor, pero la copia de la base sólo la
// hace si no existe (tarda minutos) o si se pide.
func Up(ctx context.Context, env lock.Env, p Paths, o Options) error {
	say := o.Say
	if say == nil {
		say = func(string) {}
	}
	if running, _ := env.Run(ctx, "docker", "inspect", "-f", "{{.State.Running}}", lock.Sink); running != "true" {
		return fmt.Errorf("el sumidero %s no está arriba: make harness-egress CMD=seal", lock.Sink)
	}
	if internal, _ := env.Run(ctx, "docker", "network", "inspect", "-f", "{{.Internal}}", lock.Network); internal != "true" {
		return fmt.Errorf("%s no es una red --internal", lock.Network)
	}
	if err := os.MkdirAll(p.Dir, 0o700); err != nil {
		return err
	}

	ref, err := env.Run(ctx, "git", "-C", p.MainClone, "rev-parse", "--short=12", "origin/main")
	if err != nil || ref == "" {
		return fmt.Errorf("no pude leer origin/main de %s (make knowledge-check FETCH=1 lo trae)", p.MainClone)
	}
	src := filepath.Join(p.Dir, "src-"+ref)
	if _, err := os.Stat(filepath.Join(src, "artisan")); err != nil {
		say("exporto legacy-application de main " + ref)
		if err := os.MkdirAll(src, 0o755); err != nil {
			return err
		}
		if _, err := env.Run(ctx, "sh", "-c", fmt.Sprintf("git -C %q archive origin/main | tar -x -C %q", p.MainClone, src)); err != nil {
			return fmt.Errorf("git archive: %w", err)
		}
	}
	if err := os.WriteFile(filepath.Join(p.Dir, "ref"), []byte(ref+"\n"), 0o600); err != nil {
		return err
	}
	// Los puntos de montaje del vendor y del .env tienen que existir en la copia: /app ya es un montaje y Docker no
	// puede crearlos adentro (medido el 2026-12-20: «mountpoint … is outside of rootfs»).
	if err := os.MkdirAll(filepath.Join(src, "vendor"), 0o755); err != nil {
		return err
	}
	if f, err := os.OpenFile(filepath.Join(src, ".env"), os.O_CREATE|os.O_WRONLY, 0o600); err == nil {
		f.Close()
	} else {
		return err
	}
	if same, why := sameLock(filepath.Join(src, "composer.lock"), filepath.Join(p.WorkClone, "composer.lock")); !same {
		return fmt.Errorf("el vendor del clon de trabajo no sirve para main: %s", why)
	}

	image, _ := env.Run(ctx, "docker", "inspect", "-f", "{{.Config.Image}}", lock.Container)
	if image == "" {
		return fmt.Errorf("no encontré la imagen de %s", lock.Container)
	}

	pw, err := dbPassword(p)
	if err != nil {
		return err
	}
	if err := ensureDB(ctx, env, pw, o.FreshDB, say); err != nil {
		return err
	}
	if err := ensureMySQLOnNet(ctx, env); err != nil {
		return err
	}

	appEnv := o.AppEnv
	if appEnv == "" {
		appEnv = "local"
	}
	base, _ := lock.ReadEnvFile(env, filepath.Join(p.WorkClone, ".env"))
	vars := BuildEnv(base, appEnv, pw, o.Set)
	if err := os.WriteFile(filepath.Join(p.Dir, "app.env"), []byte(RenderEnv(vars)), 0o600); err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(p.Dir, "resolv.conf"), []byte(lock.Mark+"\nnameserver "+lock.SinkIP+"\noptions ndots:0\n"), 0o644); err != nil {
		return err
	}

	say("levanto la copia en " + lock.Network + ", sin ruta afuera")
	_, _ = env.Run(ctx, "docker", "rm", "-f", Container)
	args := []string{"run", "-d", "--name", Container, "--network", lock.Network, "--ip", IP, "--label", Label,
		"-e", "PHP_CLI_SERVER_WORKERS=8",
		"-v", filepath.Join(p.Dir, "resolv.conf") + ":/etc/resolv.conf:ro",
		"-v", src + ":/app",
		"-v", filepath.Join(p.WorkClone, "vendor") + ":/app/vendor:ro",
		"-v", filepath.Join(p.Dir, "app.env") + ":/app/.env:ro",
		"-w", "/app", "--entrypoint", "php", image, "-S", "0.0.0.0:" + Port, "-t", "public"}
	if _, err := env.Run(ctx, "docker", args...); err != nil {
		why, _ := env.Run(ctx, "docker", "inspect", "-f", "{{.State.Error}}", Container)
		return fmt.Errorf("docker run: %v %s", err, why)
	}
	for i := 0; i < 60; i++ {
		code, _ := env.Run(ctx, "docker", "exec", Container, "curl", "-s", "-o", "/dev/null", "-w", "%{http_code}", "-H", "Host: "+APIHost, "http://127.0.0.1:"+Port+"/")
		if code != "" && code != "000" {
			say("la copia contesta (" + code + ")")
			return nil
		}
		time.Sleep(time.Second)
	}
	return fmt.Errorf("la copia no contestó en 60 s: docker logs %s", Container)
}

// Down baja el contenedor y desconecta la base de la red del sumidero. Con drop, borra también la copia y su usuario.
func Down(ctx context.Context, env lock.Env, drop bool) []string {
	var said []string
	if _, err := env.Run(ctx, "docker", "rm", "-f", Container); err == nil {
		said = append(said, "bajé "+Container)
	}
	if _, err := env.Run(ctx, "docker", "network", "disconnect", lock.Network, MySQL); err == nil {
		said = append(said, "desconecté "+MySQL+" de "+lock.Network)
	}
	if drop {
		if _, err := rootSQL(ctx, env, "DROP DATABASE IF EXISTS `"+Database+"`; DROP USER IF EXISTS '"+DBUser+"'@'%'"); err == nil {
			said = append(said, "borré la copia "+Database+" y el usuario "+DBUser)
		}
	}
	return said
}

// secretKey reconoce una variable que lleva un secreto o una credencial: en la arena va de mentira.
var secretKey = regexp.MustCompile(`(?i)(SECRET|TOKEN|PASSWORD|PASSWD|_PASS$|_KEY$|_KEY_|APIKEY|API_KEY|_SID$|SID_|CLIENT_ID|_USER$|USERNAME|SHORTCODE|AUTH|CREDENTIAL|DSN|WEBHOOK_URL)`)

// fakeServices son credenciales de mentira para servicios que el clon de trabajo no declara y sin las cuales el código
// ni intenta salir (el cliente de Twilio tira «Credentials are required» antes de conectarse, medido el 2026-12-20). Con
// ellas el intento llega al sumidero, que lo ataja y lo anota: es lo que una prueba necesita ver.
var fakeServices = map[string]string{
	"TWILIO_ACCOUNT_SID": "ACariete00000000000000000000000000", "TWILIO_AUTH_TOKEN": "ariete-fake", "TWILIO_FROM": "+10000000000",
}

// BuildEnv arma el .env de la arena: el del clon de trabajo, con la base, el modo y los servicios de la arena, y con
// toda credencial de mentira. Una credencial VACÍA queda vacía: hay código que decide por eso (el webhook de Crédito365
// no verifica la firma si su secreto está vacío) y llenarla cambiaría lo que se prueba. Lo de `set` gana al final.
func BuildEnv(base map[string]string, appEnv, dbPassword string, set map[string]string) map[string]string {
	out := map[string]string{}
	for k, v := range base {
		switch {
		case k == "APP_KEY":
			out[k] = v
		case k == "DATABASE_URL" || k == "DB_URL":
			// no: le ganaría a DB_HOST
		case secretKey.MatchString(k) && strings.TrimSpace(v) != "":
			out[k] = "ariete-fake"
		default:
			out[k] = v
		}
	}
	for k, v := range fakeServices {
		if strings.TrimSpace(out[k]) == "" {
			out[k] = v
		}
	}
	fixed := map[string]string{
		"APP_ENV": appEnv, "APP_DEBUG": "true", "APP_URL": "http://localhost", "APP_HOST": "localhost",
		"DB_CONNECTION": "mysql", "DB_HOST": DBIP, "DB_PORT": "3306", "DB_DATABASE": Database,
		"DB_USERNAME": DBUser, "DB_PASSWORD": dbPassword,
		"CACHE_DRIVER": "array", "CACHE_STORE": "array", "SESSION_DRIVER": "array", "QUEUE_CONNECTION": "sync",
		"MAIL_MAILER": "log", "BROADCAST_DRIVER": "log", "BROADCAST_CONNECTION": "log", "LOG_CHANNEL": "stderr",
	}
	for k, v := range fixed {
		out[k] = v
	}
	for k, v := range set {
		out[k] = v
	}
	return out
}

// RenderEnv escribe el .env ordenado, con cada valor entre comillas.
func RenderEnv(vars map[string]string) string {
	keys := make([]string, 0, len(vars))
	for k := range vars {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var b strings.Builder
	b.WriteString("# El .env de la arena de Ariete (ariete/arena): las credenciales son de mentira. Lo regenera bin/ariete arena up.\n")
	for _, k := range keys {
		v := strings.NewReplacer(`\`, `\\`, `"`, `\"`, "\n", `\n`).Replace(vars[k])
		fmt.Fprintf(&b, "%s=\"%s\"\n", k, v)
	}
	return b.String()
}

func sameLock(a, b string) (bool, string) {
	ha, err := fileHash(a)
	if err != nil {
		return false, "main no tiene composer.lock"
	}
	hb, err := fileHash(b)
	if err != nil {
		return false, "el clon de trabajo no tiene composer.lock"
	}
	if ha != hb {
		return false, "su composer.lock no es el de main (composer install en el clon de trabajo, o esperá a que se igualen)"
	}
	return true, ""
}

func fileHash(path string) (string, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:]), nil
}

func dbPassword(p Paths) (string, error) {
	path := filepath.Join(p.Dir, "db-password")
	if b, err := os.ReadFile(path); err == nil && len(strings.TrimSpace(string(b))) > 0 {
		return strings.TrimSpace(string(b)), nil
	}
	buf := make([]byte, 18)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	pw := hex.EncodeToString(buf)
	return pw, os.WriteFile(path, []byte(pw+"\n"), 0o600)
}

// ensureDB crea la copia (si falta o se pide) y el usuario que sólo la ve.
func ensureDB(ctx context.Context, env lock.Env, pw string, fresh bool, say func(string)) error {
	exists, err := rootSQL(ctx, env, "SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name='"+Database+"'")
	if err != nil {
		return fmt.Errorf("no pude hablar con %s: %w", MySQL, err)
	}
	if exists != "1" || fresh {
		say("copio la base local a " + Database + " (tarda unos minutos; la original no se toca)")
		start := time.Now()
		// Los triggers y las rutinas pierden su DEFINER (el usuario creditop, que no ve la copia: con él cualquier
		// escritura en user_requests fallaba, medido el 2026-12-20) y quedan a nombre de quien los crea.
		// Las vistas quedan afuera: alguna de la base local referencia tablas que no existen (VW_Users_Filtered, medido
		// el 2026-12-20) y frena la importación; las pruebas no las usan.
		views, _ := rootSQL(ctx, env, "SELECT table_name FROM information_schema.views WHERE table_schema='"+Source+"'")
		ignore := ""
		for _, v := range strings.Fields(views) {
			ignore += " --ignore-table=" + Source + "." + v
		}
		if ignore != "" {
			say("sin las vistas: " + strings.Join(strings.Fields(views), ", "))
		}
		script := fmt.Sprintf(`set -e; mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e 'DROP DATABASE IF EXISTS %[1]s; CREATE DATABASE %[1]s'; `+
			`mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction --routines --triggers --set-gtid-purged=OFF%[3]s %[2]s | sed -E 's/DEFINER=[^ *]+//g' | mysql -uroot -p"$MYSQL_ROOT_PASSWORD" %[1]s`, Database, Source, ignore)
		cctx, cancel := context.WithTimeout(ctx, 30*time.Minute)
		defer cancel()
		if out, err := exec.CommandContext(cctx, "docker", "exec", MySQL, "sh", "-c", script).CombinedOutput(); err != nil {
			return fmt.Errorf("la copia falló: %v %s", err, lastLine(string(out)))
		}
		say(fmt.Sprintf("copia lista en %s", time.Since(start).Round(time.Second)))
	}
	q := fmt.Sprintf("CREATE USER IF NOT EXISTS '%[1]s'@'%%' IDENTIFIED BY '%[2]s'; ALTER USER '%[1]s'@'%%' IDENTIFIED BY '%[2]s'; GRANT ALL ON `%[3]s`.* TO '%[1]s'@'%%'", DBUser, pw, Database)
	if _, err := rootSQL(ctx, env, q); err != nil {
		return fmt.Errorf("no pude preparar el usuario %s: %w", DBUser, err)
	}
	return nil
}

func ensureMySQLOnNet(ctx context.Context, env lock.Env) error {
	nets, _ := env.Run(ctx, "docker", "inspect", "-f", "{{range $k, $v := .NetworkSettings.Networks}}{{$k}}={{$v.IPAddress}} {{end}}", MySQL)
	for _, n := range strings.Fields(nets) {
		if n == lock.Network+"="+DBIP {
			return nil
		}
		if strings.HasPrefix(n, lock.Network+"=") {
			_, _ = env.Run(ctx, "docker", "network", "disconnect", lock.Network, MySQL)
		}
	}
	if out, err := env.Run(ctx, "docker", "network", "connect", "--ip", DBIP, lock.Network, MySQL); err != nil {
		return fmt.Errorf("no pude conectar %s a %s: %v %s", MySQL, lock.Network, err, out)
	}
	return nil
}

// rootSQL corre SQL como root de la MySQL local; la clave la pone el contenedor, nunca pasa por acá.
func rootSQL(ctx context.Context, env lock.Env, sql string) (string, error) {
	return env.Run(ctx, "docker", "exec", MySQL, "sh", "-c", `mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -N -B -e "$0" 2>/dev/null`, sql)
}

func readRef(p Paths) string {
	b, _ := os.ReadFile(filepath.Join(p.Dir, "ref"))
	return strings.TrimSpace(string(b))
}

func lastLine(s string) string {
	s = strings.TrimSpace(s)
	if i := strings.LastIndex(s, "\n"); i >= 0 {
		return s[i+1:]
	}
	return s
}

func orDash(s string) string {
	if s == "" {
		return "—"
	}
	return s
}
