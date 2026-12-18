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

   Cuánto guarda: la última hora, minuto a minuto, en memoria; y cada 5 min un resumen al historial de uso (usage.rs,
   `t: res`), que lee `bin/cockpit top --history`. Mide cada 5 s si alguien está mirando (pidió /api/now hace menos de
   30 s) y cada 15 s si no. */

use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;

pub const ADDR: &str = "127.0.0.1:5290";
const FAST: Duration = Duration::from_secs(5);
const SLOW: Duration = Duration::from_secs(15);
const WATCHED: Duration = Duration::from_secs(30);
const MINUTES: usize = 60;
/// Una herramienta «caliente»: tantos minutos de la última media hora por encima de HOT_CPU.
const HOT_CPU: f64 = 50.0;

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
}

#[derive(Clone, Serialize)]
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
    watched_at: Option<Instant>,
    last_record: u64,
}

#[derive(Clone)]
pub struct Monitor {
    state: Arc<Mutex<State>>,
    // id de la app → nombre, y carpeta de my-tools → nombre (de apps.json)
    apps: Arc<Vec<(String, String, String)>>,
    // pid → app, de lo que levantó Cockpit (lo pide en cada muestra)
    cockpit_children: Arc<dyn Fn() -> HashMap<u32, String> + Send + Sync>,
    path: String,
}

struct Proc {
    ppid: u32,
    rss_kb: u64,
    cs: u64,
    exe: String,
    args: String,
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
    for line in run(path, "/bin/ps", &["-axo", "pid=,ppid=,rss=,time=,comm="]).lines() {
        let mut it = line.split_whitespace();
        let (Some(pid), Some(ppid), Some(rss), Some(time)) = (it.next(), it.next(), it.next(), it.next()) else { continue };
        let Ok(pid) = pid.parse::<u32>() else { continue };
        let exe = it.collect::<Vec<_>>().join(" ");
        out.insert(pid, Proc { ppid: ppid.parse().unwrap_or(0), rss_kb: rss.parse().unwrap_or(0), cs: parse_time(time), exe, args: String::new() });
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
        Monitor { state: Arc::default(), apps: Arc::new(apps), cockpit_children, path }
    }

    /// A qué grupo va una línea de comando, si se reconoce por sí sola.
    fn classify(&self, exe: &str, cmd: &str) -> Option<(String, &'static str)> {
        let text = if cmd.is_empty() { exe } else { cmd };
        if let Some(rest) = after(text, "/Desktop/CREDITOP/my-tools/") {
            let dir = first_component(rest);
            if let Some((_, name, _)) = self.apps.iter().find(|(_, _, d)| d == dir) {
                return Some((name.clone(), "app"));
            }
            return Some((format!("my-tools · {dir}"), "tool"));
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
        let mut total_cpu = 0.0;
        for (&pid, p) in &procs {
            let cpu = match (st.prev.get(&pid), wall_cs > 0.0) {
                (Some(&before), true) if p.cs >= before => (p.cs - before) as f64 / wall_cs * 100.0,
                _ => 0.0,
            };
            total_cpu += cpu;
            let (name, kind) = group_of(self, pid, &procs, &children, &mut memo, 0);
            let g = groups.entry(name.clone()).or_insert_with(|| Group { name: name.clone(), kind, ..Default::default() });
            g.cpu += cpu;
            g.mem_mb += p.rss_kb as f64 / 1024.0;
            g.procs += 1;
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
            st.minutes.push_back(minute);
            while st.minutes.len() > MINUTES {
                st.minutes.pop_front();
            }
            st.minute_started = at;
            if at - st.last_record >= 5 * 60_000 {
                st.last_record = at;
                record_last_minutes(&st.minutes, 5);
            }
        }
    }

    fn docker(&self) {
        let ps = run(&self.path, "docker", &["ps", "--format", "{{.Names}}\t{{.Label \"com.docker.compose.project\"}}"]);
        if ps.trim().is_empty() {
            let mut st = self.state.lock().unwrap();
            st.docker.clear();
            return;
        }
        let projects: HashMap<&str, &str> = ps.lines().filter_map(|l| l.split_once('\t')).collect();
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
                })
            })
            .collect();
        list.sort_by(|a, b| b.cpu.total_cmp(&a.cpu).then(b.mem_mb.total_cmp(&a.mem_mb)));
        let mut st = self.state.lock().unwrap();
        st.docker = list;
        st.docker_at = crate::usage::now_ms();
    }

    pub fn start(&self) {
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
                    let st = self.state.lock().unwrap();
                    json(serde_json::to_string(&serde_json::json!({ "minutes": st.minutes })).unwrap_or_default())
                }
                _ => static_file(&dist, &url),
            };
            let _ = req.respond(resp);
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
            return script.rsplit('/').next().unwrap_or(script).to_string();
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

    // A mano: `cargo test live_sample -- --ignored --nocapture` agrupa la Mac de verdad y lo imprime.
    #[test]
    #[ignore]
    fn live_sample() {
        let m = Monitor::new(vec![("repos".into(), "Code".into(), "repos".into()), ("flow".into(), "Flow".into(), "flow".into())],
            std::env::var("PATH").unwrap_or_default(), Arc::new(HashMap::new));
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
            vec![("flow".into(), "Flow".into(), "flow".into()), ("repos".into(), "Code".into(), "repos".into())],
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
        assert_eq!(g("/System/Library/CoreServices/Dock.app/Contents/MacOS/Dock", "").as_deref(), Some("macOS|system"));
        assert_eq!(label("/opt/homebrew/bin/node", "node /a/b/node_modules/.bin/vite --host"), "vite");
        assert_eq!(label("/var/folders/x/T/go-build123/b001/exe/server", ""), "go run");
        assert!((parse_size_mb("1.181GiB") - 1209.3).abs() < 0.5);
        assert!((parse_size_mb("395.4MiB") - 395.4).abs() < 0.01);
    }
}
