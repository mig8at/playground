// COCKPIT: las herramientas de my-tools en una sola app, con una barra de aplicaciones a la izquierda como la de VS
// Code. La ventana es la carcasa (cockpit/shell/index.html): la barra y, a la derecha, cada app en su panel. Acá vive lo
// que la carcasa no puede hacer sola:
//
// - QUÉ APPS HAY y cómo se levanta cada una (`APPS`, que build.rs genera de `cockpit/apps.json`). El chat trae su
//   servidor ADENTRO (Go, `chat-server`, al lado de este binario en Contents/MacOS): se arranca al abrir Cockpit, se
//   vuelve a levantar si se cae y se apaga al salir. Las demás se levantan con su `make <app>` la primera vez que las
//   abrís, y se apagan al salir (todo su grupo de procesos). Si el puerto de una app ya contesta (la corriste vos en una
//   terminal), se usa ésa y no se toca.
// - Los enlaces `cockpit://<app>/#/…` (tocar un aviso del chat): la ventana al frente y esa app en esa ruta.
// - Los enlaces que abren ventana nueva (`target="_blank"`, de cualquier app) se abren en tu navegador.
// - Cerrar la ventana la esconde: Cockpit sigue juntando el historial del chat y avisando. Volver: el ícono del Dock.
// - Arranca sola al iniciar sesión (en la versión compilada con `make cockpit`).
// - EL PUERTO DE CONTROL (127.0.0.1:5209, `control_server`): para que Claude maneje Cockpit por consola (`bin/cockpit`)
//   y cuente lo que hace, que se ve en vivo en el panel «Claude» de la carcasa. Pide la llave que Cockpit deja al
//   arrancar en ~/.config/creditop-cockpit/control.json (600; se borra al salir): una página web no la conoce.
//
// Todo corre desde la carpeta de my-tools (la que tenía este código al compilar) y con el PATH de tu shell. Los
// registros: ~/Library/Logs/creditop-my-tools-chat.log (el chat) y ~/Library/Logs/cockpit-<app>.log (las demás).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashMap;
use std::fs::OpenOptions;
use std::net::{TcpStream, ToSocketAddrs};
use std::os::unix::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::webview::NewWindowResponse;
use tauri::{Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_opener::OpenerExt;

mod guard; // el guardián: mantiene la Mac rindiendo sola, por reglas (guard.rs)
mod monitor; // el monitor: qué gasta CPU y memoria en la Mac, por herramienta (monitor.rs)
mod usage; // el historial de uso: qué se mira, qué usa Claude y cuánto tarda (usage.rs)

const ROOT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");

enum Start {
    // El servidor del chat, que viene adentro de la app.
    Sidecar,
    // `make <target>` desde la carpeta de my-tools.
    Make(&'static str),
    // La sirve Cockpit mismo, desde Rust (el monitor, monitor.rs): no hay nada que levantar ni apagar.
    Internal,
}

struct AppDef {
    id: &'static str,
    name: &'static str,
    // su carpeta en my-tools: el monitor reconoce por ella los procesos de cada app
    dir: &'static str,
    url: &'static str,
    // Lo que tiene que contestar para que la app esté lista (host:puerto).
    ready: &'static [&'static str],
    start: Start,
    // Su LaunchAgent (`com.creditop…`), si corre de fondo: el interruptor «Servidor» lo carga o lo descarga.
    agent: Option<&'static str>,
}

// Las apps de la barra, en orden. NO se escriben acá: salen de `cockpit/apps.json`, el registro único de las apps de
// my-tools (lo leen también la naming y los chequeos de la base visual). `build.rs` lo vuelve este `APPS` al compilar.
include!(concat!(env!("OUT_DIR"), "/apps.rs"));

fn answers(hostport: &str) -> bool {
    hostport
        .to_socket_addrs()
        .map(|addrs| addrs.into_iter().any(|a| TcpStream::connect_timeout(&a, Duration::from_millis(300)).is_ok()))
        .unwrap_or(false)
}

fn ready(app: &AppDef) -> bool {
    app.ready.iter().all(|hp| answers(hp))
}

// El PATH de tu shell de login (una app abierta desde el Dock arranca con uno mínimo) y, por las dudas, donde suelen
// estar las herramientas.
fn user_path() -> String {
    let mut path = Command::new("/bin/zsh")
        .args(["-lc", "printf %s \"$PATH\""])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
        .unwrap_or_default();
    let home = std::env::var("HOME").unwrap_or_default();
    let extra = [
        format!("{home}/.local/bin"),
        format!("{home}/.cargo/bin"),
        "/opt/homebrew/bin".into(),
        "/usr/local/bin".into(),
        "/usr/local/go/bin".into(),
        "/usr/bin".into(),
        "/bin".into(),
        "/usr/sbin".into(),
        "/sbin".into(),
    ];
    for dir in extra {
        if !path.split(':').any(|p| p == dir) {
            if !path.is_empty() {
                path.push(':');
            }
            path.push_str(&dir);
        }
    }
    path
}

// Dónde van los registros. En macOS, ~/Library/Logs (lo de siempre). En lo demás esa carpeta no existe, y sin
// registro `spawn` no levantaba NINGUNA app, sin decir nada: ahí van a $XDG_STATE_HOME/cockpit (o
// ~/.local/state/cockpit), que se crea si falta.
fn log_dir() -> Option<PathBuf> {
    let home = PathBuf::from(std::env::var("HOME").ok()?);
    if cfg!(target_os = "macos") {
        return Some(home.join("Library/Logs"));
    }
    let state = std::env::var("XDG_STATE_HOME").ok().filter(|v| !v.is_empty()).map(PathBuf::from);
    Some(state.unwrap_or_else(|| home.join(".local/state")).join("cockpit"))
}

fn log_file(name: &str) -> Result<std::fs::File, String> {
    let dir = log_dir().ok_or("no hay HOME: no sé dónde dejar el registro")?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("crear {}: {e}", dir.display()))?;
    let path = dir.join(name);
    OpenOptions::new().create(true).append(true).open(&path).map_err(|e| format!("abrir {}: {e}", path.display()))
}

// Un arranque que falla deja constancia en stderr (antes devolvía `None` callado, y la carcasa esperaba 90 s a
// una app que nunca se había lanzado).
fn spawn(app: &AppDef, path: &str) -> Option<Child> {
    match try_spawn(app, path) {
        Ok(child) => Some(child),
        Err(why) => {
            eprintln!("cockpit: no pude levantar {}: {why}", app.id);
            None
        }
    }
}

fn try_spawn(app: &AppDef, path: &str) -> Result<Child, String> {
    let root = std::fs::canonicalize(ROOT).map_err(|e| format!("la raíz de my-tools ({ROOT}): {e}"))?;
    let (mut cmd, log) = match app.start {
        Start::Sidecar => {
            let exe = std::env::current_exe().map_err(|e| format!("mi propio ejecutable: {e}"))?;
            let mut c = Command::new(exe.with_file_name("chat-server"));
            c.args(["-serve", "127.0.0.1:5185"]);
            (c, log_file("creditop-my-tools-chat.log")?)
        }
        Start::Make(target) => {
            let mut c = Command::new("/usr/bin/make");
            c.arg(target);
            (c, log_file(&format!("cockpit-{}.log", app.id))?)
        }
        Start::Internal => return Err("la sirve Cockpit mismo y no contesta: mirá su registro".into()),
    };
    cmd.current_dir(&root)
        .env("MY_TOOLS_ROOT", &root)
        .env("PATH", path)
        .stdout(log.try_clone().map_err(|e| format!("duplicar el registro: {e}"))?)
        .stderr(log)
        // Su propio grupo de procesos: al salir se apaga entero (make → npm → vite y go).
        .process_group(0)
        .spawn()
        .map_err(|e| format!("lanzar el proceso: {e}"))
}

// Los procesos que levantó Cockpit, por app (las que ya estaban corriendo no figuran: no son suyas).
#[derive(Clone)]
struct Running {
    children: Arc<Mutex<HashMap<&'static str, Child>>>,
    path: Arc<String>,
    // LAS APPS QUE SE VIGILAN: las que se abrieron alguna vez (`ensure_app`), con cuántas revisiones seguidas lleva
    // cada una sin contestar. Ver `watchdog`.
    watched: Arc<Mutex<HashMap<&'static str, u32>>>,
    // Desde cuándo el chat no contesta (ver `chat_agent_installed`).
    sidecar_down: Arc<Mutex<Option<Instant>>>,
    // Cuándo se lanzó cada app por última vez y cuántos lanzamientos seguidos lleva sin llegar a contestar. Ver
    // `relaunch_wait`.
    launches: Arc<Mutex<HashMap<&'static str, (Instant, u32)>>>,
}

/* LA ESPERA ANTES DE RELANZAR: si el `make <app>` muere enseguida (un puerto tomado, un error de compilación, falta
   una dependencia), `ensure` lo relanzaba en CADA sondeo, y la carcasa sondea cada 700 ms durante 90 s: más de cien
   `make` seguidos. Ahora, entre un lanzamiento y el siguiente de una app que todavía no contestó, se espera 5 s, y el
   doble cada vez (10, 20, 40) hasta 60 s. La cuenta vuelve a cero cuando la app contesta, y un reinicio pedido
   (`restart`) no espera. */
fn relaunch_wait(failed: u32) -> Duration {
    Duration::from_secs((5u64 << failed.saturating_sub(1).min(4)).min(60))
}

/* EL CHAT DE FONDO (`make chat-install`): si su LaunchAgent está instalado, el servidor del chat lo cuida launchd y
   sigue aunque Cockpit se cierre. Cockpit entonces NO levanta el suyo al arrancar (si lo hiciera, ganaría el puerto y
   el de fondo quedaría esperando); sólo lo levanta de respaldo si el chat no contesta durante SIDECAR_GRACE. */
const SIDECAR_GRACE: Duration = Duration::from_secs(30);

fn chat_agent_installed() -> bool {
    std::env::var("HOME")
        .map(|h| PathBuf::from(h).join("Library/LaunchAgents/com.creditop.my-tools.chat.plist").exists())
        .unwrap_or(false)
}

impl Running {
    // ¿Está lista? Si no y no hay nada arrancando, la arranca. La carcasa pregunta hasta que diga que sí.
    fn ensure(&self, app: &AppDef) -> bool {
        if ready(app) {
            usage::answered(app.id);
            if matches!(app.start, Start::Sidecar) {
                *self.sidecar_down.lock().unwrap() = None;
            }
            self.launches.lock().unwrap().remove(app.id);
            return true;
        }
        if matches!(app.start, Start::Sidecar) && chat_agent_installed() {
            let mut since = self.sidecar_down.lock().unwrap();
            let first = *since.get_or_insert_with(Instant::now);
            if first.elapsed() < SIDECAR_GRACE {
                return false; // lo levanta launchd: se le da tiempo
            }
        }
        let mut children = self.children.lock().unwrap();
        let alive = matches!(children.get_mut(app.id).map(|c| c.try_wait()), Some(Ok(None)));
        if !alive {
            // Murió (o nunca arrancó) sin llegar a contestar: no se relanza antes de su espera (`relaunch_wait`).
            let mut launches = self.launches.lock().unwrap();
            let failed = match launches.get(app.id) {
                Some((at, n)) if at.elapsed() < relaunch_wait(*n) => return false,
                Some((_, n)) => *n,
                None => 0,
            };
            // Cuenta también el lanzamiento que falla antes de existir (sin registro, sin ejecutable): si no,
            // se reintentaría en cada sondeo igual.
            launches.insert(app.id, (Instant::now(), failed + 1));
            if let Some(child) = spawn(app, &self.path) {
                children.insert(app.id, child);
                usage::launched(app.id);
            }
        }
        false
    }
    // Olvida los intentos fallidos de una app: el próximo `ensure` la lanza sin esperar.
    fn forget_launches(&self, id: &str) {
        self.launches.lock().unwrap().remove(id);
    }
    fn started(&self, id: &str) -> bool {
        self.children.lock().unwrap().contains_key(id)
    }
    // ¿Está vivo el proceso que levantó Cockpit para esta app? (Si no lo levantó Cockpit, no.)
    fn alive(&self, id: &str) -> bool {
        matches!(self.children.lock().unwrap().get_mut(id).map(|c| c.try_wait()), Some(Ok(None)))
    }
    fn watch(&self, id: &'static str) {
        self.watched.lock().unwrap().entry(id).or_insert(0);
    }
    // Deja de vigilarla: el vigilante ya no la vuelve a levantar (la apagaste con su interruptor).
    fn unwatch(&self, id: &str) {
        self.watched.lock().unwrap().remove(id);
        self.launches.lock().unwrap().remove(id);
    }
    // Apaga lo que levantó Cockpit para esta app (todo su grupo). `false`: no era suya.
    fn kill(&self, id: &str) -> bool {
        let Some(mut child) = self.children.lock().unwrap().remove(id) else { return false };
        let _ = Command::new("/bin/kill").args(["-TERM", &format!("-{}", child.id())]).status();
        let _ = child.wait();
        true
    }
    fn stop_all(&self) {
        for (_, mut child) in self.children.lock().unwrap().drain() {
            let _ = Command::new("/bin/kill").args(["-TERM", &format!("-{}", child.id())]).status();
            let _ = child.wait();
        }
    }
}

#[derive(Serialize)]
struct AppInfo {
    id: &'static str,
    name: &'static str,
    url: &'static str,
}

#[tauri::command]
fn apps() -> Vec<AppInfo> {
    APPS.iter().map(|a| AppInfo { id: a.id, name: a.name, url: a.url }).collect()
}

#[tauri::command]
fn ensure_app(id: String, running: State<'_, Running>) -> bool {
    let Some(app) = APPS.iter().find(|a| a.id == id) else { return false };
    running.watch(app.id);
    running.ensure(app)
}

/* EL VIGILANTE: cada 5 s revisa las apps que se abrieron. Si una deja de contestar, la carcasa la tapa con un aviso
   (`cockpit-app` down) y, tras DOWN_CHECKS revisiones seguidas, Cockpit la vuelve a levantar con su `make`; cuando
   contesta de nuevo, la carcasa la recarga (`cockpit-app` up).

   Por qué hace falta: la carcasa levantaba cada app UNA vez, al abrirla. Si después se caía (o se la mataba para tomar
   un cambio en su servidor Go), quedaba muerta hasta reabrir Cockpit (pasó el 2026-11-11 con el tablero).

   Por qué espera varias revisiones: un servidor que se reinicia solo (Vite al cambiar su config) deja el puerto un
   par de segundos sin contestar, y relanzar ahí uno que no es de Cockpit levantaría un segundo `make` que choca por
   el puerto. Si el proceso de Cockpit sigue vivo (está arrancando), `ensure` no lanza otro. */
const DOWN_CHECKS: u32 = 3;

fn watchdog(app: tauri::AppHandle, running: Running) {
    loop {
        thread::sleep(Duration::from_secs(5));
        let ids: Vec<&'static str> = running.watched.lock().unwrap().keys().copied().collect();
        for id in ids {
            let Some(def) = APPS.iter().find(|a| a.id == id) else { continue };
            // El chat tiene su propio cuidado (abajo, en `main`): acá sólo se avisa a la carcasa.
            let up = ready(def);
            let downs = {
                let mut watched = running.watched.lock().unwrap();
                let n = watched.entry(id).or_insert(0);
                let before = *n;
                *n = if up { 0 } else { before + 1 };
                (before, *n)
            };
            match downs {
                (before, 0) if before > 0 => {
                    let _ = app.emit("cockpit-app", serde_json::json!({ "id": id, "state": "up" }));
                }
                (0, 1) => {
                    usage::app_event("down", id, serde_json::json!({}));
                    let _ = app.emit("cockpit-app", serde_json::json!({ "id": id, "state": "down" }));
                }
                (_, n) if n >= DOWN_CHECKS && !matches!(def.start, Start::Sidecar) && !running.alive(id) => {
                    let _ = app.emit("cockpit-app", serde_json::json!({ "id": id, "state": "restarting" }));
                    usage::app_event("revive", id, serde_json::json!({}));
                    running.ensure(def);
                }
                _ => {}
            }
        }
    }
}

/* REINICIAR UNA APP (`bin/cockpit restart <app>`): para que tome un cambio en su servidor (Go no se recarga solo).
   Si la levantó Cockpit, apaga su grupo de procesos. Si la levantó otro, sólo la apaga cuando el líder de su grupo es
   el `make <target>` de esa app (una sesión que corrió `make tablero`): el grupo de procesos que escucha en su puerto,
   nunca un patrón ni «lo que esté en el puerto». Después la vuelve a levantar Cockpit. */
fn restart(app: &tauri::AppHandle, def: &'static AppDef) -> Result<String, String> {
    usage::app_event("restart", def.id, serde_json::json!({}));
    let running = app.state::<Running>();
    running.watch(def.id);
    let mut how = "estaba apagada";
    if matches!(def.start, Start::Internal) {
        return Err(format!("{} viene adentro de Cockpit: se reinicia con Cockpit", def.name));
    }
    if matches!(def.start, Start::Sidecar) {
        // Con su LaunchAgent lo cuida launchd y Cockpit sólo lo levanta de respaldo: decir «lo cuida Cockpit» era falso.
        return Err(if chat_agent_installed() {
            "el chat corre de fondo y lo cuida macOS: para que tome un cambio se reinstala su servicio de fondo"
        } else {
            "el chat lo cuida Cockpit solo: si se cae, lo vuelve a levantar"
        }
        .into());
    }
    if running.kill(def.id) {
        how = "la había levantado Cockpit";
    } else if ready(def) {
        stop_foreign(def)?;
        how = "la había levantado una terminal";
    }
    let _ = app.emit("cockpit-app", serde_json::json!({ "id": def.id, "state": "restarting" }));
    // Se espera a que suelte el puerto, para no ver «ya contesta» con el servidor viejo.
    for _ in 0..50 {
        if !def.ready.iter().any(|hp| answers(hp)) {
            break;
        }
        thread::sleep(Duration::from_millis(200));
    }
    running.watched.lock().unwrap().insert(def.id, 1);
    running.forget_launches(def.id); // lo pidió alguien: no espera
    running.ensure(def);
    Ok(format!("{}: {how}; arrancando de nuevo", def.name))
}

// Apaga la copia que levantó otro (una terminal), sólo si el líder de su grupo de procesos es el `make <target>` de esta
// app: el grupo que escucha en su puerto, nunca un patrón ni «lo que esté en el puerto».
fn stop_foreign(def: &AppDef) -> Result<(), String> {
    let Start::Make(target) = def.start else { return Err(format!("{} no se levanta con make", def.name)) };
    let group = owner_group(def).ok_or_else(|| format!("no encontré quién escucha en {}", def.ready.join(" · ")))?;
    let leader = Command::new("/bin/ps")
        .args(["-o", "command=", "-p", &group.to_string()])
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
        .unwrap_or_default();
    if !runs_make(&leader, target) {
        return Err(format!(
            "{} la levantó otro proceso (grupo {group}, no es `make {target}`): apagala vos y Cockpit la vuelve a levantar",
            def.name
        ));
    }
    let _ = Command::new("/bin/kill").args(["-TERM", &format!("-{group}")]).status();
    Ok(())
}

/* EL SERVIDOR DE CADA APP, PRENDIDO O APAGADO (Miguel, 2026-12-17: «apagar el servidor de Tempo, que casi no miro, y
   dejar otros prendidos de fondo»). Es aparte de verla en la barra (el ojo, `cockpit.hidden-apps` en la carcasa).
   - Prendido: corre siempre. Una app con LaunchAgent queda cargada en launchd (anda también con Cockpit cerrado); una
     sin él la levanta Cockpit al arrancar y el vigilante la vuelve a levantar si se cae.
   - Apagado: se apaga ya (la copia de Cockpit, su LaunchAgent con `launchctl bootout` —el plist queda: prenderla lo
     vuelve a cargar— y la de una terminal si es su `make`), y Cockpit no la levanta al arrancar. Abrirla en la barra
     la levanta igual mientras Cockpit siga abierto, porque verla necesita su servidor; un CLI que la pida (`bin/cockpit
     ensure`) también.
   Se guarda en ~/.config/creditop-cockpit/servers.json (`{ "<id>": true|false }`); sin entrada vale lo de antes: las
   de fondo prendidas si su plist está instalado, las demás apagadas. El chat no se apaga: junta el historial y avisa. */
fn servers_path() -> Option<PathBuf> {
    std::env::var("HOME").ok().map(|h| PathBuf::from(h).join(".config/creditop-cockpit/servers.json"))
}

fn servers() -> HashMap<String, bool> {
    servers_path()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_server(id: &str, on: bool) -> Result<(), String> {
    let path = servers_path().ok_or("no sé dónde guardar: falta HOME")?;
    let mut all = servers();
    all.insert(id.to_string(), on);
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let body = serde_json::to_string_pretty(&all).map_err(|e| e.to_string())?;
    std::fs::write(&path, body + "\n").map_err(|e| format!("guardar {}: {e}", path.display()))
}

fn agent_plist(label: &str) -> Option<PathBuf> {
    std::env::var("HOME").ok().map(|h| PathBuf::from(h).join(format!("Library/LaunchAgents/{label}.plist")))
}

fn agent_installed(def: &AppDef) -> bool {
    def.agent.and_then(agent_plist).is_some_and(|p| p.exists())
}

fn server_on(def: &AppDef) -> bool {
    matches!(def.start, Start::Sidecar | Start::Internal) || servers().get(def.id).copied().unwrap_or_else(|| agent_installed(def))
}

fn gui_domain() -> String {
    let uid = Command::new("/usr/bin/id")
        .arg("-u")
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();
    format!("gui/{uid}")
}

fn agent_loaded(label: &str) -> bool {
    Command::new("/bin/launchctl")
        .args(["print", &format!("{}/{label}", gui_domain())])
        .output()
        .is_ok_and(|o| o.status.success())
}

// Carga o descarga el LaunchAgent de la app. `Ok(false)`: no tiene, o su plist no está instalado.
fn set_agent(def: &AppDef, on: bool) -> Result<bool, String> {
    let Some(label) = def.agent else { return Ok(false) };
    let Some(plist) = agent_plist(label).filter(|p| p.exists()) else { return Ok(false) };
    if agent_loaded(label) == on {
        return Ok(true);
    }
    let verb = if on { "bootstrap" } else { "bootout" };
    let out = Command::new("/bin/launchctl")
        .args([verb, &gui_domain(), &plist.to_string_lossy()])
        .output()
        .map_err(|e| format!("launchctl: {e}"))?;
    if out.status.success() || agent_loaded(label) == on {
        Ok(true)
    } else {
        Err(format!("launchctl {verb} {label}: {}", String::from_utf8_lossy(&out.stderr).trim()))
    }
}

fn set_server(app: &tauri::AppHandle, def: &'static AppDef, on: bool) -> Result<String, String> {
    if matches!(def.start, Start::Internal) {
        return Err(format!("{} viene adentro de Cockpit: anda mientras Cockpit esté abierto", def.name));
    }
    if matches!(def.start, Start::Sidecar) {
        return Err("el chat queda siempre prendido: junta el historial y avisa aunque no lo mires".into());
    }
    save_server(def.id, on)?;
    usage::app_event("server", def.id, serde_json::json!({ "on": on }));
    let running = app.state::<Running>();
    if on {
        if set_agent(def, true)? {
            return Ok(format!("{}: prendida de fondo (la cuida macOS, también con Cockpit cerrado)", def.name));
        }
        running.watch(def.id);
        running.forget_launches(def.id);
        running.ensure(def);
        return Ok(format!("{}: prendida; Cockpit la mantiene arriba", def.name));
    }
    // Apagar: primero que nadie la vuelva a levantar (el vigilante, la carcasa), después cada copia.
    running.unwatch(def.id);
    let _ = app.emit("cockpit-app", serde_json::json!({ "id": def.id, "state": "off" }));
    let mut what = Vec::new();
    if running.kill(def.id) {
        what.push("la copia de Cockpit");
    }
    if set_agent(def, false)? {
        what.push("el servicio de fondo");
    }
    for _ in 0..15 {
        if !def.ready.iter().any(|hp| answers(hp)) {
            break;
        }
        thread::sleep(Duration::from_millis(200));
    }
    if def.ready.iter().any(|hp| answers(hp)) {
        stop_foreign(def).map_err(|e| format!("quedó apagada para Cockpit, pero sigue arriba: {e}"))?;
        what.push("la de una terminal");
    }
    Ok(if what.is_empty() {
        format!("{}: apagada (ya no corría)", def.name)
    } else {
        format!("{}: apagada ({})", def.name, what.join(", "))
    })
}

// Al arrancar, cada servidor como quedó elegido (ver `server_on`). En otro hilo: launchctl y los `make` tardan.
fn apply_servers(running: Running) {
    for def in APPS.iter().filter(|a| !matches!(a.start, Start::Sidecar | Start::Internal)) {
        let on = server_on(def);
        match set_agent(def, on) {
            Ok(true) => continue, // lo cuida launchd
            Ok(false) => {}
            Err(e) => eprintln!("cockpit: {}: {e}", def.id),
        }
        if on {
            running.watch(def.id);
            running.ensure(def);
        }
    }
}

// El grupo de procesos de quien escucha en el primer puerto de la app (sólo LISTEN: un cliente conectado no cuenta).
fn owner_group(def: &AppDef) -> Option<i32> {
    let port = def.ready.first()?.rsplit(':').next()?;
    let out = Command::new("/usr/sbin/lsof").args(["-nP", &format!("-iTCP:{port}"), "-sTCP:LISTEN", "-t"]).output().ok()?;
    let pid = String::from_utf8_lossy(&out.stdout).lines().next()?.trim().to_string();
    let out = Command::new("/bin/ps").args(["-o", "pgid=", "-p", &pid]).output().ok()?;
    String::from_utf8_lossy(&out.stdout).trim().parse().ok()
}

// ¿El comando del líder corre `make <target>`? `make tablero` sí; `make tablero-db` o `make tableros` no.
fn runs_make(command: &str, target: &str) -> bool {
    let needle = format!("make {target}");
    command.match_indices(&needle).any(|(i, _)| {
        let before = command[..i].chars().last();
        let after = command[i + needle.len()..].chars().next();
        !matches!(before, Some(c) if c.is_alphanumeric() || c == '-' || c == '_')
            && !matches!(after, Some(c) if c.is_alphanumeric() || c == '-' || c == '_')
    })
}

// Para la configuración (el modal del engranaje): qué apps están arriba, y reiniciar una (lo mismo que
// `bin/cockpit restart`, con sus mismas guardas).
#[derive(Serialize)]
struct AppState {
    id: &'static str,
    ready: bool,
    started: bool,
    ports: &'static [&'static str],
    // Cuáles de sus puertos contestan (una de fondo puede tener la API arriba y la interfaz no).
    up: Vec<bool>,
    // Su servidor, prendido o apagado (`server_on`), y si corre de fondo con un LaunchAgent instalado.
    server: bool,
    agent: bool,
    sidecar: bool,
    internal: bool,
}

// Asíncronos y con el trabajo en otro hilo: un comando síncrono corre en el de la ventana, y reiniciar espera hasta
// 10 s a que la app suelte el puerto (Cockpit quedaría congelado).
#[tauri::command]
async fn apps_state(app: tauri::AppHandle) -> Vec<AppState> {
    tauri::async_runtime::spawn_blocking(move || {
        let running = app.state::<Running>();
        APPS.iter()
            .map(|a| AppState {
                id: a.id,
                ready: ready(a),
                started: running.started(a.id),
                ports: a.ready,
                up: a.ready.iter().map(|hp| answers(hp)).collect(),
                server: server_on(a),
                agent: agent_installed(a),
                sidecar: matches!(a.start, Start::Sidecar),
                internal: matches!(a.start, Start::Internal),
            })
            .collect()
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
async fn set_app_server(id: String, on: bool, app: tauri::AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let def = APPS.iter().find(|a| a.id == id).ok_or_else(|| format!("no hay app «{id}»"))?;
        set_server(&app, def, on)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn restart_app(id: String, app: tauri::AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let def = APPS.iter().find(|a| a.id == id).ok_or_else(|| format!("no hay app «{id}»"))?;
        restart(&app, def)
    })
    .await
    .map_err(|e| e.to_string())?
}

// EL MODELO DE SEGUNDO PLANO (el engranaje → «Modelo»): el que usa lo que corre solo, agendado o a ciertas horas.
// Cockpit no lo implementa: corre `bin/pg model info --json` y `bin/pg model set <m>` (cmd/pg/model.go), que guardan
// y leen ~/.config/creditop-cockpit/settings.json (lib/cockpit/settings.go). Así lo que corre sin Cockpit abierto
// lee lo mismo que se eligió acá.
fn run_pg(args: &[&str]) -> Result<String, String> {
    let root = std::fs::canonicalize(ROOT).map_err(|e| format!("la raíz de my-tools ({ROOT}): {e}"))?;
    let out = Command::new(root.join("bin").join("pg"))
        .args(args)
        .current_dir(&root)
        .env("PATH", user_path()).env("MY_TOOLS_USAGE", "off")
        .output()
        .map_err(|e| format!("bin/pg: {e}"))?;
    let stdout = String::from_utf8_lossy(&out.stdout).into_owned();
    // `model info` sale 1 si el modelo no está listo, pero igual devuelve su JSON: eso es una respuesta, no un error.
    if stdout.trim_start().starts_with('{') || out.status.success() {
        return Ok(stdout);
    }
    Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
}

#[tauri::command]
async fn model_state() -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let raw = run_pg(&["model", "info", "--json"])?;
        serde_json::from_str(&raw).map_err(|e| format!("bin/pg model info: {e}"))
    })
    .await
    .map_err(|e| e.to_string())?
}

// LA SESIÓN DEL PLAYGROUND, para la carcasa: el modal cuando venció y la píldora cuando está por vencer
// (`bin/cockpit session status --json`, cmd/cockpit/session.go). Login corre `playground login` de fondo (abre el
// navegador; Miguel toca «Continuar con Google») y la carcasa pregunta el estado hasta que vuelve.
#[tauri::command]
async fn session_state() -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let root = std::fs::canonicalize(ROOT).map_err(|e| format!("la raíz de my-tools ({ROOT}): {e}"))?;
        let out = Command::new(root.join("bin").join("cockpit"))
            .args(["session", "status", "--json"])
            .current_dir(&root)
            .env("PATH", user_path())
            .env("MY_TOOLS_USAGE", "off") // lo que Cockpit pregunta solo no es uso (bin/lib/usage.sh)
            .output()
            .map_err(|e| format!("bin/cockpit: {e}"))?;
        serde_json::from_slice(&out.stdout).map_err(|e| format!("bin/cockpit session status: {e}"))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn session_login() {
    run_cockpit_cli(&["session", "login"]);
}

#[tauri::command]
async fn set_model(model: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || run_pg(&["model", "set", &model]).map(|_| ()))
        .await
        .map_err(|e| e.to_string())?
}

// La app al frente, que la carcasa avisa al cambiar: la lee `status` del puerto de control.
#[derive(Default)]
struct Current(Mutex<String>);

// FRENAR: con el botón del panel «Claude», el hook `cockpit` niega cada herramienta que Claude intente usar (menos
// `bin/cockpit`, para que pueda contar que paró). Se levanta con «Reanudar» o cuando Miguel le escribe a Claude
// (hook en UserPromptSubmit). Lo que ya estaba corriendo termina: se corta lo siguiente, no un proceso a la mitad.
//
// POR SESIÓN (2026-11-18): se frena una sesión de Claude, no todas. Antes era un sí/no global: con dos sesiones, Frenar
// las paraba a las dos, y escribirle a cualquiera reanudaba también a la otra. `ALL` («*») sigue existiendo para
// «frenar todas», también las que todavía no hablaron; reanudar sin sesión las suelta a todas.
#[derive(Default)]
struct Stopped(Mutex<std::collections::HashSet<String>>);

const ALL: &str = "*";

fn is_stopped(app: &tauri::AppHandle, session: &str) -> bool {
    let state = app.state::<Stopped>();
    let s = state.0.lock().unwrap();
    s.contains(ALL) || (!session.is_empty() && s.contains(session))
}

fn stopped_list(app: &tauri::AppHandle) -> Vec<String> {
    let state = app.state::<Stopped>();
    let mut list: Vec<String> = state.0.lock().unwrap().iter().cloned().collect();
    list.sort();
    list
}

// session vacía: todas. Reanudar UNA mientras están todas frenadas no se puede expresar con un conjunto, así que
// «todas» se reanuda entero (es lo que pasaba antes) y se dice en el panel.
fn set_stop(app: &tauri::AppHandle, stopped: bool, session: &str, by: &str) {
    let changed = {
        let state = app.state::<Stopped>();
        let mut s = state.0.lock().unwrap();
        let key = if session.is_empty() { ALL } else { session };
        if stopped {
            s.insert(key.to_string())
        } else if session.is_empty() || s.contains(ALL) {
            let had = !s.is_empty();
            s.clear();
            had
        } else {
            s.remove(key)
        }
    };
    if changed {
        let _ = app.emit(
            "cockpit-activity",
            serde_json::json!({ "kind": "stop", "stopped": stopped, "text": by, "session": session, "list": stopped_list(app) }),
        );
    }
}

#[tauri::command]
fn set_stopped(stopped: bool, session: Option<String>, app: tauri::AppHandle) {
    let session = session.unwrap_or_default();
    set_stop(&app, stopped, &session, if stopped { "frenado desde Cockpit" } else { "reanudado desde Cockpit" });
}

#[tauri::command]
fn set_current(id: String, current: State<'_, Current>) {
    usage::set_current(&id);
    guard::viewed(&id);
    *current.0.lock().unwrap() = id;
}

// ── EL PUERTO DE CONTROL ────────────────────────────────────────────────────────────────────────────────────────
const CONTROL_ADDR: &str = "127.0.0.1:5209";

fn control_path() -> Option<PathBuf> {
    Some(PathBuf::from(std::env::var("HOME").ok()?).join(".config/creditop-cockpit/control.json"))
}

// Una llave nueva en cada arranque: 32 caracteres hex de /dev/urandom.
fn new_token() -> String {
    use std::io::Read;
    let mut buf = [0u8; 16];
    if let Ok(mut f) = std::fs::File::open("/dev/urandom") {
        let _ = f.read_exact(&mut buf);
    }
    buf.iter().map(|b| format!("{b:02x}")).collect()
}

fn write_control(token: &str) {
    let Some(path) = control_path() else { return };
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let body = serde_json::json!({ "port": 5209, "token": token }).to_string();
    use std::os::unix::fs::OpenOptionsExt;
    if let Ok(mut f) = OpenOptions::new().create(true).write(true).truncate(true).mode(0o600).open(&path) {
        use std::io::Write;
        let _ = f.write_all(body.as_bytes());
    }
}

fn remove_control() {
    if let Some(path) = control_path() {
        let _ = std::fs::remove_file(path);
    }
}

fn json_response(status: u16, body: serde_json::Value) -> tiny_http::Response<std::io::Cursor<Vec<u8>>> {
    tiny_http::Response::from_string(body.to_string())
        .with_status_code(status)
        .with_header("content-type: application/json".parse::<tiny_http::Header>().unwrap())
}

// Un texto para el panel: sin saltos raros y con tope, que el panel no es un log entero.
fn clip(s: &str, max: usize) -> String {
    let s: String = s.chars().filter(|c| !c.is_control() || *c == '\n').collect();
    if s.chars().count() <= max { s } else { s.chars().take(max).collect::<String>() + "…" }
}

fn control_server(app: tauri::AppHandle, token: String) {
    let Ok(server) = tiny_http::Server::http(CONTROL_ADDR) else { return };
    for mut req in server.incoming_requests() {
        let authorized = req.headers().iter().any(|h| h.field.equiv("x-cockpit-token") && h.value.as_str() == token);
        if !authorized {
            let _ = req.respond(json_response(401, serde_json::json!({ "error": "falta la llave de Cockpit" })));
            continue;
        }
        let mut body = String::new();
        let _ = std::io::Read::read_to_string(req.as_reader(), &mut body);
        let input: serde_json::Value = serde_json::from_str(&body).unwrap_or(serde_json::Value::Null);
        let text = |key: &str, max: usize| clip(input.get(key).and_then(|v| v.as_str()).unwrap_or(""), max);
        let reply = match (req.method().as_str(), req.url()) {
            ("GET", "/status") => {
                let running = app.state::<Running>();
                let apps: Vec<_> = APPS
                    .iter()
                    .map(|a| serde_json::json!({ "id": a.id, "name": a.name, "ready": ready(a), "started": running.started(a.id), "server": server_on(a) }))
                    .collect();
                let current = app.state::<Current>().0.lock().unwrap().clone();
                let list = stopped_list(&app);
                json_response(200, serde_json::json!({ "current": current, "apps": apps, "stopped": !list.is_empty(), "stoppedSessions": list }))
            }
            // ¿Están TODAS frenadas? (lo de antes; el hook viejo lo sigue entendiendo.)
            ("GET", "/stop") => json_response(200, serde_json::json!({ "stopped": is_stopped(&app, "") })),
            // ¿Está frenada ESTA sesión? Lo pregunta el hook antes de cada herramienta.
            ("POST", "/stop/check") => {
                let session = text("session", 80);
                json_response(200, serde_json::json!({ "stopped": is_stopped(&app, &session) }))
            }
            ("POST", "/stop") => {
                let stopped = input.get("stopped").and_then(|v| v.as_bool()).unwrap_or(false);
                let by = text("by", 80);
                let session = text("session", 80);
                set_stop(&app, stopped, &session, if by.is_empty() { if stopped { "frenado" } else { "reanudado" } } else { &by });
                json_response(200, serde_json::json!({ "stopped": stopped }))
            }
            ("POST", "/open") => {
                let id = text("app", 40);
                let route = text("route", 300);
                if APPS.iter().any(|a| a.id == id) {
                    show_main(&app);
                    open_in_shell(&app, &id, &route);
                    let _ = app.emit("cockpit-activity", serde_json::json!({ "kind": "open", "app": id, "text": route, "session": text("session", 40) }));
                    json_response(200, serde_json::json!({ "ok": true }))
                } else {
                    let ids: Vec<_> = APPS.iter().map(|a| a.id).collect();
                    json_response(404, serde_json::json!({ "error": format!("no hay app «{id}»: {}", ids.join(", ")) }))
                }
            }
            // ENSURE: que la app esté arriba, sin traerla al frente ni tocar una que ya anda. Es lo que usa un CLI
            // (bin/wally, bin/jarvis) cuando su API no contesta: una app oculta o que nadie abrió todavía.
            ("POST", "/ensure") => {
                let id = text("app", 40);
                match APPS.iter().find(|a| a.id == id) {
                    None => {
                        let ids: Vec<_> = APPS.iter().map(|a| a.id).collect();
                        json_response(404, serde_json::json!({ "error": format!("no hay app «{id}»: {}", ids.join(", ")) }))
                    }
                    Some(def) => {
                        let running = app.state::<Running>();
                        running.watch(def.id);
                        let was_ready = ready(def);
                        if !was_ready {
                            running.forget_launches(def.id); // lo pidió alguien: no espera
                            running.ensure(def);
                        }
                        json_response(200, serde_json::json!({ "ok": true, "ready": was_ready, "name": def.name }))
                    }
                }
            }
            ("POST", "/restart") => {
                let id = text("app", 40);
                match APPS.iter().find(|a| a.id == id) {
                    None => {
                        let ids: Vec<_> = APPS.iter().map(|a| a.id).collect();
                        json_response(404, serde_json::json!({ "error": format!("no hay app «{id}»: {}", ids.join(", ")) }))
                    }
                    Some(def) => match restart(&app, def) {
                        Ok(text) => {
                            let _ = app.emit("cockpit-activity", serde_json::json!({ "kind": "say", "text": format!("↻ {text}"), "session": "" }));
                            json_response(200, serde_json::json!({ "ok": true, "text": text }))
                        }
                        Err(e) => json_response(409, serde_json::json!({ "error": e })),
                    },
                }
            }
            // SERVER: prender o apagar el servidor de una app (lo mismo que su interruptor en el engranaje → Apps).
            ("POST", "/server") => {
                let id = text("app", 40);
                let on = match text("state", 5).as_str() {
                    "on" => Some(true),
                    "off" => Some(false),
                    _ => None,
                };
                match (APPS.iter().find(|a| a.id == id), on) {
                    (None, _) => {
                        let ids: Vec<_> = APPS.iter().map(|a| a.id).collect();
                        json_response(404, serde_json::json!({ "error": format!("no hay app «{id}»: {}", ids.join(", ")) }))
                    }
                    (Some(_), None) => json_response(400, serde_json::json!({ "error": "state: on u off" })),
                    (Some(def), Some(on)) => match set_server(&app, def, on) {
                        Ok(text) => {
                            let _ = app.emit("cockpit-servers", serde_json::json!({ "id": def.id, "server": on }));
                            json_response(200, serde_json::json!({ "ok": true, "text": text }))
                        }
                        Err(e) => json_response(409, serde_json::json!({ "error": e })),
                    },
                }
            }
            ("POST", "/say") => {
                let _ = app.emit("cockpit-activity", serde_json::json!({ "kind": "say", "text": text("text", 600), "session": text("session", 40) }));
                json_response(200, serde_json::json!({ "ok": true }))
            }
            ("POST", "/activity") => {
                let kind = text("kind", 10);
                if !matches!(kind.as_str(), "start" | "end") {
                    json_response(400, serde_json::json!({ "error": "kind: start o end" }))
                } else {
                    // A dónde «seguir a Claude» llevaría (sólo una app conocida, y la ruta con los caracteres de una ruta).
                    let target = text("app", 40);
                    let target = if APPS.iter().any(|a| a.id == target) { target } else { String::new() };
                    let route: String = text("route", 300).chars().filter(|c| c.is_ascii_alphanumeric() || "#/@._%-+:?=&".contains(*c)).collect();
                    usage::tool(&kind, &text("id", 80), serde_json::json!({
                        "tool": text("tool", 60), "text": text("text", 160), "key": text("key", 80), "app": target, "session": text("session", 40),
                    }), input.get("ok").and_then(|v| v.as_bool()));
                    let _ = app.emit("cockpit-activity", serde_json::json!({
                        "kind": kind, "id": text("id", 80), "session": text("session", 40), "tool": text("tool", 60),
                        "text": text("text", 300), "ok": input.get("ok").and_then(|v| v.as_bool()),
                        "app": target, "route": route,
                    }));
                    json_response(200, serde_json::json!({ "ok": true }))
                }
            }
            _ => json_response(404, serde_json::json!({ "error": "rutas: GET /status · /stop · POST /open · /ensure · /restart · /server · /say · /activity · /stop" })),
        };
        let _ = req.respond(reply);
    }
}

fn show_main(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

// `bin/cockpit <args>` de fondo, con su salida en ~/Library/Logs/cockpit-session.log.
fn run_cockpit_cli(args: &[&str]) {
    let Ok(root) = std::fs::canonicalize(ROOT) else { return };
    let log = dirs_log("cockpit-session.log");
    let out = OpenOptions::new().create(true).append(true).open(&log).ok();
    let mut cmd = Command::new(root.join("bin").join("cockpit"));
    cmd.args(args).current_dir(&root).env("PATH", user_path()).env("MY_TOOLS_USAGE", "off").stdin(Stdio::null());
    if let Some(f) = out {
        if let Ok(f2) = f.try_clone() {
            cmd.stdout(f).stderr(f2);
        }
    }
    if let Ok(mut child) = cmd.spawn() {
        thread::spawn(move || {
            let _ = child.wait();
        });
    }
}

fn dirs_log(name: &str) -> PathBuf {
    PathBuf::from(std::env::var("HOME").unwrap_or_default()).join("Library").join("Logs").join(name)
}

// LOS AVISOS (la campana y el engranaje → «Avisos»): Cockpit no los implementa. Los manda lib/notice (Go), desde cada
// herramienta y también con Cockpit cerrado; acá sólo se leen y se editan con `bin/cockpit notices … --json`
// (cmd/cockpit/notices.go), así hay UNA implementación y la consola dice lo mismo que la campana.
fn run_cockpit_json(args: &[&str]) -> Result<serde_json::Value, String> {
    let root = std::fs::canonicalize(ROOT).map_err(|e| format!("la raíz de my-tools ({ROOT}): {e}"))?;
    let out = Command::new(root.join("bin").join("cockpit"))
        .args(args)
        .current_dir(&root)
        .env("PATH", user_path()).env("MY_TOOLS_USAGE", "off")
        .output()
        .map_err(|e| format!("bin/cockpit: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    serde_json::from_slice(&out.stdout).map_err(|e| format!("bin/cockpit {}: {e}", args.join(" ")))
}

#[tauri::command]
async fn notices_state() -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(|| run_cockpit_json(&["notices", "--json", "--limit", "300"]))
        .await
        .map_err(|e| e.to_string())?
}

// Abrir la bandeja la marca leída.
#[tauri::command]
async fn notices_read() -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(|| run_cockpit_json(&["notices", "--json", "--limit", "300", "--read"]))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn notices_save(settings: serde_json::Value) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || run_cockpit_json(&["notices", "settings", "--set", &settings.to_string()]))
        .await
        .map_err(|e| e.to_string())?
}

// Borrar el historial de la campana (el botón de la papelera, después de confirmar): devuelve la bandeja vacía.
#[tauri::command]
async fn notices_clear() -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(|| run_cockpit_json(&["notices", "clear", "--json"]))
        .await
        .map_err(|e| e.to_string())?
}

// El aviso de prueba sale por el avisador de Cockpit: la primera vez, macOS pide su permiso.
#[tauri::command]
fn notices_test() {
    run_cockpit_cli(&["notify", "--test"]);
}

fn notices_inbox() -> PathBuf {
    let dir = std::env::var("MY_TOOLS_NOTICES_DIR").map(PathBuf::from).unwrap_or_else(|_| {
        PathBuf::from(std::env::var("HOME").unwrap_or_default()).join("Library/Application Support/creditop-my-tools/notices")
    });
    dir.join("inbox.jsonl")
}

// El vigía de la bandeja: cuando cambia el archivo (un aviso nuevo de cualquier herramienta), le avisa a la carcasa
// («cockpit-notices»), que vuelve a leerla. Mirar la fecha cada 2 s no cuesta nada.
fn notices_watch(app: tauri::AppHandle) {
    let mut last = None;
    loop {
        let now = std::fs::metadata(notices_inbox()).and_then(|m| m.modified()).ok();
        if now.is_some() && now != last {
            if last.is_some() {
                let _ = app.emit("cockpit-notices", serde_json::json!({}));
            }
            last = now;
        }
        thread::sleep(Duration::from_secs(2));
    }
}

// LA SESIÓN DEL PLAYGROUND: cada 10 min (la primera al minuto de abrir), `bin/cockpit session check`, que avisa si vence
// en menos de una hora (cmd/cockpit/session.go). Sólo mientras Cockpit está abierto, a propósito: cerrado, no se trabaja.
fn session_watch() {
    thread::sleep(Duration::from_secs(60));
    loop {
        run_cockpit_cli(&["session", "check"]);
        thread::sleep(Duration::from_secs(600));
    }
}

// LO QUE LLEVA DÍAS SIN USO: cada hora (la primera a los 10 min, cuando el monitor ya midió), `bin/cockpit top
// --notify`, que avisa en la campana lo que lleva 3 días o más sin uso, una vez por cosa (cmd/cockpit/idle_notice.go).
fn idle_watch() {
    thread::sleep(Duration::from_secs(600));
    loop {
        run_cockpit_cli(&["top", "--notify"]);
        thread::sleep(Duration::from_secs(3600));
    }
}

// Un enlace `cockpit://<app>/#/<ruta>`: la ventana al frente y la carcasa a esa app y ruta.
fn open_link(app: &tauri::AppHandle, url: &tauri::Url) {
    // `cockpit://session/login`: lo abre el aviso de que vence la sesión del playground. Corre `playground login` (el
    // navegador, un clic en Google) sin traer Cockpit al frente.
    if url.host_str() == Some("session") && url.path() == "/login" {
        run_cockpit_cli(&["session", "login"]);
        return;
    }
    show_main(app);
    // `cockpit://cockpit/`: el aviso de prueba (o uno de Cockpit mismo) abre la bandeja.
    if url.host_str() == Some("cockpit") {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.eval("window.cockpitOpenNotices && window.cockpitOpenNotices()");
        }
        return;
    }
    let Some(id) = url.host_str().and_then(|h| APPS.iter().find(|a| a.id == h)).map(|a| a.id) else { return };
    usage::app_event("link", id, serde_json::json!({}));
    let route = url.fragment().map(|h| format!("#{h}")).unwrap_or_default();
    open_in_shell(app, id, &route);
}

/* LOS ARCHIVOS QUE ABRE macOS (Miguel, 2026-12-18: «que Code sea la predeterminada para abrir archivos de texto,
   código…»). Cockpit declara en su Info.plist que edita texto y código (`fileAssociations` de tauri.conf.json) y
   `bin/cockpit editor on` lo deja como la app de esos tipos. Un doble clic en el Finder llega como `RunEvent::Opened`
   con `file://…`: cada ruta va a una cola y la carcasa la toma (`take_opened_files`) para llevar a Code a
   `#/open?path=<ruta>`. La cola es porque con Cockpit cerrado el evento llega antes de que la carcasa cargue. */
static OPENED: Mutex<Vec<String>> = Mutex::new(Vec::new());

// La ruta de Code para un archivo: todo lo que no es letra, número, `/ . _ -` va con `%XX` (pasa el filtro del eval).
fn open_route(path: &std::path::Path) -> String {
    let mut out = String::from("#/open?path=");
    for b in path.to_string_lossy().bytes() {
        if b.is_ascii_alphanumeric() || b"/._-".contains(&b) {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

fn opened_files(app: &tauri::AppHandle, urls: &[tauri::Url]) {
    let routes: Vec<String> = urls.iter().filter(|u| u.scheme() == "file").filter_map(|u| u.to_file_path().ok()).map(|p| open_route(&p)).collect();
    if routes.is_empty() {
        return;
    }
    usage::app_event("link", "repos", serde_json::json!({ "files": routes.len() }));
    OPENED.lock().unwrap().extend(routes);
    show_main(app);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.eval("window.cockpitTakeOpened && window.cockpitTakeOpened()");
    }
}

#[tauri::command]
fn take_opened_files() -> Vec<String> {
    std::mem::take(&mut *OPENED.lock().unwrap())
}

// La carcasa a esa app y ruta (`#…` o `/…`). La ruta va filtrada: entra a un `eval`.
fn open_in_shell(app: &tauri::AppHandle, id: &str, route: &str) {
    let route: String = route
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || "#/@._%-+:?=&".contains(*c))
        .collect();
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.eval(format!("window.cockpitOpen && window.cockpitOpen('{id}', '{route}')"));
    }
}

fn main() {
    // Si a Cockpit lo abrió una sesión de Claude (`make cockpit` corre `open` desde su shell), hereda su entorno, y con
    // él el id de esa sesión: todo lo que levanta (las apps, la terminal de Code) pasaría por esa sesión (el historial
    // de uso lo contaba como Claude, y un `bin/chat watch` escrito en la terminal la suscribía a ella). Medido el
    // 2026-12-17. Se saca antes de levantar nada.
    for (key, _) in std::env::vars_os() {
        if key.to_str().is_some_and(|k| k.starts_with("CLAUDE_CODE_") || k == "CLAUDECODE") {
            std::env::remove_var(&key);
        }
    }
    let running = Running { children: Arc::default(), path: Arc::new(user_path()), watched: Arc::default(), sidecar_down: Arc::default(), launches: Arc::default() };
    // El monitor: mide desde ya (aunque no lo abras, para su historial) y sirve su página en monitor::ADDR.
    {
        let children = running.children.clone();
        let pids = Arc::new(move || {
            children.lock().unwrap().iter().filter_map(|(id, c)| {
                let name = APPS.iter().find(|a| a.id == *id).map(|a| a.name)?;
                Some((c.id(), name.to_string()))
            }).collect::<HashMap<u32, String>>()
        });
        let apps = APPS.iter().filter(|a| !a.dir.is_empty()).map(|a| (a.id.to_string(), a.name.to_string(), a.dir.to_string())).collect();
        monitor::Monitor::new(apps, user_path(), pids).start();
    }
    // El chat, ya: aunque no lo abras, junta el historial y avisa. Si se cae, se vuelve a levantar.
    let chat = &APPS[0];
    running.ensure(chat);
    {
        let running = running.clone();
        thread::spawn(move || loop {
            thread::sleep(Duration::from_secs(5));
            running.ensure(&APPS[0]);
        });
    }
    let on_exit = running.clone();
    let watching = running.clone();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .manage(running)
        .manage(Current::default())
        .manage(Stopped::default())
        .invoke_handler(tauri::generate_handler![apps, ensure_app, set_current, set_stopped, apps_state, restart_app, set_app_server, model_state, set_model, session_state, session_login, notices_state, notices_read, notices_save, notices_clear, notices_test, take_opened_files])
        .setup(|app| {
            usage::started();
            usage::watch_idle();
            // El puerto de control, con una llave nueva en cada arranque.
            let token = new_token();
            write_control(&token);
            {
                let handle = app.handle().clone();
                thread::spawn(move || control_server(handle, token));
            }
            {
                let handle = app.handle().clone();
                thread::spawn(move || watchdog(handle, watching));
            }
            thread::spawn(session_watch);
            thread::spawn(idle_watch);
            // Lo que el guardián puede pedirle a Cockpit cuando la Mac está corta de memoria (guard.rs, regla 3).
            {
                let (h1, h2) = (app.handle().clone(), app.handle().clone());
                let r1 = app.state::<Running>().inner().clone();
                let r2 = r1.clone();
                guard::set_hooks(guard::Hooks {
                    stop_app: Box::new(move |id| {
                        r1.unwatch(id);
                        let stopped = r1.kill(id);
                        let _ = h1.emit("cockpit-app", serde_json::json!({ "id": id, "state": "off" }));
                        stopped
                    }),
                    launched: Box::new(move || {
                        r2.children.lock().unwrap().keys().filter(|id| APPS.iter().any(|a| a.id == **id && !matches!(a.start, Start::Sidecar | Start::Internal))).map(|id| id.to_string()).collect()
                    }),
                    release_panes: Box::new(move |minutes| {
                        let _ = h2.emit("cockpit-release", serde_json::json!({ "minutes": minutes }));
                    }),
                });
            }
            {
                let running = app.state::<Running>().inner().clone();
                thread::spawn(move || apply_servers(running));
            }
            {
                let handle = app.handle().clone();
                thread::spawn(move || notices_watch(handle));
            }
            let handle = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Cockpit")
                .inner_size(1320.0, 840.0)
                .min_inner_size(420.0, 480.0)
                // El micrófono, para dictar en el chat (Whisper corre en esta máquina): sí. La cámara y lo demás: no.
                // macOS además pregunta una vez por el micrófono (NSMicrophoneUsageDescription, src-tauri/Info.plist).
                .on_permission_request(|_, kind| match kind {
                    tauri::webview::PermissionKind::Microphone => tauri::webview::PermissionResponse::Allow,
                    _ => tauri::webview::PermissionResponse::Deny,
                })
                // Un enlace que abre ventana nueva, de cualquier app: a tu navegador.
                .on_new_window(move |url, _| {
                    if matches!(url.scheme(), "http" | "https" | "mailto") {
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    NewWindowResponse::Deny
                })
                .build()?;
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                let handle = app.handle().clone();
                app.deep_link().on_open_url(move |event| {
                    for url in event.urls() {
                        open_link(&handle, &url);
                    }
                });
            }
            // Se reescribe en cada arranque: si movés la app, el arranque apunta a donde está ahora.
            #[cfg(not(debug_assertions))]
            {
                use tauri_plugin_autostart::ManagerExt;
                let _ = app.autolaunch().enable();
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::Focused(focused) = event {
                if window.label() == "main" {
                    usage::set_focused(*focused);
                }
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("no arrancó Cockpit");

    app.run(move |handle, event| match event {
        RunEvent::Reopen { .. } => show_main(handle),
        #[cfg(target_os = "macos")]
        RunEvent::Opened { urls } => opened_files(handle, &urls),
        RunEvent::Exit => {
            usage::close();
            remove_control();
            on_exit.stop_all();
        }
        _ => {}
    });
}

#[cfg(test)]
mod tests {
    use super::runs_make;

    #[test]
    fn runs_make_only_matches_the_exact_target() {
        assert!(runs_make("/usr/bin/make tablero", "tablero"));
        assert!(runs_make("/bin/zsh -c eval 'make tablero' < /dev/null", "tablero"));
        assert!(!runs_make("/usr/bin/make tablero-db SQL=x", "tablero"));
        assert!(!runs_make("/usr/bin/make tableros", "tablero"));
        assert!(!runs_make("node vite", "tablero"));
    }
}
