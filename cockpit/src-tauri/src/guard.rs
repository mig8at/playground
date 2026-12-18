/* EL GUARDIÁN: mantiene la Mac rindiendo sin que nadie lo maneje (Miguel, 2026-12-17: «más que sea algo que yo
   controle, es algo que Claude debe manejar por debajo, capaz de mantener el rendimiento de la computadora»). Vive en
   el monitor (monitor.rs, que ya mide todo) y cada minuto aplica tres reglas:

   1. UN CONTENEDOR QUIETO se detiene (`docker stop`, nunca `rm`: sus datos quedan) si lleva 3 h sin contestar nada (lo
      que manda por la red; ver ACTIVITY_BYTES en monitor.rs) y está en `cockpit/guard.json`, que dice quién lo vuelve a
      levantar cuando hace falta. Los de un mismo `group` (el backend local) se detienen JUNTOS y sólo si todos están
      quietos. Lo que no está ahí no se toca: ministack guarda los secretos de las pruebas en memoria y los perdería.
   2. UN SERVIDOR SUELTO se apaga (TERM a su pid exacto, nunca por patrón): un proceso de un repo o de my-tools (o un
      node, go, python… de desarrollo) que escucha un puerto, no tiene terminal, no cuelga de Cockpit, de un servicio
      de fondo ni de una sesión de Claude Code (que cuida sus tareas de fondo) y lleva 3 h sin una sola conexión (`lsof`, cada minuto). Una pestaña abierta con el servidor de desarrollo mantiene su conexión, así que no cuenta como
      quieto. Quien lo necesite lo vuelve a correr; si es el de una app de Cockpit, Cockpit levanta la suya al abrirla.
   3. CON LA MAC CORTA DE MEMORIA (macOS en presión de memoria dos minutos seguidos): la carcasa suelta ya las apps que
      no mirás hace 10 min (en vez de una hora), se apagan los servidores que levantó Cockpit para apps que no mirás
      hace 2 h (al abrirlas vuelven) y las reglas 1 y 2 bajan a 30 min y 1 h.
   4. DOCKER ENTERO se cierra (`docker desktop stop`: su máquina virtual se queda con ~4,5 GB) si lleva 6 h sin que
      ningún contenedor conteste nada (2 h con la Mac corta de memoria). Antes anota en `monitor/guard-docker.json` qué
      estaba corriendo; cuando Docker vuelve (lo prende el harness al correr en local, o alguien al abrirlo), vuelve a
      prender lo de esa lista que no está en `guard.json` (lo que sí está lo prende su dueño cuando lo necesita). No lo
      cierra mientras corra un contenedor creado con `--rm`: se borraría y no habría qué prender.
   5. AL VOLVER A LA MAC después de 2 h o más sin tocarla, de lunes a viernes, prende lo que apagó para el harness:
      Docker (si lo cerró él), el backend local, su Loki y el pre-approvals-service. Así la primera prueba del día no
      espera ~40 s (Miguel, 2026-12-18). Lo hace el mismo código que usa el harness al correr
      (`harness/pkg/wake-containers.ts`), en otro hilo; lo que Miguel cerró a mano no se abre.

   Lo que hace queda en `monitor/guard.jsonl` (y en /api/guard, que muestra el Monitor y lee `bin/cockpit guard`).
   Nunca borra datos. Se apaga entero con el archivo `monitor/guard-off` (`bin/cockpit guard off`). */

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::process::Command;
use std::sync::{Arc, Mutex, OnceLock};

use serde::{Deserialize, Serialize};

const CONTAINER_IDLE_MS: u64 = 3 * 3_600_000;
const SERVER_IDLE_MS: u64 = 3 * 3_600_000;
const PRESSURE_CONTAINER_IDLE_MS: u64 = 30 * 60_000;
const PRESSURE_SERVER_IDLE_MS: u64 = 3_600_000;
const PRESSURE_APP_UNSEEN_MS: u64 = 2 * 3_600_000;
const PRESSURE_PANES_MIN: u64 = 10;
const DOCKER_IDLE_MS: u64 = 6 * 3_600_000;
const PRESSURE_DOCKER_IDLE_MS: u64 = 2 * 3_600_000;
const AWAY_SECS: u64 = 2 * 3_600;
const KEEP_LOG: usize = 100;

/// Lo que el guardián necesita de Cockpit (main.rs lo entrega cuando ya hay ventana).
pub struct Hooks {
    /// Apaga la copia de Cockpit de una app (sin que el vigilante la vuelva a levantar). `false`: no tenía.
    pub stop_app: Box<dyn Fn(&str) -> bool + Send + Sync>,
    /// Las apps con una copia levantada por Cockpit, sin el chat ni las internas.
    pub launched: Box<dyn Fn() -> Vec<String> + Send + Sync>,
    /// Que la carcasa suelte ya las apps que no se miran hace N minutos.
    pub release_panes: Box<dyn Fn(u64) + Send + Sync>,
}
static HOOKS: OnceLock<Hooks> = OnceLock::new();
pub fn set_hooks(h: Hooks) {
    let _ = HOOKS.set(h);
}

// Qué app está al frente y cuándo se miró cada una (lo llama set_current).
static VIEWS: OnceLock<Mutex<(String, HashMap<String, u64>)>> = OnceLock::new();
fn views() -> &'static Mutex<(String, HashMap<String, u64>)> {
    VIEWS.get_or_init(|| Mutex::new((String::new(), HashMap::new())))
}
pub fn viewed(id: &str) {
    let now = crate::usage::now_ms();
    let mut v = views().lock().unwrap();
    let prev = std::mem::replace(&mut v.0, id.to_string());
    if !prev.is_empty() {
        v.1.insert(prev, now);
    }
    v.1.insert(id.to_string(), now);
}
fn last_viewed(id: &str, now: u64) -> u64 {
    let v = views().lock().unwrap();
    if v.0 == id {
        return now;
    }
    v.1.get(id).copied().unwrap_or(0)
}

/// Un proceso de un repo o de my-tools que no cuelga de nadie (lo arma el monitor en cada muestra).
#[derive(Clone)]
pub struct Loose {
    pub pid: u32,
    pub group: String,
    pub label: String,
    pub age_ms: u64,
    pub mem_mb: f64,
}

/// Un contenedor con lo que lleva quieto (del monitor).
#[derive(Clone)]
pub struct Quiet {
    pub name: String,
    pub idle_ms: u64,
    pub mem_mb: f64,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Action {
    pub at: u64,
    /// container-stop · server-stop · app-stop · panes-release
    pub kind: String,
    pub target: String,
    #[serde(default)]
    pub group: String,
    pub why: String,
    #[serde(default)]
    pub mem_mb: f64,
    pub ok: bool,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub error: String,
}

#[derive(Deserialize)]
struct Registry {
    #[serde(default)]
    containers: Vec<Owned>,
}
#[derive(Deserialize, Clone)]
struct Owned {
    name: String,
    owner: String,
    /// los del mismo grupo se detienen juntos, y sólo si todos están quietos
    #[serde(default)]
    group: Option<String>,
    /// otro plazo que CONTAINER_IDLE_MS
    #[serde(default)]
    idle_hours: Option<f64>,
    /// lo que manda no es uso (Soketi anuncia su presencia a la red sin parar): se detiene con su grupo, nunca solo, y
    /// no frena el cierre de Docker
    #[serde(default)]
    chatty: bool,
    /// quién lo prende al usarlo («harness»): la regla 5 prende esos al volver Miguel
    #[serde(default)]
    wake: Option<String>,
}

/// Lo que estaba corriendo cuando el guardián cerró Docker: se vuelve a prender cuando Docker vuelve.
#[derive(Serialize, Deserialize, Default)]
struct DockerQuit {
    at: u64,
    restore: Vec<String>,
}

#[derive(Default)]
pub struct Guard {
    // pid → (cuándo empezó el proceso, la última vez que tuvo una conexión o que empezamos a mirarlo)
    servers: HashMap<u32, (u64, u64)>,
    pressure_ticks: u32,
    pressure_acted: u64,
    // la última vez que algún contenedor contestó algo (o que Cockpit arrancó): la regla 4 cuenta desde acá
    docker_busy_at: u64,
    // Miguel lleva AWAY_SECS sin tocar la Mac: al volver, la regla 5
    away: bool,
    log: Vec<Action>,
}

fn dir() -> PathBuf {
    if let Ok(d) = std::env::var("COCKPIT_GUARD_DIR") {
        return PathBuf::from(d); // la prueba en vivo, para no ensuciar el registro de verdad
    }
    crate::usage::dir().and_then(|d| d.parent().map(|p| p.join("monitor"))).unwrap_or_default()
}
pub fn enabled() -> bool {
    !dir().join("guard-off").exists()
}

fn registry() -> HashMap<String, Owned> {
    let path = std::env::var("COCKPIT_GUARD_REGISTRY").map(PathBuf::from).unwrap_or_else(|_| std::fs::canonicalize(crate::ROOT).map(|r| r.join("cockpit/guard.json")).unwrap_or_default());
    std::fs::read(path)
        .ok()
        .and_then(|b| serde_json::from_slice::<Registry>(&b).ok())
        .map(|r| r.containers.into_iter().map(|c| (c.name.clone(), c)).collect())
        .unwrap_or_default()
}

/// Los pids que escuchan un puerto TCP y los que tienen alguna conexión establecida. Una llamada a `lsof`.
fn sockets(path: &str) -> (HashSet<u32>, HashSet<u32>) {
    let out = Command::new("lsof").args(["-nP", "-iTCP", "-FpT"]).env("PATH", path).output().map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default();
    let (mut listen, mut used) = (HashSet::new(), HashSet::new());
    let mut pid = 0u32;
    for line in out.lines() {
        if let Some(p) = line.strip_prefix('p') {
            pid = p.parse().unwrap_or(0);
        } else if let Some(state) = line.strip_prefix("TST=") {
            match state {
                "LISTEN" => {
                    listen.insert(pid);
                }
                "ESTABLISHED" => {
                    used.insert(pid);
                }
                _ => {}
            }
        }
    }
    (listen, used)
}

/// 1 normal · 2 aviso · 4 crítica (lo que dice macOS).
fn pressure_level(path: &str) -> u32 {
    Command::new("sysctl").args(["-n", "kern.memorystatus_vm_pressure_level"]).env("PATH", path).output().ok().and_then(|o| String::from_utf8_lossy(&o.stdout).trim().parse().ok()).unwrap_or(1)
}

fn docker_up(path: &str) -> bool {
    Command::new("docker").args(["version", "--format", "{{.Server.Version}}"]).env("PATH", path).output().is_ok_and(|o| o.status.success())
}

/// Corre un comando y devuelve (salió bien, el error en pocas palabras).
fn run_cmd(path: &str, prog: &str, args: &[&str]) -> (bool, String) {
    match Command::new(prog).args(args).env("PATH", path).output() {
        Ok(o) if o.status.success() => (true, String::new()),
        Ok(o) => (false, String::from_utf8_lossy(&o.stderr).trim().chars().take(200).collect()),
        Err(e) => (false, e.to_string()),
    }
}

fn ago(ms: u64) -> String {
    let m = ms / 60_000;
    if m < 120 {
        format!("{m} min")
    } else {
        format!("{} h", m / 60)
    }
}

impl Guard {
    pub fn load() -> Self {
        let log = std::fs::read_to_string(dir().join("guard.jsonl")).unwrap_or_default();
        let mut list: Vec<Action> = log.lines().filter_map(|l| serde_json::from_str(l).ok()).collect();
        let skip = list.len().saturating_sub(KEEP_LOG);
        list.drain(..skip);
        Guard { log: list, docker_busy_at: crate::usage::now_ms(), ..Default::default() }
    }

    pub fn recent(&self) -> Vec<Action> {
        self.log.iter().rev().cloned().collect()
    }

    fn record(&mut self, a: Action) {
        if let Ok(line) = serde_json::to_string(&a) {
            let _ = std::fs::create_dir_all(dir());
            if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(dir().join("guard.jsonl")) {
                let _ = std::io::Write::write_all(&mut f, format!("{line}\n").as_bytes());
            }
        }
        self.log.push(a);
        if self.log.len() > KEEP_LOG {
            self.log.remove(0);
        }
    }

    /// Una vuelta: la llama el monitor cada minuto.
    pub fn tick(&mut self, path: &str, loose: &[Loose], quiet: &[Quiet]) {
        if !enabled() {
            return;
        }
        let now = crate::usage::now_ms();
        let level = pressure_level(path);
        self.pressure_ticks = if level >= 2 { self.pressure_ticks + 1 } else { 0 };
        let pressure = self.pressure_ticks >= 2;
        let pressure_note = if pressure { " (la Mac estaba corta de memoria)" } else { "" };

        // 1 · los contenedores quietos que tienen dueño (los de un grupo, juntos y sólo si todos están quietos)
        let owned = registry();
        let limit_of = |name: &str| -> u64 {
            if pressure {
                return PRESSURE_CONTAINER_IDLE_MS;
            }
            owned.get(name).and_then(|o| o.idle_hours).map(|h| (h * 3_600_000.0) as u64).unwrap_or(CONTAINER_IDLE_MS)
        };
        let chatty = |name: &str| owned.get(name).is_some_and(|o| o.chatty);
        let running: HashMap<&str, &Quiet> = quiet.iter().map(|q| (q.name.as_str(), q)).collect();
        let mut groups_done: HashSet<String> = HashSet::new();
        for c in quiet.iter().filter(|c| c.idle_ms >= limit_of(&c.name) && !chatty(&c.name)) {
            let Some(o) = owned.get(&c.name) else { continue };
            let members: Vec<&Quiet> = match &o.group {
                Some(g) => {
                    if !groups_done.insert(g.clone()) {
                        continue;
                    }
                    let m: Vec<&Quiet> = owned.values().filter(|x| x.group.as_ref() == Some(g)).filter_map(|x| running.get(x.name.as_str()).copied()).collect();
                    if m.iter().any(|x| x.idle_ms < limit_of(&x.name) && !chatty(&x.name)) {
                        continue; // otro del grupo se usa: el grupo sigue
                    }
                    m
                }
                None => vec![c],
            };
            let names: Vec<&str> = members.iter().map(|x| x.name.as_str()).collect();
            let idle = members.iter().filter(|x| !chatty(&x.name)).map(|x| x.idle_ms).min().unwrap_or(c.idle_ms);
            let mem: f64 = members.iter().map(|x| x.mem_mb).sum();
            let mut args = vec!["stop"];
            args.extend(&names);
            let (ok, error) = run_cmd(path, "docker", &args);
            let (target, together) = match &o.group {
                Some(g) => (g.clone(), format!(" (los {} juntos: {})", names.len(), names.join(", "))),
                None => (c.name.clone(), String::new()),
            };
            self.record(Action { at: now, kind: "container-stop".into(), target, group: o.owner.clone(), why: format!("{} sin contestar nada{together}{pressure_note}; lo vuelve a levantar {}", ago(idle), o.owner), mem_mb: mem, ok, error });
        }

        // 2 · los servidores sueltos sin conexiones
        let (listen, used) = sockets(path);
        let server_limit = if pressure { PRESSURE_SERVER_IDLE_MS } else { SERVER_IDLE_MS };
        let seen: HashSet<u32> = loose.iter().map(|l| l.pid).collect();
        self.servers.retain(|pid, _| seen.contains(pid));
        for l in loose.iter().filter(|l| listen.contains(&l.pid)) {
            let started = now.saturating_sub(l.age_ms);
            let e = self.servers.entry(l.pid).or_insert((started, now));
            if e.0.abs_diff(started) > 10_000 {
                *e = (started, now); // otro proceso con el mismo pid
            }
            if used.contains(&l.pid) {
                e.1 = now;
            }
            let quiet_ms = now - e.1;
            if quiet_ms < server_limit || l.age_ms < server_limit {
                continue;
            }
            let ok = Command::new("/bin/kill").args(["-TERM", &l.pid.to_string()]).status().is_ok_and(|s| s.success());
            self.servers.remove(&l.pid);
            self.record(Action { at: now, kind: "server-stop".into(), target: l.label.clone(), group: l.group.clone(), why: format!("escuchaba un puerto sin ninguna conexión hace {}, y nadie lo cuida{pressure_note}", ago(quiet_ms)), mem_mb: l.mem_mb, ok, error: String::new() });
        }

        // 4 · Docker entero: cerrarlo tras horas sin que nada conteste, y al volver prender lo que tenía
        self.docker(path, quiet, &owned, now, pressure, pressure_note);

        // 5 · Miguel volvió después de horas: prender lo del harness antes de que lo pida
        if let Some(idle) = crate::usage::idle_seconds() {
            if idle >= AWAY_SECS {
                self.away = true;
            } else if idle < 120 && self.away {
                self.away = false;
                if weekday(path) {
                    self.wake_on_return(path, &owned, quiet, now);
                }
            }
        }

        // 3 · corta de memoria: soltar páginas y apagar servidores de apps que no se miran
        if pressure && now.saturating_sub(self.pressure_acted) >= 10 * 60_000 {
            self.pressure_acted = now;
            if let Some(h) = HOOKS.get() {
                (h.release_panes)(PRESSURE_PANES_MIN);
                self.record(Action { at: now, kind: "panes-release".into(), target: "las apps que no mirás".into(), group: "Cockpit".into(), why: format!("la Mac estaba corta de memoria: suelto las páginas que no mirás hace {PRESSURE_PANES_MIN} min"), mem_mb: 0.0, ok: true, error: String::new() });
                for id in (h.launched)() {
                    let unseen = now.saturating_sub(last_viewed(&id, now));
                    if unseen < PRESSURE_APP_UNSEEN_MS {
                        continue;
                    }
                    let ok = (h.stop_app)(&id);
                    self.record(Action { at: now, kind: "app-stop".into(), target: id.clone(), group: "Cockpit".into(), why: format!("la Mac estaba corta de memoria y no la mirás hace {}; vuelve al abrirla", ago(unseen)), mem_mb: 0.0, ok, error: String::new() });
                }
            }
        }
    }
}

impl Guard {
    fn docker(&mut self, path: &str, quiet: &[Quiet], owned: &HashMap<String, Owned>, now: u64, pressure: bool, pressure_note: &str) {
        if self.docker_busy_at == 0 {
            self.docker_busy_at = now; // sin dato todavía: el plazo empieza ahora, nunca antes
        }
        if quiet.is_empty() && !docker_up(path) {
            return; // cerrado: lo prende quien lo necesite
        }
        let file = dir().join("guard-docker.json");
        // volvió después de que el guardián lo cerró: prender lo que tenía y no tiene quién lo levante
        if let Some(q) = std::fs::read(&file).ok().and_then(|b| serde_json::from_slice::<DockerQuit>(&b).ok()) {
            let _ = std::fs::remove_file(&file);
            self.docker_busy_at = now;
            let mut started = Vec::new();
            let mut failed = Vec::new();
            for name in q.restore.iter().filter(|n| !running_has(quiet, n)) {
                if run_cmd(path, "docker", &["start", name]).0 { started.push(name.clone()) } else { failed.push(name.clone()) }
            }
            if !started.is_empty() || !failed.is_empty() {
                let error = if failed.is_empty() { String::new() } else { format!("no arrancaron: {}", failed.join(", ")) };
                self.record(Action { at: now, kind: "docker-restore".into(), target: started.join(", "), group: "Docker".into(), why: format!("Docker volvió ({} después de cerrarlo): prendo lo que estaba corriendo y no tiene quién lo levante", ago(now.saturating_sub(q.at))), mem_mb: 0.0, ok: failed.is_empty(), error });
            }
            return;
        }
        if let Some(min) = quiet.iter().filter(|q| !owned.get(&q.name).is_some_and(|o| o.chatty)).map(|q| q.idle_ms).min() {
            self.docker_busy_at = self.docker_busy_at.max(now.saturating_sub(min));
        }
        let limit = if pressure { PRESSURE_DOCKER_IDLE_MS } else { DOCKER_IDLE_MS };
        let idle = now.saturating_sub(self.docker_busy_at);
        if idle < limit {
            return;
        }
        // uno creado con `--rm` se BORRA al cerrar Docker y no vuelve: medido el 2026-12-17 (legacy-core654, un backend
        // de otra sesión). Mientras haya uno corriendo, Docker queda abierto; el Monitor lo muestra como sin uso.
        let names: Vec<&str> = quiet.iter().map(|q| q.name.as_str()).collect();
        let mut args = vec!["inspect", "-f", "{{.Name}} {{.HostConfig.AutoRemove}}"];
        args.extend(&names);
        let out = Command::new("docker").args(&args).env("PATH", path).output().map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default();
        if out.lines().any(|l| l.ends_with(" true")) {
            return;
        }
        self.docker_busy_at = now; // un intento por plazo, salga bien o mal
        let restore: Vec<String> = quiet.iter().filter(|q| !owned.contains_key(&q.name)).map(|q| q.name.clone()).collect();
        let mem: f64 = quiet.iter().map(|q| q.mem_mb).sum();
        let _ = std::fs::create_dir_all(dir());
        let _ = std::fs::write(&file, serde_json::to_vec(&DockerQuit { at: now, restore }).unwrap_or_default());
        let (ok, error) = run_cmd(path, "docker", &["desktop", "stop", "--timeout", "120"]);
        if !ok {
            let _ = std::fs::remove_file(&file);
        }
        self.record(Action { at: now, kind: "docker-stop".into(), target: "Docker".into(), group: "Docker".into(), why: format!("ningún contenedor contestó nada en {}{pressure_note}; lo vuelve a prender el harness al correr en local (o abrir Docker), y al volver prende lo que tenía", ago(idle)), mem_mb: mem, ok, error });
    }
}

/// De lunes a viernes (la hora de la Mac).
fn weekday(path: &str) -> bool {
    Command::new("date").arg("+%u").env("PATH", path).output().ok().and_then(|o| String::from_utf8_lossy(&o.stdout).trim().parse::<u8>().ok()).is_some_and(|d| d <= 5)
}

impl Guard {
    /// Lo que el guardián apagó y el harness necesita, ¿está apagado? Si sí, lo prende el mismo código del harness.
    fn wake_on_return(&mut self, path: &str, owned: &HashMap<String, Owned>, quiet: &[Quiet], now: u64) {
        let docker_closed_by_me = dir().join("guard-docker.json").exists() && quiet.is_empty() && !docker_up(path);
        let docker_closed = quiet.is_empty() && !docker_up(path);
        if docker_closed && !docker_closed_by_me {
            return; // lo cerró alguien más: no se abre por su cuenta
        }
        let asleep: Vec<&str> = owned.values().filter(|o| o.wake.as_deref() == Some("harness") && !running_has(quiet, &o.name)).map(|o| o.name.as_str()).collect();
        let preapprovals = Command::new("lsof").args(["-nP", "-tiTCP:8086", "-sTCP:LISTEN"]).env("PATH", path).output().map(|o| o.stdout.is_empty()).unwrap_or(false);
        if !docker_closed && asleep.is_empty() && !preapprovals {
            return; // todo arriba
        }
        let Ok(root) = std::fs::canonicalize(crate::ROOT) else { return };
        let script = root.join("harness/pkg/wake-containers.ts");
        let code = format!("const m = await import({:?}); console.log((await m.wakeContainers('local')) ?? 'nada que prender');", script.to_string_lossy());
        let t0 = std::time::Instant::now();
        let out = Command::new("node").args(["--input-type=module", "-e", &code]).current_dir(root.join("harness")).env("PATH", path).env("MY_TOOLS_USAGE", "off").output();
        let (ok, said, error) = match out {
            Ok(o) => {
                let said = String::from_utf8_lossy(&o.stdout).trim().to_string();
                let failed = !o.status.success() || said.contains('⚠');
                (!failed, said, if o.status.success() { String::new() } else { String::from_utf8_lossy(&o.stderr).trim().chars().take(200).collect() })
            }
            Err(e) => (false, String::new(), e.to_string()),
        };
        let what: Vec<&str> = said.lines().map(|l| l.split(" (").next().unwrap_or(l).trim()).filter(|l| !l.is_empty()).collect();
        self.record(Action { at: now, kind: "wake-return".into(), target: if what.is_empty() { "lo del harness".into() } else { what.join(" · ") }, group: "harness".into(), why: format!("volviste a la Mac después de horas: prendo lo que apagué para que la primera prueba no espere ({:.0} s)", t0.elapsed().as_secs_f64()), mem_mb: 0.0, ok, error });
    }
}

fn running_has(quiet: &[Quiet], name: &str) -> bool {
    quiet.iter().any(|q| q.name == name)
}

/// El guardián compartido con el servidor del monitor (para /api/guard).
pub type Shared = Arc<Mutex<Guard>>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_lsof() {
        // la salida de `lsof -FpT`: p<pid> y una línea TST= por conexión
        let out = "p10\nf3\nTST=LISTEN\np20\nf4\nTST=ESTABLISHED\nf5\nTST=LISTEN\np30\nf6\nTST=CLOSE_WAIT\n";
        let (mut listen, mut used) = (HashSet::new(), HashSet::new());
        let mut pid = 0u32;
        for line in out.lines() {
            if let Some(p) = line.strip_prefix('p') {
                pid = p.parse().unwrap_or(0);
            } else if let Some(s) = line.strip_prefix("TST=") {
                if s == "LISTEN" { listen.insert(pid); }
                if s == "ESTABLISHED" { used.insert(pid); }
            }
        }
        assert_eq!(listen, HashSet::from([10, 20]));
        assert_eq!(used, HashSet::from([20]));
    }

    // A mano: `cargo test live_tick -- --ignored --nocapture`. Crea un contenedor (cockpit-guard-test, de redis:7-alpine)
    // y un servidor (python en :5299), los da por quietos hace 4 h y comprueba que el guardián detiene el contenedor
    // (sin borrarlo) y apaga el servidor por su pid. Escribe su registro en un directorio temporal y borra el contenedor.
    #[test]
    #[ignore]
    fn live_tick() {
        let tmp = std::env::temp_dir().join(format!("guard-test-{}", std::process::id()));
        std::fs::create_dir_all(&tmp).unwrap();
        std::env::set_var("COCKPIT_GUARD_DIR", &tmp);
        let reg = tmp.join("guard.json");
        std::fs::write(&reg, r#"{"containers":[{"name":"cockpit-guard-test","owner":"esta prueba"}]}"#).unwrap();
        std::env::set_var("COCKPIT_GUARD_REGISTRY", &reg);
        let path = std::env::var("PATH").unwrap_or_default();
        let _ = Command::new("docker").args(["rm", "-f", "cockpit-guard-test"]).output();
        assert!(Command::new("docker").args(["run", "-d", "--name", "cockpit-guard-test", "redis:7-alpine"]).status().unwrap().success());
        let mut server = Command::new("python3").args(["-m", "http.server", "5299", "--bind", "127.0.0.1"]).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).spawn().unwrap();
        std::thread::sleep(std::time::Duration::from_secs(2));

        let four_h = 4 * 3_600_000;
        let loose = [Loose { pid: server.id(), group: "prueba".into(), label: "python3".into(), age_ms: four_h, mem_mb: 10.0 }];
        let quiet = [Quiet { name: "cockpit-guard-test".into(), idle_ms: four_h, mem_mb: 5.0 }];
        let mut g = Guard::default();
        g.tick(&path, &loose, &[]); // la primera vuelta lo empieza a mirar
        let now = crate::usage::now_ms();
        g.servers.get_mut(&server.id()).unwrap().1 = now - four_h; // como si llevara 4 h sin conexiones
        g.tick(&path, &loose, &quiet);

        let state = Command::new("docker").args(["inspect", "-f", "{{.State.Status}}", "cockpit-guard-test"]).output().unwrap();
        let state = String::from_utf8_lossy(&state.stdout).trim().to_string();
        let exited = server.wait().unwrap();
        let _ = Command::new("docker").args(["rm", "-f", "cockpit-guard-test"]).output();
        for a in g.recent() {
            println!("{} · {} · {} · ok={}", a.kind, a.target, a.why, a.ok);
        }
        assert_eq!(state, "exited", "el contenedor quedó detenido, no borrado");
        assert!(!exited.success(), "el servidor salió por la señal");
        assert_eq!(g.recent().len(), 2);
        assert!(std::fs::read_to_string(tmp.join("guard.jsonl")).unwrap().lines().count() == 2);
        let _ = std::fs::remove_dir_all(&tmp);
    }

    /// Los grupos y la vuelta de Docker, de verdad (crea y borra tres contenedores propios; NO cierra Docker):
    /// `cargo test live_group -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn live_group() {
        let tmp = std::env::temp_dir().join(format!("guard-group-{}", std::process::id()));
        std::fs::create_dir_all(&tmp).unwrap();
        std::env::set_var("COCKPIT_GUARD_DIR", &tmp);
        let reg = tmp.join("guard.json");
        std::fs::write(&reg, r#"{"containers":[
            {"name":"cockpit-guard-a","owner":"esta prueba","group":"g","chatty":true},
            {"name":"cockpit-guard-b","owner":"esta prueba","group":"g"},
            {"name":"cockpit-guard-c","owner":"esta prueba","group":"h"},
            {"name":"cockpit-guard-d","owner":"esta prueba","group":"h"}]}"#).unwrap();
        std::env::set_var("COCKPIT_GUARD_REGISTRY", &reg);
        let path = std::env::var("PATH").unwrap_or_default();
        let names = ["cockpit-guard-a", "cockpit-guard-b", "cockpit-guard-c", "cockpit-guard-d"];
        for n in names {
            let _ = Command::new("docker").args(["rm", "-f", n]).output();
            assert!(Command::new("docker").args(["run", "-d", "--name", n, "redis:7-alpine"]).status().unwrap().success());
        }
        let status = |n: &str| String::from_utf8_lossy(&Command::new("docker").args(["inspect", "-f", "{{.State.Status}}", n]).output().unwrap().stdout).trim().to_string();
        let h = 3_600_000;
        // g: el ruidoso «se usa» pero no cuenta, el otro lleva 4 h → se detienen los dos
        // h: uno 4 h y el otro 1 h → el grupo sigue
        let quiet = [
            Quiet { name: "cockpit-guard-a".into(), idle_ms: 0, mem_mb: 1.0 },
            Quiet { name: "cockpit-guard-b".into(), idle_ms: 4 * h, mem_mb: 1.0 },
            Quiet { name: "cockpit-guard-c".into(), idle_ms: 4 * h, mem_mb: 1.0 },
            Quiet { name: "cockpit-guard-d".into(), idle_ms: h, mem_mb: 1.0 },
        ];
        let mut g = Guard { docker_busy_at: crate::usage::now_ms(), ..Default::default() };
        g.tick(&path, &[], &quiet);
        let after: Vec<String> = names.iter().map(|n| status(n)).collect();
        // Docker volvió con una lista de lo que tenía: prende lo detenido de la lista
        std::fs::write(tmp.join("guard-docker.json"), r#"{"at":1,"restore":["cockpit-guard-b"]}"#).unwrap();
        g.tick(&path, &[], &quiet[2..]);
        let restored = status("cockpit-guard-b");
        for n in names {
            let _ = Command::new("docker").args(["rm", "-f", n]).output();
        }
        for a in g.recent() {
            println!("{} · {} · {} · ok={}", a.kind, a.target, a.why, a.ok);
        }
        assert_eq!(after, ["exited", "exited", "running", "running"]);
        assert_eq!(restored, "running");
        assert!(!tmp.join("guard-docker.json").exists());
        let _ = std::fs::remove_dir_all(&tmp);
    }

    /// El despertar al volver, de verdad, con el registro real: detené antes lo del harness (como el guardián) y
    /// `cargo test live_wake -- --ignored --nocapture` lo prende con el código del harness. No cierra Docker.
    #[test]
    #[ignore]
    fn live_wake() {
        let tmp = std::env::temp_dir().join(format!("guard-wake-{}", std::process::id()));
        std::fs::create_dir_all(&tmp).unwrap();
        std::env::set_var("COCKPIT_GUARD_DIR", &tmp); // el registro de acciones va aparte; guard.json es el de verdad
        let path = std::env::var("PATH").unwrap_or_default();
        let ps = Command::new("docker").args(["ps", "--format", "{{.Names}}"]).output().unwrap();
        let quiet: Vec<Quiet> = String::from_utf8_lossy(&ps.stdout).lines().map(|n| Quiet { name: n.into(), idle_ms: 0, mem_mb: 0.0 }).collect();
        let mut g = Guard { docker_busy_at: crate::usage::now_ms(), ..Default::default() };
        g.wake_on_return(&path, &registry(), &quiet, crate::usage::now_ms());
        for a in g.recent() {
            println!("{} · {} · {} · ok={} {}", a.kind, a.target, a.why, a.ok, a.error);
        }
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn last_viewed_counts_the_current() {
        viewed("tablero");
        viewed("harness");
        let now = crate::usage::now_ms() + 5_000;
        assert_eq!(last_viewed("harness", now), now);
        assert!(last_viewed("tablero", now) > 0 && last_viewed("tablero", now) < now);
        assert_eq!(last_viewed("news", now), 0);
    }
}
