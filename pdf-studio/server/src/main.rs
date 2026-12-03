//! El servidor de PDF Mapper Studio en Cockpit (:5261, sólo 127.0.0.1). La interfaz (Vue, :5260) le pide por `/api` lo
//! que una página no puede hacer sola, y Claude maneja el estudio por el puente (`bin/studio`) mientras Miguel lo ve.
//!
//! Para la interfaz (la misma Mac; se niega si el pedido viene de otra página):
//!   GET  /api/libreoffice        si hay LibreOffice y Selawik
//!   POST /api/convert?name=N     el Word en el cuerpo → {pdf (base64), accepted_changes, millis}
//!   POST /api/save-file?name=N   los bytes en el cuerpo → el diálogo de guardar de macOS → {path} (o {path: null})
//!   GET  /api/bridge/stream      SSE: `command` (lo que pide Claude) y `activity` (lo que pasa, para el panel de Claude)
//!   POST /api/bridge/reply|state|log
//!   GET  /api/bridge/info        dónde escucha el puente
//!
//! Para Claude (con el token de `.run/remote.json`, en el encabezado `x-studio-token`):
//!   GET  /state     dónde está el estudio (lo último que publicó la interfaz) y si hay una ventana conectada
//!   POST /command   {"cmd": "...", "args": {...}, "timeout": 30} → lo que devuelve la interfaz
//!   GET  /events    la actividad, en vivo (SSE)
//!
//! Los comandos los atiende UNA ventana: la última que se conectó (abrir el estudio en otra pestaña no duplica nada).

mod convert;

use std::collections::HashMap;
use std::convert::Infallible;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use base64::Engine;
use futures_util::Stream;
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::sync::{Mutex, broadcast, mpsc, oneshot};
use tokio_stream::StreamExt;
use tokio_stream::wrappers::{BroadcastStream, ReceiverStream};

const ADDR: &str = "127.0.0.1:5261";
/// De dónde puede venir un pedido de la interfaz (vite, directo o por su proxy).
const UI_ORIGINS: [&str; 2] = ["http://localhost:5260", "http://127.0.0.1:5260"];

struct Bridge {
    token: String,
    next: AtomicU64,
    pending: Mutex<HashMap<u64, oneshot::Sender<Value>>>,
    /// La actividad: a la terminal (`/events`) y al panel de Claude de la interfaz.
    events: broadcast::Sender<Value>,
    state: Mutex<Value>,
    /// Las ventanas conectadas; los comandos van a la última.
    windows: Mutex<Vec<(u64, mpsc::Sender<Value>)>>,
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

impl Bridge {
    fn publish(&self, mut event: Value) {
        if let Some(obj) = event.as_object_mut() {
            obj.insert("at".into(), json!(now_ms()));
        }
        // Sin nadie escuchando, el envío falla: no importa.
        let _ = self.events.send(event);
    }

    /// La ventana que atiende los comandos: la última que se conectó y sigue viva.
    async fn window(&self) -> Option<mpsc::Sender<Value>> {
        let mut w = self.windows.lock().await;
        w.retain(|(_, tx)| !tx.is_closed());
        w.last().map(|(_, tx)| tx.clone())
    }
}

/// Dónde queda `remote.json` (lo lee `bin/studio`): `pdf-studio/.run/`.
fn info_path() -> PathBuf {
    std::env::var_os("STUDIO_RUN_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../.run"))
        .join("remote.json")
}

#[tokio::main]
async fn main() {
    let (events, _) = broadcast::channel(256);
    let bridge = Arc::new(Bridge {
        token: uuid::Uuid::new_v4().simple().to_string(),
        next: AtomicU64::new(1),
        pending: Mutex::new(HashMap::new()),
        events,
        state: Mutex::new(json!({})),
        windows: Mutex::new(Vec::new()),
    });
    let listener = match tokio::net::TcpListener::bind(ADDR).await {
        Ok(l) => l,
        Err(e) => {
            eprintln!("pdf-studio: no se pudo escuchar en {ADDR}: {e} (¿ya está corriendo?)");
            std::process::exit(1);
        }
    };
    let path = info_path();
    let info = json!({ "url": format!("http://{ADDR}"), "token": bridge.token, "pid": std::process::id() });
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Err(e) = std::fs::write(&path, info.to_string()) {
        eprintln!("pdf-studio: no se pudo escribir {}: {e}", path.display());
    }
    let router = Router::new()
        .route("/api/libreoffice", get(libreoffice))
        .route("/api/convert", post(convert_word))
        .route("/api/save-file", post(save_file))
        .route("/api/bridge/stream", get(window_stream))
        .route("/api/bridge/reply", post(window_reply))
        .route("/api/bridge/state", post(window_state))
        .route("/api/bridge/log", post(window_log))
        .route("/api/bridge/info", get(bridge_info))
        .route("/state", get(get_state))
        .route("/command", post(command))
        .route("/events", get(stream_events))
        // Un Word o un .zip de un proyecto entero pasan de los 2 MB de siempre.
        .layer(DefaultBodyLimit::max(200 * 1024 * 1024))
        .with_state(bridge);
    println!("pdf-studio: escuchando en http://{ADDR} (el puente para Claude: {})", path.display());
    if let Err(e) = axum::serve(listener, router).await {
        eprintln!("pdf-studio: el servidor se cayó: {e}");
        std::process::exit(1);
    }
}

fn fail(status: StatusCode, error: impl Into<String>) -> Response {
    (status, Json(json!({ "ok": false, "error": error.into() }))).into_response()
}

/// Un pedido de la interfaz: sin Origin (curl, la propia Mac) o desde la página del estudio. Otra página abierta en el
/// navegador no puede manejar el puente ni escribir archivos.
fn from_ui(headers: &HeaderMap) -> bool {
    match headers.get("origin").and_then(|v| v.to_str().ok()) {
        None => true,
        Some(o) => UI_ORIGINS.contains(&o),
    }
}

// ── Lo que la interfaz no puede hacer sola ───────────────────────────────────

async fn libreoffice(headers: HeaderMap) -> Response {
    if !from_ui(&headers) {
        return fail(StatusCode::FORBIDDEN, "sólo desde el estudio");
    }
    Json(convert::libreoffice_status()).into_response()
}

#[derive(Deserialize)]
struct Named {
    name: String,
}

async fn convert_word(headers: HeaderMap, Query(q): Query<Named>, body: Bytes) -> Response {
    if !from_ui(&headers) {
        return fail(StatusCode::FORBIDDEN, "sólo desde el estudio");
    }
    match convert::convert_to_pdf(q.name, body.to_vec()).await {
        Ok(out) => Json(out).into_response(),
        Err(e) => fail(StatusCode::UNPROCESSABLE_ENTITY, e),
    }
}

/// Guardar un archivo donde elija Miguel, con el diálogo de macOS (osascript): desde Cockpit, un enlace de descarga
/// no deja elegir dónde (ni llega).
async fn save_file(headers: HeaderMap, Query(q): Query<Named>, body: Bytes) -> Response {
    if !from_ui(&headers) {
        return fail(StatusCode::FORBIDDEN, "sólo desde el estudio");
    }
    let name = q.name.replace(['"', '\\', '/'], "_");
    let script = format!(
        "activate\nPOSIX path of (choose file name with prompt \"Guardar\" default name \"{name}\" default location (path to downloads folder))"
    );
    let out = match tokio::process::Command::new("osascript").arg("-e").arg(script).output().await {
        Ok(o) => o,
        Err(e) => return fail(StatusCode::INTERNAL_SERVER_ERROR, format!("no se pudo abrir el diálogo: {e}")),
    };
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        // Cancelar es «User canceled» (-128): no es un error.
        if err.contains("-128") {
            return Json(json!({ "ok": true, "path": null })).into_response();
        }
        return fail(StatusCode::INTERNAL_SERVER_ERROR, format!("el diálogo de guardar falló: {}", err.trim()));
    }
    let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
    match tokio::fs::write(&path, &body).await {
        Ok(()) => Json(json!({ "ok": true, "path": path })).into_response(),
        Err(e) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("no se pudo escribir {path}: {e}")),
    }
}

// ── El puente, del lado de la ventana ────────────────────────────────────────

type EventStream = std::pin::Pin<Box<dyn Stream<Item = Result<Event, Infallible>> + Send>>;

/// La ventana se conecta: le llegan los comandos (si es la última) y la actividad.
async fn window_stream(State(bridge): State<Arc<Bridge>>, headers: HeaderMap) -> Response {
    if !from_ui(&headers) {
        return fail(StatusCode::FORBIDDEN, "sólo desde el estudio");
    }
    let (tx, rx) = mpsc::channel::<Value>(32);
    let id = bridge.next.fetch_add(1, Ordering::Relaxed);
    bridge.windows.lock().await.push((id, tx));
    let commands = ReceiverStream::new(rx).map(|c| Ok(Event::default().event("command").data(c.to_string())));
    let activity = BroadcastStream::new(bridge.events.subscribe())
        .filter_map(|m| m.ok().map(|e| Ok(Event::default().event("activity").data(e.to_string()))));
    let stream: EventStream = Box::pin(commands.merge(activity));
    Sse::new(stream).keep_alive(KeepAlive::default()).into_response()
}

#[derive(Deserialize)]
struct Reply {
    id: u64,
    reply: Value,
}

async fn window_reply(State(bridge): State<Arc<Bridge>>, headers: HeaderMap, Json(r): Json<Reply>) -> Response {
    if !from_ui(&headers) {
        return fail(StatusCode::FORBIDDEN, "sólo desde el estudio");
    }
    if let Some(tx) = bridge.pending.lock().await.remove(&r.id) {
        let _ = tx.send(r.reply);
    }
    Json(json!({ "ok": true })).into_response()
}

/// La interfaz publica dónde está (la ruta, el documento, la página, lo que eligió Miguel).
async fn window_state(State(bridge): State<Arc<Bridge>>, headers: HeaderMap, Json(state): Json<Value>) -> Response {
    if !from_ui(&headers) {
        return fail(StatusCode::FORBIDDEN, "sólo desde el estudio");
    }
    *bridge.state.lock().await = state.clone();
    bridge.publish(json!({ "type": "state", "state": state }));
    Json(json!({ "ok": true })).into_response()
}

#[derive(Deserialize)]
struct Log {
    text: String,
}

/// Algo que hizo Miguel en la interfaz (elegir un campo, cambiar de página): Claude lo ve con `bin/studio watch`.
async fn window_log(State(bridge): State<Arc<Bridge>>, headers: HeaderMap, Json(l): Json<Log>) -> Response {
    if !from_ui(&headers) {
        return fail(StatusCode::FORBIDDEN, "sólo desde el estudio");
    }
    bridge.publish(json!({ "type": "user", "text": l.text }));
    Json(json!({ "ok": true })).into_response()
}

async fn bridge_info(headers: HeaderMap) -> Response {
    if !from_ui(&headers) {
        return fail(StatusCode::FORBIDDEN, "sólo desde el estudio");
    }
    Json(json!({ "url": format!("http://{ADDR}") })).into_response()
}

// ── El puente, del lado de Claude ────────────────────────────────────────────

fn authorized(bridge: &Bridge, headers: &HeaderMap) -> bool {
    headers.get("x-studio-token").and_then(|v| v.to_str().ok()) == Some(bridge.token.as_str())
}

fn denied() -> Response {
    fail(StatusCode::UNAUTHORIZED, "falta el token (x-studio-token, de pdf-studio/.run/remote.json)")
}

async fn get_state(State(bridge): State<Arc<Bridge>>, headers: HeaderMap) -> Response {
    if !authorized(&bridge, &headers) {
        return denied();
    }
    let window = bridge.window().await.is_some();
    let mut state = bridge.state.lock().await.clone();
    if let Some(obj) = state.as_object_mut() {
        obj.insert("window".into(), json!(window));
    }
    Json(state).into_response()
}

#[derive(Deserialize)]
struct Command {
    cmd: String,
    #[serde(default)]
    args: Value,
    /// Segundos. Guardar en un ambiente que no es local espera la confirmación de Miguel: va con más.
    timeout: Option<u64>,
}

async fn command(State(bridge): State<Arc<Bridge>>, headers: HeaderMap, Json(mut c): Json<Command>) -> Response {
    if !authorized(&bridge, &headers) {
        return denied();
    }
    if c.args.is_null() {
        c.args = json!({});
    }
    // Abrir una referencia: el archivo lo lee el servidor (la interfaz no puede abrir rutas de la Mac) y lo pasa en
    // base64. Lo mismo para importar un .zip exportado.
    if c.cmd == "open" || c.cmd == "import" || c.cmd == "catalog-import" {
        let Some(path) = c.args.get("path").and_then(|p| p.as_str()).map(PathBuf::from) else {
            return fail(StatusCode::BAD_REQUEST, format!("{} pide args.path", c.cmd));
        };
        match tokio::fs::read(&path).await {
            Ok(bytes) => {
                let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
                c.args["name"] = json!(name);
                c.args["data"] = json!(base64::engine::general_purpose::STANDARD.encode(bytes));
            }
            Err(e) => return fail(StatusCode::BAD_REQUEST, format!("no se pudo leer {}: {e}", path.display())),
        }
    }
    let Some(window) = bridge.window().await else {
        return fail(StatusCode::SERVICE_UNAVAILABLE, "no hay ninguna ventana del estudio abierta (bin/cockpit open pdf-studio)");
    };
    let id = bridge.next.fetch_add(1, Ordering::Relaxed);
    let (tx, rx) = oneshot::channel();
    bridge.pending.lock().await.insert(id, tx);
    // En la actividad no van los bytes del archivo.
    let mut shown = c.args.clone();
    if let Some(obj) = shown.as_object_mut() {
        obj.remove("data");
    }
    bridge.publish(json!({ "type": "command", "id": id, "cmd": c.cmd, "args": shown }));
    if window.send(json!({ "id": id, "cmd": c.cmd, "args": c.args })).await.is_err() {
        bridge.pending.lock().await.remove(&id);
        return fail(StatusCode::SERVICE_UNAVAILABLE, "la ventana del estudio se cerró");
    }
    let wait = Duration::from_secs(c.timeout.unwrap_or(30).clamp(1, 600));
    let reply = match tokio::time::timeout(wait, rx).await {
        Ok(Ok(v)) => v,
        _ => {
            bridge.pending.lock().await.remove(&id);
            json!({ "ok": false, "error": format!("la interfaz no contestó en {} s (¿está abierta la ventana?)", wait.as_secs()) })
        }
    };
    // El resultado, resumido para la actividad (una captura no se transmite entera).
    let mut brief = reply.clone();
    if let Some(r) = brief.get_mut("result").and_then(|r| r.as_object_mut()) {
        r.remove("png");
        r.remove("zip");
    }
    bridge.publish(json!({ "type": "result", "id": id, "cmd": c.cmd, "reply": brief }));
    let status = if reply.get("ok").and_then(|o| o.as_bool()) == Some(true) { StatusCode::OK } else { StatusCode::UNPROCESSABLE_ENTITY };
    (status, Json(reply)).into_response()
}

async fn stream_events(State(bridge): State<Arc<Bridge>>, headers: HeaderMap) -> Response {
    if !authorized(&bridge, &headers) {
        return denied();
    }
    let stream: EventStream = Box::pin(
        BroadcastStream::new(bridge.events.subscribe()).filter_map(|m| m.ok().map(|e| Ok(Event::default().data(e.to_string())))),
    );
    Sse::new(stream).keep_alive(KeepAlive::default()).into_response()
}
