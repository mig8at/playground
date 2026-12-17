---
id: 151
title: "Habilitar el botón de recaudo desde el backoffice"
stage: evaluation
created: "2026-12-10T10:02:14-05:00"
knowledge: [creditopx-payment-application, admin-panel]
jira: []
ramas: legacy-backend:branch-payment-registration, legacy-backend:branch-payment-registration-lab, frontend-monorepo:branch-payment-registration, frontend-monorepo:branch-payment-registration-lab, frontend-monorepo:branch-payment-registration-help-text, legacy-application:branch-payment-registration, legacy-application:pullman-payment-method-required, legacy-application:pullman-method-before-confirm
jira_title: "Habilitar el botón de recaudo desde el backoffice"
---

## Pendientes

- [x] Ubicar en `main` qué es hoy el «botón de recaudo» y cómo se apaga — es «Registrar pago» del portal de
  comercio, y hay DOS mecanismos (ver «Dónde se toca»).
- [x] Confirmar con Viviana qué botón es y a quién se le apaga — contestó el 2026-12-10 (ver «Lo que dijo Viviana»):
  «Registrar pago», por **punto de venta**, el canal es el tipo de sede, lo piden los comercios y lo manejan los KAM.
- [ ] Cerrar con Viviana la duda que queda; termina cuando contesta.
  Depende de: Viviana Gómez — si se apaga sede por sede o por canal. La de qué sede manda la contestó el 2026-12-10
  16:51: manda la sede donde el cliente paga (ver «Lo que dijo Viviana»).
- [x] El interruptor en el backoffice, en local — legacy-backend (6741b2a18) y frontend-monorepo (bde071dfe), que
  llegaron a lab con los PRs de abajo. Probado en el backoffice local: apagado y prendido en la sede 563 de Amoblando
  Pullman, escrito en la base local, la otra sede intacta (ver la pila).
- [ ] Visto bueno de Oscar al diseño y a la única lectura en legacy-application (el botón no existe en otro lado; ver
  «Por qué igual se toca legacy-application»).
  Depende de: Oscar Rincón — alcance.
- [x] PR a `lab` de legacy-backend ([#2312](https://github.com/Creditop-SAS/legacy-backend/pull/2312)) y frontend-monorepo
  ([#1723](https://github.com/Creditop-SAS/frontend-monorepo/pull/1723)): los mergeó Miguel el 2026-12-10 (lo del
  backoffice va a lab, sin PR a qa; el backoffice de dev le pega al legacy de lab). El back chocó con
  `embedded_origination` (otra columna por sede que lab ya tiene) y se resolvió dejando las dos.
- [x] Migración corrida en la base compartida (dev, qa, staging y lab) el 2026-12-10, sólo la de la tarea con `--path`:
  `tinyint(1) NOT NULL DEFAULT 1`, las 1838 sedes en 1 y la fila en `migrations` (medido, ver la pila).
- [x] Producción: llegó con el paso a producción del 2026-12-15 — legacy-backend `v0.7.4`
  ([#2359](pr:legacy-backend#2359)), el backoffice ([#1761](pr:frontend-monorepo#1761), desplegado en verde) y
  legacy-application `v1.2.31` ([#430](https://github.com/Creditop-SAS/legacy-application/pull/430), con #434, #438, #440
  y #441). La migración `enable_payment_registration` corrió en producción (batch 262) y la columna existe (ver la pila).
- [ ] Probarlo en producción: apagar y volver a prender una sede desde el backoffice de producción y ver que
  «Registrar pago» se esconde y vuelve. Termina con el caso en la pila.
- [x] legacy-application: «Registrar pago» lee el interruptor de la sede del crédito — e34cbeeae, mergeado a `develop`
  con [#434](https://github.com/Creditop-SAS/legacy-application/pull/434). Sólo en el portal del comercio: apagado, no se muestra y el registro se
  rechaza (también el pendiente de Pullman). Probado en local contra el controlador (ver la pila).
- [x] Que el admin también lo respete — decisión de Miguel (2026-12-11): el interruptor manda para todos los roles.
  [#438](https://github.com/Creditop-SAS/legacy-application/pull/438) mergeado y desplegado en dev (685b9fdfa); Duncan
  repitió los casos 4 y 5 en el admin el mismo día: con la sede apagada ya no sale «Registrar Pago» (ver la pila).
- [x] Ver el botón esconderse en pantalla en el portal del comercio — 2026-12-10, en local con la rama de #434: apagada
  la Sede Chapinero desde el backoffice local, «Registrar Pago» desaparece y el registro enviado igual se rechaza sin
  guardar; prendida, vuelve (ver la pila).
- [x] El texto de ayuda del interruptor dice que manda la sede donde se cobra —
  [#1730](https://github.com/Creditop-SAS/frontend-monorepo/pull/1730) mergeado a lab el 2026-12-11; ya se ve en el
  backoffice de dev.
- [x] PR de legacy-application a `develop` — [#434](https://github.com/Creditop-SAS/legacy-application/pull/434)
  mergeado el 2026-12-11 (7272c8187) y desplegado en dev el mismo día. Manda la sede de quien registra el pago, y la
  del crédito si no tiene una propia.
- [x] Probarlo en dev de punta a punta — 2026-12-11: apagada la sede 390 de AP Pruebas en el backoffice de dev, el
  crédito 505634 (vendido en la 2192, prendida) dejó de mostrar «Registrar Pago» a un usuario que cobra en la 390;
  prendida otra vez, vuelve (ver la pila y las capturas `dev-*.png` en artifacts).
- [ ] Terminar el plan de prueba de [artifacts/duncan-test-plan.md](artifacts/duncan-test-plan.md): casos 1 a 5 en dev
  el 2026-12-11. El 7 (registrar un pago con todo prendido) tropezó con dos errores viejos del pago de CrediPullman, no
  de esta tarea: [#440](https://github.com/Creditop-SAS/legacy-application/pull/440) (mergeado) cambió la página de error
  por un aviso, y [#441](https://github.com/Creditop-SAS/legacy-application/pull/441) (mergeado, ya en producción desde
  `v1.2.31` de legacy-application, 2026-12-15) pide el método y la tienda antes de confirmar, para que las cuentas sin
  código también puedan. Termina cuando Duncan repite el 7 con su cuenta de administrador (sin código).
  Depende de: Duncan — repetir el caso 7.
- [ ] Llevar a `knowledge/` cómo se decide si un comercio ve «Registrar pago» (permiso, lista de comercios,
  `enable_collection`): hoy ningún tema lo cuenta.

### Lo que dijo Viviana (Slack, 2026-12-10 12:24)

Se le preguntó en términos de negocio, sin nombres técnicos.

1. **Qué botón:** el de registrar un pago que el cliente hace en el punto de venta. Es «Registrar pago».
2. **A quién:** «se prende y se apaga para puntos de venta dentro del comercio». O sea, por **sede**
   (`allied_branches`), no por perfil de usuario ni por entidad.
3. **Canal:** «punto de venta, ecommerce o venta asistida». No es el riel: es el **tipo de sede**, que ya existe
   (`allied_branches.point_of_sale_type`: `physical`, `assisted_sale`, `both`; la sede ecommerce se reconoce por su
   credencial en `allied_ecommerce_credentials`, a propósito sin columna propia).
4. **Por qué:** lo indica el comercio. No hay una regla de negocio detrás: es una preferencia de cada comercio.
5. **Quién:** los KAM.

**Segunda respuesta (Slack, 2026-12-10 16:51), a «¿qué sede manda?»:** el pago en caja es plata en efectivo que el
cliente lleva al punto de venta; el comercio la recibe y la registra en la plataforma, y como se recibió en caja la
plata queda en el comercio. Miguel lo cierra así: se prende o se apaga por decisión del comercio. O sea, **manda la
sede donde el cliente paga**, no la de la venta: una sede apagada no registra ningún pago, sea de un crédito vendido ahí
o en otra.

### Lo que queda por preguntarle

1. ~~Si un crédito se sacó en una sede y el cliente va a pagar a otra, ¿qué sede manda?~~ Contestada: la sede donde
   el cliente paga.
2. ¿Basta con prenderlo y apagarlo sede por sede, o quieren apagarlo de una vez para todas las sedes de un canal
   (por ejemplo, todas las ecommerce del comercio)?

## Objetivo

Que el equipo autorizado prenda o apague el botón de recaudo de un comercio (y, si aplica, de un canal) desde el
backoffice, sin pedirle un cambio a Tecnología, y que el cambio se vea en el portal del comercio sin desplegar.

## Dónde se toca

**Qué es el botón.** «Registrar pago» del detalle de un crédito CreditopX en el portal del comercio (legacy-application,
Inertia/Vue). Se pinta en dos vistas, la del admin y la del comercio:

- `resources/js/pages/admin/requestsCreditopX/request-detail/RequestDetail.vue` → `canRegisterPayment()` (~L2076): saldo
  sobre el residual del lender, `register_status == 1`, **`enableCollection`** y que no sea una utilización de rotativo.
- `resources/js/pages/customer/requestsCreditopX/request-detail/RequestDetail.vue` (~L332): la misma condición, en línea.
- `resources/js/components/creditopx/PaymentDialog.vue`: el diálogo; `hasRegisterPaymentPermission` (~L557) mira el
  permiso; L888 salta el OTP para `register payments without otp` **o el lender 160, quemado**.
- `app/Http/Controllers/{Admin,Customer}/CreditopXRequestHistoryController.php` (~L809 / ~L161): leen
  `enable_collection` del par comercio × entidad (default `true`); el de comercio arma los puntos de venta de Pullman
  sólo si `lender_id == 77` (quemado).

**Mecanismo 1 — `lenders_by_allieds.enable_collection` (dato, por comercio × entidad, para TODOS los usuarios).**
Columna de 2025-08 (migración `2025_08_11_215648_…`, en los dos monolitos). Se edita:

- en el admin viejo: `AlliedLenderEditModal.vue` / `AlliedLenderCreateModal.vue`, switch «Habilitar recaudo»;
- en el **backoffice nuevo**: legacy-backend `Modules/Backoffice/App/Services/MerchantSectionsService.php` (L27,
  grupo «Comportamiento», `lenders()` L323) lo manda como interruptor, `MerchantSectionsWriterService.php` (L20) lo
  escribe por `PUT /merchants/{merchant}/lenders/{lender}`, y frontend-monorepo
  `modules/backoffice/merchants/src/components/MerchantSections.tsx` (~L560) pinta los grupos de forma genérica.
  ⚠ Leído, no corrido: falta verlo en pantalla.

En prod sólo 13 de 1.716 pares lo tienen apagado, **ninguno CreditopX**: nadie lo usa para esto.

**Mecanismo 2 — el permiso `register creditop x payments` (por usuario; el que se usó con Minca).**

- legacy-application `app/Support/Users/CreditopXMerchantAccess.php`: da el permiso a Comercial (4), Superadmin (6) y
  Admin comercio (7) de todo comercio con un lender tipo 2 o 3; lo recalculan los observers de User, LendersByAllied y
  Lender. Excepción: el setting **`creditop_x_allieds_without_comercial_payments`** (lista de `allied_id`) se lo quita
  a los **Comerciales** de esos comercios, y con él «bajar el valor de las próximas cuotas».
- legacy-application `app/Console/Commands/RegisterPaymentPermissionCommand.php`
  (`creditopx:register-payment-permission --allied= --revoke|--grant`): **la única forma de cambiar esa lista**. Por eso
  hoy hay que pedírselo a Tecnología. Para los perfiles 6 y 7 el retiro no dura (la regla se lo devuelve).
- legacy-backend **no conoce** ni el permiso ni el setting (`git grep` vacío en `main`), y el backoffice nuevo vive
  ahí.

## Cómo se ataca

**Con lo que dijo Viviana, el camino es D** (abajo): un interruptor por sede. A, B y C quedan como lo que se evaluó.

**D. Un interruptor «Registrar pagos» por sede, editable por los KAM en el backoffice.**

Medido en prod el 2026-12-10: las sedes de comercios con CreditopX son 846 físicas (114 comercios), 6 de venta
asistida, 34 ecommerce y 61 sin tipo; ninguna `both`. Los 64.413 pagos registrados son de solicitudes con sede
(`user_requests.allied_branch_id`): la sede del crédito siempre se conoce.

1. Back (legacy-backend, módulo Backoffice): una columna en `allied_branches` (booleana, prendida por defecto, para
   que nada cambie al migrar) que se lee y se escribe en la sección de sedes, como `point_of_sale_type`
   (`MerchantSectionsService` / `MerchantSectionsWriterService`, `UpdateBranchRequest`), con la auditoría del resto
   de las escrituras del backoffice. Limitado al rol de KAM si el backoffice ya distingue roles (por verificar).
2. Portal (legacy-application): **sólo leer** el dato, en `App\Support\AlliedBranches\BranchPaymentRegistration`. El
   controlador del comercio lo suma a `enableCollection` (el mismo prop que ya esconde el botón) y el registro lo
   rechaza; la vista del admin de Creditop no cambia (por decidir con Oscar). Ni pantalla ni regla ni migración
   ahí (la tabla es compartida: application ya usa `allied_branches` y `user_requests.allied_branch_id`). El cambio se
   ve en la siguiente carga, sin desplegar.
3. Front del backoffice (frontend-monorepo): el interruptor en la ficha de cada sede, con el tipo de sede a la vista.
4. Minca: lo de los comerciales (`creditop_x_allieds_without_comercial_payments`) es otra cosa —por perfil, no por
   sede— y se deja como está; se avisa a Oscar por si quieren pasarlo también al backoffice.

Un PR por repo: legacy-backend, legacy-application y frontend-monorepo.

**Por qué igual se toca legacy-application** (la idea, con Oscar, es apagarlo, y nada nuevo debe vivir ahí): el dato, la
regla y la pantalla del KAM van al backoffice; pero el botón que se esconde sólo existe en el portal del comercio, que es
legacy-application. Medido en `main` el 2026-12-10: frontend-monorepo no tiene portal de comercio (`modules/admin` es
sólo `lender-portal`; el backoffice configura, no registra pagos), y en legacy-backend el módulo `Loans` sólo lleva el
pago del **cliente** (Wompi, `/api/loans/payments`), no el registro en caja del asesor. Sin esa lectura, el interruptor
no apagaría nada hasta que el portal se migre. Se le confirma a Oscar.

Los caminos que se plantearon antes de la respuesta:

**A. Ya existe: usar «Habilitar recaudo» (si el botón se apaga para todo el comercio, por entidad).**
1. Comprobar en dev que el interruptor está en el backoffice nuevo y que, apagado, «Registrar pago» desaparece en las
   dos vistas.
2. Si anda: es capacitación, no desarrollo. Contarle a Viviana dónde está y cerrar.
3. Si no se pinta o el texto confunde («Activa o desactiva este punto de venta» dice el admin viejo, pero va por
   entidad): ajustar etiqueta y ayuda en el backoffice.

**B. Llevar al backoffice el «sin pagos para asesores comerciales» (el caso Minca).**
1. Back (legacy-backend, módulo Backoffice): leer y escribir el estado por comercio. Recomendado: **una columna en el
   comercio** (o en el par comercio × entidad, si «canal» resulta ser la entidad) en vez de la lista en `settings`, con
   auditoría de quién lo cambió, como el resto de las escrituras del backoffice.
2. Portal (legacy-application): que «Registrar pago» mire ese dato **al pintar** (en el controlador, como ya hace con
   `enableCollection`) además del permiso. Así el cambio se ve sin desplegar y sin depender de que se recalculen los
   permisos ni de la caché de permisos de Spatie, que es de application.
3. Migrar la lista actual (`[315]`, Minca) al dato nuevo y dejar el comando leyendo y escribiendo el mismo dato (o
   retirarlo).
4. Front del backoffice (frontend-monorepo): el interruptor en la ficha del comercio, con su ayuda.

**C. Si «canal» es el medio de pago** (Caja comercio, Cajas de Pullman, PSE): el diálogo ya arma los medios por entidad
(`CreditopXLenderPaymentMethod`); habría que hacerlos configurables por comercio y sacar los quemados (lender 77 y 160).
Es más grande: se dimensiona si Viviana lo confirma.

Un PR por repo con todo lo de la tarea (regla del equipo): B toca legacy-backend, legacy-application y frontend-monorepo.

## Lo que se evaluó y NO se eligió

**A, B y C.** «Habilitar recaudo» (A) va por comercio × entidad, no por sede; el caso Minca (B) va por perfil; el medio
de pago (C) no es el canal del que habla Viviana.

**Que el backoffice escriba directo el setting y los permisos de Spatie.** Repite la regla de `CreditopXMerchantAccess`
en el otro monolito y el portal no se entera hasta que vence su caché de permisos: no cumple «sin despliegues ni
esperas». Mejor un dato que el portal lea al pintar.

**Reusar `enable_collection` para el caso Minca.** Apaga el botón para todos los usuarios del comercio, también para el
administrador; lo de Minca fue sólo a los comerciales. Sirve si Viviana dice que es para todos.

## Lo que NO entra

- El pago del cliente por la app o por el link de PSE (otro canal, otra pantalla), salvo que Viviana diga lo contrario.
- Los reportes de recaudo y su permiso.
- Rehacer los permisos de comercio en general.

## Cómo se comprueba — y el MATERIAL para volver a hacerlo

Quién tiene apagado qué, en prod (sólo lectura):

```sql prod
SELECT * FROM settings WHERE `key` = 'creditop_x_allieds_without_comercial_payments';
SELECT lba.enable_collection, COUNT(*) pares, SUM(l.response_type IN (2,3)) ctopx
FROM lenders_by_allieds lba JOIN lenders l ON l.id = lba.lender_id GROUP BY 1;
```

La prueba de punta a punta (pendiente): en dev, un comercio con CreditopX y un crédito con saldo; apagar el interruptor
en el backoffice y ver que «Registrar pago» desaparece en el portal con el asesor de prueba del comercio, sin desplegar.

## Evidencia: dónde quedó el cambio

No se creó ninguna tabla. El cambio es **una columna nueva en una tabla que ya existía**: `allied_branches`, la de las
sucursales (puntos de venta). Por eso la opción de pago en caja queda por sucursal.

**La tabla que se cambió**

| tabla | cambio |
|---|---|
| `allied_branches` | columna nueva `enable_payment_registration`, `tinyint(1) NOT NULL DEFAULT 1`: 1 = la sucursal recibe pagos en caja; 0 = no los recibe |

- Migración `2026_12_10_120000_add_enable_payment_registration_to_allied_branches_table` (legacy-backend), con
  `ALGORITHM=INSTANT` y `lock_wait_timeout = 5`.
- Base compartida (dev, qa, staging y lab): se corrió el 2026-12-10, sólo esa y con `--path`. Las 1838 sucursales
  quedaron en 1, así que al crearla nada cambió para nadie; la fila quedó en `migrations`.
- Producción: falta. Va a mano (Oscar o Laura) cuando lab pase a main.

**Las tablas que se usan sin cambiarlas**

| tabla | para qué |
|---|---|
| `allied_branches` | además de la columna nueva, la sección de puntos de venta del backoffice la lee y la guarda por el mismo camino que el resto de la ficha de la sucursal |
| `users` · `allied_branches_by_users` | el portal toma la sede de quien registra el pago (`User::ownAlliedBranchId()`, la misma que queda en `creditop_x_payment_register.received_allied_branch_id`): ese es el interruptor que manda (PR #434) |
| `user_requests` | si quien registra no tiene una sede propia, el portal usa la del crédito (`allied_branch_id`) |
| `lenders_by_allieds` | `enable_collection` («Habilitar recaudo», por comercio × entidad) sigue igual. «Registrar pago» se muestra sólo si están prendidos los dos: ese y el de la sucursal |
| `migrations` | registra que la migración corrió |

**Por qué es por sucursal.** El dato vive en la fila de cada sucursal y se escribe sólo en la que se edita. En el
backoffice de dev (2026-12-10, comercio AP Pruebas 94):
- se apagó la sucursal 656: quedó en 0 y la 389, del mismo comercio, siguió en 1;
- se volvió a prender: ninguna sucursal de la tabla quedó en 0.

Las mediciones están en la pila de la tarea.

**Dónde está cada parte**

| repo | PR | estado | qué lleva |
|---|---|---|---|
| legacy-backend | [#2312](https://github.com/Creditop-SAS/legacy-backend/pull/2312) | mergeado a `lab` | la migración, el modelo `AlliedBranch` y la API de puntos de venta del backoffice (`enablePaymentRegistration`, lectura y escritura) |
| frontend-monorepo | [#1723](https://github.com/Creditop-SAS/frontend-monorepo/pull/1723) | mergeado a `lab` | la tarjeta «Pagos en caja» en la ficha del punto de venta y en la de la tienda en línea |
| legacy-application | [#434](https://github.com/Creditop-SAS/legacy-application/pull/434) | mergeado a `develop` | el portal del comercio lee la columna de la sede de quien cobra: en 0, esconde «Registrar pago» y rechaza el registro |
| legacy-application | [#438](https://github.com/Creditop-SAS/legacy-application/pull/438) | mergeado a `develop` | el admin (detalle, listado, registro) y el cupo rotativo también respetan el punto de venta |
| legacy-application | [#441](https://github.com/Creditop-SAS/legacy-application/pull/441) | mergeado a `develop` | CrediPullman pide método y tienda antes de confirmar, con o sin código |
| legacy-application | [#440](https://github.com/Creditop-SAS/legacy-application/pull/440) | mergeado a `develop` | arreglo aparte: el pago de CrediPullman exige el método de pago en vez de reventar |
| frontend-monorepo | [#1730](https://github.com/Creditop-SAS/frontend-monorepo/pull/1730) | mergeado a `lab` | el texto de ayuda del interruptor: manda la sede donde se cobra |

## Referencias

- Pedido: Oscar Rincón por Slack (2026-12-10); contexto de Viviana Gómez por Slack el mismo día. Sin issue de Jira.
- El antecedente: Luis Romero en #tech, 2026-12-07, «Quitar permiso registrar pago en Minca listo para ejecutar».

## Tarea (publicable)

## En una línea
Los KAM prenden o apagan el botón de registrar pagos de cada punto de venta de un comercio desde el backoffice, sin
pedírselo a Tecnología.

## Por qué
Hoy quitarle a un comercio la opción de registrar pagos en caja pide un cambio que sólo hace Tecnología (pasó con Minca
el 7 de diciembre). Cada caso espera a que alguien de Tecnología lo ejecute.

## Qué cambia
En cada punto de venta del comercio, en el backoffice, aparece la opción de habilitar o deshabilitar el registro de
pagos. Al apagarla, el botón «Registrar pago» deja de verse en el portal del comercio para ese punto de venta, sin
desplegar nada.

## Alcance
Se prende y se apaga por punto de venta del comercio: tienda física, venta asistida o ecommerce. Lo manejan los KAM, a
pedido de cada comercio. No incluye el pago del cliente por la app ni por link.

## Criterios de aceptación
- Un usuario autorizado del backoffice cambia la opción y queda registrado quién y cuándo.
- Con la opción apagada, los usuarios afectados del comercio no ven «Registrar pago»; con la opción prendida, sí.
- El cambio en un punto de venta no afecta a los otros del mismo comercio ni a otros comercios.
- El comercio que hoy la tiene apagada sigue igual después del cambio.

## Dependencias / contraparte
Viviana Gómez (alcance) y Oscar Rincón (visto bueno).
