/* EL MONITOR (Miguel, 2026-12-17: «una app netamente de Cockpit que muestre el rendimiento de CPU, cuáles son las
   herramientas que más gastan», y que la Mac «siempre esté rindiendo lo mejor y no sobresaturada»).

   Sin servidor aparte: Cockpit mide desde Rust y sirve él mismo la página (cockpit/monitor, Vue, compilada a dist/) y sus
   datos en 127.0.0.1:5290. Para la barra es una app más (`internal` en apps.json).

   Qué mide, de TODA la Mac (no sólo de Cockpit):
   - Cada proceso, con `ps`: memoria (RSS) y CPU, ésta como la diferencia del tiempo de CPU acumulado entre dos muestras
     (exacta; el `%cpu` de ps es un promedio que decae). 100 % es un núcleo entero; la Mac tiene `cores` × 100.
   - Lo agrupa POR HERRAMIENTA, no por proceso suelto: una app que levantó Cockpit (y lo que cuelga de ella), una carpeta
     de my-tools, un repo de ~/Desktop/CREDITOP/github, una app de macOS (.app), la máquina virtual de Docker, Claude Code.
     Lo que no se reconoce hereda el grupo de su padre (un `go run` adentro de un `make`) y si no, macOS o su nombre.
   - Docker por dentro, cada 30 s: cada contenedor con su CPU y memoria, por proyecto de compose.
   - La Mac entera: memoria en uso (activa + fija + comprimida), swap y carga.
   No guarda ni muestra los argumentos de un proceso (pueden traer una clave): sólo su programa y su grupo.

   QUÉ LLEVA RATO SIN USO (Miguel, 2026-12-17: cada herramienta levanta lo suyo y nadie lo apaga; el vite de
   legacy-application quemó CPU diez días): un contenedor sin tráfico de red hace 2 h o más (los bytes exactos de su red,
   del socket de Docker, cada 30 s; lo que se mide se guarda en `monitor/activity.json` para que cerrar Cockpit no lo
   olvide), y un proceso de un repo o de my-tools que corre hace más de un día SIN QUE NADIE LO CUIDE: lo que cuelga de
   Cockpit o de un servicio de fondo de launchd (`com.creditop…`) no cuenta, porque tiene quién lo apague; un mock que
   quedó huérfano, sí. Sólo lo señala: no apaga nada.

   Cuánto guarda: las últimas 24 h, minuto a minuto (Miguel, 2026-12-17: «ayer en la tarde la Mac iba lenta, ¿qué la
   cargaba?»). En memoria y, cada minuto, una línea en `monitor/minutes.jsonl`, que se lee al abrir Cockpit y se
   compacta cada hora (lo de más de 24 h se va): cerrar Cockpit deja un hueco, no borra el día. Y cada 5 min un resumen
   al historial de uso (usage.rs, `t: res`), que lee `bin/cockpit top --history`. Mide cada 5 s si alguien está mirando (pidió /api/now hace menos de
   30 s) y cada 15 s si no. */

use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use std::io::{Read, Write};

use serde::{Deserialize, Serialize};

pub const ADDR: &str = "127.0.0.1:5290";
const FAST: Duration = Duration::from_secs(5);
const SLOW: Duration = Duration::from_secs(15);
const WATCHED: Duration = Duration::from_secs(30);
const MINUTES: usize = 24 * 60;
const DAY_MS: u64 = 24 * 3_600_000;
/// Una herramienta «caliente»: tantos minutos de la última media hora por encima de HOT_CPU.
const HOT_CPU: f64 = 50.0;
/// Un contenedor «sin uso»: tanto tiempo sin tráfico de red.
const IDLE_AFTER_MS: u64 = 2 * 3_600_000;
/// Un proceso de un repo o de my-tools que corre hace tanto ya merece la pregunta «¿lo seguís usando?».
const LONG_RUN_MS: u64 = 24 * 3_600_000;
/// Menos que esto ENVIADO en 30 s no cuenta como uso. Se mide lo que el contenedor manda, no lo que recibe: a cada
/// contenedor de una red de compose le llega un ruido parejo (~33 KB por minuto en los del backend, medido el
/// 2026-12-17) aunque nadie lo use, y con eso el backend nunca salía quieto; lo que contesta no se movió en ese minuto.
const ACTIVITY_BYTES: u64 = 2 * 1024;

#[derive(Clone, Serialize, Default)]
pub struct Item {
    label: String,
    cpu: f64,
    mem_mb: f64,
    count: u32,
}

#[derive(Clone, Serialize, Default)]
pub struct Container {
    name: String,
    project: String,
    cpu: f64,
    mem_mb: f64,
    // desde cuándo no tiene tráfico de red, y desde cuándo se lo mira (si son iguales, «por lo menos»)
    idle_ms: u64,
    watched_ms: u64,
}

/// Lo que lleva rato sin uso: un contenedor sin tráfico, o un proceso que corre hace días.
#[derive(Clone, Serialize)]
pub struct Idle {
    name: String,
    kind: &'static str, // container · process
    // el proyecto de compose, o el grupo
    group: String,
    // con procesos: cuáles (sus programas)
    detail: String,
    // container: sin tráfico hace; process: corre hace
    for_ms: u64,
    // con un contenedor: si es «por lo menos» (no hubo tráfico desde que se lo mira)
    at_least: bool,
    cpu: f64,
    mem_mb: f64,
}

/// Lo que se recuerda de cada contenedor entre muestras (y entre arranques de Cockpit).
#[derive(Clone, Serialize, Deserialize, Default)]
struct Seen {
    id: String,
    bytes: u64,
    last_active: u64,
    since: u64,
}

#[derive(Clone, Serialize, Default)]
pub struct Group {
    name: String,
    // app (una de Cockpit) · tool (my-tools) · repo · mac (una app de macOS) · docker · system · other
    kind: &'static str,
    cpu: f64,
    mem_mb: f64,
    procs: u32,
    items: Vec<Item>,
    // minutos de la última media hora con más de HOT_CPU de promedio
    hot_minutes: u32,
    // cuánto hace que corre su proceso más viejo
    age_ms: u64,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    containers: Vec<Container>,
}

#[derive(Clone, Serialize, Default)]
pub struct Snapshot {
    at: u64,
    cores: u32,
    cpu: f64,
    mem_total_gb: f64,
    mem_used_gb: f64,
    swap_total_mb: f64,
    swap_used_mb: f64,
    load: [f64; 3],
    interval_s: u64,
    groups: Vec<Group>,
    docker_at: u64,
    idle: Vec<Idle>,
}

#[derive(Clone, Serialize, Deserialize)]
struct Minute {
    at: u64,
    cpu: f64,
    mem_used_gb: f64,
    // grupo → [cpu, memoria en MB], promedios del minuto
    groups: HashMap<String, [f64; 2]>,
}

#[derive(Default)]
struct Acc {
    samples: u32,
    cpu: f64,
    mem: f64,
    groups: HashMap<String, [f64; 2]>,
}

#[derive(Default)]
struct State {
    prev: HashMap<u32, u64>, // pid → centésimas de CPU acumuladas
    prev_at: Option<Instant>,
    now: Snapshot,
    minutes: VecDeque<Minute>,
    minute: Acc,
    minute_started: u64,
    docker: Vec<Container>,
    docker_at: u64,
    seen: Option<HashMap<String, Seen>>,
    watched_at: Option<Instant>,
    last_record: u64,
    last_compact: u64,
    // los sueltos de la última muestra (para la prueba en vivo del guardián)
    #[allow(dead_code)]
    loose: Vec<crate::guard::Loose>,
}

#[derive(Clone)]
pub struct Monitor {
    state: Arc<Mutex<State>>,
    // id de la app → nombre, y carpeta de my-tools → nombre (de apps.json)
    apps: Arc<Vec<(String, String, String)>>,
    // pid → app, de lo que levantó Cockpit (lo pide en cada muestra)
    cockpit_children: Arc<dyn Fn() -> HashMap<u32, String> + Send + Sync>,
    path: String,
    // el guardián (guard.rs): actúa una vez por minuto con lo que se midió
    guard: crate::guard::Shared,
}

struct Proc {
    ppid: u32,
    rss_kb: u64,
    cs: u64,
    age_ms: u64,
    exe: String,
    args: String,
    // tiene una terminal: alguien lo corrió a mano y lo puede estar mirando (el guardián no lo toca)
    tty: bool,
}

/// `[[dd-]hh:]mm:ss.cc` → centésimas.
fn parse_time(t: &str) -> u64 {
    let (days, rest) = match t.split_once('-') {
        Some((d, r)) => (d.parse::<u64>().unwrap_or(0), r),
        None => (0, t),
    };
    let mut secs = 0f64;
    for part in rest.split(':') {
        secs = secs * 60.0 + part.parse::<f64>().unwrap_or(0.0);
    }
    ((days as f64 * 86_400.0 + secs) * 100.0).round() as u64
}

fn run(path: &str, prog: &str, args: &[&str]) -> String {
    Command::new(prog)
        .args(args)
        .env("PATH", path)
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
        .unwrap_or_default()
}

fn processes(path: &str) -> HashMap<u32, Proc> {
    // Dos llamadas: `comm` es el ejecutable con su ruta entera (con espacios: «Google Chrome.app»), `command` la línea;
    // en una sola no se pueden separar.
    let mut out = HashMap::new();
    for line in run(path, "/bin/ps", &["-axo", "pid=,ppid=,rss=,time=,etime=,tty=,comm="]).lines() {
        let mut it = line.split_whitespace();
        let (Some(pid), Some(ppid), Some(rss), Some(time), Some(etime), Some(tty)) = (it.next(), it.next(), it.next(), it.next(), it.next(), it.next()) else { continue };
        let Ok(pid) = pid.parse::<u32>() else { continue };
        let exe = it.collect::<Vec<_>>().join(" ");
        let age_ms = parse_time(etime) * 10;
        out.insert(pid, Proc { ppid: ppid.parse().unwrap_or(0), rss_kb: rss.parse().unwrap_or(0), cs: parse_time(time), age_ms, exe, args: String::new(), tty: tty != "??" });
    }
    for line in run(path, "/bin/ps", &["-axo", "pid=,command="]).lines() {
        let line = line.trim_start();
        let Some((pid, cmd)) = line.split_once(' ') else { continue };
        if let Some(p) = pid.parse::<u32>().ok().and_then(|pid| out.get_mut(&pid)) {
            p.args = cmd.to_string();
        }
    }
    out
}

fn after<'a>(s: &'a str, marker: &str) -> Option<&'a str> {
    s.find(marker).map(|i| &s[i + marker.len()..])
}

fn first_component(s: &str) -> &str {
    s.split(['/', ' ']).next().unwrap_or("")
}

impl Monitor {
    pub fn new(apps: Vec<(String, String, String)>, path: String, cockpit_children: Arc<dyn Fn() -> HashMap<u32, String> + Send + Sync>) -> Self {
        Monitor { state: Arc::default(), apps: Arc::new(apps), cockpit_children, path, guard: Arc::new(Mutex::new(crate::guard::Guard::load())) }
    }

    /// A qué grupo va una línea de comando, si se reconoce por sí sola.
    fn classify(&self, exe: &str, cmd: &str) -> Option<(String, &'static str)> {
        let text = if cmd.is_empty() { exe } else { cmd };
        if let Some(rest) = after(text, "/Desktop/CREDITOP/my-tools/") {
            // la app cuya carpeta contiene la ruta (la más larga: harness/panel antes que harness)
            if let Some((_, name, _)) = self
                .apps
                .iter()
                .filter(|(_, _, d)| rest.starts_with(&format!("{d}/")))
                .max_by_key(|(_, _, d)| d.len())
            {
                return Some((name.clone(), "app"));
            }
            return Some((format!("my-tools · {}", first_component(rest)), "tool"));
        }
        if let Some(rest) = after(text, "/.cache/my-tools/") {
            let name = first_component(rest);
            if let Some((_, app, _)) = self.apps.iter().find(|(id, _, _)| id == name) {
                return Some((app.clone(), "app"));
            }
            return Some((format!("my-tools · {name}"), "tool"));
        }
        if let Some(rest) = after(text, "/Desktop/CREDITOP/github/") {
            return Some((first_component(rest).to_string(), "repo"));
        }
        if let Some(rest) = after(text, "/Desktop/CREDITOP/") {
            return Some((first_component(rest).to_string(), "repo"));
        }
        if exe.contains("com.apple.Virtualization.VirtualMachine") {
            return Some(("Docker".into(), "docker"));
        }
        if exe.contains("/.local/share/claude/") || exe.ends_with("/claude") || exe == "claude" {
            return Some(("Claude Code".into(), "other"));
        }
        // las apps de macOS mismo (Dock, Siri, los widgets) son macOS, no una app de Miguel
        if exe.starts_with("/System/") || exe.starts_with("/usr/") || exe.starts_with("/Library/Apple/") {
            return Some(("macOS".into(), "system"));
        }
        if let Some(i) = exe.find(".app/") {
            let name = exe[..i].rsplit('/').next().unwrap_or("");
            let name = if name == "Docker" { "Docker" } else { name };
            return Some((name.to_string(), if name == "Docker" { "docker" } else { "mac" }));
        }
        None
    }

    fn sample(&self) {
        let procs = processes(&self.path);
        let children = (self.cockpit_children)();
        let now = Instant::now();
        let at = crate::usage::now_ms();
        let mut st = self.state.lock().unwrap();
        let wall_cs = st.prev_at.map(|p| now.duration_since(p).as_secs_f64() * 100.0).unwrap_or(0.0);

        // grupo de cada pid, con memo: lo que no se reconoce hereda el de su padre
        let mut memo: HashMap<u32, (String, &'static str)> = HashMap::new();
        fn group_of(m: &Monitor, pid: u32, procs: &HashMap<u32, Proc>, children: &HashMap<u32, String>, memo: &mut HashMap<u32, (String, &'static str)>, depth: u32) -> (String, &'static str) {
            if let Some(g) = memo.get(&pid) {
                return g.clone();
            }
            let Some(p) = procs.get(&pid) else { return ("macOS".into(), "system") };
            let g = if let Some(app) = children.get(&pid) {
                (app.clone(), "app")
            } else if let Some(g) = m.classify(&p.exe, &p.args) {
                g
            } else if p.ppid > 1 && depth < 16 {
                group_of(m, p.ppid, procs, children, memo, depth + 1)
            } else if p.exe.starts_with("/System/") || p.exe.starts_with("/usr/") || p.exe.starts_with("/sbin/") || p.exe.starts_with("/Library/Apple/") || p.exe == "kernel_task" || pid == 0 {
                ("macOS".into(), "system")
            } else {
                (p.exe.rsplit('/').next().unwrap_or(&p.exe).to_string(), "other")
            };
            memo.insert(pid, g.clone());
            g
        }

        let mut groups: HashMap<String, Group> = HashMap::new();
        let mut items: HashMap<(String, String), Item> = HashMap::new();
        // los procesos de un repo o de my-tools que corren hace más de LONG_RUN_MS: grupo → (programas, memoria, CPU, el más viejo)
        let mut old: HashMap<String, (Vec<String>, f64, f64, u64)> = HashMap::new();
        // quién tiene quién lo cuide: lo que levantó Cockpit y los servicios de fondo de launchd (y sus hijos)
        let mut roots: HashSet<u32> = children.keys().copied().collect();
        for l in run(&self.path, "/bin/launchctl", &["list"]).lines() {
            let mut f = l.split('\t');
            if let (Some(pid), Some(_), Some(lab)) = (f.next(), f.next(), f.next()) {
                if lab.contains("com.creditop") {
                    if let Ok(pid) = pid.parse::<u32>() {
                        roots.insert(pid);
                    }
                }
            }
        }
        let managed = |mut pid: u32| -> bool {
            for _ in 0..16 {
                if roots.contains(&pid) {
                    return true;
                }
                match procs.get(&pid) {
                    Some(p) if p.ppid > 1 => pid = p.ppid,
                    _ => return false,
                }
            }
            false
        };
        // lo que cuelga de una sesión de Claude Code (sus tareas de fondo): la sesión lo cuida y lo apaga
        let under_claude = |mut pid: u32| -> bool {
            for _ in 0..16 {
                match procs.get(&pid) {
                    Some(p) if p.exe.rsplit('/').next() == Some("claude") => return true,
                    Some(p) if p.ppid > 1 => pid = p.ppid,
                    _ => return false,
                }
            }
            false
        };
        let mut total_cpu = 0.0;
        // para el guardián: los procesos sueltos (sin terminal, sin quién los cuide) de un repo, de my-tools o de desarrollo
        let mut loose: Vec<crate::guard::Loose> = Vec::new();
        for (&pid, p) in &procs {
            let cpu = match (st.prev.get(&pid), wall_cs > 0.0) {
                (Some(&before), true) if p.cs >= before => (p.cs - before) as f64 / wall_cs * 100.0,
                _ => 0.0,
            };
            total_cpu += cpu;
            let (name, kind) = group_of(self, pid, &procs, &children, &mut memo, 0);
            if !p.tty && name != "Claude Code" && (matches!(kind, "repo" | "tool" | "app") || (kind == "other" && dev_runtime(&p.exe))) && !managed(pid) && !under_claude(pid) {
                loose.push(crate::guard::Loose { pid, group: name.clone(), label: label(&p.exe, &p.args), age_ms: p.age_ms, mem_mb: p.rss_kb as f64 / 1024.0 });
            }
            let g = groups.entry(name.clone()).or_insert_with(|| Group { name: name.clone(), kind, ..Default::default() });
            g.cpu += cpu;
            g.mem_mb += p.rss_kb as f64 / 1024.0;
            g.procs += 1;
            g.age_ms = g.age_ms.max(p.age_ms);
            if matches!(kind, "repo" | "tool" | "app") && p.age_ms >= LONG_RUN_MS && !managed(pid) {
                let o = old.entry(name.clone()).or_default();
                let lab = label(&p.exe, &p.args);
                if !o.0.contains(&lab) {
                    o.0.push(lab);
                }
                o.1 += p.rss_kb as f64 / 1024.0;
                o.2 += cpu;
                o.3 = o.3.max(p.age_ms);
            }
            let it = items.entry((name, label(&p.exe, &p.args))).or_default();
            it.cpu += cpu;
            it.mem_mb += p.rss_kb as f64 / 1024.0;
            it.count += 1;
        }
        for ((group, lab), mut it) in items {
            it.label = lab;
            if let Some(g) = groups.get_mut(&group) {
                g.items.push(it);
            }
        }
        st.loose = loose.clone();
        st.prev = procs.iter().map(|(&pid, p)| (pid, p.cs)).collect();
        st.prev_at = Some(now);
        if wall_cs == 0.0 {
            return; // la primera muestra sólo deja la base para la CPU
        }

        // la última media hora de cada grupo, para «caliente»
        let hot: HashMap<String, u32> = {
            let mut h = HashMap::new();
            for m in st.minutes.iter().rev().take(30) {
                for (name, [cpu, _]) in &m.groups {
                    if *cpu >= HOT_CPU {
                        *h.entry(name.clone()).or_insert(0) += 1;
                    }
                }
            }
            h
        };
        let mut list: Vec<Group> = groups.into_values().collect();
        for g in &mut list {
            g.items.sort_by(|a, b| b.cpu.total_cmp(&a.cpu).then(b.mem_mb.total_cmp(&a.mem_mb)));
            g.items.truncate(8);
            g.hot_minutes = hot.get(&g.name).copied().unwrap_or(0);
            if g.kind == "docker" {
                g.containers = st.docker.clone();
            }
        }
        list.sort_by(|a, b| b.cpu.total_cmp(&a.cpu).then(b.mem_mb.total_cmp(&a.mem_mb)));

        // lo que lleva rato sin uso
        let mut idle: Vec<Idle> = st
            .docker
            .iter()
            .filter(|c| c.idle_ms >= IDLE_AFTER_MS)
            .map(|c| Idle { name: c.name.clone(), kind: "container", group: c.project.clone(), detail: String::new(), for_ms: c.idle_ms, at_least: c.idle_ms >= c.watched_ms, cpu: c.cpu, mem_mb: c.mem_mb })
            .collect();
        idle.extend(old.into_iter().map(|(group, (labels, mem_mb, cpu, age))| Idle {
            name: group.clone(),
            kind: "process",
            group,
            detail: labels.into_iter().take(5).collect::<Vec<_>>().join(" · "),
            for_ms: age,
            at_least: false,
            cpu,
            mem_mb,
        }));
        idle.sort_by(|a, b| b.mem_mb.total_cmp(&a.mem_mb));

        let (mem_total, mem_used, swap_total, swap_used, load) = mac_totals(&self.path);
        let interval = if st.watched_at.is_some_and(|w| w.elapsed() < WATCHED) { FAST } else { SLOW };
        st.now = Snapshot {
            at,
            cores: std::thread::available_parallelism().map(|n| n.get() as u32).unwrap_or(1),
            cpu: total_cpu,
            mem_total_gb: mem_total,
            mem_used_gb: mem_used,
            swap_total_mb: swap_total,
            swap_used_mb: swap_used,
            load,
            interval_s: interval.as_secs(),
            groups: list.clone(),
            docker_at: st.docker_at,
            idle,
        };

        // el minuto en curso
        if st.minute_started == 0 {
            st.minute_started = at;
        }
        st.minute.samples += 1;
        st.minute.cpu += total_cpu;
        st.minute.mem += mem_used;
        for g in &list {
            let e = st.minute.groups.entry(g.name.clone()).or_insert([0.0, 0.0]);
            e[0] += g.cpu;
            e[1] += g.mem_mb;
        }
        if at - st.minute_started >= 60_000 {
            let acc = std::mem::take(&mut st.minute);
            let n = acc.samples.max(1) as f64;
            let minute = Minute {
                at: st.minute_started,
                cpu: acc.cpu / n,
                mem_used_gb: acc.mem / n,
                groups: acc.groups.into_iter().map(|(k, [c, m])| (k, [c / n, m / n])).filter(|(_, [c, m])| *c >= 0.5 || *m >= 50.0).collect(),
            };
            append_minute(&minute);
            st.minutes.push_back(minute);
            while st.minutes.len() > MINUTES || st.minutes.front().is_some_and(|m| at.saturating_sub(m.at) > DAY_MS) {
                st.minutes.pop_front();
            }
            if at - st.last_compact >= 3_600_000 {
                st.last_compact = at;
                save_minutes(&st.minutes);
            }
            st.minute_started = at;
            // el guardián, una vez por minuto y en otro hilo: corre lsof y puede detener contenedores (tarda)
            let quiet: Vec<crate::guard::Quiet> = st.docker.iter().map(|c| crate::guard::Quiet { name: c.name.clone(), idle_ms: c.idle_ms, mem_mb: c.mem_mb }).collect();
            let (guard, path) = (self.guard.clone(), self.path.clone());
            thread::spawn(move || {
                if let Ok(mut g) = guard.try_lock() {
                    g.tick(&path, &loose, &quiet);
                }
            });
            if at - st.last_record >= 5 * 60_000 {
                st.last_record = at;
                record_last_minutes(&st.minutes, 5);
            }
        }
    }

    fn docker(&self) {
        let ps = run(&self.path, "docker", &["ps", "--no-trunc", "--format", "{{.ID}}\t{{.Names}}\t{{.Label \"com.docker.compose.project\"}}"]);
        if ps.trim().is_empty() {
            let mut st = self.state.lock().unwrap();
            st.docker.clear();
            return;
        }
        let running: Vec<(&str, &str, &str)> = ps
            .lines()
            .filter_map(|l| {
                let mut f = l.split('\t');
                Some((f.next()?, f.next()?, f.next().unwrap_or("")))
            })
            .collect();
        let projects: HashMap<&str, &str> = running.iter().map(|(_, n, p)| (*n, *p)).collect();
        // los bytes de red de cada uno, exactos, del socket de Docker (docker stats los redondea: 1.2MB)
        let bytes: HashMap<&str, u64> = running.iter().filter_map(|(id, name, _)| Some((*name, net_bytes(id)?))).collect();
        let stats = run(&self.path, "docker", &["stats", "--no-stream", "--format", "{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}"]);
        let mut list: Vec<Container> = stats
            .lines()
            .filter_map(|l| {
                let mut f = l.split('\t');
                let (name, cpu, mem) = (f.next()?, f.next()?, f.next()?);
                Some(Container {
                    name: name.to_string(),
                    project: projects.get(name).copied().unwrap_or("").to_string(),
                    cpu: cpu.trim_end_matches('%').parse().unwrap_or(0.0),
                    mem_mb: parse_size_mb(mem.split('/').next().unwrap_or("")),
                    ..Default::default()
                })
            })
            .collect();
        list.sort_by(|a, b| b.cpu.total_cmp(&a.cpu).then(b.mem_mb.total_cmp(&a.mem_mb)));
        let now = crate::usage::now_ms();
        let mut st = self.state.lock().unwrap();
        let mut seen = st.seen.take().unwrap_or_else(load_seen);
        let mut next: HashMap<String, Seen> = HashMap::new();
        for (id, name, _) in &running {
            let Some(&b) = bytes.get(name) else {
                if let Some(old) = seen.remove(*name) {
                    next.insert(name.to_string(), old);
                }
                continue;
            };
            let s = match seen.remove(*name) {
                // el mismo contenedor: hubo uso si pasaron bytes (también mientras Cockpit estuvo cerrado)
                Some(old) if old.id == *id && b >= old.bytes => {
                    let active = b - old.bytes >= ACTIVITY_BYTES;
                    Seen { id: id.to_string(), bytes: b, last_active: if active { now } else { old.last_active }, since: old.since }
                }
                // nuevo, o se volvió a crear o a arrancar: cuenta desde ahora
                _ => Seen { id: id.to_string(), bytes: b, last_active: now, since: now },
            };
            next.insert(name.to_string(), s);
        }
        for c in &mut list {
            if let Some(s) = next.get(&c.name) {
                c.idle_ms = now.saturating_sub(s.last_active);
                c.watched_ms = now.saturating_sub(s.since);
            }
        }
        save_seen(&next);
        st.seen = Some(next);
        st.docker = list;
        st.docker_at = now;
    }

    pub fn start(&self) {
        {
            // lo de las últimas 24 h que quedó en disco (de antes de cerrar Cockpit), y el archivo queda compactado
            let mut st = self.state.lock().unwrap();
            st.minutes = load_minutes(crate::usage::now_ms());
            save_minutes(&st.minutes);
            st.last_compact = crate::usage::now_ms();
        }
        let m = self.clone();
        thread::spawn(move || loop {
            m.sample();
            let wait = if m.state.lock().unwrap().watched_at.is_some_and(|w| w.elapsed() < WATCHED) { FAST } else { SLOW };
            thread::sleep(wait);
        });
        let m = self.clone();
        thread::spawn(move || loop {
            m.docker();
            thread::sleep(Duration::from_secs(30));
        });
        let m = self.clone();
        thread::spawn(move || m.serve());
    }

    fn serve(&self) {
        let Ok(server) = tiny_http::Server::http(ADDR) else {
            eprintln!("cockpit: el monitor no pudo escuchar en {ADDR}");
            return;
        };
        let dist = std::fs::canonicalize(crate::ROOT).map(|r| r.join("cockpit/monitor/dist")).unwrap_or_default();
        for req in server.incoming_requests() {
            // Sólo para esta máquina, por su nombre: una página de otro sitio que apunte su DNS a 127.0.0.1 no entra.
            let host = req.headers().iter().find(|h| h.field.equiv("Host")).map(|h| h.value.as_str().to_string()).unwrap_or_default();
            if !(host.starts_with("localhost:") || host.starts_with("127.0.0.1:")) {
                let _ = req.respond(tiny_http::Response::from_string("host").with_status_code(403));
                continue;
            }
            let url = req.url().split('?').next().unwrap_or("/").to_string();
            let resp = match url.as_str() {
                "/api/now" => {
                    let mut st = self.state.lock().unwrap();
                    let wake = !st.watched_at.is_some_and(|w| w.elapsed() < WATCHED);
                    st.watched_at = Some(Instant::now());
                    let body = serde_json::to_string(&st.now).unwrap_or_default();
                    drop(st);
                    if wake {
                        // alguien empezó a mirar: una muestra ya, sin esperar los 15 s
                        let m = self.clone();
                        thread::spawn(move || m.sample());
                    }
                    json(body)
                }
                "/api/history" => {
                    // ?hours=N (1 a 24; 24 si no se dice): lo de las últimas N horas
                    let hours = req.url().split_once("hours=").and_then(|(_, v)| v.split('&').next()?.parse::<u64>().ok()).unwrap_or(24).clamp(1, 24);
                    let from = crate::usage::now_ms().saturating_sub(hours * 3_600_000);
                    let st = self.state.lock().unwrap();
                    let list: Vec<&Minute> = st.minutes.iter().filter(|m| m.at >= from).collect();
                    json(serde_json::to_string(&serde_json::json!({ "minutes": list, "hours": hours })).unwrap_or_default())
                }
                "/api/guard" => {
                    // lo que hizo el guardián, lo último primero, y si está prendido
                    let list = self.guard.lock().map(|g| g.recent()).unwrap_or_default();
                    json(serde_json::to_string(&serde_json::json!({ "enabled": crate::guard::enabled(), "actions": list })).unwrap_or_default())
                }
                _ => static_file(&dist, &url),
            };
            let _ = req.respond(resp);
        }
    }
}

/// Los bytes de red ENVIADOS por un contenedor (lo que contestó), del socket de Docker; uno sin red, 0. La conexión no se cierra de este lado
/// antes de leer: si Docker ve el fin de la escritura, corta la consulta con un 500.
fn net_bytes(id: &str) -> Option<u64> {
    let home = std::env::var("HOME").ok()?;
    let mut sock = [format!("{home}/.docker/run/docker.sock"), "/var/run/docker.sock".to_string()]
        .iter()
        .find_map(|p| std::os::unix::net::UnixStream::connect(p).ok())?;
    sock.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    write!(sock, "GET /containers/{id}/stats?stream=false&one-shot=true HTTP/1.0\r\nHost: docker\r\n\r\n").ok()?;
    let mut buf = Vec::new();
    sock.read_to_end(&mut buf).ok()?;
    let text = String::from_utf8_lossy(&buf);
    let (head, body) = text.split_once("\r\n\r\n")?;
    if !head.starts_with("HTTP/1.0 200") && !head.starts_with("HTTP/1.1 200") {
        return None;
    }
    let v: serde_json::Value = serde_json::from_str(body).ok()?;
    let Some(nets) = v.get("networks").and_then(|n| n.as_object()) else {
        return Some(0); // sin red (su red no existe): nadie le puede hablar
    };
    Some(nets.values().map(|n| n["tx_bytes"].as_u64().unwrap_or(0)).sum())
}

/// Un ejecutable de desarrollo (un servidor que alguien levantó para probar), aunque no se sepa de qué carpeta es.
fn dev_runtime(exe: &str) -> bool {
    let base = exe.rsplit('/').next().unwrap_or(exe);
    exe.contains("/go-build") || matches!(base, "node" | "python" | "python3" | "php" | "ruby" | "bun" | "deno")
}

fn minutes_file() -> PathBuf {
    crate::usage::dir().and_then(|d| d.parent().map(|p| p.join("monitor/minutes.jsonl"))).unwrap_or_default()
}

fn append_minute(m: &Minute) {
    let file = minutes_file();
    if let Some(dir) = file.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let (Ok(mut line), Ok(mut f)) = (serde_json::to_string(m), std::fs::OpenOptions::new().create(true).append(true).open(&file)) {
        line.push('\n');
        let _ = std::io::Write::write_all(&mut f, line.as_bytes());
    }
}

/// Las líneas de las últimas 24 h, en orden; una línea rota (un corte a mitad de escritura) se salta.
fn parse_minutes(body: &str, now: u64) -> VecDeque<Minute> {
    let mut list: Vec<Minute> = body.lines().filter_map(|l| serde_json::from_str::<Minute>(l).ok()).filter(|m| now.saturating_sub(m.at) <= DAY_MS).collect();
    list.sort_by_key(|m| m.at);
    list.dedup_by_key(|m| m.at);
    let skip = list.len().saturating_sub(MINUTES);
    list.into_iter().skip(skip).collect()
}

fn load_minutes(now: u64) -> VecDeque<Minute> {
    parse_minutes(&std::fs::read_to_string(minutes_file()).unwrap_or_default(), now)
}

fn save_minutes(list: &VecDeque<Minute>) {
    let file = minutes_file();
    if let Some(dir) = file.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let body: String = list.iter().filter_map(|m| serde_json::to_string(m).ok()).map(|l| l + "\n").collect();
    let tmp = file.with_extension("tmp");
    if std::fs::write(&tmp, body).is_ok() {
        let _ = std::fs::rename(&tmp, &file);
    }
}

fn seen_file() -> PathBuf {
    crate::usage::dir().and_then(|d| d.parent().map(|p| p.join("monitor/activity.json"))).unwrap_or_default()
}

fn load_seen() -> HashMap<String, Seen> {
    std::fs::read(seen_file()).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn save_seen(seen: &HashMap<String, Seen>) {
    let file = seen_file();
    if let Some(dir) = file.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(body) = serde_json::to_vec(seen) {
        let tmp = file.with_extension("tmp");
        if std::fs::write(&tmp, body).is_ok() {
            let _ = std::fs::rename(&tmp, &file);
        }
    }
}

fn json(body: String) -> tiny_http::Response<std::io::Cursor<Vec<u8>>> {
    tiny_http::Response::from_string(body)
        .with_header(tiny_http::Header::from_bytes("Content-Type", "application/json").unwrap())
        .with_header(tiny_http::Header::from_bytes("Cache-Control", "no-store").unwrap())
}

fn static_file(dist: &Path, url: &str) -> tiny_http::Response<std::io::Cursor<Vec<u8>>> {
    let rel = url.trim_start_matches('/');
    let rel = if rel.is_empty() { "index.html" } else { rel };
    if rel.split('/').any(|p| p == ".." || p.starts_with('.')) {
        return tiny_http::Response::from_string("no").with_status_code(404);
    }
    let file: PathBuf = dist.join(rel);
    let Ok(bytes) = std::fs::read(&file) else {
        let msg = if dist.join("index.html").exists() { "no está" } else { "el monitor no está compilado: cd cockpit/monitor && npm run build" };
        return tiny_http::Response::from_string(msg).with_status_code(404);
    };
    let ct = match file.extension().and_then(|e| e.to_str()) {
        Some("html") => "text/html; charset=utf-8",
        Some("js") => "text/javascript",
        Some("css") => "text/css",
        Some("svg") => "image/svg+xml",
        Some("json") => "application/json",
        _ => "application/octet-stream",
    };
    tiny_http::Response::from_data(bytes).with_header(tiny_http::Header::from_bytes("Content-Type", ct).unwrap())
}

/// Cómo se llama un proceso adentro de su grupo: su programa, o el script si es un intérprete (`vite`, `server.mjs`).
fn label(exe: &str, args: &str) -> String {
    let base = exe.rsplit('/').next().unwrap_or(exe);
    if matches!(base, "node" | "python" | "python3" | "bun" | "deno" | "ruby" | "php" | "Python") {
        if let Some(script) = args.split_whitespace().skip(1).find(|a| a.contains('/') && !a.starts_with('-')) {
            let mut parts = script.rsplit('/');
            let file = parts.next().unwrap_or(script);
            // server.ts, index.js… no dicen nada solos: con su carpeta (mock-wompi/server.mjs)
            let stem = file.split('.').next().unwrap_or(file);
            if matches!(stem, "server" | "index" | "main" | "cli" | "app") {
                if let Some(dir) = parts.next().filter(|d| !d.is_empty()) {
                    return format!("{dir}/{file}");
                }
            }
            return file.to_string();
        }
    }
    if exe.contains("/go-build") {
        return "go run".into();
    }
    base.to_string()
}

fn parse_size_mb(s: &str) -> f64 {
    let s = s.trim();
    let split = s.find(|c: char| c.is_ascii_alphabetic()).unwrap_or(s.len());
    let n: f64 = s[..split].trim().parse().unwrap_or(0.0);
    match s[split..].trim() {
        "GiB" | "GB" => n * 1024.0,
        "KiB" | "kB" | "KB" => n / 1024.0,
        "B" => n / 1_048_576.0,
        _ => n,
    }
}

/// Memoria total y en uso (GB), swap (MB) y carga.
fn mac_totals(path: &str) -> (f64, f64, f64, f64, [f64; 3]) {
    let sys = run(path, "/usr/sbin/sysctl", &["-n", "hw.memsize", "hw.pagesize", "vm.swapusage", "vm.loadavg"]);
    let mut lines = sys.lines();
    let total = lines.next().and_then(|l| l.trim().parse::<f64>().ok()).unwrap_or(0.0);
    let page = lines.next().and_then(|l| l.trim().parse::<f64>().ok()).unwrap_or(16384.0);
    let swap = lines.next().unwrap_or("");
    let num = |key: &str| -> f64 { after(swap, key).map(|r| parse_size_mb(r.split_whitespace().next().unwrap_or("").trim_end_matches('M')) ).unwrap_or(0.0) };
    let (swap_total, swap_used) = (num("total = "), num("used = "));
    let load_line = lines.next().unwrap_or("");
    let nums: Vec<f64> = load_line.split(|c: char| !(c.is_ascii_digit() || c == '.')).filter_map(|x| x.parse().ok()).collect();
    let load = [nums.first().copied().unwrap_or(0.0), nums.get(1).copied().unwrap_or(0.0), nums.get(2).copied().unwrap_or(0.0)];
    let vm = run(path, "/usr/bin/vm_stat", &[]);
    let pages = |key: &str| -> f64 {
        vm.lines().find(|l| l.starts_with(key)).and_then(|l| l.rsplit(':').next()).map(|v| v.trim().trim_end_matches('.').parse().unwrap_or(0.0)).unwrap_or(0.0)
    };
    let used = (pages("Pages active") + pages("Pages wired down") + pages("Pages occupied by compressor")) * page;
    (total / 1_073_741_824.0, used / 1_073_741_824.0, swap_total, swap_used, load)
}

/// Un resumen de los últimos `n` minutos al historial de uso: la Mac y lo que más gastó.
fn record_last_minutes(minutes: &VecDeque<Minute>, n: usize) {
    let last: Vec<&Minute> = minutes.iter().rev().take(n).collect();
    if last.is_empty() {
        return;
    }
    let k = last.len() as f64;
    let mut sums: HashMap<&str, [f64; 2]> = HashMap::new();
    for m in &last {
        for (name, [c, mem]) in &m.groups {
            let e = sums.entry(name).or_insert([0.0, 0.0]);
            e[0] += c / k;
            e[1] += mem / k;
        }
    }
    let mut top: Vec<(&str, [f64; 2])> = sums.into_iter().collect();
    top.sort_by(|a, b| b.1[0].total_cmp(&a.1[0]));
    top.truncate(10);
    let r1 = |x: f64| (x * 10.0).round() / 10.0;
    crate::usage::record(serde_json::json!({
        "t": "res",
        "at": last.last().map(|m| m.at).unwrap_or(0),
        "minutes": last.len(),
        "cpu": r1(last.iter().map(|m| m.cpu).sum::<f64>() / k),
        "mem_gb": r1(last.iter().map(|m| m.mem_used_gb).sum::<f64>() / k),
        "top": top.iter().map(|(name, [c, m])| serde_json::json!({ "g": name, "cpu": r1(*c), "mem_mb": m.round() })).collect::<Vec<_>>(),
    }));
}

#[cfg(test)]
mod tests {
    use super::*;

    // A mano: `cargo test live_guard -- --ignored --nocapture` dice qué servidores sueltos podría apagar el guardián
    // (los que escuchan un puerto) y si hoy tienen conexiones. No apaga nada. Lo que levantó Cockpit no cuenta.
    #[test]
    #[ignore]
    fn live_guard() {
        let path = std::env::var("PATH").unwrap_or_default();
        let procs = processes(&path);
        let cockpit: HashSet<u32> = procs.iter().filter(|(_, p)| p.exe.contains("Cockpit.app/")).map(|(pid, _)| *pid).collect();
        let children: HashMap<u32, String> = procs.iter().filter(|(_, p)| cockpit.contains(&p.ppid)).map(|(pid, _)| (*pid, "cockpit".to_string())).collect();
        let m = Monitor::new(Vec::new(), path.clone(), Arc::new(move || children.clone()));
        m.sample();
        let loose = m.state.lock().unwrap().loose.clone();
        let out = Command::new("lsof").args(["-nP", "-iTCP", "-FpT"]).output().map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default();
        let (mut listen, mut used, mut pid) = (HashSet::new(), HashSet::new(), 0u32);
        for l in out.lines() {
            if let Some(p) = l.strip_prefix('p') { pid = p.parse().unwrap_or(0) }
            if l == "TST=LISTEN" { listen.insert(pid); }
            if l == "TST=ESTABLISHED" { used.insert(pid); }
        }
        println!("sueltos: {} · escuchan un puerto:", loose.len());
        for l in loose.iter().filter(|l| listen.contains(&l.pid)) {
            println!("  {:>6} {:<26} {:<28} hace {:>5} min · {:>5.0} MB · {}", l.pid, l.group, l.label, l.age_ms / 60_000, l.mem_mb, if used.contains(&l.pid) { "CON conexiones" } else { "sin conexiones" });
        }
    }

    // A mano: `cargo test live_sample -- --ignored --nocapture` agrupa la Mac de verdad y lo imprime.
    #[test]
    #[ignore]
    fn live_sample() {
        // las apps de verdad, como las ve Cockpit
        let reg: serde_json::Value = serde_json::from_slice(&std::fs::read("../apps.json").unwrap()).unwrap();
        let apps = reg["apps"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|a| a.get("cockpit").is_some())
            .map(|a| (a["id"].as_str().unwrap_or("").to_string(), a["name"].as_str().unwrap_or("").to_string(), a["dir"].as_str().unwrap_or("").to_string()))
            .collect();
        let m = Monitor::new(apps, std::env::var("PATH").unwrap_or_default(), Arc::new(HashMap::new));
        m.docker();
        m.sample();
        thread::sleep(Duration::from_secs(3));
        m.sample();
        let st = m.state.lock().unwrap();
        println!("cpu {:.0} · mem {:.1}/{:.0} GB · swap {:.0}/{:.0} MB · carga {:?}", st.now.cpu, st.now.mem_used_gb, st.now.mem_total_gb, st.now.swap_used_mb, st.now.swap_total_mb, st.now.load);
        for g in st.now.groups.iter().take(25) {
            let items: Vec<String> = g.items.iter().take(4).map(|i| format!("{}×{}", i.label, i.count)).collect();
            println!("{:>6.1}%  {:>7.0} MB  {:>3}p  {:<28} {:<7} {}", g.cpu, g.mem_mb, g.procs, g.name, g.kind, items.join(", "));
        }
        println!("docker: {} contenedores", st.docker.len());
        for c in &st.docker {
            println!("  {:<34} sin tráfico {:>6} s · mirado {:>6} s", c.name, c.idle_ms / 1000, c.watched_ms / 1000);
        }
        for i in &st.now.idle {
            println!("SIN USO  {:<10} {:<30} {:>4} h  {:>5.0} MB  {}", i.kind, i.name, i.for_ms / 3_600_000, i.mem_mb, i.detail);
        }
    }

    // Lee el minutes.jsonl de verdad, como al abrir Cockpit: `cargo test live_minutes -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn live_minutes() {
        let list = load_minutes(crate::usage::now_ms());
        println!("minutos guardados: {} (de {} a {})", list.len(), list.front().map_or(0, |m| m.at), list.back().map_or(0, |m| m.at));
        assert!(!list.is_empty());
    }

    #[test]
    fn keeps_the_last_day() {
        let now = 100 * DAY_MS;
        let line = |at: u64| format!("{{\"at\":{at},\"cpu\":1.0,\"mem_used_gb\":2.0,\"groups\":{{}}}}\n");
        let body = [line(now - 2 * DAY_MS), line(now - 60_000), "{rota\n".to_string(), line(now - 120_000), line(now - 60_000)].concat();
        let got: Vec<u64> = parse_minutes(&body, now).iter().map(|m| m.at).collect();
        assert_eq!(got, vec![now - 120_000, now - 60_000]);
    }

    #[test]
    fn parses_ps_times() {
        assert_eq!(parse_time("0:01.23"), 123);
        assert_eq!(parse_time("3159:03.46"), 18_954_346);
        assert_eq!(parse_time("1:02:03.00"), 372_300);
        assert_eq!(parse_time("2-00:00:01.00"), 17_280_100);
    }

    #[test]
    fn groups_by_tool() {
        let m = Monitor::new(
            vec![("flow".into(), "Flow".into(), "flow".into()), ("repos".into(), "Code".into(), "repos".into()), ("harness".into(), "Harness".into(), "harness/panel".into())],
            String::new(),
            Arc::new(HashMap::new),
        );
        let home = "/Users/x/Desktop/CREDITOP";
        let g = |exe: &str, cmd: &str| m.classify(exe, cmd).map(|(n, k)| format!("{n}|{k}"));
        assert_eq!(g("/opt/homebrew/bin/node", &format!("node {home}/my-tools/flow/node_modules/.bin/vite")).as_deref(), Some("Flow|app"));
        assert_eq!(g("/opt/homebrew/bin/node", &format!("node {home}/github/legacy-application/node_modules/.bin/vite")).as_deref(), Some("legacy-application|repo"));
        assert_eq!(g("/Users/x/.cache/my-tools/repos", "/Users/x/.cache/my-tools/repos list").as_deref(), Some("Code|app"));
        assert_eq!(g("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "").as_deref(), Some("Google Chrome|mac"));
        assert_eq!(g("/Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper", "").as_deref(), Some("Claude|mac"));
        assert_eq!(g("/System/Library/Frameworks/Virtualization.framework/Versions/A/XPCServices/com.apple.Virtualization.VirtualMachine.xpc/Contents/MacOS/com.apple.Virtualization.VirtualMachine", "").as_deref(), Some("Docker|docker"));
        assert_eq!(g("/bin/zsh", "/bin/zsh -l"), None);
        assert_eq!(g("/opt/homebrew/bin/node", &format!("node {home}/my-tools/harness/panel/server.ts")).as_deref(), Some("Harness|app"));
        assert_eq!(g("/opt/homebrew/bin/node", &format!("node {home}/my-tools/harness/mock-wompi/server.mjs")).as_deref(), Some("my-tools · harness|tool"));
        assert_eq!(g("/System/Library/CoreServices/Dock.app/Contents/MacOS/Dock", "").as_deref(), Some("macOS|system"));
        assert_eq!(label("/opt/homebrew/bin/node", "node /a/b/node_modules/.bin/vite --host"), "vite");
        assert_eq!(label("/opt/homebrew/bin/node", "node /x/harness/mock-wompi/server.mjs"), "mock-wompi/server.mjs");
        assert_eq!(label("/var/folders/x/T/go-build123/b001/exe/server", ""), "go run");
        assert!((parse_size_mb("1.181GiB") - 1209.3).abs() < 0.5);
        assert!((parse_size_mb("395.4MiB") - 395.4).abs() < 0.01);
    }
}
