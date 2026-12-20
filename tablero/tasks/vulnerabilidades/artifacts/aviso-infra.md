Daniel, Oscar: les cuento algo de seguridad en producción que encontré revisando el doble cobro de Experian. Todo lo revisé en solo lectura (base, Loki, log del WAF y logs del ALB) y no llamé ninguna de estas rutas.

*1. Hay una ruta abierta que compra Experian*
`GET https://api.creditop.com/experian-batch` (legacy-application, `ApiTestController@experianBatch`) le compra Acierta a una lista fija de 903 solicitudes cada vez que alguien la abre. No pide autenticación, el WAF no la bloquea y sigue en `main`. Desde abril la lista se compró entera el 1-jul, el 17-oct (unas 4 veces) y el 29-nov (2 veces): son unas 6.200 compras de Acierta que no sirvieron. El 26-oct y anoche también la llamaron, pero se cortó a las pocas compras.

*2. Quién la llamó*
• 26 y 27-oct (de las 16:01 a las 9:26, hora Colombia): 103.213.248.138 (JP), ~3.500 peticiones a todos los subdominios.
• 29-nov (de 14:33 a 14:47): 190.25.162.179 (CO), ~115 peticiones. Esa IP no aparece ningún otro día.
• Anoche y esta mañana (del 19-dic a las 22:36 al 20-dic a las 9:41): 2605:a141:2385:581::1 (US), ~385 peticiones.
• 1-jul y 17-oct: el WAF no llega tan atrás y el ALB sólo ve la IP de Cloudflare.

*3. Lo de anoche fue un reconocimiento de ataque*
Probó el exploit de Ignition, `/.env` y `laravel.log` (los frenó el WAF); Telescope, Debugbar, Horizon y `/actuator/*` (los dejó pasar), y mandó POST a los webhooks de entidades (Crédito365 13 veces, Welli 11, Bancolombia, Prami, Payvalida, Meddipay…). En la base no movió nada: Crédito365 respondió «sin solicitud correlacionada» y el de vouchers rechazó la llave. Pero lo frenó no tener un id real, no una autenticación.

*4. Aparte: la clave de Experian queda guardada en la base*
Cada consulta guarda en `risk_central_user_data.request` el usuario y la clave corta de la cuenta de Experian sin ocultar (235.502 filas desde 2024, y se siguen escribiendo). La puede leer cualquiera con acceso a esa tabla, Redash incluido.

*Lo que les pregunto*
1. ¿Alguno de estos escaneos fue un pentest autorizado?
2. ¿Podemos bloquear ya en el WAF `/experian-batch` y las demás rutas de prueba de `api.creditop.com` mientras sale el PR que las quita?
3. ¿Hay forma de sacar de Cloudflare la IP real del 1-jul (16:26 UTC) y del 17-oct (07:11–08:33 UTC)?
4. ¿Quién decide si se cambia la clave de Experian y quién puede leer esa columna?

Tengo el detalle de cada consulta por si lo quieren revisar.
