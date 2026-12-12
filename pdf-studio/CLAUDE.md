# PDF Mapper Studio (`pdf-studio/`)

Arma la plantilla PDF y el mapper de un documento de firma desde la referencia que manda la entidad (PDF o Word), lo
revisa página por página con datos demo y lo guarda en el `pdf-mapper-service` del ambiente elegido. Es la app
`pdf-studio` de Cockpit (`make pdf-studio`: interfaz :5260, servidor :5261). Cómo se usa, qué reconoce y el catálogo:
[`README.md`](README.md). La tarea: `tablero/tasks/pdf-mapper-plantillas` (#139).

**Es de Miguel, no del equipo.** Llegó el 2026-11-30 desde la rama `pdf-v2` de `Creditop-SAS/pdf-mapper-editor` (una
propuesta que no se mergeó: el equipo sigue con la versión de `main` de ese repo). Lo que cambies acá no va a ese repo.

## Lo que decide una tarea

- **Claude lo maneja a la vista con `bin/studio`** (`open`, `fields`, `shot`, `move`, `save`…; `bin/studio` sin
  argumentos o `help` dice todo y no abre nada; `status` tampoco). Cualquier otro comando, si el estudio no está abierto,
  lo abre en Cockpit. La skill `skills/pdf-template/` es para posiciones y documentos sin PDF de referencia: está
  enlazada en `.claude/skills/pdf-template` (desde el 2026-12-12), así que `Skill` la carga como `pdf-template`.
- **El servicio es la única fuente de verdad**: el estudio no guarda copias. Guardar fuera de `local` y reemplazar un
  documento piden el sí de Miguel en la ventana; en producción, además, escribir el nombre. No los saltees.
- **El servidor de Rust** (`server/`) sólo hace lo que una página no puede: Word → PDF con LibreOffice, el diálogo de
  guardar de macOS y el puente. Todo lo demás es la interfaz. Un cambio en `server/` se toma con
  `bin/cockpit restart pdf-studio --wait` (cargo recompila al arrancar).
- **El servicio de cada ambiente va por el proxy de vite** (`/svc/<ambiente>`, `vite.config.ts`): no llames a sus hosts
  directo desde la interfaz, Cockpit bloquea el HTTP sin TLS fuera de localhost.
- **El tema no entra en `make style-sync`**: `src/assets/theme.css` es una copia adaptada (sólo Darkmatter) con los
  nombres propios del estudio encima (`styles.css`). Si cambia el tema de `tools/ui`, se trae a mano.
- **La letra, el movimiento y la tinta son los de la base, declarados en `styles.css`** (2026-12-09): `--text-xs`…
  `--text-body` (nada de la ventana bajo 11 px), `--motion-fast`/`--motion-base` (con «reducir movimiento» valen 0) y
  `--text2`/`--text3` con la rampa `--fg-2`/`--fg-3`. Un botón lleno usa `--brand-ink` de fondo, no `--brand`: con letra
  blanca el acento a secas da 3,12:1. ⚠ Lo que se pinta SOBRE la hoja del PDF (`.as-box` en `review.css`) no sigue esa
  escala: su letra es la del documento.
- **El contraste se mide por página**: `make style-contrast ONLY=pdf-studio THEME=dark ROUTE=/catalog` (sin `ROUTE`,
  sólo la portada).
