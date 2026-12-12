# flow — el simulador de los rieles

Un grafo y una tabla **editables** (Vue 3 + Vue Flow) donde una solicitud camina del comercio al listado, la
preaprobación, la elección, la identidad, el plan de pagos y la firma, más la pista «Cartera» (lo que le pasa a un
crédito CreditopX después del 11). Es para **entender**: lo que muestra nunca es evidencia.

**Todo lo vigente está en [`CLAUDE.md`](CLAUDE.md)**: cómo se abre, `bin/flow` (cargar entidades reales de qa,
cambiar el cliente), dónde se guarda el escenario, la ventana, las seis filas de la tabla, los rieles (con el 4
aparte) y la Cartera. Este archivo sólo deja lo de todos los días.

## Arranque

- La app Flow de Cockpit, o `make flow` desde la raíz de my-tools: Vite en **:5252** (`strictPort`; si está ocupado,
  falla). Antes de levantarlo, `bin/cockpit status`: Cockpit ya lo levanta al abrir la app. Una segunda instancia
  va con `PORT=<otro libre> npm run dev` desde `flow/` (no 5191: es el tablero).
- **`npm run build` es la vara** (~1,5 s, `dist/` gitignoreado): no hay pruebas de la UI. Cómo se ve:
  `make ui-shot URL=http://localhost:5252/` con Flow arriba.
- Este repo (my-tools) se commitea local, sobre `main`, por ruta; el push lo decide Miguel.

## Para un modelo

`python3 flow/tools/flow_context.py map --text` · `route "<pregunta>" --text` · `brief <tema> --text`: mapa → una
ficha → la fuente que cita, que es un tema de `knowledge/` (`make knowledge-read ID=tema#ancla`). Las etapas del mapa
son las filas de la tabla (`src/steps.json`, que también importa `src/TableView.vue`) y la Cartera. Si la pregunta
trae una cédula, un teléfono, una solicitud o SQL, se niega: un caso se contesta con el harness, `bin/pg` y, en prod,
el tracer del repo compartido. `python3 flow/tools/test_flow_context.py` falla si una fuente citada no existe.

## Lo que todavía muerde al tocar `src/store.js`

- **`editTick`**: los registros planos (`relationDefs`, `perfilDefs`, `sucDatacredito`, `sucGroups`, `tramoDefs`) no
  avisan solos; cada setter hace `editTick.n++` a mano (hoy ~40 sitios entre `store.js`, `ClientForm.vue` y
  `bridge.js`). Uno que se lo olvide se ve bien en pantalla y se pierde al recargar.
- **La identidad de una entidad es su nombre**: los registros van por `l.name`; renombrar la separa de su config.
- El escenario vive en las claves `flow…` del `localStorage` (`flow-graph`, `flow-custom-lenders`, `flow-settings`,
  `flow.portfolio`…), respaldadas en `flow/.data/storage.json` por el servidor de Vite.

## `docs/`

Histórico, de cuando Flow vivía en `temp/` y en el viejo playground: cita el trazador, `make flow-context`,
`playground/context/` y la consolidación del rt=4 en CreditopX, que ya no existen o cambiaron. No lo cites; si algo
de ahí sirve, verificalo en `main` y llevalo a `knowledge/`.
