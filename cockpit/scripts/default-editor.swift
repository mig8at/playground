// Cockpit como la app que abre el texto y el código en macOS (`bin/cockpit editor`, cmd/cockpit/editor.go).
//
//   default-editor status <Cockpit.app> <respaldo.json>   qué app abre hoy cada tipo que Cockpit declara
//   default-editor on     <Cockpit.app> <respaldo.json>   guarda la app de cada tipo (si no es Cockpit) y pone Cockpit
//   default-editor off    <Cockpit.app> <respaldo.json>   devuelve cada tipo a la app que tenía y borra el respaldo
//
// Los tipos salen del Info.plist de Cockpit (`fileAssociations` de tauri.conf.json): los tipos de contenido y, para
// las extensiones sin uno propio (.go, .vue, .rs…), el que macOS les asigna. Imprime un JSON: {"app", "types": [{"type",
// "label", "handler", "before"}]}.
import Foundation
import CoreServices
import UniformTypeIdentifiers

func fail(_ msg: String) -> Never {
  FileHandle.standardError.write((msg + "\n").data(using: .utf8)!)
  exit(1)
}

let args = CommandLine.arguments
guard args.count == 4 else { fail("uso: default-editor status|on|off <Cockpit.app> <respaldo.json>") }
let (mode, appPath, backupPath) = (args[1], args[2], args[3])
guard let bundle = Bundle(url: URL(fileURLWithPath: appPath)), let me = bundle.bundleIdentifier else {
  fail("no encuentro Cockpit en \(appPath)")
}

// Los tipos que declara Cockpit, sin repetir: (tipo, cómo se lo nombra).
var types: [(String, String)] = []
var seen = Set<String>()
func add(_ t: String, _ label: String) { if seen.insert(t).inserted { types.append((t, label)) } }
for d in bundle.infoDictionary?["CFBundleDocumentTypes"] as? [[String: Any]] ?? [] {
  for c in d["LSItemContentTypes"] as? [String] ?? [] { add(c, c) }
  for e in d["CFBundleTypeExtensions"] as? [String] ?? [] {
    if let t = UTType(filenameExtension: e) { add(t.identifier, "." + e) }
  }
}
if types.isEmpty { fail("el Info.plist de \(appPath) no declara tipos de archivo: reinstalá Cockpit (make cockpit)") }

// Los que Cockpit declara (salen en «Abrir con») pero `on` no le quita a su app: una página HTML se mira en el
// navegador y un .log suele ser enorme (Code abre hasta 5 MB).
let keep: Set<String> = ["public.html", "public.log"]

func handler(_ t: String) -> String {
  (LSCopyDefaultRoleHandlerForContentType(t as CFString, .all)?.takeRetainedValue() as String?) ?? ""
}
var backup: [String: String] = [:]
if let data = FileManager.default.contents(atPath: backupPath),
   let b = try? JSONSerialization.jsonObject(with: data) as? [String: String] { backup = b }

switch mode {
case "status":
  break
case "on":
  for (t, _) in types where !keep.contains(t) {
    let h = handler(t)
    if h.lowercased() != me.lowercased() && backup[t] == nil { backup[t] = h } // lo de antes de Cockpit, una sola vez
    let st = LSSetDefaultRoleHandlerForContentType(t as CFString, .all, me as CFString)
    if st != noErr { FileHandle.standardError.write("\(t): macOS dijo \(st)\n".data(using: .utf8)!) }
  }
  let data = try! JSONSerialization.data(withJSONObject: backup, options: [.prettyPrinted, .sortedKeys])
  FileManager.default.createFile(atPath: backupPath, contents: data)
case "off":
  for (t, _) in types where handler(t).lowercased() == me.lowercased() {
    // Sin una app de antes (nadie lo abría), vuelve a TextEdit: macOS no deja «ninguna».
    let before = (backup[t] ?? "").isEmpty ? "com.apple.TextEdit" : backup[t]!
    let st = LSSetDefaultRoleHandlerForContentType(t as CFString, .all, before as CFString)
    if st != noErr { FileHandle.standardError.write("\(t): macOS dijo \(st)\n".data(using: .utf8)!) }
  }
  try? FileManager.default.removeItem(atPath: backupPath)
  backup = [:]
default:
  fail("no conozco \(mode): status, on u off")
}

let out: [String: Any] = [
  "app": me,
  "types": types.map { (t, label) in ["type": t, "label": label, "handler": handler(t), "before": backup[t] ?? ""] },
]
print(String(data: try! JSONSerialization.data(withJSONObject: out, options: [.sortedKeys]), encoding: .utf8)!)
