# radar — cómo se usan de verdad las herramientas

**Para qué existe:** contestar con conteos, no de memoria, qué herramientas de my-tools se usan, cuáles traban (un
permiso negado, un hook que frena, un error) y cuáles ya nadie llama. Sin modelo y sin red: lee lo que ya pasó. Es sólo
consola desde el 2026-11-18 (la interfaz salió en el commit 2e8142da2); no corre de fondo ni está en Cockpit.

## Los cuatro comandos

| comando | contesta |
|---|---|
| `make radar-usage` | qué se usa: targets de `make`, **CLI de `bin/`** (`bin/sentinel now`, `bin/correo latest`…, desde el 2026-12-12), skills, subagentes, conectores (`pg <sub>`, también `bin/pg`) y MCP. Cada fila con llamadas, sesiones, la última vez y un ejemplo |
| `make radar-friction` | lo que no terminó bien: pidió aprobación y no la tuvo, Miguel dijo que no, lo frenó un hook (y cuál), terminó en error. ⚠ Un permiso APROBADO no deja marca: no aparece |
| `make radar-drift` | la deriva contra el Makefile y su historia en git: lo que se siguió llamando DESPUÉS de borrarse, lo que nunca existió (tipeos), los nombres viejos vivos, los targets y skills sin ninguna llamada (con la fecha en que nacieron), y los targets que se usan por su CLI de `bin/` y no por make |
| `make radar-session SESSION=<id>` | una sesión entera, llamada por llamada, con cómo terminó cada una |

Parámetros: `DAYS=30` (el período) y `JSON=1`. Por debajo es `go run ./radar/server -view usage|friction|drift|session`;
`-all` suma las corridas automáticas (sin nadie escribiendo: `claude -p`, bancos de prueba), que por defecto quedan
afuera.

## De qué lee

- **Las transcripciones de Claude Code de este repo**: `~/.claude/projects/<carpeta>/*.jsonl`, la carpeta de la raíz de
  my-tools y las que empiezan con su nombre y un guion (una sesión que arrancó en `harness/`). De cada línea, sólo lo
  que la sesión HIZO (`tool_use`) y cómo le fue (`tool_result`); el texto de las respuestas no se lee.
- **Un comando de Bash se parte con el mismo parser que los hooks** (`lib/shell`) y cada tramo da una clave: `make
  <target>`, `git <sub>`, `pg <sub>`, `bin/<cli> <sub>` (si lo que sigue no tiene forma de subcomando, `bin/<cli>` a
  secas). Lo que no es un programa (una redirección, el cuerpo de un `python3 -c`) no cuenta.
- **El Makefile de hoy y su historia** (`git log -p -- Makefile`): qué targets están documentados (`## @…`), los alias
  de nombres viejos y cuándo nació y salió cada uno. Un target cuya receta es una llamada a un CLI de `bin/`
  (`sentinel-now` → `bin/sentinel now`) cuenta como usado si se usó ese CLI.
- **El índice** `radar/.cache/sessions.json` (fuera de git): las llamadas ya clasificadas por transcripción, para no
  releer todo. Se rehace solo cuando cambia `indexVersion` (`scan/index.go`): súbanla al cambiar cómo se clasifica una
  llamada. Rehacerlo entero tarda ~15 s.

## Límites

- **Cuenta llamadas, no valor.** Un target «sin uso» es una señal, no un veredicto: lo que abre Miguel (tablero, panel,
  visor, las apps de Cockpit) no pasa por un agente y no deja rastro acá. Eso, y cuánto tarda cada cosa, lo anota
  Cockpit desde el 2026-12-17: `bin/cockpit usage` ([`cockpit/CLAUDE.md`](../cockpit/CLAUDE.md) §«El historial de uso»).
- **Sólo este repo y sólo las transcripciones principales.** Las sesiones de otros repos no entran, y tampoco lo que
  hizo un subagente (su transcripción va aparte, en `<sesión>/subagents/`).
- **Los ejemplos van filtrados** (`Redact`, en `scan/transcripts.go`): cortados a 160 caracteres y sin lo que parezca
  una credencial (prefijos conocidos, `…TOKEN=`/`…API_KEY=`, `Bearer …`, y cualquier palabra de 12 o más caracteres que
  mezcle mayúsculas, minúsculas y dígitos, o un hexadecimal de 32 o más). Se aplica al leer y otra vez al mostrar. Es un
  filtro, no una garantía: no pegues una salida de radar afuera sin mirarla.
- `bin/pg` sigue contándose como `pg <sub>` (en «conectores»), la clave de siempre.

## Cómo está construido

| pieza | dónde |
|---|---|
| leer las transcripciones, partir los comandos, el filtro de secretos | `scan/transcripts.go` |
| el índice en disco y qué sesiones son de una persona | `scan/index.go` |
| el Makefile, sus alias, sus recetas de `bin/` y su historia | `scan/makefile.go` |
| las cuatro vistas | `scan/views.go` |
| la consola | `server/main.go` |
| las pruebas (cada una fija un error que radar ya cometió) | `scan/scan_test.go` |
