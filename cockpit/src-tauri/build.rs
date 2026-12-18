// Las apps de la barra salen del registro único de my-tools, `cockpit/apps.json` (2026-12-12): lo leen también la naming,
// ui-sync, style.py y los chequeos de la base visual, así que una app nueva se escribe UNA vez. Acá se vuelve el `APPS`
// de main.rs (`$OUT_DIR/apps.rs`) al compilar: un registro mal escrito frena el build con el motivo, nunca el arranque.
use std::fmt::Write as _;
use std::path::Path;

fn text<'a>(value: &'a serde_json::Value, key: &str, id: &str) -> &'a str {
    value
        .get(key)
        .and_then(|v| v.as_str())
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| panic!("cockpit/apps.json: a «{id}» le falta «{key}» (texto)"))
}

fn main() {
    let registry = Path::new(env!("CARGO_MANIFEST_DIR")).join("../apps.json");
    println!("cargo:rerun-if-changed={}", registry.display());
    let raw = std::fs::read_to_string(&registry).unwrap_or_else(|e| panic!("leer {}: {e}", registry.display()));
    let json: serde_json::Value =
        serde_json::from_str(&raw).unwrap_or_else(|e| panic!("cockpit/apps.json no es JSON válido: {e}"));
    let apps = json["apps"].as_array().expect("cockpit/apps.json: falta la lista «apps»");

    let mut seen = std::collections::HashSet::new();
    let mut out = String::from("// Generado por build.rs desde cockpit/apps.json: no se edita.\nconst APPS: &[AppDef] = &[\n");
    let mut bar = 0;
    for app in apps {
        let id = app.get("id").and_then(|v| v.as_str()).unwrap_or("?");
        if !seen.insert(id.to_string()) {
            panic!("cockpit/apps.json: el id «{id}» está dos veces");
        }
        // Sin «cockpit», la app se mide pero no está en la barra (keyring, office…).
        let Some(def) = app.get("cockpit") else { continue };
        let name = text(app, "name", id);
        let url = text(def, "url", id);
        let ready: Vec<String> = def
            .get("ready")
            .and_then(|v| v.as_array())
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| panic!("cockpit/apps.json: a «{id}» le falta «cockpit.ready» (host:puerto)"))
            .iter()
            .map(|v| format!("{:?}", v.as_str().unwrap_or_else(|| panic!("«{id}»: cockpit.ready lleva textos"))))
            .collect();
        let sidecar = def.get("sidecar").and_then(|v| v.as_bool()).unwrap_or(false);
        // «internal»: la sirve Cockpit mismo desde Rust (el monitor), sin levantar nada
        let internal = def.get("internal").and_then(|v| v.as_bool()).unwrap_or(false);
        let start = match (sidecar, internal, def.get("make").and_then(|v| v.as_str())) {
            (true, false, None) => "Start::Sidecar".to_string(),
            (false, true, None) => "Start::Internal".to_string(),
            (false, false, Some(target)) if !target.is_empty() => format!("Start::Make({target:?})"),
            _ => panic!("cockpit/apps.json: «{id}» lleva «cockpit.make» (su target), «cockpit.sidecar»: true o «cockpit.internal»: true, uno de los tres"),
        };
        let dir = app.get("dir").and_then(|v| v.as_str()).unwrap_or("");
        // main.rs toma la primera app de la barra como el chat (`APPS[0]`): que no se pueda romper sin saberlo.
        if bar == 0 && !sidecar {
            panic!("cockpit/apps.json: la primera app de la barra tiene que ser el chat (sidecar), y es «{id}»");
        }
        if bar > 0 && sidecar {
            panic!("cockpit/apps.json: sólo el chat, la primera, viene adentro (sidecar); «{id}» también lo dice");
        }
        bar += 1;
        // Su LaunchAgent, si corre de fondo (el interruptor «Servidor» lo carga o lo descarga).
        let agent = match def.get("agent").and_then(|v| v.as_str()) {
            Some(label) if !label.is_empty() => format!("Some({label:?})"),
            _ => "None".to_string(),
        };
        writeln!(
            out,
            "    AppDef {{ id: {id:?}, name: {name:?}, dir: {dir:?}, url: {url:?}, ready: &[{}], start: {start}, agent: {agent} }},",
            ready.join(", ")
        )
        .unwrap();
    }
    if bar == 0 {
        panic!("cockpit/apps.json: ninguna app tiene «cockpit»: la barra quedaría vacía");
    }
    out.push_str("];\n");
    let dest = Path::new(&std::env::var("OUT_DIR").expect("OUT_DIR")).join("apps.rs");
    std::fs::write(&dest, out).unwrap_or_else(|e| panic!("escribir {}: {e}", dest.display()));

    tauri_build::build()
}
