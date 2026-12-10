---
id: 150
title: "bo: el backoffice de Creditop por consola"
clase: proyecto
nivel: miguel
stage: work
created: "2026-12-09T16:40:00-05:00"
knowledge: [backoffice-merchants, merchant-onboarding]
jira: []
jira_title: ""
---

## Pendientes

- [x] Conectarse con la sesión de Chrome: `bin/bo connect` la guarda (desde el 2026-12-09 en `connectors/.auth`, antes en el Llavero) y las lecturas
  andan sin navegador.
- [x] Nivel 1, leer un comercio entero: `merchant list|show|health|flags`, `branch list`, `lender list|available`,
  `activation list`, `user list`, `test-advisor show`, `extras show` y `get`. Probados contra dev con CeluTest (372).
- [x] Nivel 2, escribir los comandos del alta, cada uno con `--dry`. Son `merchant create` y `branch create`, por
  merchant-api; la sede se siembra después, como la pantalla. Además `lender add`, con costos en cero salvo el IVA,
  `activation set`, `flag set` y `test-advisor create|password`. Una clave devuelta va al portapapeles, no a la
  pantalla. Los seis se probaron en seco contra dev; `activation set` y `test-advisor create` también de verdad,
  sobre CeluTest y sin cambiar nada.
- [x] Probar el nivel 2 en local: `bo --env local` creó el comercio 550 «CeluTest Local». Después, `branch create`,
  `lender add` (Creditop X), `activation set`, `test-advisor create` y `flag set` (de verdad, y repetido sin cambiar
  nada). La salud pasó de 5 fallas, 1 que impide operar, a 0 que impiden operar.
- [x] Llevar a 11 un crédito del comercio local: la solicitud 468542 del comercio 550 llegó a 11 con Cellshopping X
  (129). Los tres frenos están en bo/CLAUDE.md: F-252 con la demora del flag, Creditop X con su pagaré de Deceval,
  y los mocks de PDF y de centrales.
- [x] Portar bo a un conector para uso transversal: `connectors/backoffice` (cliente, sesión en `.auth`, guarda de
  escritura) y `bin/pg backoffice`, con `bin/bo` como atajo. Probado contra dev (lecturas) y local (lecturas y escrituras).
- [x] El alta entera en un comando: `bo merchant setup` hace los pasos en el orden de la salud y salta lo que ya está.
  Probado en local: el comercio 551 quedó en 23/26 y su primer caso llegó a 11 (solicitud 468543).
- [x] Pasar a knowledge lo aprendido del alta: F-253 (Creditop X y Deceval), F-254 (la salud vacía en local) y la
  demora del flag en F-252.
- [x] Nivel 3, configurar lo que la salud deja abierto: `rules show`, `branch seed`, `branch update`, `credential
  show|set`, `lender costs|remove`, `datacredito set`, `merchant logo` y `extras set`. El comercio 551 llegó a 26/26
  sólo por consola y su caso siguió cerrando en 11.
- [x] Anotar que la salud cuenta las entidades sacadas del comercio: quedó en la tarea «Incidencias» (#100), en «Media».
- [x] Pasar los flags del panel del harness al conector: `dbops merchant-flags|merchant-flag-set` llaman a
  `bin/pg backoffice`. Arregló de paso la vista, que leía la columna `allieds.initial_fee`, borrada. Probado en local
  (leer, prender y apagar en el 551) y leyendo por la API del panel.
- [ ] Borrar el llavero «backoffice» del Llavero (tenía `COOKIE_DEV`): ya no se usa. Depende de: Miguel — su sí.
- [x] `make bo-local` (`bin/bo-local up|status|down|logs|update`): levanta Temporal, merchant-api, legacy y el
  backoffice de `main` más los mocks del harness, desde copias durables en `github/<repo>-bo-local` (estaban en la
  carpeta temporal de una sesión). Probado: bajar, levantar (~15 s), leer y escribir.
- [x] El alta por archivo: `bo apply <archivo.json>` y `bo export <comercio>`; `merchant setup` pasó a ser `apply` por
  banderas y `merchant health` dice el comando que arregla cada regla. Un comercio nuevo (552) quedó en 26/26 con un
  solo comando y su caso cerró en 11.
  Termina cuando arranque todo con un comando y `bin/bo connect --env local` conteste.
- [x] Lo del día a día, con el admin viejo al lado (2026-12-10): `lender create <archivo>` (una entidad de cualquier
  riel con su ficha, la validación de identidad y las reglas copiadas de otra), `lender find|info`, `rules check`
  (qué regla dura deja afuera a una cédula: el caso 468546 sale «✗ Score mínimo · pide 400 · tiene 300»),
  `user create`, `request status` (mover una solicitud de riel 0 o 1, sin tocar la base: la 468516 pasó a 7),
  `credentials health`, `risk-centrals` y `call` para cualquier ruta sin comando. El mapa admin viejo → backoffice →
  `bo` quedó en bo/CLAUDE.md. Probado en local: la entidad 219 se creó y quedó con validación, política y 4 perfiles;
  la 220 copió sus reglas.
- [x] Nivel 4, el cambio de equipo: `device list|show|check|swap|confirm|retry|swaps`. Las lecturas, probadas en local
  sobre el comercio 270; `swap`, `confirm` y `retry` sólo en seco, porque arrancar un cambio manda el código al cliente.
- [x] Probar `device swap` y `confirm` de punta a punta en local contra Candado: el cambio #17 de la solicitud 468529
  cerró con sus seis pasos (un código equivocado antes dio 422), y el #19, con la liberación del anterior fallada a
  propósito, quedó pendiente y lo cerró `device retry … release`.
- [x] Los clientes: `client find|show|otps|otp-reveal` (buscar por cédula, nombre, celular o correo; sus solicitudes;
  sus códigos de la base y del otp-service, con el cupo). Probado en local y leyendo en dev; `otp-reveal` sin probar.
- [x] Un comercio de prueba para QA con sede física, tienda VTEX, asesor y su entidad CreditopX nueva: `ecommerce
  list|create` (y la clave `ecommerce` de `apply`), y `apply` siembra el pdv del asesor. Ensayado en local: entidad 221,
  comercio 555 en 26/26 y su caso en 11 (solicitud 468547); el 556 salió 26/26 con un solo `apply`. Los archivos y los
  comandos de QA, probados en seco contra dev: bo/examples/qa-prueba/.
- [x] Correr en QA los comandos de bo/examples/qa-prueba/: entidad 222 y comercio 373 en 25/26 (el pdv ecommerce del
  asesor de prueba, que en dev sí se crea, sin dirección; `apply` ya se la pone).
- [x] Volver a correr el `apply` en QA: el comercio 373 quedó en 26/26 (1 cambio, la dirección del pdv 2273).
- [x] Un caso en QA con la entidad 222 (canal asesor, comercio 373): listado [222] y cerró en 11 (solicitud 505620),
  con pagaré y plan de pagos generados por las plantillas, sin proyecto del pdf-mapper.
- [x] `apply` prende la autogestión de las CreditopX y el riel 3 (clave `self_management`; `lender behavior` por
  consola): sin ella la CreditopX no se puede elegir desde el asesor (CeluTest, 505621 en qa).
- [ ] Lo que el backoffice tiene y `bo` todavía no: de Usuarios, documentos, centrales y validación manual; y
  `superadmin list|create`.
- [ ] Recetas que juntan varios: `bo merchant setup --lender <id>`, un comercio de prueba listo para originar, con sus
  flags y su asesor. Termina cuando reproduzca CeluTest en un solo comando.

## Objetivo

Hacer por consola, rápido y repetible, lo que hoy se hace a mano en el backoffice: crear y configurar comercios, puntos
de venta, entidades, flags y usuarios. Sirve para Miguel en la terminal y para que un agente lo haga sin manejar la
pantalla.

## Dónde se toca

- `bo/` (`main.ts`, `client.ts`, `connect.ts`, `commands.ts`) y `bin/bo`.
- La sesión vive en el Llavero (`vault/`), en el llavero `backoffice`.

## Cómo se ataca

Con la API del BFF del backoffice y la cookie de la sesión de Miguel, tomada una vez de su Chrome por Jarvis. Los
comandos se suman por nivel, primero los de lectura y después los que escriben, cada uno con la ruta y el cuerpo
leídos en `main`.

## Lo que se evaluó y NO se eligió

- **Hacer cada pedido desde una pestaña de Chrome**, como las recetas de Jarvis (`jarvis/recipes/backoffice/api.ts`):
  anda, pero abre una pestaña por comando. Queda sólo para `connect`.
- **Pedir un token de staff a Cognito con usuario y clave:** obliga a manejar la contraseña de Miguel. La cookie de
  la sesión ya abierta no la toca.
- **Pegarle directo a legacy-backend o al gateway:** piden el token de staff, que sólo tiene el BFF.

## Lo que NO entra

- Escribir en producción desde Claude: `--yes-prod` lo pone Miguel a mano.
- Una interfaz: el backoffice ya es la interfaz.

## Cómo se comprueba

```sh
bin/bo connect
bin/bo merchant show 372
bin/bo activation list 372
```

Resultado (2026-12-09, dev): ficha de CeluTest con sus flags prendidos y la matriz de CREDIMOVIL × sus 2 puntos de
venta; cada comando, unos 2 s.
