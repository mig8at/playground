---
id: 151
title: "Habilitar el botón de recaudo desde el backoffice"
stage: evaluation
created: "2026-12-10T10:02:14-05:00"
knowledge: [creditopx-payment-application, admin-panel]
jira: []
jira_title: "Habilitar el botón de recaudo desde el backoffice"
---

## Pendientes

- [x] Ubicar en `main` qué es hoy el «botón de recaudo» y cómo se apaga — es «Registrar pago» del portal de
  comercio, y hay DOS mecanismos (ver «Dónde se toca»).
- [ ] Confirmar con Viviana qué botón es y a quién se le apaga; termina cuando contesta las preguntas de abajo.
  Depende de: Viviana Gómez — qué botón, a quién, qué es «canal», quién lo administra.
- [ ] Comprobar en dev que el interruptor «Habilitar recaudo» del backoffice nuevo (Comercio → Entidades →
  Comportamiento) ya existe y esconde «Registrar pago»; termina con la corrida anotada en la pila.
- [ ] Elegir el camino (A, B o C de «Cómo se ataca») con Oscar cuando Viviana conteste.
  Depende de: Oscar Rincón — visto bueno del alcance.
- [ ] Llevar a `knowledge/` cómo se decide si un comercio ve «Registrar pago» (permiso, lista de comercios,
  `enable_collection`): hoy ningún tema lo cuenta.

### Preguntas para Viviana

1. **¿Qué botón es?** Suponemos «Registrar pago» en el detalle de un crédito CreditopX del portal del comercio (el
   asesor recibe la plata en caja y la registra). ¿Es ése, o es «Enviar link de pago», o el pago que hace el cliente
   desde la app?
2. **¿A quién se le apaga?** Lo que Tecnología hizo con Minca el 2026-12-07 se lo quitó sólo a los **asesores
   comerciales**: el administrador del comercio lo sigue viendo. ¿Así lo quieren, o apagado para todo el comercio?
3. **¿Qué es el «canal» del comercio?** Hoy un comercio no tiene un campo «canal». Lo más probable, según Miguel, es
   el **modelo de negocio** (riel): agregador, CreditopX, cupo rotativo u originación delegada. Otras lecturas: la
   **entidad** con la que vende (el interruptor existente va por comercio × entidad), el **medio de pago** («Caja
   comercio», «Cajas» de Pullman, PSE) o el **canal de venta** (asesor, autogestión, ecommerce, QR). A Viviana se le
   pregunta en términos de negocio, sin nombres técnicos.
4. **¿Quién lo administra?** ¿Qué rol del backoffice (KAM, operaciones, cartera) puede prenderlo y apagarlo?
5. ¿Hay más comercios, además de Minca, que lo estén pidiendo?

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

Hasta que Viviana conteste, son tres caminos según lo que quiera. Cada uno se entrega solo.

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

## Referencias

- Pedido: Oscar Rincón por Slack (2026-12-10); contexto de Viviana Gómez por Slack el mismo día. Sin issue de Jira.
- El antecedente: Luis Romero en #tech, 2026-12-07, «Quitar permiso registrar pago en Minca listo para ejecutar».

## Tarea (publicable)

## En una línea
El equipo de operaciones prende o apaga el botón de registrar pagos de un comercio desde el backoffice, sin pedírselo a
Tecnología.

## Por qué
Hoy quitarle a un comercio la opción de registrar pagos en caja pide un cambio que sólo hace Tecnología (pasó con Minca
el 7 de diciembre). Cada caso espera a que alguien de Tecnología lo ejecute.

## Qué cambia
En la ficha del comercio del backoffice aparece la opción de habilitar o deshabilitar el registro de pagos. Al
apagarla, el botón «Registrar pago» deja de verse en el portal del comercio, sin desplegar nada.

## Alcance
Por definir con operaciones: si aplica a todos los usuarios del comercio o sólo a los asesores, y qué es el «canal».
No incluye el pago del cliente por la app ni por link.

## Criterios de aceptación
- Un usuario autorizado del backoffice cambia la opción y queda registrado quién y cuándo.
- Con la opción apagada, los usuarios afectados del comercio no ven «Registrar pago»; con la opción prendida, sí.
- El cambio en un comercio no afecta a otro.
- El comercio que hoy la tiene apagada sigue igual después del cambio.

## Dependencias / contraparte
Viviana Gómez (alcance y canal) y Oscar Rincón (visto bueno).
