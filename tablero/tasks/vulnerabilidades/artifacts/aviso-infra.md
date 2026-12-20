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

## Respuesta a Oscar (cómo se llegó)

No es una alarma de un modelo leyendo logs: cada cosa está cruzada con más de una fuente y lo que no cuadró lo corregí. Te cuento cómo:

*Cómo llegué*
1. *La base de prod (solo lectura):* conté las compras de Experian por día en `risk_central_user_data`. Hay ráfagas de miles en minutos (el 17-oct, 3.554 en 33 minutos, contra ~800 de un día normal).
2. *El código de main:* esas compras son exactamente los 903 ids escritos en `experianBatch` (902 de 903 coinciden). Compra a cada persona de la lista que no tenga una Acierta del último mes; si la llaman varias veces a la vez, compran todas (en prod hay personas con 4 compras en el mismo segundo).
3. *El WAF y el ALB:* ahí están las llamadas a `/experian-batch` con hora, IP real (de Cloudflare) y agente, y coinciden al minuto con las ráfagas.
4. *Local:* corrí `experianBatch` con el código de main, sin red y deshaciendo todo: 1ª llamada compra, 2ª no (reutiliza), con el dato de 40 días vuelve a comprar.
5. Descarté que fuera un procedimiento o un evento de la base: el único evento corre a las 04:50 y no coincide con ninguna ráfaga.

Te había escrito «compra 903 en cada llamada»: no es exacto. Compra a quien no tenga una Acierta del último mes, y por eso el 26-oct y el 19-dic compró 3 y 1.

*¿Se usan en la operación?* No. Desde el 20-oct (lo que guarda el WAF) esas rutas de prueba recibieron 177 llamadas y *todas* son de las tres IPs del escaneo. Nadie más las llama.

*Lo de los webhooks:* son las URLs a las que cada entidad nos avisa que una solicitud cambió de estado (aprobada, rechazada, desembolsada). Si cualquiera puede mandar ese aviso haciéndose pasar por la entidad, puede cambiarle el estado a una solicitud. Anoche el escaneo los probó todos: Sistecrédito, Prami, Meddipay y self-manager lo rechazaron (401/403), pero *Crédito365 lo dejó entrar*. Su validación de token y firma tiene un «bypass transitorio» que se salta la verificación mientras las variables `CREDITO365_WEBHOOK_TOKEN` y `CREDITO365_WEBHOOK_SECRET` estén vacías, y en prod lo están: los 1.372 eventos de Crédito365 desde el 25-sep llegaron sin firma, y anoche quedaron guardados 7 eventos falsos (`e-APPROVED`, `e-rejected`, `e-SIGNED`…). No movieron nada porque apuntaban a una solicitud que no existe; con el id de una real, sí. Esto lo cerraría ya: pedirle los secretos a Crédito365 y cargarlos.

Lo del pentest se lo pregunto a Dani.

## Para Oscar, versión corta (reemplaza los dos anteriores)

Oscar, te lo dejo más ordenado y sin tanto detalle técnico. No veo que nadie haya movido solicitudes ni datos; lo que sí costó plata fueron consultas a Experian.

*Cómo lo revisé*
• Conté en la base de producción (solo lectura) las consultas a Experian por día y busqué los días raros.
• Crucé esos días con el código y con los registros de entrada de AWS: quién llamó, desde dónde y a qué hora.
• Lo que se podía, lo repetí en local, sin conectarme a Experian y deshaciendo todo al final.

*Lo que encontré*
1. *Una ruta de prueba que compra Experian* sigue abierta en producción, sin clave. Desde abril se disparó cinco veces y compró unas 6.200 consultas que no servían. En octubre, noviembre y anoche la llamaron escaneos de afuera, no alguien del equipo.
2. *Hay otras rutas de prueba abiertas* que nadie de la operación usa: desde octubre todas sus llamadas son de esos escaneos. Una manda un WhatsApp de mercadeo a 100 celulares y la llamaron el 26-oct; no sé si los mensajes salieron.
3. *El aviso de Crédito365 no comprueba quién lo manda*: falta cargar su token y su firma en producción. Anoche entraron 7 avisos falsos, que no movieron nada porque no apuntaban a una solicitud real.
4. *El cobro de Acierta+Quanto del 24-nov al 15-dic* ya lo corregiste. Para el registro: lo trajo de vuelta un cambio del 18-nov que deshizo el arreglo de Joel, y no hubo una prueba automática que lo frenara. Fueron unas 6.900 consultas.
5. *Hay credenciales guardadas a la vista*: la clave corta de Experian en cada consulta guardada, y otras en la tabla de configuración. Se leen desde Redash.
6. *Desde el 24-nov no queda registro de quién cambia una entidad o un comercio*: esa auditoría dejó de escribir.

*Lo que propongo revisar*
• Quitar o bloquear las rutas de prueba antes del 29-dic: desde ese día, si alguien vuelve a llamar la primera, compra otra vez toda la lista.
• Cargar el token y la firma de Crédito365.
• Pasar esas credenciales a un lugar seguro y cambiar la de Experian.
• Ver por qué se apagó la auditoría.
• Una prueba automática que frene un cambio en qué producto de Experian se compra.

*Una pregunta*
¿Sabes si alguien está haciendo pruebas de seguridad (pentest)? Si es así, los escaneos serían eso. Se lo pregunto también a Dani.
