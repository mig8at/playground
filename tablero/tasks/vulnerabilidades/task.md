---
id: 160
title: "Vulnerabilidades: huecos que cuestan plata"
nivel: creditop
stage: evaluation
created: "2026-12-20T16:58:00-05:00"
knowledge: [kyc-path-and-experian-trigger, lender-credential-sources]
jira: []
jira_title: ""
---

## Pendientes

### Lo urgente: hay alguien escaneando producción

- [ ] Llevar a infra (Daniel Sánchez) y a Oscar los tres escaneos (103.213.248.138 el 26/27-oct,
  190.25.162.179 el 29-nov, 2605:a141:2385:581::1 desde anoche hasta las 9:41 de hoy) con lo que pidió cada uno;
  termina cuando alguien de infra lo reciba y decida si bloquea esas IPs o las rutas.
  Depende de: Miguel — a quién y por dónde se avisa.
- [ ] Bloquear en el WAF las rutas de prueba de `api.creditop.com` (`/experian-batch` y `/send-marketing-messages`
  primero) **antes del 29-dic**: ese día vence el mes de reutilización de la compra del 29-nov y la próxima llamada
  vuelve a comprar las ~900; termina con la regla en `environments/prod/waf-alb/terragrunt.hcl` desplegada.
  Depende de: Daniel Sánchez — el cambio en infraestructura.
- [ ] Cargar en producción `CREDITO365_WEBHOOK_TOKEN` y `CREDITO365_WEBHOOK_SECRET` (o pedírselos a Crédito365) y
  quitar el bypass de `WebhookRequest`; termina cuando un POST sin firma reciba 401.
  Depende de: Oscar — los secretos de Crédito365 y quién los carga.
- [ ] Revisar qué exige cada webhook de entidad que el WAF deja pasar sin autenticación (welli, credito365,
  sistecredito, payvalida, approbe en `routes/api.php` de `legacy-application`): qué puede mover alguien que adivine
  un id real; termina con la lista leída en `main`, webhook por webhook.

### El doble cobro de Experian

- [ ] Quitar de producción `GET /api/experian-batch` (`ApiTestController@experianBatch` de `legacy-application`),
  que compra Acierta a cada persona de una lista fija de 903 sin una del último mes (y varias veces si la llaman a la vez) y no pide autenticación; termina cuando la ruta ya no
  esté en `routes/api.php` de `main` y un despliegue lo confirme (sin llamarla: compraría).
  Depende de: Miguel — permiso para abrir la rama y el PR en `legacy-application`.
- [ ] Terminar de leer en `main` las otras rutas de prueba sin autenticación, ruta por ruta, con qué compra o qué
  escribe. Ya leídas: `send-marketing-messages` (manda una plantilla de WhatsApp a 100 celulares del código),
  `validate-tus-datos` (reescribe hasta 200 usuarios temporales) y las dos de Welli (sí piden llave). Faltan
  `actualizar-resumen-usuario`, `re-query-user-gender`, `test-agildata-copy-json` y `config/bulkload`; termina con la
  lista completa y todas en el mismo PR que quita `experian-batch`.
- [x] Confirmar si salieron los WhatsApp de mercadeo: sí, `twilio_logs` tiene 594 (1-jul), 480 (17-oct) y 183
  (26-oct), aceptados por Twilio — bloque del 2026-12-20.
- [ ] Saber si las tandas de mercadeo del 31-mar (2.458) y el 24-abr (2.990) fueron campañas del equipo; termina con
  quién las mandó y si los destinatarios habían aceptado mensajes de mercadeo.
  Depende de: Oscar o el equipo de mercadeo — quién usó la ruta en marzo y abril.
- [x] Saber quién llamó el endpoint: el WAF da tres IPs externas (26-oct, 29-nov, 19-dic) — bloque del 2026-12-20.
- [ ] Saber la IP real del 2026-07-01 (16:26 UTC) y del 2026-10-17 (07:11–08:33 UTC): el ALB sólo ve Cloudflare;
  termina con el log de Cloudflare de esas ventanas, o con la constancia de que no llega.
  Depende de: Daniel Sánchez — acceso a los logs de Cloudflare.
- [ ] Preguntar si alguno de los escaneos fue una prueba de seguridad autorizada (un pentest contratado o interno);
  termina con un sí o un no de infra.
  Depende de: Daniel Sánchez — si hubo pentest en esas fechas.
- [ ] Ponerle precio a lo comprado de más: ~6.200 compras de Acierta por la ruta de prueba (abril a noviembre) y
  ~6.900 de Acierta+Quanto donde tocaba Acierta (24-nov a 15-dic; 605 de ellas a quien ya tenía Acierta, que se
  pagaron enteras de más); termina con el precio unitario de cada producto citado a su fuente (contrato o factura).
  Depende de: Juan Camilo Rodríguez o finanzas — el precio por consulta de Acierta y de Acierta+Quanto.
- [x] Encontrar qué cambio prendió (24-nov) y apagó (16-dic) la compra de Acierta+Quanto: el merge `49de4a6b`
  (`v0.6.59`) deshizo el hotfix y `758eeb8a` (`v0.7.4`) lo repuso — bloques del 2026-12-20.
- [ ] Pedir una prueba que falle si el onboarding compra un producto de Experian distinto del decidido, y que el
  despliegue la corra; termina cuando un PR que cambie `creditScore` por `aciertaQuanto` no pueda desplegarse.
  Depende de: Oscar — si el despliegue va a correr pruebas y cuáles.

### Credenciales

- [ ] Ubicar la línea que guarda el cuerpo de la consulta a Experian en `risk_central_user_data.request` con el
  usuario y la clave corta de la cuenta (`experian_user`, `experian_shortcode`) en claro, en los dos monolitos;
  termina con el archivo:línea de cada uno y el arreglo propuesto (no guardar esas dos llaves).
- [ ] Decidir con infra qué se hace con la clave expuesta (rotarla, y quién puede leer esa columna por Redash);
  termina con la decisión escrita.
  Depende de: Miguel — a quién se le lleva (Oscar, Daniel Sánchez).

- [ ] Sacar de la tabla `settings` los secretos en claro (`experian_open_customer_info_credentials`,
  `jumio_callback_secret`, `abaco_config`) a un secreto de AWS y rotar el de Experian, que salió en la salida de una
  consulta; termina cuando esas filas no tengan valor legible por Redash.
  Depende de: Oscar y Daniel Sánchez — dónde se guardan y quién rota.

### Auditoría

- [ ] Volver a crear en prod los triggers de auditoría de `lenders` y `allieds` (no existen; los demás siguen) y
  averiguar quién los borró la noche del 23 al 24-nov; termina cuando un cambio de prueba deje su fila.
  Depende de: Daniel Sánchez u Oscar — los triggers se crearon a mano el 28-oct, no están en el código.

### El SMS que se paga

- [ ] Ponerle un límite por origen al envío del código del registro móvil (`onboarding/mobile/send-otp-code`, público
  en el gateway de clientes). Hoy sólo hay tope por número (3 cada 15 minutos): pedirlo para diez números distintos
  manda diez SMS, porque ni el backend ni el gateway limitan por origen («SMS pumping»: un bot con miles de números
  de tarifa alta). Termina con `bin/ariete run --probe otp-send-pumping-across-numbers` en «aguanta», y con la
  decisión de dónde va el límite (una regla de tasa en el gateway o un WAF delante, o en el backend con la IP real
  del cliente). Depende de: infra — el WAF o el throttling del gateway de clientes.

### La herramienta

- [ ] Armar el catálogo de reglas de dinero: cada regla que, rota, hace perder plata (comprar una central de más,
  desembolsar dos veces, cobrar mal una cuota), con dónde vive en `main` y la consulta que la mide en prod;
  termina con las primeras 10 reglas con su consulta corrida.
- [ ] Decidir la forma del vigía (ver «Cómo se ataca»); termina con la decisión de Miguel.

## Objetivo

Que un hueco que hace perder plata a Creditop (una compra de central de más, una ruta de prueba abierta en
producción, una credencial guardada en claro) se detecte en horas y no se descubra por la factura. Primero, cerrar
el caso de Experian: qué pasó, cuánto costó, quién lo disparó y que no vuelva a pasar. Después, dejar un vigía
de reglas de negocio que gastan plata, al lado de Goldfish (que revisa un PR) y Sentinel (que mira despliegues).

## El mapa de riesgos

Lo que se sabe hoy, medido. Cada fila tiene su bloque en la pila con el comando.

**Ya pasó**

| qué | cuánto | cómo quedó |
|---|---|---|
| La ruta de prueba `experian-batch` compró Acierta a su lista fija | ~6.200 compras de más (abr, jul, oct, nov) | la ruta sigue en `main` y abierta |
| Un merge deshizo un arreglo y el onboarding volvió a comprar Acierta+Quanto donde tocaba Acierta | ~6.900 compras en 22 días (24-nov a 15-dic); 605 a quien ya tenía Acierta | corregido en `v0.7.4`; desde el 16-dic no pasa |
| La ruta de mercadeo mandó WhatsApp a celulares escritos en el código | 1.257 mensajes el 1-jul, el 17-oct y el 26-oct, aceptados por Twilio | la ruta sigue abierta |

**Está pasando**

| qué | medida de hoy |
|---|---|
| Rutas de prueba sin autenticación en `api.creditop.com`; el WAF las deja pasar | 177 llamadas desde el 20-oct, todas de tres escáneres |
| El webhook de Crédito365 acepta eventos sin token ni firma | 1.372 eventos sin firma; 7 falsos del escáner; en el encierro, un aviso falso dejó una solicitud «Autorizada» |
| La clave corta de Experian queda en claro en cada consulta guardada; otros secretos en `settings` | 235.502 filas; 3 settings |
| No queda registro de quién cambia una entidad o un comercio | sus triggers no existen en prod desde el 24-nov; 28 entidades y 164 comercios cambiaron después |
| El despliegue no corre pruebas; la traza de la compra puede decir un producto y comprarse otro | medido en el doble cobro |
| `/welli/webhook` le responde 500 cada minuto a un cliente (sin confirmar que sea Welli) | visto en el ALB el 20-dic |

**Puede pasar**

| qué | por qué |
|---|---|
| **Desde el 29-dic**, la próxima llamada a `experian-batch` vuelve a comprar las ~900 (y varias veces si llegan juntas) | la reutilización mira un mes y la última compra entera fue el 29-nov; el escáner de anoche sigue activo |
| Un evento falso de Crédito365 con el id de una solicitud real la mueve de estado (voucher, WhatsApp y correos) | el bypass sigue mientras las dos variables estén vacías |
| Otro merge entre `lab` y `qa` deshace otro arreglo de dinero | nada lo frena antes de desplegar, y la traza no lo delata |
| Marcar una entidad con `requires_preapproval_gate`, o sumar un comercio a `experian_trigger_allieds`, cambia qué se compra en todas sus sucursales sin dejar rastro | la auditoría de entidades y comercios está muda |
| El camino nuevo de KYC (RiskV2) tiene su propia copia de la regla de qué producto comprar | hoy `kyc_pipeline_allieds` está vacío en prod; al prenderlo, las dos copias pueden no coincidir |
| Proveedores de identidad sin tope por persona | en noviembre, TusDatos hasta 11 y Ado hasta 41 intentos de una persona; falta saber si se cobran por intento |

Lo de las filas 1 a 3 de «Ya pasó» y las dos primeras de «Está pasando» se reprodujo atacando el código de `main` en
un laboratorio local sin internet (ver «Cómo se comprueba»).

## Dónde se toca

- `legacy-application`: `routes/api.php` (las rutas de prueba sin autenticación) y
  `app/Http/Controllers/Api/ApiTestController.php` (`experianBatch`, la lista quemada de 903 solicitudes).
- `legacy-backend` y `legacy-application`: `app/Actions/RiskCentrals/Experian.php` (el cuerpo con las credenciales).
- `legacy-backend`: `Modules/Risk/App/Http/Controllers/DatacreditoQueryByAlliedController.php` (qué producto de
  Experian compra el onboarding, y la traza `EXPERIAN_TRIGGERED`).
- `infrastructure`: `environments/prod/waf-alb/terragrunt.hcl` (hoy no bloquea ninguna ruta de prueba).
- Prod, sólo lectura: `risk_central_user_data` (una fila por compra: 1 Acierta, 9 Acierta+Quanto), `logs`,
  `lender_webhook_events`, `settings` (sólo la clave y el largo, nunca el valor) y las tablas `*_audit`.

## Cómo se ataca

Tres capas, de la más barata a la más cara:

1. **Medir el gasto, no leer el código.** Una regla de dinero rota se ve primero en la base: compras por persona
   y por día, compras repetidas dentro de la ventana de reutilización (30 días), ráfagas por minuto. Estas
   consultas van a Sentinel (o a Tempo, que ya trae prod cada minuto) como señales con umbral, con aviso a Miguel.
   El 17-oct y el 29-nov se habrían visto en el primer minuto. Las primeras señales ya están escritas y corridas
   en la pila: Acierta+Quanto por día contra su base (1 a 20); una compra de Experian a quien ya tiene una de menos
   de 30 días; llamadas a rutas de prueba en el WAF; eventos de webhook sin firma; una tabla que cambia sin fila en
   su auditoría. **Se mide lo comprado (`risk_central_user_data`), no la traza**: la traza dijo «Acierta» 22 días.
2. **Revisar el PR antes de que entre.** Un modo de Goldfish (o un hermano) que busque en el diff lo que gasta
   plata: rutas nuevas sin autenticación, llamadas a centrales o a entidades en un bucle, listas quemadas de ids,
   credenciales en lo que se guarda o se loguea, cambios a `experian_trigger_bypass_rules`, frecuencias o ventanas
   de reutilización.
3. **Barrer `main` de vez en cuando.** Rutas expuestas sin autenticación que llegan a una central, controladores
   de prueba vivos, secretos que terminan en la base o en Loki.

## Lo que se evaluó y NO se eligió

- **Llamar `GET /api/experian-batch` para comprobar que sigue vivo**: puede comprar Experian a las 903 personas de
  la lista. Se prueba leyendo `main` y el despliegue, nunca llamándolo.
- **Explicar el doble cobro por un cambio de configuración en el admin**: se revisó y no fue eso. El setting
  `experian_trigger_bypass_rules` está vacío desde el 11-nov y Sonría, el comercio que más pesó, tenía su entidad
  activa desde abril. La configuración decide a qué sucursales les toca; lo que lo abrió fue un merge.

## Lo que NO entra

- Escribir en producción o rotar credenciales: eso lo deciden Miguel e infra.
- Señalar a una persona sin la evidencia del WAF: la ventana del 29-nov dice qué rutas se llamaron, no quién.

## Cómo se comprueba

Las compras de Experian por día y las repetidas (sólo lectura):

    bin/pg sql --target prod --query "SELECT DATE(created_at) dia, SUM(risk_central_id=1) acierta, SUM(risk_central_id=9) aq, COUNT(*)-COUNT(DISTINCT user_id) compras_de_mas FROM risk_central_user_data WHERE risk_central_id IN (1,9) AND created_at >= NOW() - INTERVAL 30 DAY GROUP BY 1 ORDER BY 1"

Quién la llamó (WAF desde el 2026-10-20, 365 días; la IP real va en `cf-connecting-ip`):

    AWS_PROFILE=prod aws logs start-query --log-group-name aws-waf-logs-creditop-production --start-time <epoch> --end-time <epoch> --query-string 'fields @timestamp, @message | filter httpRequest.uri like /experian-batch/ | sort @timestamp asc'

El laboratorio sin internet, para atacar el código de `main` sin gastar ni mandar nada: red de Docker `--internal`,
un sumidero que contesta todo DNS y anota cada intento de salida, Mimic y los monolitos de `main` adentro, sobre una
copia de la base local. Cómo se arma y se desarma: `artifacts/lab/README.md`; la prueba del producto de Experian:
`artifacts/lab/p4.php`.

Que el endpoint ya no esté en `main`:

    git -C ~/Desktop/CREDITOP/main-clones/legacy-application grep -n experian-batch origin/main -- routes

## Referencias

- [Juan Camilo en #tech-ops, 2026-08-27](https://creditopcolombiasas.slack.com/archives/C08UCU5E90S/p1787865778620879):
  el aviso de que se estaba consultando Quanto de más.


## Tarea (publicable)

## En una línea

Cerrar los huecos que hacen comprar consultas a centrales de riesgo de más y vigilarlos.

## Por qué

En producción quedó abierta una ruta de prueba que puede comprar el reporte de crédito a cientos de personas en una
sola llamada, sin pedir autenticación. Se disparó al menos dos veces sin que nadie lo pidiera.

## Criterios de aceptación

- La ruta de prueba ya no existe en producción.
- Hay una alerta que avisa cuando las compras a centrales salen de lo normal.
