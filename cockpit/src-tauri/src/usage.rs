/* EL HISTORIAL DE USO (Miguel, 2026-12-17: «un historial completo de lo que se usa en Cockpit, para saber qué se usa y
   qué no, ir mejorando unas herramientas y borrando otras, y el tiempo que tardan ciertas cosas»).

   Cockpit ve lo que radar (las transcripciones de Claude) no ve: qué app tiene Miguel a la vista y cuánto, y cuánto
   tarda cada cosa. Lo anota acá, una línea JSON por suceso, un archivo por día (UTC) en
   `~/Library/Application Support/creditop-my-tools/usage/AAAA-MM-DD.jsonl`. Lo lee y lo resume `bin/cockpit usage`
   (cmd/cockpit/usage.go). Sin interfaz por ahora, a propósito.

   Lo que se anota (`t`):
     view     una app a la vista de Miguel: desde que la elige (o vuelve a la ventana, o al teclado) hasta que cambia de
              app, la ventana pierde el foco o pasan `IDLE` sin teclado ni mouse. `sec`: cuánto
     tool     una herramienta que usó Claude (el hook `cockpit` manda su inicio y su fin): cuánto tardó, si falló, a qué
              app lleva («seguir a Claude») y un resumen de 160 caracteres
     boot     una app que levantó Cockpit: cuánto tardó en contestar desde que la lanzó
     down · revive · restart · server · link · start
              dejó de contestar · el vigilante la relanzó · se reinició a pedido · su servidor se prendió o apagó · se
              abrió por un enlace (un aviso) · arrancó Cockpit

   Nunca frena nada: si no puede escribir, no escribe. Los archivos de más de `KEEP_DAYS` se borran al arrancar. */

use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// Sin teclado ni mouse por más de esto, Miguel no está mirando: la app deja de contar.
const IDLE: Duration = Duration::from_secs(5 * 60);
const KEEP_DAYS: u64 = 400;
/// Lo que no llega a esto no se anota: pasar por una app de camino a otra no es usarla.
const MIN_VIEW_MS: u64 = 2_000;

#[derive(Default)]
struct State {
    current: String,
    focused: bool,
    idle: bool,
    view: Option<(String, u64)>,                 // app y desde cuándo (ms)
    tools: HashMap<String, (u64, serde_json::Value)>, // id → inicio y lo que se sabe del inicio
    boots: HashMap<String, u64>,                 // app → cuándo se lanzó
}

fn state() -> &'static Mutex<State> {
    static S: OnceLock<Mutex<State>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(State::default()))
}

pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

pub fn dir() -> Option<PathBuf> {
    std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library/Application Support/creditop-my-tools/usage"))
}

/// La fecha civil (UTC) de un instante: el algoritmo de días a fecha de Howard Hinnant, sin depender de una biblioteca.
fn civil(ms: u64) -> String {
    let z = (ms / 86_400_000) as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{y:04}-{m:02}-{d:02}")
}

/// Anota un suceso. `at` (ms) lo pone acá si no viene.
pub fn record(mut v: serde_json::Value) {
    let Some(dir) = dir() else { return };
    let at = v.get("at").and_then(|x| x.as_u64()).unwrap_or_else(now_ms);
    v["at"] = at.into();
    if fs::create_dir_all(&dir).is_err() {
        return;
    }
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(dir.join(format!("{}.jsonl", civil(at)))) {
        let _ = writeln!(f, "{v}");
    }
}

// ── lo que Miguel tiene a la vista ──────────────────────────────────────────────────────────────────────────────

fn close_view(s: &mut State, at: u64) {
    if let Some((app, from)) = s.view.take() {
        if at > from && at - from >= MIN_VIEW_MS {
            record(serde_json::json!({ "t": "view", "app": app, "at": from, "sec": (at - from) / 1000 }));
        }
    }
}

fn reopen_view(s: &mut State, at: u64) {
    close_view(s, at);
    if s.focused && !s.idle && !s.current.is_empty() {
        s.view = Some((s.current.clone(), at));
    }
}

/// Miguel eligió otra app en la barra.
pub fn set_current(id: &str) {
    let mut s = state().lock().unwrap();
    if s.current == id && s.view.is_some() {
        return;
    }
    s.current = id.to_string();
    reopen_view(&mut s, now_ms());
}

/// La ventana de Cockpit ganó o perdió el foco (también al esconderla).
pub fn set_focused(focused: bool) {
    let mut s = state().lock().unwrap();
    if s.focused == focused {
        return;
    }
    s.focused = focused;
    reopen_view(&mut s, now_ms());
}

/// Cockpit se cierra: lo que estaba a la vista termina ahora.
pub fn close() {
    let mut s = state().lock().unwrap();
    close_view(&mut s, now_ms());
}

/// Segundos sin teclado ni mouse en la Mac (`ioreg`, HIDIdleTime en nanosegundos).
pub fn idle_seconds() -> Option<u64> {
    let out = Command::new("/usr/sbin/ioreg").args(["-c", "IOHIDSystem", "-d", "4"]).output().ok()?;
    let text = String::from_utf8_lossy(&out.stdout);
    let line = text.lines().find(|l| l.contains("\"HIDIdleTime\""))?;
    let n: u64 = line.rsplit('=').next()?.trim().parse().ok()?;
    Some(n / 1_000_000_000)
}

/// Cada 30 s: si Miguel se alejó, lo que estaba a la vista termina cuando dejó de tocar la Mac; al volver, sigue.
pub fn watch_idle() {
    thread::spawn(|| loop {
        thread::sleep(Duration::from_secs(30));
        let Some(idle) = idle_seconds() else { continue };
        let away = idle >= IDLE.as_secs();
        let mut s = state().lock().unwrap();
        if away == s.idle {
            continue;
        }
        s.idle = away;
        let at = if away { now_ms().saturating_sub(idle * 1000) } else { now_ms() };
        reopen_view(&mut s, at);
    });
}

// ── lo que hace Claude ──────────────────────────────────────────────────────────────────────────────────────────

/// El hook `cockpit` manda el inicio (`start`) y el fin (`end`) de cada herramienta, con el mismo `id`.
pub fn tool(kind: &str, id: &str, start: serde_json::Value, ok: Option<bool>) {
    if id.is_empty() {
        return;
    }
    let mut s = state().lock().unwrap();
    let now = now_ms();
    if kind == "start" {
        // un inicio que nunca terminó (la sesión se cortó) no se queda para siempre
        s.tools.retain(|_, (at, _)| now.saturating_sub(*at) < 6 * 3_600_000);
        s.tools.insert(id.to_string(), (now, start));
        return;
    }
    let Some((from, mut v)) = s.tools.remove(id) else { return };
    drop(s);
    v["t"] = "tool".into();
    v["at"] = from.into();
    v["ms"] = now.saturating_sub(from).into();
    if let Some(ok) = ok {
        v["ok"] = ok.into();
    }
    record(v);
}

// ── las apps ────────────────────────────────────────────────────────────────────────────────────────────────────

/// Cockpit lanzó el servidor de una app.
pub fn launched(app: &str) {
    state().lock().unwrap().boots.entry(app.to_string()).or_insert_with(now_ms);
}

/// La app contesta: si Cockpit la había lanzado, cuánto tardó.
pub fn answered(app: &str) {
    let from = state().lock().unwrap().boots.remove(app);
    if let Some(from) = from {
        record(serde_json::json!({ "t": "boot", "app": app, "at": from, "ms": now_ms().saturating_sub(from) }));
    }
}

/// Un suceso de una app (down, revive, restart, server, link).
pub fn app_event(t: &str, app: &str, extra: serde_json::Value) {
    let mut v = serde_json::json!({ "t": t, "app": app });
    if let (Some(obj), Some(more)) = (v.as_object_mut(), extra.as_object()) {
        for (k, x) in more {
            obj.insert(k.clone(), x.clone());
        }
    }
    record(v);
}

/// Al arrancar: anota el arranque y borra lo que pasó de `KEEP_DAYS`.
pub fn started() {
    record(serde_json::json!({ "t": "start" }));
    let Some(dir) = dir() else { return };
    let oldest = civil(now_ms().saturating_sub(KEEP_DAYS * 86_400_000));
    if let Ok(entries) = fs::read_dir(&dir) {
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if name.ends_with(".jsonl") && name.len() == 16 && name[..10] < *oldest {
                let _ = fs::remove_file(e.path());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::civil;

    #[test]
    fn civil_dates() {
        assert_eq!(civil(0), "1970-01-01");
        assert_eq!(civil(951_782_400_000), "2000-02-29");
        assert_eq!(civil(1_797_465_600_000), "2026-12-17");
    }
}
