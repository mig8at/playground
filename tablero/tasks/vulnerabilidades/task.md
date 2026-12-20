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
- [ ] Bloquear en el WAF las rutas de prueba de `api.creditop.com` (`/experian-batch` primero) mientras sale el PR;
  termina con la regla en `environments/prod/waf-alb/terragrunt.hcl` desplegada.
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
- [ ] Revisar las otras rutas de `ApiTestController` expuestas sin autenticación en `api.creditop.com`
  (`validate-tus-datos`, `actualizar-resumen-usuario`, `re-query-user-gender`, `send-marketing-messages`,
  `update-multiple-welli-status`, `config/bulkload`…): cuáles gastan plata o escriben; termina con una lista
  leída en `main`, ruta por ruta, con qué compra o qué toca.
- [x] Saber quién llamó el endpoint: el WAF da tres IPs externas (26-oct, 29-nov, 19-dic) — bloque del 2026-12-20.
- [ ] Saber la IP real del 2026-07-01 (16:26 UTC) y del 2026-10-17 (07:11–08:33 UTC): el ALB sólo ve Cloudflare;
  termina con el log de Cloudflare de esas ventanas, o con la constancia de que no llega.
  Depende de: Daniel Sánchez — acceso a los logs de Cloudflare.
- [ ] Preguntar si alguno de los escaneos fue una prueba de seguridad autorizada (un pentest contratado o interno);
  termina con un sí o un no de infra.
  Depende de: Daniel Sánchez — si hubo pentest en esas fechas.
- [ ] Ponerle precio a lo comprado de más: ~5.370 compras de Acierta por el endpoint (oct y nov) y ~700 de
  Acierta+Quanto a quien ya tenía Acierta (24-nov a 15-dic); termina con el precio unitario de cada producto
  citado a su fuente (contrato o factura).
  Depende de: Juan Camilo Rodríguez o finanzas — el precio por consulta de Acierta y de Acierta+Quanto.
- [ ] Encontrar qué cambio prendió (24-nov) y apagó (16-dic) la compra de Acierta+Quanto encima de Acierta;
  termina con el PR o la fila de configuración de cada fecha.

### Credenciales

- [ ] Ubicar la línea que guarda el cuerpo de la consulta a Experian en `risk_central_user_data.request` con el
  usuario y la clave corta de la cuenta (`experian_user`, `experian_shortcode`) en claro, en los dos monolitos;
  termina con el archivo:línea de cada uno y el arreglo propuesto (no guardar esas dos llaves).
- [ ] Decidir con infra qué se hace con la clave expuesta (rotarla, y quién puede leer esa columna por Redash);
  termina con la decisión escrita.
  Depende de: Miguel — a quién se le lleva (Oscar, Daniel Sánchez).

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

## Dónde se toca

- `legacy-application`: `routes/api.php` (las rutas de prueba sin autenticación) y
  `app/Http/Controllers/Api/ApiTestController.php` (`experianBatch`, la lista quemada de 903 solicitudes).
- `legacy-backend` y `legacy-application`: `app/Actions/RiskCentrals/Experian.php` (el cuerpo con las credenciales).
- `infrastructure`: `environments/prod/waf-alb/terragrunt.hcl` (hoy no bloquea ninguna ruta de prueba).
- Prod, sólo lectura: `risk_central_user_data` (una fila por compra: 1 Acierta, 9 Acierta+Quanto) y `logs`.

## Cómo se ataca

Tres capas, de la más barata a la más cara:

1. **Medir el gasto, no leer el código.** Una regla de dinero rota se ve primero en la base: compras por persona
   y por día, compras repetidas dentro de la ventana de reutilización (30 días), ráfagas por minuto. Estas
   consultas van a Sentinel (o a Tempo, que ya trae prod cada minuto) como señales con umbral, con aviso a Miguel.
   El 17-oct y el 29-nov se habrían visto en el primer minuto.
2. **Revisar el PR antes de que entre.** Un modo de Goldfish (o un hermano) que busque en el diff lo que gasta
   plata: rutas nuevas sin autenticación, llamadas a centrales o a entidades en un bucle, listas quemadas de ids,
   credenciales en lo que se guarda o se loguea, cambios a `experian_trigger_bypass_rules`, frecuencias o ventanas
   de reutilización.
3. **Barrer `main` de vez en cuando.** Rutas expuestas sin autenticación que llegan a una central, controladores
   de prueba vivos, secretos que terminan en la base o en Loki.

## Lo que se evaluó y NO se eligió

- **Llamar `GET /api/experian-batch` para comprobar que sigue vivo**: cada llamada compra Experian a 903 personas.
  Se prueba leyendo `main` y el despliegue, nunca llamándolo.

## Lo que NO entra

- Escribir en producción o rotar credenciales: eso lo deciden Miguel e infra.
- Señalar a una persona sin la evidencia del WAF: la ventana del 29-nov dice qué rutas se llamaron, no quién.

## Cómo se comprueba

Las compras de Experian por día y las repetidas (sólo lectura):

    bin/pg sql --target prod --query "SELECT DATE(created_at) dia, SUM(risk_central_id=1) acierta, SUM(risk_central_id=9) aq, COUNT(*)-COUNT(DISTINCT user_id) compras_de_mas FROM risk_central_user_data WHERE risk_central_id IN (1,9) AND created_at >= NOW() - INTERVAL 30 DAY GROUP BY 1 ORDER BY 1"

Quién la llamó (WAF desde el 2026-10-20, 365 días; la IP real va en `cf-connecting-ip`):

    AWS_PROFILE=prod aws logs start-query --log-group-name aws-waf-logs-creditop-production --start-time <epoch> --end-time <epoch> --query-string 'fields @timestamp, @message | filter httpRequest.uri like /experian-batch/ | sort @timestamp asc'

Que el endpoint ya no esté en `main`:

    git -C ~/Desktop/CREDITOP/main-clones/legacy-application grep -n experian-batch origin/main -- routes

## Referencias

- [Juan Camilo en #tech-ops, 2026-08-27](https://creditopcolombiasas.slack.com/archives/C08UCU5E90S/p1787865778620879):
  el aviso de que se estaba consultando Quanto de más.


## Tarea (publicable)

## En una línea

Cerrar los huecos que hacen comprar consultas a centrales de riesgo de más y vigilarlos.

## Por qué

En producción quedó abierta una ruta de prueba que compra el reporte de crédito a cientos de personas en cada
llamada, sin pedir autenticación. Se disparó al menos dos veces sin que nadie lo pidiera.

## Criterios de aceptación

- La ruta de prueba ya no existe en producción.
- Hay una alerta que avisa cuando las compras a centrales salen de lo normal.
