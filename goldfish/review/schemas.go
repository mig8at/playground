package review

// Las respuestas de los agentes, como JSON Schema (claude -p --json-schema): así se leen sin adivinar.

const findingProps = `"title": {"type": "string", "description": "corto, una línea"},
"detail": {"type": "string", "description": "qué se vio, en qué condición falla o confunde y por qué importa"},
"file": {"type": "string", "description": "la ruta en el repo, o vacío"},
"line": {"type": "integer", "description": "la línea, o 0"},
"severity": {"type": "string", "enum": ["high", "medium", "low"]},
"evidence": {"type": "array", "maxItems": 3, "description": "1 a 3 citas: líneas copiadas TAL CUAL de donde se ve el problema; se comprueban", "items": {"type": "object", "additionalProperties": false,
  "required": ["file", "line", "quote", "removed"], "properties": {
  "file": {"type": "string", "description": "la ruta en el repo, o proposal.md / intent.md"},
  "line": {"type": "integer", "description": "la línea en el archivo como queda (o en la base, si removed)"},
  "quote": {"type": "string", "description": "el texto exacto de esa línea (o de hasta tres seguidas), sin el + o - del diff"},
  "removed": {"type": "boolean", "description": "true si la línea es una que el cambio borra"}}}}`

const schemaFindings = `{"type": "object", "additionalProperties": false, "required": ["findings"], "properties": {
"findings": {"type": "array", "items": {"type": "object", "additionalProperties": false,
  "required": ["title", "detail", "file", "line", "severity", "evidence"], "properties": {` + findingProps + `}}}}}`

const schemaVerdict = `{"type": "object", "additionalProperties": false, "required": ["verdicts", "extra"], "properties": {
"verdicts": {"type": "array", "items": {"type": "object", "additionalProperties": false, "required": ["n", "verdict", "reason"], "properties": {
  "n": {"type": "integer", "description": "el número del hallazgo en findings.json"},
  "verdict": {"type": "string", "enum": ["confirmed", "plausible", "dismissed", "out-of-scope"]},
  "reason": {"type": "string", "description": "por qué, con archivo:línea"}}}},
"extra": {"type": "array", "items": {"type": "object", "additionalProperties": false,
  "required": ["title", "detail", "file", "line", "severity", "evidence", "verdict", "reason"], "properties": {` + findingProps + `,
  "verdict": {"type": "string", "enum": ["confirmed", "plausible", "dismissed", "out-of-scope"]},
  "reason": {"type": "string"}}}}}}`

const schemaProve = `{"type": "object", "additionalProperties": false, "required": ["proofs"], "properties": {
"proofs": {"type": "array", "items": {"type": "object", "additionalProperties": false, "required": ["n", "status", "command", "result"], "properties": {
  "n": {"type": "integer", "description": "el número del hallazgo"},
  "status": {"type": "string", "enum": ["proven", "refuted", "untested"]},
  "command": {"type": "string", "description": "lo que se corrió, para repetirlo (vacío si no se corrió)"},
  "result": {"type": "string", "description": "lo que dio, o por qué no se pudo probar"}}}}}}`
