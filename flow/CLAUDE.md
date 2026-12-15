# Flow — el simulador de los rieles

`flow` es un **simulador para entender**, no producción ni un catálogo real: un grafo editable (Vue 3 + Vue Flow, sin
backend propio; el estado en `localStorage`, respaldado en el servidor de Vite: ver «Dónde se guarda el escenario») donde una solicitud camina comercio → canal → solicitud → burós → reglas →
perfilamiento → listado → lo que pasa después de elegir. Es de Miguel, para su propio entendimiento: se pone al día
de vez en cuando y **no tiene que seguir al código al pie de la letra**. Lo que muestra Flow nunca es evidencia.

- **Abrir:** la app Flow de Cockpit, o `make flow` (:5252, Vite). Sin servidor propio.
- **Por consola, lo carga y lo cambia Claude: `bin/flow`** (`flow/cli/flow.mjs`). Le habla a la app ABIERTA (la de
  Cockpit) por su servidor (`server/bridge.mjs`: la CLI manda comandos, la app los aplica con su propia lógica y contesta);
  si no hay ninguna, los comandos que cambian el escenario la abren en Cockpit y lo avisan por stderr (`status` y
  `branches` no la abren). Lee las bases por `bin/pg`, sólo lectura, qa por defecto:
  - `bin/flow status` — qué entidades tiene, cuál está elegida y cómo sale cada una en el listado (y por qué no).
  - `bin/flow branches --target qa --lender 149 [--json]` — sucursales activas con esa entidad.
  - `bin/flow import --target qa --branch <id|hash> --lender 149[,24] [--select <nombre>] [--replace]` — la entidad REAL:
    línea, categorías activas con su regla de titular inicial, tramos, reglas de la sucursal, producto y la ficha delegada
    (`delegated_origination_profiles`).
  - `bin/flow client --occupation pensionado --continuity 12m --score 800 …` — el cliente de la solicitud (también
    `--debt`, `--experience yes|no`, `--identity yes|no`, `--aml clean|hit`, `--document`). `--preset best` pone el
    **cliente premium** (`BEST_CLIENT` en `src/store.js`): el que cumple casi todo, para que salgan la mayoría de las
    entidades con su mejor categoría; es también el de un escenario nuevo y el del botón «Perfil premium» del sidebar.
    Medido el 2026-11-26 con las 9 entidades de Cockpit: salen las 9, y CrediPullman gana Premium, Finandina Riesgo AA,
    AltaX Perfil General y Motai y Rent to Own Directa.
  - `bin/flow add|select|remove|clear|delegated|view graph|table|portfolio|open`. `bin/flow` sin argumentos lo dice todo.
  - Hoy en Cockpit (2026-11-25, de qa): Motai Renting y Rent to Own (sucursal 682), Credifamilia y CrediPullman (2232) y
    Banco Finandina (2247), con el cliente empleado, sin negativos y 12 meses de continuidad.
  - ⚠ Con dos apps abiertas (Cockpit y un navegador), las dos reciben el comando, y las dos escriben el mismo
    escenario del servidor: gana la última que guardó. El botón «Importar prod» se fue: leía por el trazador, que se borró el 2026-10-13.
- Las rutas por hash (`#/lender?…`) se quitaron el 2026-11-25: Cockpit guarda la última ruta y la volvía a aplicar al
  reiniciar, y creaba entidades de ejemplo solas. Todo eso lo hace `bin/flow`.
- **Por consola, para un modelo:** `python3 flow/tools/flow_context.py map --text` · `route "<pregunta>" --text` ·
  `brief <tema> --text`. Mapa → una ficha → la fuente que cita: un tema de `knowledge/` (`knowledge:tema#ancla`). Sus
  etapas son las filas de la tabla, que salen de `src/steps.json` (lo importa `TableView.vue`), más la Cartera; un paso
  nuevo va ahí y en `STEP_TOPICS` de `tools/flow_context.py`. `python3 flow/tools/test_flow_context.py` falla si una
  fuente citada no existe o es de `docs/`. No le pases cédulas, solicitudes ni datos de un caso.
- **Un caso o un estado real** no se contesta acá: el harness (correr), `bin/pg` (la base, Loki) y, en prod, el
  tracer del repo compartido.

## Dónde se guarda el escenario (2026-11-27)

Dentro de Cockpit, el `localStorage` de la ventana de Flow **no queda en disco**: en los datos de WebKit de Cockpit sólo
está el de su ventana principal. El 2026-11-27 un reinicio del servidor de Flow recargó la ventana y el escenario
quedó vacío («No hay entidades cargadas»). Desde entonces el servidor de Vite lo guarda:

- `src/persist.js`, antes de montar la app (`main.js` carga el resto después), trae `GET /api/storage` y lo pone en el
  `localStorage`; lo que la ventana tenga y el servidor no, lo sube. Desde ahí copia al servidor cada escritura de una
  clave `flow…` (cada 300 ms, y reintenta a los 5 s si el servidor no contesta).
- `server/bridge.mjs` lo guarda entero en `flow/.data/storage.json` (gitignoreado; se escribe a un `.tmp` y se renombra).
  Vite no lo vigila (`watch.ignored`), así que guardar no recarga la app.
- El código de la app sigue leyendo y escribiendo `localStorage` como siempre. Una clave nueva que empiece con `flow`
  queda respaldada sola.
- Comprobado: después de `bin/cockpit restart flow`, siguen las 6 entidades, y un Chromium sin almacenamiento
  (`make ui-shot APP=flow`) las carga del servidor.

## La ventana (2026-11-26): el workbench de la base

- **Cada vista tiene sus propias regiones** (2026-11-26, pedido de Miguel: «que no se mezcle»): la tabla, el grafo y la
  cartera guardan aparte si su sidebar, su consola y su detalle están abiertos y cuánto miden (`regionOf` en
  `App.vue`; la tabla conserva las llaves `flow.sidebar-w`…, las demás `flow.<vista>.…`) y cada una pone su contenido:
  la tabla y el grafo comparten el **escenario** (son dos vistas de la misma solicitud) y la consola de `bin/flow`, con
  su detalle propio (la calculadora de la celda o el campo del nodo); la cartera trae los suyos (abajo). Una vista nueva
  suma su sidebar, su detalle y su consola en la plantilla de `App.vue`; si todavía no tiene qué mostrar en una región,
  la región dice «Próximamente» en vez de mostrar la de otra vista.

- **Los modos van en la banda del sidebar izquierdo** (2026-11-27, pedido de Miguel): la banda ES una barra de pestañas
  (`.tabs.flow-modes`, `MODES` en `App.vue`) con **Tabla · Grafo · Cartera**. Antes el grafo y la cartera se asomaban
  desde el pie y se cerraban con una ✕ en el editor; las dos cosas se fueron. Un modo nuevo se suma a `MODES`. Flow abre
  siempre en la tabla: el modo no se recuerda (decisión de Miguel, 2026-11-26). Con el sidebar oculto no se ven las
  pestañas: se vuelve a abrir desde el pie (o `bin/flow view …`).
- **Sidebar «Escenario»** (`ScenarioSidebar.vue`): en una subbanda debajo de las pestañas, el comercio y la sucursal; abajo, grupos plegables con el
  encabezado de grupo de la base (se pegan arriba al scrollear), guardados en `flow.sidebar-sections`:
  - **Entidades**: chip del riel, nombre, riel · producto y si sale («sale» / «no sale»). Elegir una acá es lo mismo que
    en la cabecera de la tabla o en el grafo.
  - **Cliente** (`ClientForm.vue`): TODOS los datos que deciden en Flow —grupos de reglas de la sucursal, reglas de
    centrales y categorías—, en cuatro grupos de rótulo y campo: Solicitud (monto, documento), Persona (edad, género,
    identidad, listas AML), Ingreso y empleo (ingreso, **fuente del ingreso**, ocupación, continuidad, cuotas que ya paga)
    y Buró (score, negativos, mora vigente, consultas 6m, historia crediticia, experiencia). La fuente deja el ingreso en
    esa central y apaga las de antes en la cascada: decide «ingreso verificado» y si aplica la política de Finandina.
    Un dato nuevo que use una regla va acá (2026-11-26: AltaX no salía porque su sucursal pide género M).
  - La regla «reportado en centrales» de los grupos de la sucursal no está modelada: `applyProductionImport` la deja
    fuera (no se inventa su efecto).
  - **Leyenda del grafo**, sólo con el grafo a la vista.
- **Sidebar secundario**: la calculadora de la celda de la tabla (teletransportada al `.workbench` desde `TableView.vue`)
  o el detalle de un campo o nodo del grafo (`FieldInfoPanel.vue`). Aparece con lo elegido y se cierra con su ✕ o Esc;
  su manija ajusta el ancho pero no lo pliega.
- **Consola** (`panel` de la base, `consoleLog.js`): cada comando de `bin/flow` que llega a la ventana, con lo que contestó
  o su error. Arranca cerrada; un punto en su botón avisa lo que no viste. En memoria: al recargar empieza vacía.
- **Pie**: la entidad elegida y «escenario guardado»; a la derecha, el panel «Claude» y las tres regiones en el
  orden de la pantalla (escenario, consola, detalle). El del detalle oculta el secundario sin soltar lo elegido, y queda
  apagado si no hay nada que detallar. El tema sigue siendo de Cockpit: el botón del tema está oculto y existe para que
  `bindThemeToggle` escuche a Cockpit.
- Las medidas (`flow.sidebar-w`, `flow.sidebar-open`, `flow.auxiliarybar-w`, `flow.panel-open`, `flow.panel-h`) se guardan; lo que se pinta se deriva con
  `fitRegions` en `App.vue`.

## Dos vistas: Tabla y Grafo

La tabla es la de siempre; el grafo, desde su pestaña en el sidebar (o `bin/flow view graph|table`). El **grafo** cuenta UNA entidad, nodo por
nodo. La **tabla** (`src/TableView.vue`, 2026-11-25) pone el mismo cliente contra todas las entidades: una fila por paso de
la solicitud y una columna por entidad, y cada celda dice si pasa (verde), si se corta (rojo), si sigue con probabilidad
baja (ámbar) o si no le aplica. Al abrir una celda sale, a la derecha, la «calculadora» del paso; el cliente se edita en el
sidebar «Escenario» y toda la tabla se recalcula.
Al scrollear quedan fijas la fila de las entidades y la columna de los pasos (las columnas miden 176 como mínimo: con muchas
entidades la tabla scrollea en vez de apretarse). Clic en la cabecera de una entidad la elige, y elegirla en el escenario o
en el grafo trae su columna a la vista.

- Tiene las seis filas: **1 · Listado** (las reglas duras de la sucursal: tipo de documento, centrales y grupos; CreditopX
  que no las cumple no sale, las demás salen con probabilidad baja) y **2 · Preaprobación** (quién contesta, las
  categorías si decide el motor —cada una con lo que pide y lo que tiene el cliente, en verde y rojo, abierta sólo la que gana, y arriba quién ganó
  y qué tumbó a las de más prioridad (`categoryRequirements`, que sale de la misma `catChecks` que decide)—, lo que se
  dicta si decide la API, el cupo y la cuota con su fianza) y **3 · Elegir la
  entidad** (`selectionCheck`: lo que revisa `update-user-request`, lo que guarda —el `amount` de CreditopX lleva el FGA,
  el de la delegada no— y por dónde sigue cada riel) y **4 · Validación de identidad** (`identityOutcome`: los proveedores de
  `lender_identity_validation_types` en orden, que `bin/flow import` trae desde 2026-11-25; lo que contesta cada uno se
  dicta en la celda y, si el primario no valida, pasa al siguiente) y **5 · Plan de pagos** (`paymentDateOptions` y
  `paymentSchedule`, que usa también el nodo del grafo: CreditopX el 5, 16 o 28 entre 26 y 60 días después de mañana; la
  delegada, cada día de su ficha en el mes siguiente si faltan 30 días o más, y el interés de los días de más en la
  primera o en la última cuota según `extra_days_interest`, que trae `bin/flow import`) y **6 · Firma y cierre**
  (`signingOf`/`closingOutcome`: el juego de documentos en el orden de `PromissoryNoteController` —firma configurable,
  juego fijo de Credifamilia, catálogo con o sin codeudor, estándar—, si el pagaré va a Deceval, la firma con OTP que se
  dicta en la celda, el 11, la formalización del riel 4 y quién cobra; `bin/flow import` trae `lender_signing_documents`,
  `netco_lender_settings`, `promissory_type_id` y `externally_serviced`).
- **La política de Finandina** (`finandinaAmount` en `src/store.js`, como `FinandinaAmountCalculator` de main; 2026-11-25):
  un perfil con `capacity_method = finandina_v1` sólo aplica si el ingreso viene de Ágil Data o Mareigua y cae en una
  de sus bandas (`income_bands`, en SMMLV); su cupo es el menor entre la capacidad (ingreso − % ley − % gastos − cuotas
  que ya paga, llevada a monto con `capacity_rate` y el plazo), las veces el ingreso de la banda, el tope sin
  experiencia y los máximos. `bin/flow import` trae las bandas, el tope sin experiencia, `capacity_rate` y el SMMLV
  (`settings.smmlv_by_year`). En la tabla se editan el ingreso (se escribe como el de Ágil Data), las cuotas que ya paga,
  la experiencia crediticia y el tipo de documento. No modela el tope del mes de la entidad ni sus créditos recientes.
- **La política que aplica con monto 0** (verificado en main el 2026-11-26, `LenderUserCategoryService::evaluateEligibility`
  y `FinandinaAmountCalculator`, `origin/main` e98bfe119; legacy-application no la tiene): el perfil es elegible si la
  política APLICA, aunque el monto dé 0 (por ejemplo, cuando las cuotas que ya paga se comen la capacidad). Gana igual,
  no se prueba la siguiente categoría, y la tarjeta queda sin cupo. Flow lo replica y en la calculadora lo marca en ámbar
  («gana con cupo $ 0»), con el tope que manda.
- **Qué corta la cadena de la tabla** (`stops` en `TableView.vue`, 2026-11-26): un paso rojo, uno al que no se llegó o uno
  ámbar que frena (la identidad sin proveedor, el plan sin plazos). «No aplica» no corta: el agregador y el redirect
  siguen con «no aplica» hasta el final (lo hace la entidad en su flujo). Antes las filas 4 a 6 exigían verde y un «no
  aplica» dejaba lo de abajo en «no llega».
- Una categoría sin `max_fee_number` (NULL en la base) no recorta los plazos, como en main; hasta el 2026-11-25 Flow lo
  leía como 0 y dejaba a CreditopX sin plazos.
- **La evaluación de las categorías vive en `src/categories.js`, sin Vue** (2026-11-27): `categoryFromRow` (la fila de
  la base → la categoría), `catChecks`, `finandinaAmount`, `requirementsOf` y `evaluateCategories`. `store.js` la importa;
  también el panel del harness (`harness/pkg/branch-categories.ts`, la pestaña «Categorías» de Probeta). Un cambio a la
  regla se hace ahí y lo ven las dos; no le metas `vue` ni el estado de Flow.
- **No tiene lógica propia**: usa la de `store.js` (el listado, `sucursalGate`, `perfilDiag`, `bondOf`,
  `cuotaBreakdown`), con alias en inglés al final de ese archivo. Lo que se cambia en una vista se ve en la otra.

## La pista «Cartera» (2026-11-26): lo que pasa después del 11

Tercera vista, desde su pestaña en el sidebar o `bin/flow view portfolio`: **la vida de un crédito CreditopX después del
desembolso**, para entender la cartera, no para operarla. No usa el escenario de la tabla: cuenta UN crédito de juguete
(Juan, $3.000.000 a 12 cuotas) con números de ejemplo que se editan en «Supuestos» y se guardan en `flow.portfolio`.
La lógica es `src/portfolio.js` (`simulate`, día por día) y la vista `src/PortfolioView.vue`.

- **Sus cuatro regiones** (`portfolio.js` guarda lo que comparten: la simulación, el día del reloj y la noche
  elegida, `portfolioUi`): el **sidebar** (`PortfolioSidebar.vue`) elige la historia y edita los supuestos; el
  **editor** (`PortfolioView.vue`) es el reloj y lo que debe, paga y a quién va; el **detalle** (`PortfolioDetail.vue`)
  abre la noche que se toca en el reloj o en la bitácora (cómo se repartió el pago, el mínimo ese día, el estado), y
  la **consola** (`PortfolioConsole.vue`) es la bitácora hasta el día del reloj. Los estilos que comparten están en
  `src/portfolio.css`, todos con prefijo `pf-`.
- **Arriba, los tres rieles lado a lado**: quién presta, quién cobra las cuotas, si hay voucher de pago y qué gana Creditop
  (SaaS + comisión CTX o la que paga la entidad: el modelo de revenue de `tools/forecast` del repo compartido). Creditop
  no cobra intereses.
- **Cinco historias** (en el sidebar): paga a tiempo, se atrasa 45 días, abona de más (sobrante tipo 1: acorta el plazo), deja de pagar
  (a los 180 días el reporte la llama «castigada»; a los 200 paga el fondo de garantías → 7) y fallece (9, saldo
  congelado; a los 60 días la aseguradora paga → 14).
- **El reloj**: cada día es una noche de causación (`UpdateCreditopXRequestsCommand`): corte que factura la cuota y
  acumula lo no pagado en el mínimo, interés del día sobre el capital por facturar, mora sobre el capital vencido (sin el
  recién facturado los primeros 7 días) y el gasto de cobranza el día exacto en que empieza cada tramo. El área es el
  saldo total; las marcas, los eventos (clic = ir a ese día); el sombreado rojo, la mora.
- **El último pago en cascada** (cobranza → mora → interés → seguro de vida → seguro de garantía → capital) y su voucher
  de pago. El FGA no tiene paso: cada peso de capital lleva su parte.
- **A quién va cada peso**, acumulado: lo leído en línea llena y lo inferido punteado (seguro de vida, fondo, gasto de
  cobranza: el código no dice a quién llega).
- **Estado y cobranza**: las franjas del reporte de riesgo del admin y la alternativa M1-M8 de la rama `cobranza` de
  frontend-monorepo (sin mergear al 2026-11-26).
- **Se ve como el workbench** (2026-11-26): secciones con `region-head group`, `toggle` para las historias, `table`,
  `log-line` y `region-action`; los colores son tokens del tema (capital = `--primary-ink`, intereses y seguros = las
  `--chart-*`, mora y cobranza = `--status-*`), así que siguen la paleta de Cockpit. Las píldoras son `pf-pill` y no
  `.badge`: la `.badge` vieja de `styles.css` (la de los nodos, verde) le gana a la del workbench.
- Simplifica a propósito: corte mensual con vencimiento 5 días después, tasa diaria = mensual / 30, sin colillas,
  subsidio, pronto pago ni rotativo. Las fuentes: knowledge/ `creditopx-portfolio-servicing`, `creditopx-payment-application`,
  `creditopx-credit-states` y `creditopx-offer-calculation`.

## Los rieles (el `response_type` de la entidad)

| rt | riel | quién decide | después de elegir |
|---|---|---|---|
| 2 | CreditopX | Creditop, con categorías y tramos | elegir → identidad → [Ábaco, codeudor] → plan (5/16/28, entre 26 y 60 días) → firma → 11 |
| 4 | originación delegada | la entidad, por el servicio de preaprobación | recheck → identidad → formulario de la entidad → plan con su ficha → firma → [radicación] → 11 |
| 1 | agregador | la API de la entidad | radica → la entidad contesta después |
| 0 | redirect | la entidad, en su sitio | se redirige |

El rt=3 (rotativo) se dobla a rt=2. **El riel 4 se separó el 2026-11-25** (antes se doblaba a CreditopX) y es UNA
sola «delegada»: no se distingue Finandina de Credifamilia. Dos nodos lo explican:

- **Servicio de preaprobación** (`PreApprovalNode.vue`, `preApprovalResponseOf` en `src/store.js`): cuelga arriba de
  «Entidades disponibles» —es ahí, tarjeta por tarjeta, donde se le consulta— y muestra la entidad elegida. Para rt=4 y
  rt=1 dictás lo que contesta pre-approvals-service —aprueba, rechaza o no contesta, el monto máximo y la tasa— y el
  listado y el resto del flujo reaccionan.
- **Motor de cupo · legacy-backend** (`QuotaEngineNode.vue`, arriba de la preaprobación): aplica las categorías. Verificado
  en main el 2026-11-25, se le pregunta en dos momentos y los dos los dispara el servidor del wizard:
  1. en el listado, por pre-approvals-service, por cada tarjeta CreditopX (`POST /api/loans/lender/available-quota`,
     `CreditopXQuotaController::getAvailableQuota`); la delegada que lo usa (Finandina) llega por un alias que está en
     develop y no en main; Credifamilia contesta con su API;
  2. después de validar la identidad (o del formulario de la entidad si no hay validación pendiente), directo y para
     CUALQUIER entidad en casa (`available-quota/extended`): decide codeudor, fecha de pago o cancelada; sin política
     «titular extendida», aprueba sin evaluar.
- **La columna que decide el cupo** (2026-11-25): categorías y tramos → perfilamiento → motor de cupo, de arriba abajo,
  con el motor justo encima de «Validación de identidad» (`placeDecisionColumn` la ubica según dónde cae la identidad).
  La preaprobación llega al motor de izquierda a derecha, sólo si la entidad lo usa. La ficha delegada quedó al lado de «Configurar entidad».
  En qa (medido el 2026-11-25) la política «titular extendida» (tipo 2) la tienen sólo Banco Finandina (149), Motai
  Renting (158), Rent to Own (205) y AltaX (211); CrediPullman y Credifamilia no: `extended` les aprueba sin evaluar.
- **Halo = contesta un tercero** (2026-11-25; antes fue borde punteado): las centrales, Ábaco y el servicio de preaprobación cuando
  decide la API de la entidad (agregador o delegada sin motor). Una central «caída» se marca con borde rojo.
- **El camino de la entidad elegida** (`paint` en `App.vue`): lo que recorre, pleno y con líneas gruesas; su configuración,
  a media luz; lo que no usa (el perfilamiento sin categorías, el motor para agregador y redirect), apagado.
- **Elegir la entidad** (`LenderSelectionNode.vue`, `selectionCheck`): `update-user-request` NO vuelve a consultar el
  cupo; rechaza el monto distinto del pedido de la tienda, la cuota inicial que alcanza el monto y la originación apagada,
  y pasa a 3. Reemplazó a la «Re-evaluación en POS», que dibujaba una consulta que no existe.
- **Ficha de originación delegada** (`DelegatedProfileNode.vue`, `delegatedOf`), sobre «Plan de pagos» y con líneas a lo que
  la lee en main (2026-11-25): el plan (`PaymentDateService`, controladores de PaymentPlan) y la formalización al autorizar
  (`LoanAuthorizationService`), hacia la radicación o el estado final. La tabla `delegated_origination_profiles` es de
  CORE-918 (merge del 2026-11-03); la fila de Finandina, del 2026-11-17 (CORE-845). Las tres claves que eligen código
  (`inputs_source`, `bond_percentage_source`, `formalization`) son de sólo lectura; los valores fijos se pueden cambiar
  ahí mismo para probar «¿y si la fila dijera otra cosa?»: `payment_days` (fichas) y `forced_bond_type` (anticipada,
  vencida o NULL = lo trae la preaprobación), y el % cuando sale de la tabla del FNG, que Flow simula. Lo cambiado se marca
  en ámbar contra lo que vino de qa (`production.baseline.delegated`, lo guarda `bin/flow import`) y «Volver a lo de qa»
  lo deshace.
- **La fianza de la delegada** (`bondOf` en `src/store.js`, como `PaymentPlanPayloadBuilder::resolveBond`, verificado en
  main el 2026-11-25): el % con `fng_table` sale de la tabla del FNG por plazo; con `pre_approval` es el
  `guarantee_percentage` de la preaprobación, que con el motor (`creditop_x_pre_approval`, Finandina) es el **FGA de la
  categoría ganadora** (`lender_users_categories.fga`: 5 % en AA·A·B y 9 % en C·S·Y en qa; sin él, el del convenio) y
  con la API de la entidad (Credifamilia) se dicta en el nodo de preaprobación. El tipo es `forced_bond_type` si la ficha
  lo fuerza; si no, el de la preaprobación (con el motor, siempre anticipada). Hasta el 2026-11-25 Flow simulaba un 10 %
  fijo para todas.

La cuota del riel 4 es aproximada (sin 4×1000 ni intereses de los días hasta la primera cuota).

## Lo que conviene saber antes de tocarlo

- **`npm run build` es la vara**: no hay pruebas de la UI. Mirá cómo se ve con `make ui-shot URL=http://localhost:5252/` (con `make flow` arriba) o en la app.
- Los nombres en español que traía al entrar a my-tools son deuda congelada de `make tablero-naming`; lo nuevo, en
  inglés.
- **El tema y la base son los compartidos** (`theme.css`, `workbench.css` y `workbench.js`, copiados por `make style-sync`;
  `make style-check` lo vigila): el lienzo es el `editor`, el detalle de un campo el `auxiliarybar`, y hay un pie.
  **El tema no se elige en Flow**: lo hereda de Cockpit (claro/oscuro y paleta). `styles.css` arranca con el puente:
  lo neutro apunta a los tokens del tema y lo propio (el color de cada riel y sus tintes, mezclados con la tarjeta)
  queda acá. ⚠ La base también define `.field` (en columna): el de Flow va en fila a propósito.
- **La letra, en dos escalas** (2026-12-09). Lo que está fuera del lienzo (sidebar, tabla, cartera, el detalle de un
  campo) usa la escala de la base (`--text-xs` a `--text-base`, nunca menos de 11 px). La de los nodos del grafo (8 a
  12 px, literales en `styles.css`) se queda: son unidades del lienzo, que se lee con zoom (al abrir encuadra todo, a
  ~0,2), y los nodos están ubicados a mano contando con su alto; subirla los encima.
- **Los radios salen de la base**: `--radius-control`, `--radius` y dos propios declarados en el puente, `--radius-sm`
  y `--node-radius`. ⚠ Flow no usa Tailwind, así que el `--radius-sm` del tema no existe acá: sin esa declaración vale 0
  (así estaba la barra de Cartera). Las marcas de 9 a 14 px (una casilla, una muestra de color) van en 3 px literales:
  con 4 se leen como un círculo.
- `docs/` es histórico, de cuando vivía en `temp/` (cita `playground`, el trazador y `make flow-context`, que ya
  no existen acá).
