# Probeta · extensión de Chrome

El laboratorio de las pruebas a mano: mezclás persona, centrales y monto, y mirás qué sale.

Un panel lateral junto al wizard (qa, dev, staging o local) para probar **a mano** con un cliente listo. Habla con el
panel del harness (`localhost:5195`, rutas `/api/ext/*` en `panel/server.ts`), que es quien le dicta al lambda de cada
ambiente. La extensión no guarda credenciales. `make harness-extension` dice cómo cargarla.

- **Persona**: cédula, nombre, celular, correo y monto. ↻ arma una persona sin cliente activo en esa base. ⧉, a su lado, copia esos datos
  (una línea por campo: «Cédula: …»), también con la solicitud en curso. Al escribir la
  cédula en el wizard, el panel la toma y dice si ya existe.
- **Centrales**: perfiles (Aprueba, Sin empleo, Score bajo, Experian sin info); los valores, plegados en «Ajustar
  valores», como la vista Burós del panel.
- **Nueva solicitud**: persona nueva (cédula, celular y correo sin cliente activo), centrales dictadas y la pestaña al
  inicio del flujo en el que está (`/<flujo>/<sucursal>/solicitar?amount=<monto>`, autogestión o asesor). **No da de baja
  ni borra a nadie**: el cliente y la solicitud anteriores quedan en la base (decisión de Miguel, 2026-11-20; si un día
  hace falta, un script de limpieza aparte). **Rellenar**: escribe lo de arriba en la pantalla, y en la del OTP (el
  del ingreso, 4 dígitos, o el de la firma del pagaré, 6) el que lee en ese momento, sólo si su largo es el del campo.
  En la pantalla de la fecha de expedición elige el día, el mes y el año del campo **Expedición** (por defecto
  2010-08-20, la del harness): abre cada combo de Radix en orden, como lo haría la persona, y si ya muestra la fecha no
  lo toca.
- **Con una solicitud en curso** (la pestaña pasó de `…/solicitar`), los datos de la persona quedan bloqueados: son los de
  esa solicitud. El perfil de las centrales sigue editable.
- **Antes de cada envío de datos personales** («Siguiente», «Continuar») la página espera un instante a que el panel
  vuelva a dictar: el lambda olvida lo dictado en minutos (F-139).
- **OTP**: en local, los últimos 4 del celular; fuera, el último que generó el servicio de OTP (el de #qa-messages).
- **Recorrido** (pestaña): la línea de tiempo —bolitas que se llenan con las pantallas por las que pasa la pestaña, con su hora—
  y, al lado del título, la solicitud y la entidad. Los pasos fijos (monto, celular, código, datos personales, empleo,
  entidades, confirmación, identidad, fecha de pago, firma) salen siempre; los opcionales sólo si se pasó por ahí. El
  último punto, «Autorizada (11)», lo dice la base; una cancelación o un rechazo lo pinta en rojo.
- **La base de la solicitud** (pestaña **Base**): una pestaña por tabla que toca la solicitud (`user_requests`,
  `users`, sus registros, las centrales, summaries, field values, CreditopX, la transacción con la entidad, `logs`), con
  sus filas —las de esa solicitud y su cliente, no por ventana de tiempo: la base de qa es compartida— en una tabla
  horizontal, sólo con las columnas que aportan (afuera lo repetido, lo cifrado y lo interno; «todas las columnas» las
  muestra). Un objeto
  JSON (`{…} 9 claves`) o un texto largo se toca y se abre entero y formateado debajo, con «Copiar». La respuesta de cada central (`data`, cifrada con el APP_KEY del backend) dice «🔒 cifrado»: al tocarla se
  descifra y se abre formateada (sólo clientes de prueba, nunca prod). Los números de catálogo (estado, entidad, central, campo, estado de CreditopX, sucursal…)
  van subrayados: al pasar el mouse, la celda cambia el número por su nombre (`11` → «Autorizada»). Lo que cambió desde
  la lectura anterior queda resaltado 20 s (● en la pestaña). Sólo lectura (`dbops request-tables`), cada 5 s y sólo con
  una solicitud en la pestaña. No ve lo que se borra; cada celda va completa hasta 40 KB y las credenciales no se leen.
- **El botón del paso**, debajo de «Nueva solicitud» y «Rellenar», a todo el ancho: aparece en las pantallas que en las
  pruebas no se pueden resolver como la persona y desaparece al pasarlas.
  - `…/continue` («Solicitud en validación de usuario», el asesor terminó): **Continuar aquí** lleva la pestaña a
    `/self-service/<sucursal>/<solicitud>/confirmation`, el link que le llegaría al cliente por WhatsApp. En la página
    misma aparece el mismo botón, flotante abajo.
  - `…/identity-validation` (la selfie de ADO, que no se puede hacer desde un Chrome de escritorio): **Aprobar
    identidad** la aprueba a mano como el admin (`dbops identity-approve`, lo mismo que el panel con sus celulares) y
    vuelve a `…/confirmation`. Sólo si la solicitud es del celular de arriba y su cliente tiene correo de prueba; nunca
    prod. Es un rodeo: no prueba que la validación real funcione.

- **La solicitud, abajo, en seis pestañas** (2026-11-26; **Categorías** y **Cascada**, 2026-11-27): **Recorrido**, **Base**, **Documentos**, **Voucher**, **Categorías** y **Cascada**; la elegida se
  recuerda en la máquina. **Documentos** muestra una miniatura de la primera página de cada documento firmado
  (`user_request_signing_documents`: vinculación, T&C, pagaré…), con la hora de la firma; al tocarla, el PDF se abre en
  una pestaña aparte. «Descargar» lo baja como `<solicitud>_<documento>.pdf` y «descargar todos» los baja juntos. El
  panel sirve los PDF y arma las miniaturas (`/api/ext/documents` y `/api/ext/document`, `thumb=1` con `pdftoppm`,
  guardadas en memoria): la primera vez tardan unos segundos. Sólo desde el bucket de S3 o el S3 local, y fuera de local
  sólo de un cliente de prueba. Se vuelve a leer cada 15 s. Probado con la 505329 de qa: las tres miniaturas, la hora
  bien y el T&C abierto aparte.
- **Voucher** (2026-11-26): la tirilla «¡Transacción exitosa!» que el backend arma al quedar Autorizada (11) y le manda
  al cliente, la que mira el comercio para entregar. Se ve entera; al tocarla o con «Abrir» se abre en otra pestaña, y
  «Descargar» la baja como `<solicitud>_voucher.pdf`. No queda en la base: el panel (`/api/ext/voucher`, `info=1` dice
  si está) la busca en el bucket por su llave fija, `admin/allieds/vouchers/<cédula>-<request_number>.pdf`, con la raíz
  del bucket de un documento firmado (en local sin firmados, el `AWS_URL` del backend). Si la solicitud está en 11 y no
  está, lo dice: es un «Voucher generation failed» del backend. Probado con la 505329 de qa (145 KB, la miniatura bien).
- **Esqueletos y lo recordado** (2026-11-26): lo último que se leyó de cada solicitud (tablas, documentos, voucher)
  queda en memoria y en `chrome.storage.session` (las últimas 12), así que al volver a una pestaña se pinta al instante
  y se refresca detrás, aunque el panel se haya cerrado. Lo que nunca se leyó muestra un esqueleto del tamaño final
  (la consola con sus pestañas y filas, tres tarjetas de documento, el hueco del voucher) y la consola guarda su alto
  con datos, para que nada salte al llegar. Visto con un Chromium sin ventana y la API con 4 s de demora: a 0,4 s de
  volver ya estaban las tablas y el voucher.

- **Categorías** (quinta pestaña, 2026-11-27): con el hash de la sucursal de la URL, cada entidad que decide con
  categorías (CreditopX, y la delegada que usa el motor de cupo, como Finandina) con sus categorías activas en orden. Cada
  una dice lo que pide y lo que tiene el cliente de «Centrales», ★ la que ganaría y, en las que no, qué la tumbó. Las que
  no usan categorías (agregadores, redirect, la delegada con su API) van en una línea al pie. La lógica es la de Flow
  (`flow/src/categories.js`, compartida): es una **réplica** del motor, no el motor. Por eso, con una solicitud en la
  pestaña, al lado va lo que el motor **registró** (`users_category_log`) con ✓ si coincide o ≠ si no. Lo que Probeta no
  dicta lo pone el mock de Ágil Data (edad 25, género M) o el cliente por defecto (historia desde 2015-01-01, cuotas que ya
  paga $ 0): va dicho arriba y marcado «(mock)» en cada requisito. El panel lo arma en `/api/ext/categories`
  (`harness/pkg/branch-categories.ts`, sólo lectura por `bin/pg`; la sucursal se guarda 60 s). Se vuelve a pedir al
  cambiar el perfil o la pestaña y, con solicitud, cada 15 s. Probado en qa el 2026-11-27: la 505346 (Finandina, sucursal
  `c0fca632`) predice Riesgo Y · Empleado por $ 7.500.000 y el motor registró lo mismo.

- **Cascada** (sexta pestaña, 2026-11-27): las centrales en el orden en que el backend las consulta, como el Recorrido:
  Ágil Data → Mareigua → TusDatos → Experian → Ingreso. **Antes de que se consulten**, la bolita de Ágil Data y la de
  Mareigua se tocan: cambian lo que contesta esa central entre «responde» (lo de «Centrales») y «sin información» (la
  respuesta real del lambda a una cédula sin aportes: Ágil Data `codRespuesta 02`, Mareigua `respuesta_id 2`), y se
  vuelve a dictar en el momento. Sirve en local y en qa. Mareigua sólo se consulta si Ágil Data no trae información
  (`OnboardingService::storePersonalInfo` en legacy-backend), y entonces **su nombre reemplaza al de la persona**: por eso
  se le dicta siempre con el nombre de arriba. **Después**, cada bolita dice lo que pasó: ✓ contestó el lambda, ! cayó al
  fixture o no trajo información, ○ no se consultó; abajo, de qué central salió el ingreso (la primera con monto real en
  `user_summaries`, como `IncomeFieldsConstants::FORMAL_INCOME_SOURCES`) y el campo 87. Quién contestó sale de las marcas
  `risk_central.source` de Loki en la ventana de la consulta: si el lambda falla, el backend sigue con el fixture sin
  avisar (F-139). Experian dice si la sucursal lo consulta (`bin/pg experian check`). El panel lo arma en
  `/api/ext/cascade` (`harness/pkg/cascade.ts`, sólo lectura). Probado el 2026-11-27 en qa: la 505346 leída (Ágil Data y
  Experian del lambda, Mareigua sin consultar, ingreso de Ágil Data) y el dictado «sin información» de Ágil Data con
  Mareigua respondiendo para una cédula nueva (10/10 y 6/6 lecturas).

  **«Falla» y «real», con el conmutador de centrales** (2026-11-27, sólo LOCAL): si el backend tiene el conmutador
  (`RiskCentralOverrides` de legacy-backend, encendido con `RISK_CENTRAL_OVERRIDES_SCOPE=local`), las cuatro bolitas
  (que pasan por mock → sin datos → falla → real; TusDatos y Experian, mock → falla → real) suman «falla» —el backend la da por caída: 503 en Ágil Data, Mareigua y TusDatos, la excepción de conexión en Experian,
  sin caer al fixture ni mandar las alertas— y «real» —el proveedor de verdad, con cualquier cédula: las pruebas se hacen con datos propios, y con datos inventados
  el proveedor contesta su error, que la cascada muestra—. El pedido es por cédula y vence a las 2 h;
  «Nueva solicitud» se lo vuelve a pedir para la cédula nueva, y volver a «mock» lo borra. Lo hace el panel en
  `/api/ext/switch` (`harness/pkg/central-switch.ts`) con el comando `risk-centrals:override` dentro del contenedor, sin
  token. Después de la consulta, una central que falló a propósito sale ✗ «falló a propósito (conmutador)», también con
  el pedido vencido: la marca «Risk central override applied» de Loki queda en la solicitud. **En qa también** (desde el 2026-11-27, con `RISK_CENTRAL_OVERRIDES_SCOPE=qa` en el secreto del servicio): el panel
  corre el mismo comando en el contenedor local apuntado a la base compartida, con `scope=qa` y la hora de Bogotá; el
  pedido queda en la tabla y lo aplica el backend de qa (dev y staging no lo ven). Probado ese día en qa: Mareigua en falla
  y Ágil Data sin datos para una cédula nueva (solicitud 505350) → Mareigua no guardó nada, el backend de qa dejó «Risk
  central override applied» en Loki, siguió por TusDatos y Experian, y llegó al listado con 6 entidades. Probado el 2026-11-27 en local: Ágil Data «sin información» y
  Mareigua en falla para una cédula nueva (solicitud 468466) → Mareigua no guardó nada, siguió TusDatos y el ingreso salió
  de Quanto; la cascada marcó a Mareigua con la falla pedida y a las otras tres con el lambda.

  ⚠ **Los botones de escenarios se sacaron el mismo día** (pedido de Miguel: ruido para depurar). En la pestaña se
  toca cada bolita; los escenarios siguen sólo para `bin/probeta set --scenario`. «Quanto» (en «Ajustar valores») es el
  ingreso que estima Experian por Acierta+Quanto: vacío, igual al ingreso; 0, no estima. Se dicta también en qa.

  **Escenarios y la cuenta de cada central** (2026-11-28): arriba de la cascada, una fila de escenarios deja las cuatro
  centrales como hace falta de un toque, en vez de pasar bolita por bolita: «Todo mock», «Ágil Data sin aportes» (el
  ingreso sale de Mareigua), «Sin ingreso» (ni Ágil Data ni Mareigua traen), «Ágil Data caída», «Mareigua caída»,
  «Experian caído», «Experian real» y «Mareigua real». Los que piden falla o real se apagan si el backend no tiene el
  conmutador. Se aplican a la cédula de arriba (dictado y conmutador) o, sin cédula, esperan a «Nueva solicitud», que
  los toma al tocarla. Mientras se aplican, la lectura periódica del conmutador no los devuelve a «mock» (pasaba con
  una cédula nueva, cuyo dictado en qa tarda más de 15 s). Después de la consulta, cada central dice además con qué
  CUENTA salió —la de una entidad de la sucursal con su credencial, o la de Creditop por configuración; Experian, por
  producto— (las marcas «using the account of a lender of the branch», «using the default account» y
  «getCredentials finished» de Loki, sólo las de esa solicitud) y a qué host llamó, también sin pedir real. Probado el
  2026-11-28 en qa con la extensión cargada en un Chromium: «Experian real» y «Nueva solicitud» → 505360 con Experian
  real por la cuenta de Banco Finandina (credencial 15) contra el UAT de Datacrédito, sin score (cédula inventada), y
  Ágil Data del lambda; leída la 505359, Mareigua real por la credencial 14 con 400 y Experian Acierta+Quanto por la
  cuenta de Creditop.

**Probeta por consola** (2026-11-28, `bin/probeta`): un agente la configura sin abrirla ni pedirle nada a la persona.
`bin/probeta set --scenario <id> --profile <id> [--occupation …] [--income …] [--new]` deja una configuración pedida en
el panel (`/api/ext/probeta/config`). Probeta la toma en su vuelta de cada 2 s y la aplica una sola vez, como si se
tocara a mano: perfil, valores, escenario (dictado y conmutador) y, con `--new`, «Nueva solicitud». Si la pestaña activa
no es el wizard, trae al frente la última del wizard, porque Probeta sigue a la activa. `set` espera a que lo confirme e
imprime cómo quedó; `bin/probeta state` lee lo que Probeta reporta en cada vuelta; `bin/probeta scenarios` lista los
escenarios. Probeta tiene que estar abierta: al recargar la extensión, Chrome cierra el panel lateral, y lo pedido
queda esperando hasta que se abra. ⚠ Con Probeta abierta, su perfil manda: antes del «Siguiente» de datos personales
vuelve a dictar con él para la cédula tecleada en la página, así que un dictado hecho por fuera queda pisado. Por eso se
configura con `bin/probeta`, no dictando aparte. Probado el 2026-11-28 en qa con Jarvis recorriendo el wizard en el
Chrome de Miguel: `set --scenario noAgil --profile approves --new` → 505368, con Ágil Data sin información, el ingreso
de Mareigua (2.500.000, cuenta de Banco Finandina, credencial 14) y Finandina aprobada en el listado (Riesgo Y ·
Empleado, cupo 7.500.000).

**Avanzar el wizard desde la consola** (2026-11-28, `bin/probeta next [--until <pantalla>]`, extensión 0.4.0): Probeta
recorre la pestaña del wizard pantalla por pantalla desde la página misma (el content script): rellena lo de la persona
(monto, celular, el OTP leído del servicio, datos personales, expedición), confirma la titularidad, en información
laboral pone la situación y el ingreso del perfil, y toca continuar cuando se habilita. Para hasta la pantalla pedida
(por defecto `lenders`). Un cambio de pantalla se nota por la URL entera (el monto y el celular comparten ruta) o por
la firma del contenido (datos personales tiene dos fases en la misma ruta), y una pantalla que todavía carga se espera.
Medido el 2026-11-28 en qa, en el Chrome de Miguel: `set … --new` + `next` → 505379 en el listado de Finandina en 38 s
(con Jarvis, pantalla por pantalla, eran 4 a 5 minutos). Más allá del listado (elegir la entidad, formulario 25, firma)
no avanza: para llegar a 11, el caminador del harness. `bin/probeta state` dice la versión de la extensión.

⚠ Sólo qa y local aceptan dictado (F-149): en dev y staging el panel lo avisa y las centrales contestan lo de por
defecto. Nunca prod. `sidepanel.html#tab=<id>` ata el panel a una pestaña (para abrirlo como página o probarlo).

Probado el 2026-11-20 en un Chromium con la extensión cargada contra qa: persona nueva, dictado, monto y celular
rellenados, el OTP leído del servicio, datos personales rellenados y el envío frenado para volver a dictar (505190).
