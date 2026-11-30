//! Word → PDF en la Mac, con el LibreOffice instalado (`brew install --cask libreoffice`).
//!
//! Es lo mismo que hace el pdf-mapper-service en `POST /api/convert`, pero acá corre en la Mac de Miguel: así no hace falta LibreOffice en el servidor de ningún ambiente. Antes de convertir:
//! - se aceptan los cambios con control de cambios que el Word traiga sin aceptar (Word, al exportar a PDF, los muestra
//!   como texto final; LibreOffice los dibujaría como marcas) y se devuelve cuántos había;
//! - se le arma a LibreOffice su configuración de fuentes: la app de macOS trae su propio fontconfig y no ve ninguna
//!   fuente de la Mac (Arial salía como Liberation Sans), y Segoe UI —de Windows— se reemplaza por Selawik, que mide
//!   igual (`brew install --cask font-selawik`).
//! Cada conversión usa su carpeta y su perfil de LibreOffice: dos a la vez no se pisan.

use base64::Engine;
use regex::Regex;
use serde::Serialize;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

#[derive(Serialize)]
pub struct Converted {
    /// El PDF, en base64.
    pdf: String,
    /// Cuántos cambios con control de cambios tenía el Word sin aceptar (se aceptaron).
    accepted_changes: usize,
    /// Cuánto tardó LibreOffice, en milisegundos.
    millis: u128,
}

#[derive(Serialize)]
pub struct Status {
    available: bool,
    binary: Option<String>,
    fonts: Vec<String>,
}

const SUPPORTED: [&str; 4] = ["doc", "docx", "odt", "rtf"];

/// Dónde puede estar `soffice`: la app de LibreOffice y Homebrew. Una app abierta desde el Finder no hereda el PATH de
/// la terminal, así que se miran las rutas fijas.
fn soffice() -> Option<PathBuf> {
    [
        "/Applications/LibreOffice.app/Contents/MacOS/soffice",
        "/opt/homebrew/bin/soffice",
        "/usr/local/bin/soffice",
        "/usr/bin/soffice",
    ]
    .iter()
    .map(PathBuf::from)
    .find(|p| p.exists())
    .map(|p| std::fs::canonicalize(&p).unwrap_or(p))
}

fn font_dirs() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = ["/System/Library/Fonts", "/Library/Fonts", "/usr/share/fonts", "/usr/local/share/fonts"]
        .iter()
        .map(PathBuf::from)
        .collect();
    if let Ok(home) = std::env::var("HOME") {
        dirs.push(Path::new(&home).join("Library/Fonts"));
    }
    dirs.into_iter().filter(|d| d.exists()).collect()
}

// Fuentes de Windows que no hay en la Mac y su reemplazo libre que mide igual.
const FONT_ALIASES: [(&str, &str); 4] = [
    ("Segoe UI", "Selawik"),
    ("Segoe UI Semibold", "Selawik Semibold"),
    ("Segoe UI Semilight", "Selawik Semilight"),
    ("Segoe UI Light", "Selawik Light"),
];

/// El fonts.conf de la app, una sola vez: las carpetas de fuentes del sistema, las que trae LibreOffice (con sus alias,
/// como Calibri → Carlito) y los reemplazos de las de Windows.
fn font_config(binary: &Path) -> Option<&'static PathBuf> {
    static CONF: OnceLock<Option<PathBuf>> = OnceLock::new();
    CONF.get_or_init(|| {
        let dir = std::env::temp_dir().join("pdf-mapper-studio-fonts");
        std::fs::create_dir_all(&dir).ok()?;
        let mut x = String::from("<?xml version=\"1.0\"?>\n<!DOCTYPE fontconfig SYSTEM \"fonts.dtd\">\n<fontconfig>\n");
        x.push_str("  <include ignore_missing=\"yes\">/etc/fonts/fonts.conf</include>\n");
        let bundled = binary.parent()?.parent()?.join("Resources/fonts/truetype");
        if bundled.exists() {
            x.push_str(&format!("  <dir>{}</dir>\n", bundled.display()));
            x.push_str(&format!("  <include ignore_missing=\"yes\">{}</include>\n", bundled.join("fc_local.conf").display()));
        }
        for d in font_dirs() {
            x.push_str(&format!("  <dir>{}</dir>\n", d.display()));
        }
        for (from, to) in FONT_ALIASES {
            x.push_str(&format!("  <alias binding=\"same\"><family>{from}</family><prefer><family>{to}</family></prefer></alias>\n"));
        }
        x.push_str(&format!("  <cachedir>{}</cachedir>\n</fontconfig>\n", dir.join("cache").display()));
        let path = dir.join("fonts.conf");
        std::fs::write(&path, x).ok()?;
        Some(path)
    })
    .as_ref()
}

/// Acepta los cambios pendientes del .docx: lo insertado queda como texto y lo borrado se quita. Devuelve el .docx y
/// cuántos cambios había (inserciones + borrados).
fn accept_tracked_changes(docx: &[u8]) -> Result<(Vec<u8>, usize), String> {
    static RX: OnceLock<Vec<Regex>> = OnceLock::new();
    let rx = RX.get_or_init(|| {
        [
            r"(?s)<w:del\b[^>]*?[^/]>.*?</w:del>",         // 0 borrado (bloque)
            r"(?s)<w:moveFrom\b[^>]*?[^/]>.*?</w:moveFrom>", // 1 movido desde
            r"(?s)<w:(rPrChange|pPrChange|sectPrChange|tblPrChange|trPrChange|tcPrChange)\b[^>]*?[^/]>.*?</w:(rPrChange|pPrChange|sectPrChange|tblPrChange|trPrChange|tcPrChange)>", // 2 formato
            r"<w:del\b[^>]*/>",                              // 3 marca de borrado
            r"<w:ins\b[^>]*/>",                              // 4 marca de inserción
            r"<w:ins\b[^>]*?[^/]>",                          // 5 apertura de inserción
            r"</w:ins>",                                     // 6
            r"<w:moveTo\b[^>]*?[^/]>",                       // 7
            r"</w:moveTo>",                                  // 8
            r"<w:(moveFromRangeStart|moveFromRangeEnd|moveToRangeStart|moveToRangeEnd)\b[^>]*/>", // 9
        ]
        .iter()
        .map(|p| Regex::new(p).expect("regex"))
        .collect()
    });
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(docx)).map_err(|e| format!("el .docx no se pudo abrir: {e}"))?;
    let mut out = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    let opts = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    let mut count = 0;
    for i in 0..archive.len() {
        let mut f = archive.by_index(i).map_err(|e| e.to_string())?;
        let name = f.name().to_string();
        let mut data = Vec::new();
        f.read_to_end(&mut data).map_err(|e| e.to_string())?;
        let base = name.trim_start_matches("word/").trim_end_matches(".xml");
        let text_part = name.starts_with("word/")
            && name.ends_with(".xml")
            && ["document", "header", "footer", "footnotes", "endnotes"].iter().any(|p| base.starts_with(p));
        if text_part {
            let mut x = String::from_utf8_lossy(&data).into_owned();
            count += rx[0].find_iter(&x).count() + rx[5].find_iter(&x).count();
            for r in [&rx[0], &rx[1], &rx[2], &rx[3], &rx[4], &rx[5], &rx[6], &rx[7], &rx[8], &rx[9]] {
                x = r.replace_all(&x, "").into_owned();
            }
            data = x.into_bytes();
        }
        // Encabezados nuevos: copiar los del Word deja un .docx que LibreOffice no abre (medido en el servicio).
        out.start_file(name, opts).map_err(|e| e.to_string())?;
        out.write_all(&data).map_err(|e| e.to_string())?;
    }
    let cursor = out.finish().map_err(|e| e.to_string())?;
    Ok((cursor.into_inner(), count))
}

/// Si hay LibreOffice para convertir y si está Selawik (el reemplazo de Segoe UI).
pub fn libreoffice_status() -> Status {
    let binary = soffice();
    let has_selawik = font_dirs().iter().any(|d| {
        std::fs::read_dir(d)
            .map(|it| it.flatten().any(|e| e.file_name().to_string_lossy().to_lowercase().starts_with("selawk")))
            .unwrap_or(false)
    });
    Status {
        available: binary.is_some(),
        binary: binary.map(|b| b.display().to_string()),
        fonts: if has_selawik { vec!["Selawik".into()] } else { vec![] },
    }
}

/// Convierte el documento (`name` trae la extensión) y devuelve el PDF.
pub async fn convert_to_pdf(name: String, data: Vec<u8>) -> Result<Converted, String> {
    tokio::task::spawn_blocking(move || convert(&name, data))
        .await
        .map_err(|e| e.to_string())?
}

fn convert(name: &str, data: Vec<u8>) -> Result<Converted, String> {
    let binary = soffice().ok_or("Falta LibreOffice en esta Mac: brew install --cask libreoffice")?;
    let ext = Path::new(name).extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    if !SUPPORTED.contains(&ext.as_str()) {
        return Err("Formato no soportado: se convierten .doc, .docx, .odt y .rtf".into());
    }
    let (data, accepted) = if ext == "docx" { accept_tracked_changes(&data)? } else { (data, 0) };

    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let dir = std::env::temp_dir().join(format!("pdf-mapper-convert-{}-{stamp}", std::process::id()));
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let result = (|| {
        let input = dir.join(format!("input.{ext}"));
        std::fs::write(&input, &data).map_err(|e| e.to_string())?;
        let mut cmd = Command::new(&binary);
        cmd.arg(format!("-env:UserInstallation=file://{}", dir.join("profile").display()))
            .args(["--headless", "--norestore", "--nologo", "--nodefault", "--nolockcheck", "--convert-to", "pdf", "--outdir"])
            .arg(&dir)
            .arg(&input);
        if let Some(conf) = font_config(&binary) {
            cmd.env("FONTCONFIG_FILE", conf);
        }
        let started = Instant::now();
        let mut child = cmd.stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped()).spawn().map_err(|e| e.to_string())?;
        // Tope: un documento que traba a LibreOffice no deja la app esperando para siempre.
        loop {
            if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
                if !status.success() {
                    let mut err = String::new();
                    if let Some(mut s) = child.stderr.take() {
                        let _ = s.read_to_string(&mut err);
                    }
                    let err: String = err.lines().filter(|l| !l.contains("Fontconfig")).collect::<Vec<_>>().join(" ");
                    return Err(format!("LibreOffice falló: {err}"));
                }
                break;
            }
            if started.elapsed() > Duration::from_secs(120) {
                let _ = child.kill();
                return Err("LibreOffice tardó más de 2 minutos".into());
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        let pdf = std::fs::read(dir.join("input.pdf")).map_err(|e| format!("LibreOffice no dejó el PDF: {e}"))?;
        Ok(Converted {
            pdf: base64::engine::general_purpose::STANDARD.encode(pdf),
            accepted_changes: accepted,
            millis: started.elapsed().as_millis(),
        })
    })();
    let _ = std::fs::remove_dir_all(&dir);
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn docx(document: &str) -> Vec<u8> {
        let mut out = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
        let opts = zip::write::SimpleFileOptions::default();
        for (name, body) in [("[Content_Types].xml", "<Types/>"), ("word/document.xml", document), ("word/styles.xml", "<w:styles><w:del w:id=\"9\"/></w:styles>")] {
            out.start_file(name, opts).unwrap();
            out.write_all(body.as_bytes()).unwrap();
        }
        out.finish().unwrap().into_inner()
    }

    fn part(docx: &[u8], name: &str) -> String {
        let mut a = zip::ZipArchive::new(std::io::Cursor::new(docx)).unwrap();
        let mut s = String::new();
        a.by_name(name).unwrap().read_to_string(&mut s).unwrap();
        s
    }

    #[test]
    fn acepta_los_cambios_pendientes() {
        let doc = concat!(
            "<w:document><w:body><w:p><w:r><w:t>El valor es </w:t></w:r>",
            "<w:ins w:id=\"1\" w:author=\"A\"><w:r><w:t>nuevo </w:t></w:r></w:ins>",
            "<w:del w:id=\"2\" w:author=\"B\"><w:r><w:delText>viejo </w:delText></w:r></w:del>",
            "<w:r><w:rPr><w:b/><w:rPrChange w:id=\"3\"><w:rPr/></w:rPrChange></w:rPr><w:t>[MontoAprobado]</w:t></w:r>",
            "</w:p></w:body></w:document>"
        );
        let (out, n) = accept_tracked_changes(&docx(doc)).unwrap();
        assert_eq!(n, 2, "una inserción y un borrado");
        let got = part(&out, "word/document.xml");
        for gone in ["<w:ins", "</w:ins>", "<w:del", "viejo", "rPrChange"] {
            assert!(!got.contains(gone), "quedó {gone}: {got}");
        }
        for kept in ["El valor es", "nuevo", "[MontoAprobado]", "<w:b/>"] {
            assert!(got.contains(kept), "se perdió {kept}: {got}");
        }
        assert_eq!(part(&out, "word/styles.xml"), "<w:styles><w:del w:id=\"9\"/></w:styles>", "styles.xml no se toca");
    }

    #[test]
    fn convierte_de_verdad_si_hay_libreoffice() {
        if soffice().is_none() {
            return; // sin LibreOffice no se prueba la conversión real
        }
        let rtf = br"{\rtf1\ansi{\fonttbl{\f0 Segoe UI;}}\f0 T\'e9rminos y condiciones\par}".to_vec();
        let out = convert("t.rtf", rtf).unwrap();
        let pdf = base64::engine::general_purpose::STANDARD.decode(out.pdf).unwrap();
        assert!(pdf.starts_with(b"%PDF-"));
        if libreoffice_status().fonts.iter().any(|f| f == "Selawik") {
            assert!(pdf.windows(7).any(|w| w == b"Selawik"), "Segoe UI no salió como Selawik");
        }
    }
}
