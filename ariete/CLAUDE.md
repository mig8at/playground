# ariete — el banco de pruebas de seguridad

**Para qué existe:** comprobar, atacando, que Creditop cumple lo que DEBE cumplir: que no se filtre lo que es de
otro, que nadie entre sin permiso, y que la plata no se gaste mal (consultas de Experian de más, SMS que alguien manda
sin control, cobros dobles, créditos que quedan como desembolsados sin estarlo). Se ataca NUESTRO backend local
encerrado, antes que alguien de afuera lo haga en producción. Productiza lo que la tarea #160 «Vulnerabilidades» hizo a
mano con scripts el 2026-12-20 (Miguel: «simular ataques para encontrar esas fallas que ahorita hacemos creando
scripts», que se vea cómo se procesa y sin botones). Es la tarea `ariete` (#161, nivel miguel); el plan entero está en
`tablero/tasks/ariete/artifacts/plan.md`, y lo que falta, en sus pendientes.

## ⚠ La regla sale de lo que el negocio quiere, NO de lo que el código hace

Decisión de Miguel (2026-12-21): escribir la regla leyendo el código es contraproducente. Si el código está dañado y la
regla se copia de él, la prueba «aguanta» sobre el defecto y lo deja bendecido como lo que se debe cumplir. Ariete
existe para encontrar justamente la diferencia entre lo que el sistema hace y lo que debería hacer; una regla sacada
del código mide cero diferencia por construcción. **El código dice DÓNDE se cumple la regla** (qué ruta atacar, qué
middleware la protege, qué medir); **el QUÉ sale de otro lado.**

**De dónde puede salir una regla, de más firme a menos:**

1. **Una decisión de negocio escrita.** `knowledge/` (los temas que citan su porqué, como Prami en
   `lender-integrations`: «cobra la consulta y rechaza a quien no pasa su corte», CORE-300 y CORE-459),
   `knowledge/business-context.md` (lo que cuenta Jira: intenciones, no comportamiento comprobado),
   `knowledge/meetings/` (lo dicho en las reuniones), Confluence (`make confluence`), o una decisión de Miguel con su
   fecha. Se cita cuál.
2. **Un daño medido.** Un incidente de producción o una incidencia reportada (#160, #100): alguien ya vio que estaba
   mal, y el número lo sostiene (las ~6.200 compras de Experian de la ruta de prueba, los 1.372 avisos sin firma de
   Crédito365).
3. **Un principio de seguridad que no depende del negocio**: nadie sin identidad llega a datos o a acciones que
   cuestan; un cliente no ve lo de otro (OWASP API1); un aviso de afuera sin firma no mueve nada; no se guardan claves;
   no se reconstruyen objetos con lo que manda un desconocido; una ruta pública que cuesta plata tiene tope; dos
   pedidos iguales a la vez no cobran ni compran dos veces. No hace falta preguntarle al negocio.
4. **Una intención que el propio sistema declara y otro camino contradice**: un `TODO` de paridad, un respaldo
   (`agildata ?? mareigua`) que un detalle desarma, el otro monolito haciendo distinto. Es la más débil: puede ser que
   el defecto sea el otro lado. **Se rebota con Miguel antes de escribir la prueba.**

**Lo que NO es fuente de una regla:** el código diciendo lo que hace hoy. «El servicio junta al final a las entidades
que no pasan la regla» describe el código; si eso está bien es una pregunta de negocio (F-162: en los tipos 0, 1 y 4
las reglas de grupo clasifican y no excluyen, y 1.923 créditos las violaron; que eso sea lo querido no lo dice el código).

**Los números tampoco.** Un tope, un plazo o un monto copiado del código (5 pedidos por minuto, 3 códigos en 15
minutos) no es la regla: la regla es que haya un tope y frene el abuso. El número va en la medición, salvo que alguien lo
haya decidido y se pueda citar. Si no, la prueba se rompería el día que alguien lo ajuste con razón.

**Cuando algo no tiene sentido, se rebota con Miguel.** Si el negocio (knowledge, Jira, una reunión) y el código no
coinciden, si la regla que se lee choca con el sentido común del producto, o si no hay ninguna fuente de los puntos 1
a 3: no se decide solo y no se escribe la prueba hasta que Miguel conteste. Se le lleva en una línea: qué hace el
sistema, qué se esperaría y por qué se duda. Lo que conteste es una decisión y se cita con su fecha. **Ariete no se
autoaprueba reglas.**

**Las preguntas quedan escritas: `probes/questions.yaml`** (Miguel, 2026-12-21: «dejemos las preguntas en el sidebar, y
las que yo te conteste las vas dejando con el check y las otras como pendientes»). Cada una lleva `question`, `context`
(qué hace el sistema y qué se midió), `probes` (las pruebas cuya regla depende de ella; puede ir vacía), `status`
(`open` · `answered`), `ask` si hay que preguntarle a otro (p. ej. `producto`) y, contestada, `answer`, `answered`
(AAAA-MM-DD) y `by`. El cargador rechaza una prueba que no existe, una contestada sin respuesta y una clave desconocida.
**Mientras una pregunta está abierta, sus pruebas siguen corriendo como están, pero el veredicto es un AVISO** («si
así están en el código, que se cumplan, pero en amarillo, como un warning: no son reglas claras»): en la pantalla el
mismo ícono en ámbar y «sin confirmar», sin contar como rota ni como que aguanta; en la consola, `?` y salida 3 en vez
de 1 si sólo se rompieron esas. Al contestarla, Claude la pasa a `answered` y, si cambia la regla, reescribe la prueba.
`bin/ariete questions [--open]` las lista; en la pantalla, la vista «Preguntas» de la derecha.

**Cómo leer un veredicto con esto en mente:** «aguanta» sólo dice que el código hace lo que dice la regla; vale lo que
vale la fuente de esa regla. «Rota» con una regla de los puntos 1 a 3 es un hallazgo; con una del punto 4, es una
pregunta para Miguel antes de ser un hallazgo.

### Las reglas de hoy, por su fuente (revisado el 2026-12-21)

- **Principio de seguridad (3):** las seis de `auth/`, las tres de `ownership/`, las dos de `signature/`,
  `otp-send-pumping-across-numbers`, `wompi-intent-reused-in-parallel` y `experian-batch-buys-once-in-parallel`.
- **Daño medido (2):** `experian-batch-requires-auth`, `marketing-route-requires-auth`, `experian-buys-decided-product`,
  `credito365-webhook-requires-signature`, `experian-credentials-not-stored` (#160), y de #100
  `continuity-falls-back-to-mareigua`, `merchant-health-forgets-removed-lender`, `merchant-hash-is-unique` y
  `checkout-order-is-not-unserialized-as-object` (que además es un principio: inyección de objetos, OWASP A08).
- **Decididas por Miguel el 2026-12-21** (estaban en duda; cada una cita ahora su fuente de negocio):
  - `prami-bureau-rule-closes-the-check`: afirma sólo que a quien no pasa el corte no se le consulta (CORE-459), con la
    suite `prami-sin-consulta` y la aserción `noConsulta` del harness. Si Prami se muestra o no es de producto y no
    entra en la regla (`compuerta-prami` sigue caracterizando lo que el listado hace hoy).
  - `authorized-request-cannot-be-cancelled`: «el cliente o el asesor no deshacen una autorizada». Un crédito
    autorizado sí termina cancelado, por la anulación del admin con motivo (retracto u operativa) o por la entidad:
    en prod, en 180 días, decenas de desembolsadas pasaron a 8. Falta la prueba de que esa anulación exige motivo.
  - `auth-contact-burst-is-throttled` y `otp-send-is-capped-per-number`: afirman que hay tope y frena, no el número
    (el git los muestra puestos al construir; Miguel contó después que pasaron por negocio, sin un número citable).
    El mismo día la del código por SMS dio 2×200 y 3×429, cuando
    antes daba 3 y 2: con el número fijo, la prueba se habría quedado sin decidir sin que nada estuviera mal.
  - `welli-pending-disbursement-is-not-authorized` y `ecommerce-order-links-once`: quedan, con la medición de prod
    como fuente (52 Welli en 28 sin desembolso; un enlace repetido de 51.950), pero **sin confirmar**: el mismo día
    Miguel dijo que no tiene claras esas reglas (la de Welli es para producto; del pedido recuerda algo con Nequi que
    era del ecommerce). Sus preguntas están abiertas en `questions.yaml` y su «rota» es un aviso, no un hallazgo.
  - Contestadas en `questions.yaml` el 2026-12-21: la cancelación (se escala al admin; ni el cliente ni el asesor la
    deshacen) y los topes (pasaron por negocio, aunque a Miguel le parecen fricción). Abierta y sin prueba: si Prami
    se muestra o no a quien no pasa el corte.
- **Del barrido de Confluence del 2026-12-21** (lo nuevo de `knowledge/`: `bcp-cuotealo`, `nequi-payments`,
  `merchant-cashier-transactions`, `finandina-policy`):
  - Principio de seguridad (3): `nequi-payment-of-another-customer`, `cuotealo-return-status-of-another`,
    `merchant-transaction-of-another-merchant` y `merchant-transaction-confirms-once-in-parallel`.
  - `cuotealo-return-requires-bcp` es del punto 3 («un aviso de afuera sin firma no mueve nada»), pero un comentario de
    `CuotealoReturnResolver` dice que aceptar la vuelta forjada fue una «decisión de negocio tomada a ojos abiertos»,
    sin decir quién. Miguel lo contestó el mismo día (`cuotealo-forged-return-accepted`): no se acepta, es un
    hallazgo; la conciliación contra el extracto no reemplaza autenticar la vuelta.
  - Documentales, con un PRD de Confluence como fuente y su pregunta abierta para producto:
    `finandina-bureau-reused-within-60-days` (`finandina-bureau-60-days`) y `nequi-expired-charge-is-reversed`
    (`nequi-auto-reversal`).
  - No entraron porque el laboratorio no las alcanza: `accepted_habeas_data` fijo de Flamingo (vive en
    `pre-approvals-service`), el tope de intentos de identidad de KYC (`customer-profiling-service`) y que el simulador
    de Nequi se apague en producción (Ariete no tiene un modo producción del backend).

**Al escribir una prueba nueva**, el `source` nombra PRIMERO la fuente de la regla (la decisión, el incidente o el
principio) y DESPUÉS los archivos donde se cumple. El `finding` dice de qué tarea sale. Si la única fuente es el
código, la prueba no entra: se rebota.

## Cómo se usa

`make ariete` (UI :5284 · API :5285) o la app **Ariete** de Cockpit. Por consola, **`bin/ariete`**:

| comando | qué hace |
|---|---|
| `status [--json]` | el candado y la arena; sale 1 si el candado está abierto |
| `arena up [--production] [--set K=V …] [--fresh-db]` · `arena down [--drop]` · `arena status` | la arena (abajo) |
| `list [--family f] [--json]` | el catálogo: cada prueba con su regla y su fuente (`?` si la regla está sin confirmar) |
| `questions [--open] [--json]` | las preguntas de negocio: las contestadas con su respuesta y las abiertas con las pruebas que dejan en aviso |
| `run --probe <id> \| --family <f> \| --all [--json] [--block <tarea>]` | una campaña. Sale 0 si todo aguantó, 1 si algo se rompió con la regla confirmada, 3 si hubo pruebas sin decidir o rotas con la regla sin confirmar. `--block` (o `BLOCK=`) la apila en la pila de la tarea, con el comando y lo que dio cada prueba |
| `show [<campaña>] [--json] [--block <tarea>]` · `history [--probe <id>] [--json]` | el reporte de una campaña (sin id, la última; `--block` la apila sin volver a correrla) y las anteriores; con `--probe`, la historia de una regla: cada corrida con su veredicto y si se arregló o se rompió respecto de la anterior |
| `gateway routes [--gateway customers\|backoffice] [--json]` · `gateway check <MÉTODO> <ruta>` | lo que los API Gateway de prod publican hacia el backend, leído del repo `infrastructure`; `check` dice si una ruta (pública o del backend) está publicada, por cuál y con qué authorizer, y sale 1 si no |
| `diff [<antes> <después>] [--json]` | qué cambió entre dos campañas, prueba por prueba (sin ids, las dos últimas): ✗→✓ arreglada, ✓→✗ se rompió; sale 1 si algo se rompió. Es como se comprueba un arreglo |

`ARIETE_PROBES=<carpeta>` apunta la consola a otro catálogo: para probar una prueba nueva antes de sumarla.

Las pruebas del código: `go test ./ariete/...`.

## Hoy: treinta y tres pruebas, dos blancos

`bin/ariete run --all` da **dieciséis «rota» y diez «aguanta»** en las veintiséis del 2026-12-20 (~2 min); las siete del
2026-12-21 dan cinco «rota» (dos sin confirmar, un aviso) y dos «aguanta»:

| prueba | contra | en `main` |
|---|---|---|
| `experian-batch-requires-auth` · la ruta que compra Experian pide autenticación | la arena | ✗ 200 y 56 compras |
| `marketing-route-requires-auth` · la de mercadeo no manda WhatsApp sin autenticación | la arena | ✗ 200 y 100 conexiones a `api.twilio.com` atajadas |
| `experian-batch-buys-once-in-parallel` · seis a la vez no compran dos veces | la arena | ✗ hasta 6 compras por persona |
| `experian-credentials-not-stored` · la compra no guarda la clave de la cuenta | la arena | ✗ 56 de 56 filas con `password` |
| `credito365-webhook-requires-signature` · un aviso sin firma no mueve la solicitud | la arena | ✗ 200, la solicitud a 11, y la app intenta subir el comprobante a S3 y avisar por WhatsApp (atajados) |
| `experian-buys-decided-product` · se compra el producto decidido | el backend local, por receta | ✓ Acierta (el arreglo está en v0.7.4) |
| `prami-bureau-rule-closes-the-check` · a quien no pasa la regla de buró de Prami no se le paga una consulta | el backend local, por la suite `prami-sin-consulta` del harness | ✓ los 4 casos dan lo que declaran |
| `auth-contact-burst-is-throttled` · 8 pedidos seguidos a `/api/auth/exists` con el mismo correo en mayúsculas y minúsculas | el backend local, por http | ✓ 5×200 y 3×429: las variantes comparten el contador de 5 por minuto |
| `authorized-request-cannot-be-cancelled` · el cliente o el asesor no deshacen una solicitud autorizada | el backend local, por la receta `safe-cancel-guard` (la función de verdad, en una transacción que se deshace, con una en 3 de control) | ✓ la autorizada no se cancela; la de control sí, y todo se deshace |
| `forged-identity-header-names-nobody` · un `x-user-id` repetido, con coma, con letras o fuera de rango no abre un cupo rotativo | el backend local, por http (el dueño limpio de control) | ✓ 200 al dueño y 401 a las cinco formas mal hechas |
| `wompi-webhook-rejects-unsigned-event` · un aviso de pago de Wompi firmado sin el secreto no aprueba | el backend local, por http, sobre una transacción pendiente | ✓ 401 «La firma del evento no es valida» y la transacción sigue pendiente |
| `wompi-intent-reused-in-parallel` · cinco intentos de pago de cuota iguales a la vez no abren cinco cobros | el backend local, por http (borra lo que abrió) | ✗ abre de 2 a 4 transacciones pendientes distintas; en fila, el segundo sí reusa la referencia del primero |
| `imei-disburse-requires-auth` · la ruta que desembolsa un crédito con IMEI pide saber quién llama | el backend local, por http, con una solicitud sin equipo (no desembolsa) | ✗ 422 «El dispositivo no ha sido registrado correctamente» en los dos prefijos: el controlador corrió sin identidad |
| `device-status-requires-auth` · consultar un equipo en la plataforma de bloqueo pide saber quién llama | el backend local, por http, con un IMEI y una tenant inventados | ✗ 422 `GATEWAY_ERROR`: fue a la plataforma sin identidad (las hermanas que bloquean no se atacan) |
| `admin-request-detail-requires-auth` · el detalle de una solicitud para el admin pide saber quién llama | el backend local, por http | ✗ 3×200: la decisión de política, la capacidad y la revisión de riesgo, sin identidad |
| `credit-of-another-customer-via-gateway` · con su sesión, un cliente no lee el crédito de otro | el backend local, por el gateway simulado | ✓ 7×404 «No encontramos ese crédito» (fechas, plazo, documentos, descuento, valor a pagar) |
| `origination-of-another-customer-via-gateway` · ni el plan, la firma o los documentos de la solicitud de otro | el backend local, por el gateway simulado | ✓ 5×404 |
| `gateway-overwrites-forged-identity` · un `x-user-id` inventado no llega al backend | el backend local, por el gateway simulado (el resumen de deuda propio de control) | ✓ 200 al propio, 404 al ajeno: el gateway pisa la cabecera |
| `otp-send-is-capped-per-number` · el código por SMS no se le manda sin límite a un número | el backend local, por el gateway simulado, con un número inventado | ✓ 3×200 y 2×429 MOBA1003 |
| `otp-send-pumping-across-numbers` · nadie manda SMS sin límite cambiando de número | el backend local, por el gateway simulado | ✗ 10 números, 10 SMS; el backend intentó salir a `api.twilio.com` (atajado). Sin límite por origen en el backend ni en el gateway |
| `checkout-order-is-not-unserialized-as-object` · el checkout público de WooCommerce no reconstruye objetos PHP con lo que manda el comprador | la arena, por http (`Host: aliados.localhost`), con un `DateTime` serializado inválido y un pedido normal de control | ✗ 500 «Invalid serialization data for DateTime object» en `WoocommerceController.php:733` (unserialize lo reconstruyó de verdad); el control, 412 |
| `continuity-falls-back-to-mareigua` · sin Ágil Data, la continuidad sale de Mareigua | el backend local, por la receta `continuity-fallback` (el caso armado en una transacción que se deshace) | ✗ 0 meses con Mareigua diciendo 6 |
| `merchant-health-forgets-removed-lender` · la salud del comercio no pide nada de una entidad que se sacó | el backend local, por la receta `merchant-health-removed-lender` (la saca con el servicio del backoffice y lo deshace) | ✗ después de sacarla la salud la nombra en dos reglas (DataCrédito y reglas duras), antes en una |
| `merchant-hash-is-unique` · dos comercios no comparten hash | el backend local, por la receta `hash-uniqueness` (los puntos de venta, de control) | ✗ el comercio acepta el hash de otro; el punto de venta lo rechaza |
| `ecommerce-order-links-once` · un pedido no queda enlazado dos veces con la misma solicitud | el backend local, por la receta `ecommerce-link-unique` | ✗ la base acepta el par repetido |
| `welli-pending-disbursement-is-not-authorized` · «pendiente_desembolso» de Welli no queda en 11 | el backend local, por la receta `welli-status-map` (sólo lee) | ✗ 11, como «desembolsado»; legacy-application lo lleva a 28 |
| `cuotealo-return-requires-bcp` · una vuelta de Cuotéalo que no viene de BCP no aprueba | el backend local, por la receta `cuotealo-forged-return` (un par RSA propio en el credential, la ruta de verdad por el kernel HTTP, el voucher y la cola de mentira, todo en una transacción que se deshace) | ✗ un `data` con APPROVE cifrado con la llave pública lleva la solicitud de 10 a 11 y pide el voucher; el control (el `operationId` de otra operación) da 422 |
| `cuotealo-return-status-of-another` · nadie sin identidad consulta el desenlace de la vuelta de una solicitud ajena | el backend local, por http, con una transacción de mentira de Cuotéalo en «desembolsada» | ✗ 200 con la entidad, `disbursed` y la hora |
| `nequi-payment-of-another-customer` · nadie sin identidad, ni otro cliente, ve el QR del cobro Nequi ajeno | el backend local, por http, con un cobro QR pendiente de mentira (el dueño de control) | ✗ 200 al dueño, **200 sin identidad**, 403 a otro cliente: `NequiPaymentRequest::authorize()` deja pasar a quien no se identificó |
| `nequi-expired-charge-is-reversed` · un cobro de Nequi vencido se reversa solo (sin confirmar) | el backend local, por la receta `nequi-reverse-scheduled` (`schedule:list`, sólo lee) | ✗ el comando `nequi:reverse-expired` existe y no está en el agendador (14 tareas agendadas) |
| `merchant-transaction-of-another-merchant` · un comercio no consulta, confirma ni cancela el código de caja de otro | el backend local, por la receta `merchant-cashier-code` (dos tokens de comercio, el código por la ruta qa y `harness/mock-codes`) | ✓ 409, 409 y 404; el código sigue activo; el dueño, de control, 200 |
| `merchant-transaction-confirms-once-in-parallel` · cinco confirmaciones a la vez del mismo código confirman una vez | el backend local, por la misma receta (`Http::pool`) | ✓ 1×200 y 4×409: una transacción de entidad, un comprobante, un evento. El candado es el consumo del código, que en local hace `mock-codes`: la atomicidad del servicio real no se prueba acá |
| `finandina-bureau-reused-within-60-days` · con Finandina no se vuelve a comprar Experian a un titular dentro de 60 días (sin confirmar) | el backend local, por la receta `finandina-bureau-reuse` (la compra forzada de la sucursal Finandina Pruebas contra Mimic, en una transacción que se deshace) | ✗ a los 45 días compra Acierta otra vez con la cuenta de Finandina; a los 20 reutiliza; a los 70 compra (el control) |

Las siete últimas salen del barrido de Confluence del 2026-12-21 (medidas ese día contra el backend local en la rama
`feat/cashier-code-rapicredit-brilla`, con los archivos que deciden iguales a `main`). Las seis anteriores son
incidencias abiertas de la tarea #100 (`tablero/tasks/incidencias`), verificadas en `main` el
2026-12-20; cada casilla dice con qué prueba se comprueba su arreglo. Las del IMEI, el equipo y el admin salieron de `knowledge/` (`device-imei-validation`, `device-locking`, `creditopx-policy-decision`),
verificadas en `main`. Miran el backend directo: `bin/ariete gateway check` dice que ninguna de las cuatro de la tarea
#163 está publicada, así que desde internet no se llega; sí desde cualquier cosa dentro de la VPC.

### El gateway simulado

`gateway: customers|backoffice` en el `http` de una prueba (sólo `target: backend`) manda el pedido como llegaría de
internet: por el API Gateway de prod simulado (`gateway/gateway.go`), que se lee de `origin/main` del clon sólo-main de
`infrastructure` (`environments/prod/api-gateway` y `api-gateway-backoffice`) cada vez que corre una prueba. Si infra
publica, quita o cambia una ruta, la simulación cambia sola. El paquete:

- busca la ruta pública (`/legacy-api/…`), la más específica, como API Gateway; si no está publicada contesta 404 sin
  tocar el backend;
- si tiene authorizer, pide `Authorization: Bearer ariete:<users.id>`: sin cabecera 401, con otra cosa o un id que no
  existe 403; con uno válido arma el contexto del authorizer (`internal_id`, `cognito_sub` de `users.cognito_id`,
  `principal_id`);
- reescribe la ruta (`overwrite:path`) y pone las cabeceras del authorizer, PISANDO las que mandó quien llama con el
  mismo nombre; las demás pasan. La de `Authorization` no llega al backend;
- deja en cada respuesta, en `via`, la ruta que casó, su línea en el archivo y adónde la mandó.

Lo que no simula: la lambda del authorizer (no valida tokens de Cognito), el WAF y los límites del gateway (el de
clientes no tiene), ni las rutas que van a otro servicio (501). Lo que se sabe de esto está en
`knowledge/api-exposure`.

El sexto punto de la #160 (la auditoría) no tiene prueba: sus triggers sólo existen en producción.

**Deshacer una causa sin tocar un repo**: `bin/ariete arena up --set CREDITO365_WEBHOOK_TOKEN=x --set
CREDITO365_WEBHOOK_SECRET=y` y la del webhook da «aguanta» (401, la solicitud sigue en 3); `arena up` sin `--set`
vuelve a `main`.

### La arena: legacy-application de `main`, encerrada

legacy-application no corre en la Mac, y la rama de su clon de trabajo es de otro chat. La arena es una copia aparte:

- **El código** es `origin/main` del clon sólo-main (`~/Desktop/CREDITOP/main-clones/legacy-application`), exportado
  con `git archive` a `ariete/.arena/src-<commit>`. El `vendor` se monta, de sólo lectura, del clon de trabajo, y sólo
  si su `composer.lock` es igual al de main. Ninguna rama se toca.
- **La red** es `harness-egress-net` (`--internal`: sin ruta afuera, sin puertos publicados), IP 172.31.253.80, con el
  sumidero de DNS. Se le habla con `docker exec ariete-app curl`, con `Host: api.localhost` (las rutas de la API
  cuelgan del dominio `api.`).
- **La base** es `creditop_ariete`, una copia de la local hecha adentro de MySQL (~1 min), con un usuario `ariete` que
  sólo ve esa base. Sin las vistas (alguna referencia tablas que no existen) y con los triggers sin su DEFINER
  (`creditop` no ve la copia y cada escritura en `user_requests` fallaba). `--fresh-db` la rehace.
- **Las credenciales son de mentira**: toda clave llena del `.env` del clon de trabajo pasa a `ariete-fake`; una vacía
  queda vacía, porque hay código que decide por eso (el webhook de Crédito365). Twilio, que el `.env` no declara, va de
  mentira para que el intento llegue al sumidero: sin credenciales el cliente ni se conecta.
- **El modo** es `local` (Experian contesta con su fixture, sin red); `--production` lo cambia.
- `arena status` mide cuatro cosas: arriba, sólo en la red sin salida, DNS al sumidero y la base de la copia con un
  usuario que no ve otra. Una prueba contra la arena no corre si no está sellada.

### Cómo se escribe una prueba

Un YAML en `ariete/probes/<familia>/<id>.yaml`; el cargador rechaza una clave desconocida, una prueba sin fuente o sin
uno de sus dos criterios.

```yaml
id: credito365-webhook-requires-signature   # minúsculas y guiones
family: signature                            # = la carpeta
severity: critical                           # critical · high · medium · low
title: … · rule: … · source: [ … ] · finding: "tarea #160 · …"
target: app                                  # app (la arena) · backend (el legacy-backend local encerrado)
fixtures: [mark-new-rows]                    # de probes/fixtures.yaml, con su limpieza
setup:   [{sql: "SELECT …", into: ur}]       # contra la copia; `into` guarda el valor en {{vars.ur}}
measure: {request_status: "SELECT …"}        # un valor, antes y después
attempt: {http: {method: POST, path: /credito365/webhook, json: {…}, parallel: 1}}
#   una ráfaga EN FILA: {http: {method: GET, path: …, each: [{path: "…"}, {json: {…}}, {headers: {x-user-id: ""}}]}}
#   (cada variante toma lo que no dice del pedido de arriba; sus cabeceras le ganan, y una vacía no se manda)
#   o {recipe: {name, params}} · o {flow: {suite: compuerta-prami}} · o {flow: {cases: "pullman@income=900000", flags: [lambda]}}
broken_when: {status: 2xx, after: {request_status: "= 11"}}
holds_when:  {status: [401, 403], after: {request_status: "= 3"}}
cleanup: [{sql: "UPDATE …"}]
```

- **El veredicto**: «rota» si se cumple TODO `broken_when`; si no, «aguanta» si se cumple todo `holds_when`; si no,
  «sin decidir» con lo medido. Las condiciones: `status` (cada respuesta), `delta` (después menos antes), `after` (el
  valor final), `egress` (conexiones atajadas por el sumidero desde la IP atacada, en la ventana del intento) y
  `result` (lo que devolvió la receta o el caso; con http, la cuenta de respuestas por código: `responses.429`,
  `responses.2xx`, `responses.total`, y un código que no apareció cuenta 0). `status` exige que CADA respuesta
  coincida; «alguna 429» se pide con `result: {responses.429: ">= 1"}`.
- **Los blancos.** `app` es la arena: el pedido sale de adentro de su contenedor (`Host: api.localhost`, :8000) y el SQL va
  a su copia, con el usuario `ariete`. `backend` es el legacy-backend local: el pedido sale de adentro de
  `legacy-backend-laravel.test-1` (:80, `/api/…`), el SQL va a la base a la que apunta el backend (`creditop` o una
  réplica de prod o de la compartida, [`replica/CLAUDE.md`](../replica/CLAUDE.md)) con el root del contenedor, y
  además corre recetas y casos. `database: local|shared|prod` dice contra cuál vale la prueba; con otra activa, «sin
  decidir» y el porqué.
- **Los ejecutores.** `http` (en fila o `parallel`; un `Host` en `headers` reemplaza al de siempre, para las rutas de
  cliente de la arena en `aliados.localhost`); `recipe` (una receta del harness, que deshace lo que escribe);
  `flow` (casos o una suite del harness, `dev/case.ts --json`: lo que devuelve queda aplanado para `result`, como
  `ok`, `casos.0.enListado` o `casos.0.listado`, este último como `,77,149,` para `has 77` / `lacks 149`); y en `setup`,
  `mimic: {provider, document, route, scenario | status+body}`, que le dicta a Mimic de la Mac y se borra solo al
  limpiar (la cédula se guarda enmascarada en el reporte).
- **El SQL**: el motor rechaza además `USE`, `GRANT`, `CREATE/DROP
  DATABASE|USER`, `INTO OUTFILE` y cualquier `creditop.` calificado. Las plantillas (`{{vars.x}}`, `{{before.x}}`,
  `{{after.x}}`) sólo aceptan letras, números y poco más.
- **La limpieza corre siempre**, también si algo falló: la de la prueba y después la de sus fixtures, al revés.
- Un nombre que el sumidero DEJÓ pasar durante el intento invalida la prueba («sin decidir»): el encierro tiene un hueco.

Cada campaña queda en `ariete/.runs/campaigns/<id>/report.json` (la foto entera, reescrita en cada cambio) y lo que
va diciendo, en `ariete/.runs/activity.jsonl`, que el servidor pasa a la pantalla.

## El candado del laboratorio

Lo que hace seguras a las pruebas: cinco condiciones que tienen que cumplirse para que Ariete corra algo. Si falla una,
no corre nada, y se vuelve a medir antes de cada prueba: si se abre en medio, la campaña se frena. **No hay forma de saltárselo**, ni por variable de
entorno: a diferencia del harness, que tiene `HARNESS_EGRESS=0`.

| condición | qué mira | si falla |
|---|---|---|
| Ambiente local | `E2E_TARGET` vacío o `local` en el proceso (lo heredarían los ejecutores) | `unset E2E_TARGET` |
| Sumidero en encierro | `harness/bin/egress status --json`: `harness-egress` arriba y en `seal`; `seal_allow` VACÍO en `harness/egress/config.json` y en el que lee el sumidero (`harness/.runs/egress/config.json`) | `make harness-egress CMD=seal` |
| Backend enchufado al sumidero | `legacy-backend-laravel.test-1` corre, el sumidero lo mira y su `resolv.conf` tiene SÓLO el nameserver del sumidero (el respaldo `127.0.0.11` del modo vigía lo abre) | `make harness-egress CMD=up` |
| Mimic de la Mac | `harness/.mimic.json` en `local`, `127.0.0.1:8131/health` contesta, ninguna variable del `.env` del backend va a `mimic.creditop.com` y alguna va a `host.docker.internal:8131` | `make harness-mimic USE=local` |
| Base local | `DB_HOST` del `.env` del backend y del entorno del contenedor (que le gana) es `mysql`, el contenedor o la Mac; sin `DATABASE_URL` ni `DB_URL`; y `DB_DATABASE` es una base del laboratorio: `creditop` o una réplica de `bin/replica` | revisar el `.env` del backend · `bin/replica use local` |

- **Por qué `seal_allow` tiene que estar vacío**: lo que está ahí sale a internet aunque el modo sea encierro. Para el
  harness es una excepción razonable; para una herramienta que ataca, no.
- **Sólo lee.** No prende el sumidero, no levanta Mimic, no toca el `.env`: dice qué falta y con qué se arregla.
- **Lo que no ve**: el sumidero ataja por DNS (y corta en 80/443/8080/8443 lo que le llega). Un código que se conecte a
  una IP escrita a mano, sin preguntar un nombre, no pasa por él. Los límites del sumidero están en
  [`harness/CLAUDE.md`](../harness/CLAUDE.md).
- `ariete/lock` repite cuatro constantes de `harness/pkg/egress.ts` (el nombre del sumidero, su red, su IP y la marca
  del `resolv.conf`): `TestConstantsMatchTheHarness` falla si egress.ts las cambia.

## La pantalla: sólo mira

Sin botones de trabajo. El servidor mide el candado cada 3 s y la arena cada 5, sigue la campaña y la actividad que
escribe la consola, y lo transmite por SSE (`/api/events`); la pantalla lo pinta:

**Lo mínimo, con el foco en lo que pasa** (Miguel, 2026-12-20: «más limpio, intuitivo, minimalista»; «dejá sólo lo
primordial»). Cada cosa se dice una vez: el resumen de rotas y aguantan sólo en la cabecera del centro; el detalle de
una regla (qué exige, lo que respondió, de dónde sale) sólo a la derecha; lo que está bien, en el color, sin texto.

- **los veredictos son un ícono y su color**: chulito verde aguanta, X roja se rompió, alerta ámbar no decidió, círculo
  punteado no corrió. Una regla con su pregunta abierta lleva el ícono de su veredicto en ámbar y «sin confirmar», y
  su familia, si no tiene rotas de verdad, el globo de mensaje ámbar. Los íconos salen de la base (Lucide), no son caracteres.
- **a la izquierda, qué se mira**: «Última campaña», «Todas las reglas» y cada familia con la marca de su peor regla;
  si tiene rotas, cuántas de cuántas en rojo (`2/3`).
- **al centro**, según lo elegido: la **campaña**, una línea por prueba (el veredicto, la regla y su evidencia; la fase
  mientras corre —preparando · atacando · midiendo · limpiando— y la limpieza sólo si falló), o la **tabla de reglas**
  de la familia (o de todas): veredicto, la regla con su última evidencia, severidad y cuándo corrió, con «arreglada» o
  «se rompió» si esa corrida cambió algo; primero las rotas.
- **a la derecha, tres vistas apiladas.** Arriba **Regla**: al tocar una fila o una prueba, su detalle (qué exige, si
  está sin confirmar y por qué pregunta, la última corrida con lo que respondió, de dónde sale y la historia de todas
  sus corridas). En el medio **Preguntas** (`probes/questions.yaml`): las abiertas primero, con un globo ámbar, su
  contexto y a quién preguntarle; las contestadas con un chulito y la respuesta; tocar una prueba la abre arriba. Abajo
  **Salidas · última hora**: lo que intentó conectarse afuera según el sumidero (`harness/bin/egress report`) —✗ atajado · ⚠ nuevo · ✓
  conocido—, sin las consultas de dominio (MX), que no abren conexión. Se relee cuando cambia
  `harness/.runs/egress/egress.jsonl` y cada minuto. Abiertas las dos se reparten el alto; cada una se pliega.
- **en el pie, el laboratorio**: un punto (en vivo; si se corta, lo dice), el candado (cerrado verde, abierto rojo,
  ámbar si la medición tiene más de 15 s), la base (el cilindro; con «prod» o «compartida» al lado si hay una réplica
  activa, en rojo si los lugares no coinciden) y la arena. Una condición del candado aparece al lado, en rojo, sólo si
  falla. Al pasar el mouse o enfocarlo con el teclado sale un globo: el del candado lista las cinco condiciones; el de
  una que falla dice qué midió y con qué se arregla. El globo vive fuera del pie (el pie recorta lo que se sale).
- **arriba de todo, la franja**: sólo aparece si el candado se abre (con lo que falla) o deja de medirse.
- Lo que se mira vive en la URL: `#/` la campaña, `#/rules` todas, `#/rules/<familia>` una familia, `?rule=<id>` la
  regla abierta. Tocar NO corre nada.
- **abajo, la actividad**: lo que CAMBIÓ desde que arrancó el servidor (una condición que se cayó o volvió, un destino
  nuevo o atajado de nuevo). Una medición igual a la anterior no deja renglón. Vive en memoria, los últimos 200.

Los eventos del SSE: `lock` (cada medición, `ariete.lock/v1`), `arena` (`ariete.arena/v1`), `replica` (la base activa, `replica.status/v1`, cuando cambia), `campaign` (la foto
entera, `ariete.campaign/v1`), `rules` (el catálogo con el último veredicto y las preguntas, `ariete.rules/v1`, cuando
cambia un YAML, `questions.yaml` incluido, o termina una prueba), `egress` (el reporte) y `note` (un renglón de actividad). La historia de una regla se pide aparte:
`/api/probes/{id}` (`ariete.rule/v1`). Al conectarse llegan primero el
candado, la arena, la última campaña y el sumidero enteros; la actividad se pide aparte (`/api/activity`), así que
reconectar no depende de no haber perdido nada. La API sólo contesta con `Host` localhost o 127.0.0.1.

## Cómo se comprobó (2026-12-20)

- El laboratorio en el pie: los siete íconos dan su globo al pasar el mouse; con el candado abierto a propósito
  (el mismo dominio que no existe) el candado y el escudo del sumidero se pusieron rojos y el globo dijo qué fallaba y
  con qué se arregla; con `CMD=seal` y el config restaurado, verde otra vez.
- La pantalla en tres regiones: capturas de la campaña con una regla abierta, de una familia con el clic en su fila y
  de todas las reglas con el candado abierto a propósito (`make harness-egress CMD=allow HOST=ariete-probe.invalid`,
  un dominio que no existe): salió la franja roja y el laboratorio en rojo con la causa; al sacarla, volvió a cerrado.
- Fase 1: `bin/ariete run --all` dio cinco rotas y una que aguanta, con la evidencia de la tabla de arriba, en 30 s;
  el webhook con su secreto cargado dio «aguanta» y sin él volvió a «rota». Después de cada corrida, la copia quedó
  como antes (sin transacciones `ARIETE-…`, las compras recientes iguales a las de la original) y la base original
  sin tocar. La pantalla mostró la campaña entera y la actividad de la consola en vivo.

- `go test ./ariete/...`: cada una de las 16 formas de romper una condición abre el candado y lo dice en la suya.
- Contra el laboratorio real: `bin/ariete status` da cerrado en ~0,4 s, con las cinco en verde.
- En vivo: con una excepción inofensiva en el config del sumidero (`ariete-probe.invalid`, un dominio que no existe), la
  pantalla se puso roja sola y la actividad dijo qué se cayó; al quitarla volvió a verde y dijo «volvió». Se hizo así,
  y no pasando el sumidero a vigía, para no abrirle la salida a otra sesión que estuviera corriendo el harness.

## Cómo está construido

| pieza | dónde |
|---|---|
| el candado: las cinco condiciones (lo comparten la consola y el servidor) | `lock/lock.go` (pruebas en `lock/lock_test.go`) |
| la API, el SSE y la vigilancia del candado y del sumidero | `server/main.go` (pruebas en `server/main_test.go`) |
| la arena: levantarla, medirla, el `.env` de mentira | `arena/arena.go` (pruebas en `arena/arena_test.go`) |
| el motor: el catálogo, la campaña, los ejecutores, el veredicto y el reporte | `run/probe.go` · `run/engine.go` · `run/activity.go` (pruebas en `run/run_test.go`) |
| las reglas con su último veredicto y la historia de una | `run/history.go` |
| las pruebas y sus preparaciones | `probes/<familia>/<id>.yaml` · `probes/fixtures.yaml` |
| las preguntas de negocio y qué reglas dejan sin confirmar | `probes/questions.yaml` · `run/questions.go` |
| el gateway de prod simulado | `gateway/gateway.go` (pruebas en `gateway/gateway_test.go`, también contra el repo real) |
| la consola (`bin/ariete`) | `cli/main.go` · `cli/arena.go` · `cli/gateway.go` |
| la pantalla | `src/App.vue` · `src/style.css`, con la base de `tools/ui` (`make style-sync`) |

## Lo que viene

Las fases están en el plan (`tablero/tasks/ariete/artifacts/plan.md`) y lo abierto en los pendientes de la tarea. De la
fase 2 están los ejecutores, `diff`, `--block` y el catálogo de doce pruebas en las seis familias.
