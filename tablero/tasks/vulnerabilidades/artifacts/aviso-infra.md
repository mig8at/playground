# Avisos del 2026-12-20

## A Daniel (mensaje directo)

Dani, te escribo por acá y no en el canal porque es de seguridad. Revisando un doble cobro de Experian encontré que están escaneando producción. Todo lo revisé en solo lectura (log del WAF, logs del ALB y la base).

*Las IPs* (la real sale de `cf-connecting-ip`):
• 26 y 27-oct, de las 16:01 a las 9:26 (hora Colombia): `103.213.248.138` (JP), ~3.500 peticiones a todos los subdominios.
• 29-nov, de 14:33 a 14:47: `190.25.162.179` (CO), ~115 peticiones. No aparece ningún otro día.
• Del 19-dic a las 22:36 al 20-dic a las 9:41: `2605:a141:2385:581::1` (US), ~385 peticiones. Tiene la misma huella TLS que la del 29-nov.

*Lo de anoche* fue un reconocimiento de Laravel: el WAF frenó Ignition (`/_ignition/execute-solution`), `/.env` y `laravel.log`, pero dejó pasar `/telescope`, `/_debugbar/open`, `/horizon`, `/actuator/*` y POST a los webhooks de entidades en `api.creditop.com`. En la base no movió nada.

*Las tres llamaron* `GET api.creditop.com/experian-batch`, una ruta de prueba de legacy-application sin autenticación que le compra Acierta a cada persona de una lista fija de 903 que no tenga una del último mes. Si la llaman varias veces a la vez, las llamadas se pisan y compran varias veces a la misma persona: el 29-nov compró la lista entera dos veces.

Te pregunto:
1. ¿Alguno de estos escaneos fue un pentest autorizado?
2. ¿Podemos bloquear ya en el WAF `/experian-batch` (y, si se puede, las rutas de prueba de `api.creditop.com`) mientras sale el PR que la quita?
3. El 1-jul (16:26 UTC) y el 17-oct (07:11–08:33 UTC) también la llamaron, pero el WAF no llega tan atrás y el ALB sólo ve Cloudflare. ¿Hay forma de sacar de Cloudflare la IP real de esas ventanas?
4. Aparte: cada consulta a Experian guarda en `risk_central_user_data.request` el usuario y la clave corta de la cuenta, sin ocultar (235.502 filas desde 2024, y se siguen escribiendo). Se lee por Redash. ¿Cambiamos la clave y cerramos esa columna?

## A Oscar (mensaje directo)

Oscar, te escribo por acá porque es de seguridad. Encontré de dónde salió el doble cobro de Experian:

*La ruta* `GET api.creditop.com/experian-batch` (legacy-application, `ApiTestController@experianBatch`, línea 482; ruta en `routes/api.php:149`) le compra Acierta a cada persona de una lista fija de 903 solicitudes que no tenga una del último mes. No pide autenticación y sigue en `main`. La revisión del último mes no aguanta llamadas simultáneas: cada una mira «¿ya tiene?» antes de que la otra guarde, y compran las dos. Desde abril la lista se compró entera el 1-jul, el 17-oct (unas 4 veces, con 0 segundos de diferencia entre las compras de una misma persona) y el 29-nov (2 veces): son unas 6.200 compras que no sirvieron. Si el cliente corta la llamada, el servidor sigue comprando. Lo corrí en local con el código de main, sin red y deshaciendo todo: 1ª llamada, una compra por persona; 2ª enseguida, ninguna; con el dato envejecido a 40 días, otra vez una por persona. No es un procedimiento ni un evento de la base: el único evento corre a las 04:50 y no coincide con ninguna ráfaga.

*Quién la llamó:* escaneos de afuera. En el WAF salen tres IPs distintas (26-oct, 29-nov y anoche hasta las 9:41 de hoy). Lo de anoche fue un reconocimiento de ataque completo, que mandó POST a los webhooks de Crédito365, Welli, Bancolombia, Prami, Payvalida y Meddipay. No movió nada porque no tenía ids reales, no porque los webhooks pidan autenticación. A Dani ya le pasé las IPs y le pedí bloquear la ruta en el WAF.

*Aparte:* cada consulta a Experian guarda en `risk_central_user_data.request` el usuario y la clave corta de la cuenta, sin ocultar, en los dos monolitos (235.502 filas desde 2024). Se lee por Redash. También se lo pasé a Dani.

Te propongo:
1. Un PR en legacy-application que quite `experian-batch` y las demás rutas de prueba de `ApiTestController` expuestas en `api.creditop.com`. Lo puedo armar yo.
2. Revisar qué exige cada webhook de entidad que hoy no pide autenticación.
3. Dejar de guardar `user` y `password` en el `request` de Experian.

¿Sabes si hubo un pentest autorizado en esas fechas?

## A #tech

Equipo, encontré la causa del doble cobro de Experian: hay una ruta de prueba en legacy-application, `GET /experian-batch` (`ApiTestController@experianBatch`), que le compra Acierta a cada persona de una lista fija de 903 solicitudes que no tenga una del último mes. No pide autenticación y sigue en `main`. Si la llaman varias veces a la vez, compra varias veces a la misma persona. Desde abril se ha disparado varias veces sin que nadie del equipo la llame: son unas 6.200 consultas que no sirvieron.

Ya está hablado con Dani y Oscar para bloquearla y quitarla. Mientras tanto:
• *No abran esa ruta* en producción, ni para probar: puede comprar hasta 903 consultas de verdad. (En local y dev usa un reporte de prueba y no sale a Experian.)
• Si saben de otra ruta de prueba o de un comando que llame a una central (Experian, TusDatos, Ágil Data, Mareigua) por lote, avísenme y la reviso.
