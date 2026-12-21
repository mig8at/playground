---
id: 86
title: "Harness"
nivel: miguel
clase: proyecto
stage: work
created: "2026-09-15T17:00:00-05:00"
knowledge: [creditopx-quota, renting-plans, ecommerce-context, lender-listing, backoffice-merchants]
jira: []
jira_title: ""
ramas: ["risk-services-mockery-lambda:dictado-compartido"]
---

## Pendientes

- [ ] **Mañana (Miguel, 2026-12-20).** El login de un CLIENTE de punta a punta en local, sólo con ministack (asesor,
  comercio y staff ya entran; el registro del cliente ya cierra con `make harness-identity A=on`). En este orden:
  1) comprobar si ministack publica las llaves de sus tokens (`/.well-known/jwks.json` del pool de clientes);
  2) en identity-service, que en `local` acepte el emisor y las llaves de ministack (hoy fijos a AWS en
  `internal/infra/auth/cognito.go`), en la rama de las colas o en otra;
  3) un script que haga de la lambda de login: entra contra ministack y pide la sesión a identity
  (`/internal/v1/sessions`, que sólo acepta a esa lambda);
  4) que el gateway simulado de Ariete valide el token real contra ministack en vez de la identidad de prueba.
  Termina con un cliente registrado que vuelve a entrar, abre su sesión en identity y lee un crédito suyo por el
  gateway con su token. Aparte, publicar la rama `feat/local-sqs-queue-url` de identity-service (PR a `develop`, la
  descripción en `artifacts/pr-identity-service-local-sqs.md`), cuando Miguel diga.

- [ ] La red diaria: correr solas las corridas con nombre (`make harness-run RUN=finandina,pullman`) a una hora fija, en
  paralelo, con video y dictamen, guardar si cerraron y avisar cuando una que cerraba deja de cerrar (la idea de Sentinel
  para qa: un cambio que rompe Finandina se ve esa mañana, con el video de dónde y el dictamen de por qué). Termina con
  una corrida agendada de lunes a viernes y un aviso de macOS al fallar. Por ahora no (Miguel, 2026-11-19).
- [ ] Grabaciones con capítulos: marcas en la barra del reproductor por pantalla (el log ya sabe a qué segundo entró
  cada una) para saltar al listado, al formulario o a la firma, y el estado de la base al lado. Termina con una
  grabación de Finandina donde tocar «formulario» lleva a ese segundo.
- [ ] Carriles que muestran la corrida de otro comercio: la pestaña de Pullman mostraba en su celular la 468446 de
  Finandina (comparten carril). Termina con una pestaña que, sin corrida propia, muestra su celular vacío.
- [ ] En qa, «Asesor» se ve prendido en la pregunta del canal hasta que el panel termina de medir el ambiente (sin
  asesor de prueba debería salir apagado desde el principio). Termina con Finandina en qa mostrando «Asesor» apagado
  al abrir la pestaña.
- [ ] El logo de «Finandina Pruebas» (547) en la base local es el de Motai: ponerle el de letra. Termina con la «F» en
  el celular.
- [ ] `harness-doctor` dice que la rama local está atrasada, pero no qué se rompe por eso (CrediPullman da «Class
  LenderDatacreditoRule not found» en la categoría). Termina con el doctor nombrando lo que falta.
- [ ] Unificar las formas de correr el mismo caminador: `harness-walk-wizard ENGINE=browser`, `jarvis-walk` y
  `harness-run` (dejar `harness-run` como puerta, `jarvis-walk` como `harness-run CHROME=1`). Termina con un solo
  comando documentado y los viejos como alias.
- [ ] El ruido conocido de la consola del celular (WebSocket, hidratación de React) sale en cada apertura: juntarlo en
  una línea plegada.
- [ ] Pasar `harness-allied-create` al backoffice nuevo: el admin de legacy-application ya no es por donde se crean
  comercios (CORE-562) y su alta da 500. El comercio y su sede se crean en `merchant-api`, y las entidades y el logo
  en legacy-backend, por el gateway del backoffice con un token de STAFF; el asesor de prueba se crea aparte. Mapa en
  la pila (2026-11-19) y lo que está en main en [backoffice-merchants](knowledge:backoffice-merchants). Termina
  con un comercio de prueba creado por API con su sede, una entidad, su logo de letra y su asesor. Depende de: que
  CORE-562 llegue a main, y un login de staff por API en los conectores.
- [x] ~~Que el caminador (`dev/walk-wizard.ts`) también escriba en el registro de fallas~~ — hecho (2026-11-03): escribe
  `runner: walk` con canal «puerta · motor». De paso se cerró un verde falso: sin `CLOSE`, un caso con entidad pedida
  daba «listo» sin mirar si esa entidad estaba en el listado (en los dos motores); ahora lo comprueba sin elegirla.
- [x] ~~Que `LAMBDA=1` en qa le llegue a Experian~~ (hecho el 2026-11-03): el runner de casos dictaba el perfil con
  `experian_profile_<cédula>`, que sólo entiende el mock local; el lambda de qa lee `experian_<cédula>`, que ya cubre
  `hdcplus`, `acierta-quanto` y `quanto`. `dictateCase` ahora usa `dictateCompanyLambda` cuando el destino es el lambda de
  la empresa. Con eso el cupo de CrediPullman en qa responde Premium en vez de `internal_error`.
- [x] ~~Que el cierre no dé verde con la autorización en 500~~ (hecho el 2026-11-03: un 11 con 4xx/5xx es «autorizada a medias» y la fecha de pago que no se confirma corta el caso): con la 172 sin perfil, la autorización respondió 500, la
  solicitud quedó en 11 sin radicar y el runner contó «CERRÓ». También se traga el fallo de la fecha de pago
  (`selected_payment_date` en NULL). Termina con el estado HTTP de la autorización y la fecha de pago como aserciones.
- [x] ~~Aserciones que le faltan al runner de casos: estado y campos de un endpoint, el plazo guardado y preparar estado
  desde la suite~~ — hecho (2026-11-03): `espera.consulta`, `espera.plazo` y `preparar.perfiles` en `dev/case.ts`, con
  `pkg/profile-prep.ts`. Probado en local con suites que deben dar verde y rojo, y con un perfil apagado y restaurado.
- [x] ~~Que `LAMBDA=1` dicte a Ágil Data el mismo nombre que el caminador escribe~~ — hecho (2026-11-03): el dictado
  usa por defecto `--name`/`--surname` (`dictatedName` en `dev/walk-wizard.ts`), en local y fuera de local; `--agilname`
  sigue forzando otro nombre. Corrido en local por el comercio 26 (pipeline v2): KYC completo, consolidado «CARLOS RUIZ».
- [x] ~~Que el caminador con `ENGINE=browser` espere en `kyc-processing`~~ (`83c1f93c`: espera hasta `E2E_KYC_WAIT_MS`, aprieta «Intentar nuevamente» hasta 2 veces; en qa llegó al listado) — como el motor HTTP (hasta `E2E_KYC_WAIT_MS`). Hoy
  lo trata como una pantalla más y se rinde a los 5 intentos sin avance. Visto en qa con Pullman (94), que va por el
  pipeline. Termina con un recorrido por navegador que espera al pipeline y avanza o dice por qué no.
- [x] ~~Marcar las suites por ambiente~~ (`587e5459`: clave `"ambientes"`, `harness-suite` sale 3, la regresión y `harness-knowledge` saltean) — `harness-regression` corre `credifamilia-materiales-qa.json` en local y la da en
  rojo, y `categorias-creditopx`, `cupo-creditopx` y `compuerta-prami` están calibradas para local: en la base
  compartida fallan igual en qa y en dev, porque Pullman no deja categoría para la 77, Prami no sale en ese comercio y
  Motai R no sale en el listado. Termina cuando cada suite declara dónde vale y los runners saltan las que no.
- [ ] Que `TARGET=dev` del caminador pueda usar un front desplegado. Hoy usa el local (:5174) y no sirve como control de
  qa: falla en la primera pantalla.
- [x] ~~Una suite con la entidad 172~~ (`52f37afd`, `riel4-entidad-generica.json`, 3/3 en local con perfil) — «QA Externo (rt=4)» de local, sin perfil y con perfil: es el caso de una entidad de
  originación delegada que no es Credifamilia (la que va a ser Finandina), que hoy no corre ninguna suite.
- [ ] Que dev y staging le dicten el caso al lambda de centrales como qa: sus backends consultan el lambda viejo
  (`ub79ck0htd`, sin dictado, F-149). Termina con la llamada a Agil Data de una solicitud nueva de dev y de staging yendo a
  `9b6r8ticg0`, y `dev` y `staging` sumados a `COMPANY_LAMBDA` y a `CAPS.lambdaDictado` del panel. Depende de: infra —
  cambiar los secretos `dev/legacy-backend` y `dev/legacy-backend-stg` (borrador del pedido en
  `artifacts/pedido-infra-centrales-dev-staging.md`, sin mandar).

- [ ] Decidir si se publica el dictado compartido de la lambda de centrales (rama `feat/dictado-compartido` de
  `risk-services-mockery-lambda`, probada en local, sin push). Hace falta sólo para probar en la compartida lo que
  depende de lo que contestan las centrales, como el pipeline de KYC. Termina con la rama publicada en un PR contra
  `main` o descartada, y la decisión en un bloque. Depende de: Miguel — si vale la pena.

- [x] Poder correr en local el cobro viejo de la cuota inicial (`initial-fee-payment`): con la cola de Laravel en
  `sync` (local), el trabajo que consulta el estado en Wompi (`app/Jobs/Lenders/Wompi/StatusCheck.php:75`) se vuelve a
  despachar «en 5 s», pero `sync` ignora la espera y se llama sin fin hasta agotar la pila (HTTP 500 «Maximum call stack
  size»). Termina cuando ese camino corre en local sin tocar los demás (p. ej. ese trabajo en una cola asíncrona con su
  worker, o un rodeo del arnés) y queda anotado en la skill `harness-local`.
- [ ] Que la medición de ramas por tarea (`make tareas-ramas`) detecte un revert: hoy marca «ya está en main» un
  cambio que entró y se revirtió (el auto de Refurbi, legacy-backend #1621). Termina con el caso real marcado como
  revertido. Ya hay una propuesta de sesión con el detalle.
- [ ] Que el auto-onboarding guarde los datos personales por el guardado nuevo (v2) cuando el comercio va por el
  pipeline de KYC. **Diagnosticado (2026-11-03): el defecto es del FRONT, no del harness** — `auto-onboarding/verifying.tsx`
  y `otp.tsx` usan sólo los repositorios v1 (`PersonalInfoLegacyRepository`, `PhoneOtpLegacyRepository`), mientras el
  formulario normal resuelve `resolveKycFlow` (`loan-request-form.tsx:259`). Va como incidencia (borrador 22). Del lado
  del harness sólo falta que `dev/auto-onboarding.ts` reconozca `kyc-processing` cuando el front cambie.
  Depende de: el equipo de front — el arreglo en `frontend-monorepo` (PR con permiso de Miguel).
- [x] Al retomar el celular del asesor después de reiniciar el panel, volver a armar el traspaso automático al
  celular del cliente («continuá en tu celular»). Hoy «Retomar» deja al asesor donde estaba pero sin ese paso.
- [ ] Confirmar con una corrida del panel en local que «Buró inyectado» gobierna la categoría: ya se le dicta el caso al mock de centrales antes de personal-info (`dictateCase`). Termina cuando «Categoría por entidad» muestra la categoría de la corrida igual a la predicha, sin la nota «el motor leyó otros datos». Depende de: Miguel — la corrida, con el mock de centrales arriba (`make harness-centrales`).

- [ ] Validar preparación, ejecución, progreso y resultado durante una corrida real.
- [ ] Migrar un llamador a la vez a las funciones de escritura seguras cuando se modifique.
- [x] ~~Migrar los specs de burós al lambda y conservar `source=lambda` como evidencia de participación~~ — hecho
  (2026-11-03): `kyc-subcodes`, `kyc-ui` y `pullman-credipullman` dictan al lambda y afirman en Loki que contestó el
  lambda (`bureauSourceProblem` en `pkg/loki.ts`); los escenarios de burós salieron de `pkg/config.ts`. Quedan en
  `fixme` con motivo: «documento inexistente» y «error del proveedor», porque el backend cae al fixture ante el no-2xx
  del lambda; y la de `kyc-ui` con fecha de expedición, porque sus `data-testid` son de la rama `fe-obs-04` del front.
- [ ] Mantener asserts, transiciones y veredicto como reglas determinísticas.
- [x] Comprobar en qa el sidebar del panel: con Refurbi elegido y canal Asesor, la línea bajo la fila dice «el asesor entra por 6e377fa6 · 3 entidades»; Celucambio, DENTIX, Smart y BCP (Perú) salen con ⚠ y ▶ apagado, con el comando `bin/pg admin test-advisor` en el tooltip. Termina cuando las dos cosas se ven así. Depende de: Miguel — la VPN de dev.
- [x] Comprobar en qa que el panel trae las excepciones del front de PostHog a la consola del celular (`✗ PostHog …`) en una corrida que falle. Termina con una excepción real en la consola. Depende de: Miguel — la VPN de dev.

## Specs

- **S1** · prod es de sólo lectura por regla en el harness — «operaciones rápidas, consistentes en cualquier ambiente, excepto en prod, donde sólo son operaciones de lectura» (Miguel, 2026-11-02)
  `npx playwright test pkg/target-policy.spec.ts`
  dir: harness
- **S2** · un runner que crea solicitudes no arranca en un ambiente de sólo lectura — misma cita
  `E2E_TARGET_READONLY=1 make harness-case TARGET=local CASES=pullman`
  sale: 2
  dice: SÓLO LECTURA
- **S3** · la compuerta de Prami reordena el listado, no excluye — «¿esta regla excluye, o sólo reordena?» (CLAUDE.md raíz)
  `make harness-case TARGET=local SUITE=suites/compuerta-prami.json`
- **S4** · el caminador atraviesa el pipeline de KYC hasta el listado — «agrégalos» (los manejadores de `/abaco` y `/kyc-processing`, Miguel, 2026-11-02)
  `make harness-walk-wizard TARGET=local FLOW=merchant MANUAL=1 LAMBDA=1 CASES=sonria`

## Sesiones compartidas

El harness delega las sesiones a `connectors/admin` y `connectors/advisor`. La configuración de login
vive en `connectors/.env.<ambiente>` y el único estado de navegador en `connectors/.auth/sessions/`.
Los comandos existentes se conservan. Las cachés Cognito antiguas sin identidad necesitan un primer
login desde el conector; no se atribuyen automáticamente a la cuenta configurada.

```sh
make harness-login TARGET=local
make harness-session TARGET=local
bin/pg advisor status --target local --json
```
Resultado: login abre una ventana y guarda la cuenta elegida; los chequeos muestran validez sin cookies.
El contrato y las pruebas están en [connectors](repo:my-tools/connectors/CLAUDE.md#L1).

## Cómo se comprueba — y el material

El diagnóstico combina configuración y sondas de lectura; la corrida sigue comprobando el desenlace.
Declarar sólo los mocks que necesita el caso:

```harness
make harness-environment TARGET=local LIVE=1 MOCKS=bureaus,pdf-mapper JSON=1
```
Resultado: muestra si la API se identifica, el wizard contesta y MySQL acepta `SELECT 1`, además de los
puertos de los mocks. El programa devuelve 1 ante un fallo requerido (Make informa 2); los mocks opcionales caídos no bloquean.
Un timeout conserva su incertidumbre y un HTTP 500 no se lee como servicio listo.

Las regresiones se comprueban sin login real ni datos de clientes:

```sh
cd harness && npx playwright test pkg/environment-health.spec.ts bin/preflight.spec.ts pkg/wizard-health.spec.ts pkg/sessions.spec.ts --reporter=list
```
Resultado: cubre respuestas HTTP engañosas, timeouts antes y después de las cabeceras, guardas de
hosts locales y credenciales antiguas que sólo pueden producir un aviso sin contraseña.

Para comprobar el código de salida con MySQL local real y API/wizard efímeros:

```sh
node tablero/tasks/harness/artifacts/observe-environment-health.mjs
```
Resultado: exige 0 con un mock opcional caído, 1 al exigir ese mock o recibir HTTP 500/otra API,
y 2 ante argumentos inválidos. Cierra los servidores efímeros al terminar.
El informe guardado está en `artifacts/environment-health-validation.json`.
