# Findings · registro vivo de trampas del sistema

> **estado:** abierto, se agrega al final · Bitácora de cosas que **costaron tiempo descubrir**:
> síntoma → causa raíz verificada → evidencia → arreglo → estado. **Antes de depurar un muro, buscá
> tu síntoma en el índice de abajo** — buena parte de lo que parece un bug del producto ya está acá.

## Qué tan al día está

**El 2026-12-21 se releyeron las 257 trampas contra `main`** —los dos monolitos, el front y los microservicios; las
del harness, contra my-tools— y se corrigieron el Estado, la fila del índice y lo que ya no era cierto. Quedan
límites, y conviene saberlos antes de apoyarse en una:

- **Se leyó código, no se corrió nada.** «ARREGLADO en `main`» quiere decir que el código ya no hace lo que la trampa
  describe, no que alguien repitió el caso.
- **Las mediciones con fecha son historia.** Los conteos de producción, los tiempos y lo que contestó un ambiente no se
  volvieron a medir; tampoco los valores que viven en una base o en un secreto.
- **Esto envejece.** Knowledge, el vigía, no revisa este archivo. Antes de actuar sobre un `F-xx`, mirá en `main` que siga ahí.
- **«Graduó → nodo»** apunta al árbol `context/`, que ya no existe. El hecho puede estar en un tema de `knowledge/`
  (`make knowledge-search Q='…'`); el texto viejo se lee en git: `git ls-tree -r --name-only 44fa10bb4 context/` ubica
  el nodo y `git show 44fa10bb4:<ruta>` lo muestra.
- La cita del plugin de WooCommerce sale como «no existe» en `make traps` y está bien: vive sólo en la historia
  (`git show 2b9d13be:creditop-woocommerce/class-creditop-gateway.php`).

## Protocolo

- **El `F-xx` es un identificador PÚBLICO** (lo citan `harness/`, `trazador/`, `tablero/` y varios
  `map.json`): no se renumera, no se muda de archivo, y el ancla `### F-xx` no desaparece nunca.
- Entrada nueva = `### F-NN` correlativo al FINAL del archivo, con los 5 campos, **techo ~30 líneas**,
  sin «Actualización <fecha>» dentro del cuerpo (si el hecho cambió, se reescribe el hecho) — y su
  fila en los DOS índices de abajo. La causa raíz va **verificada** o marcada `hipótesis, sin confirmar`;
  si el síntoma engaña, decilo en el título.
- **Al graduar el hecho a un nodo, el cuerpo se colapsa a stub ese mismo día** (título + tesis +
  `→ nodo dueño`). La crónica queda en git y, si era un incidente cerrado, en `closed.md` (frío,
  greppeable — la regla automatizable: «resuelto + cero citas externas ⇒ frío»).
- Las viejas secciones A–O eran historia, no temas — se retiraron; **los índices son la única puerta**.

## Índice · ¿con qué síntoma llegás?

Nadie lee este archivo entero: entrá por acá, saltá al `F-xx` y leé solo eso. (Los números no van en
orden de archivo — el ancla `### F-xx` es la única dirección.)

| Si tu síntoma es… | Mirá |
|---|---|
| **«¿este comercio es Corbeta?» / entra por una puerta y no por otra** | F-125 |
| **una sucursal del comercio propio se cae en mitad del recorrido / 500 al salir del formulario** | F-240 |
| **«reversar un pago tira 500»** | F-126 |
| **«se le cambió sola la config de una entidad»** | F-127 |
| **«al comercio no le cuadra lo que recibe»** | F-128 |
| **«la comisión del reporte salió en cero»** | F-129 |
| **«un reporte por país trae datos absurdos»** | F-130 · F-131 |
| **«se guardó el nombre mal / con un solo apellido, y nada avisó»** | **F-132** · F-133 |
| **«Deceval rechaza por identidad» / el pagaré dice otra persona** | **F-133** · F-121 · F-122 |
| **«desplegué y el log no aparece en Grafana» / «esto no está desplegado»** | **F-134** |
| **«me llegó el SMS pero dice que no hay OTP» / `NO_PREVIOUS_OTP` en staging** | **F-135** |
| **«está autorizada pero no puedo sacar el voucher»** | **F-136** |
| **«sembré las credenciales y el SOAP sigue sin encontrarlas»** | **F-137** |
| **«le salen menos cuotas de las parametrizadas»** | F-110 · **F-147** |
| **«no le puedo cambiar el plazo y el crédito sí admite cambios»** | **F-147** |
| **«elige una fecha de pago y el cambio la rechaza»** | **F-148** |
| **«le aprobaron cupo a alguien que no debía»** | F-112 |
| **«no sale la opción de una entidad, sin error»** | F-113 |
| **«esto anda en local y no en dev/qa» / «probé contra el ambiente equivocado»** | F-06 · F-18 · F-61 · F-62 · F-65 · F-73 · F-74 · F-76 · F-77 · F-95 · **F-187** · **F-190** · **F-196** |
| **«parece un bug del producto» (y es una env faltante)** | F-04 · F-05 · F-23 · F-70 · F-98 · F-99 · F-104 |
| **«la pantalla no avanza y no hay ningún error»** | F-01 · F-02 · F-03 · F-58 · F-88 · F-91 · F-92 |
| **«¿en qué repo vive esto? / no está en el monolito»** | **F-123** · **F-189** |
| **«el cliente que va SOLO se queda parado / le mandamos un mensaje que no existe»** | **F-189** · **F-191** |
| **«aprieto Continuar y no pasa nada, y no hay error en ningún lado»** | **F-192** |
| **«la prueba pasó, pero ¿probó lo que creo? / lo verifiqué desde el escritorio»** | **F-193** · **F-196** |
| **«las pruebas pasan pero el DESPLIEGUE se cae»** | **F-194** |
| **«el arnés se salta una pantalla del flujo»** | **F-195** |
| **«no puedo GUARDAR en el admin / la página expiró»** | **F-197** |
| **«me pide una imagen que no toqué / no puedo guardar sin volver a subirla»** | **F-198** |
| **«el mismo comercio se porta distinto en local y en qa»** | **F-199** · F-188 |
| **«en local falla y en qa funciona» / «el dato está pero no se ve»** | **F-200** |
| **«el mock/arnés es más permisivo que el proveedor real»** | **F-196** |
| **«el arnés dice que pasó y a mano no pasa»** | **F-201** |
| **«la tarjeta dice *No pudimos consultar esta entidad* y el Reintentar no sirve»** | **F-202** |
| **«el cliente ve un 0 / un punto donde va la tasa»** | **F-203** |
| **«andaba, lo reinicié y dejó de andar»** | **F-204** |
| **«funciona en producción y en dev no, sin error»** | **F-205** |
| **«medí el rendimiento en local y en el ambiente real no mejora»** | **F-206** |
| **«el listado tarda una eternidad en dev/qa»** | **F-207** |
| **«un ambiente de prueba tocó datos de PRODUCCIÓN sin que nadie lo pidiera»** | **F-208** |
| **«el job que encolé en qa nunca se ejecutó» · «el comando agendado no corre en dev»** | **F-209** |
| **«¿cuántas consultas hace este endpoint?» · «medí y el número no puede ser»** | **F-210** |
| **«en dev/qa tarda una eternidad y solo no»** · **«la optimización no se nota»** | **F-211** |
| **«configuré la calculadora y la tarjeta sale sin cuota ni plan»** | **F-212** |
| **«la telemetría dice que la entidad hizo X y en pantalla hizo Y»** | **F-213** |
| **«el listado da *Unexpected Server Error* y por el navegador sí lista»** | **F-221** |
| **«fallaron TODOS los casos en la misma pantalla, debe ser el ambiente»** | **F-222** |
| **«el listado da 500 / *Error al obtener las opciones de financiamiento*»** | **F-223** |
| **«corregí un dato y el flujo siguió bien, pero quedó guardado el viejo»** | **F-225** |
| **«ve algo que su rol no debería» · «tiene un permiso de más»** | **F-224** |
| **«oculté el dato en pantalla, ¿alcanza?»** | **F-224** |
| **«desplegué el permiso y al que SÍ debe entrar le da 403»** | **F-224** |
| **«la prueba contra el proveedor externo falla ENTERA, todos los casos igual»** | **F-226** |
| **«la pantalla se contradice a sí misma» · «dice que venció y el contador sigue corriendo»** | **F-227** |
| **«agrupé por hora y la curva no tiene sentido» · «me da CERO y no puede ser»** | **F-227** |
| **«el código de depuración quedó en producción» · «esto logueaba un token»** | **F-228** |
| **«la corrida anterior andaba y esta no» · «de golpe la entidad no tiene cupo»** | **F-229** |
| **«la pantalla no tiene botón para seguir» · «No routes matched» en una ruta de un proveedor** | **F-230** |
| **«el harness falla unas veces sí y otras no» · «dice que el teléfono no es válido y lo es»** | **F-231** |
| **«esa pantalla está en blanco y no se puede hacer nada»** | **F-232** |
| **«el botón no hace nada, y sólo en móvil»** · **«el caminador dice que clickeó y no pasó nada»** | **F-233** |
| **«el forense dice cero anclas y la solicitud existe»** | **F-234** |
| **«en local esa entidad no preaprueba y en dev sí»** · **«400 invalid lending product key»** | **F-235** |
| **«la pantalla está llena y el botón no avanza, sin ningún mensaje»** · **«el caminador se para en `personal-info`»** | **F-236** |
| **«esta pantalla tarda muchísimo y no da ningún error»** · **«cómo sé si hay un N+1»** | **F-239** |
| **«el panel dice un comercio y la corrida usó otro»** · **«cambié de sucursal y volví»** | **F-238** |
| **«el forense dice que la solicitud la atendió OTRA rama»** · **«contra staging o qa nunca hay logs»** | **F-237** |
| **«el dato parece corrupto / hay que normalizarlo»** | **F-124** |
| **«¿qué significa de verdad esta tabla/columna?»** | F-19 · F-24 · F-93 · F-96 · F-97 · F-100 · F-101 · F-103 · F-105 · F-106 |
| **«los logs no me dicen de qué solicitud son»** | F-20 · F-98 · F-99 · F-102 |
| **«no le aparece ninguna entidad en el listado»** | F-04 · F-34 · F-56 · F-75 · F-78 |
| **«¿qué integra de verdad este comercio / esta entidad?»** | F-25 · F-26 · F-27 · F-28 · F-34 · F-35 · F-37 |
| **«el buró: ¿se consultó para ESTA solicitud?»** | F-101 · F-107 |
| **«¿hay evidencia en la BD que el trazador no mira?»** | F-108 |
| **«¿esta herramienta es de verdad solo-lectura?»** | F-109 |
| **«el crédito no cierra en local»** | F-07 · F-08 · F-09 · F-10 · F-11 · F-12 · F-13 · F-29 · F-30 · F-31 · F-36 · **F-188** |
| **«falló la validación de identidad / se canceló solo»** | F-10 · F-55 · F-60 · F-62 · F-63 |
| **«firma, pagaré, OTP de firma»** | F-02 · F-11 · F-12 · F-30 · F-32 · F-36 · F-37 · F-58 · **F-121** · **F-188** |
| **«el pagaré dice una persona y la BD dice otra»** | **F-121** |
| **«el webhook del lender no llegó (¿o sí?)»** | F-94 · F-100 · F-111 |
| **«el agregador aprobó / el cliente firmó, y sigue en Seleccionó entidad»** | F-111 · F-94 |
| **«el perfilador / el orden del listado / el cupo»** | F-04 · F-93 · F-104 |
| **«¿por qué a este cliente no le salió esta entidad?»** | **F-118** · F-112 · F-115 |
| **«una entidad dejó de salir de un día para otro, sin deploy»** | **F-119** |
| **«el motor decidió sin evaluar las reglas»** | **F-120** |
| **Canal Corbeta y código de compra en caja** | F-79 · F-80 · F-81 · F-82 · F-83 · F-84 · F-85 · F-86 · F-87 · F-88 · F-89 · F-90 · F-91 · F-92 |
| **Bancolombia (BNPL / Consumo)** | F-05 · F-54 · F-83 · F-84 · F-89 · F-90 · F-91 · F-92 |
| **Motai · Ábaco · renting** | F-46 · F-47 · F-48 · F-49 · F-50 · F-51 · F-68 · F-69 |
| **SmartPay · IMEI** | F-21 · F-22 · F-23 · F-24 · F-32 |
| **Ecommerce** | F-40 · F-54 |
| **Flujo dinámico (RD)** | F-41 · F-42 · F-43 · F-44 · F-45 |
| **Rotativo (rt=3) y servicing** | F-38 · F-39 · F-114 · F-115 · F-116 · F-117 |
| **«el rotativo le dio cupo 0 y no sé por qué»** | F-115 · F-117 |
| **«lo que vio en pantalla no es lo que quedó guardado»** | F-114 |
| **«el mismo cálculo está hecho dos veces y no coinciden»** | F-71 · F-114 · **F-122** |
| **«el pagaré no se firma / Deceval lo rechaza»** | **F-122** · F-121 |
| **Tasas, fianza y cálculo** | F-71 · F-72 |
| **«el harness hace algo raro» (la herramienta, no el producto)** | F-14 · F-15 · F-16 · F-17 · F-33 · F-52 · F-53 · F-57 · F-59 · F-64 · F-66 · F-67 · F-87 · F-90 |
| **«cambio la entidad de una solicitud y tira 500»** | F-138 |
| **«dicto una respuesta al mock y sigue contestando lo mismo»** | F-139 |
| **«al comercio le faltan entidades en el listado, sin mensaje»** | F-140 |
| **«por API no se dispara la pre-aprobación»** | F-141 |
| **«el comercio no ofrece NINGUNA entidad»** | F-142 |
| **«el comercio no ofrece ninguna entidad, y una está sólo en la sucursal»** | F-143 |
| **«le dicté un rechazo al mock y la solicitud pasó igual»** | F-144 |
| **«cambié el nombre que devuelve la central y no rechaza»** | F-145 |
| **«el mock acepta lo que le dicto pero contesta otra cosa»** | F-149 |
| **«el documento no se genera y el render se queja de una variable»** | F-150 |
| **«la firma del codeudor devuelve 500 y todo lo anterior anduvo»** | F-151 |
| **«firmó un contrato que no es el del producto que compró»** | F-152 |
| **«el cliente firmó documentos que se contradicen entre sí»** | **F-154** · F-152 |
| **«no se generó ningún documento y no hay error»** | F-152 |
| **«dice que no tiene cupo pero el error es una clave que falta»** | F-153 |
| **«el canal SmartPay no se puede probar entero fuera de producción»** | F-155 |
| **«el equipo está en mora y no se bloqueó»** | F-156 |
| **«se desembolsó sin garantía / sin IMEI»** | **F-157** |
| **«dicté el buró para cumplir la regla y la entidad sigue sin salir»** | **F-158** |
| **«el perfilamiento no excluye nada» / «las reglas de datacrédito no aplican»** | F-159 |
| **«no cumple la regla X y por eso no sale»** (probado en local) | **F-160** |
| **«la regla de esta entidad está mal configurada»** | **F-162** |
| **«Undefined array key "deceval_username"»** (o cualquier `deceval_*`) | **F-163** |
| **«el mock contesta pero el backend dice que no hubo respuesta»** | **F-164** |
| **«el pagaré se firmó y el log dice que no fue exitoso»** | **F-164** |
| **«Credifamilia queda trabada en estado 28»** | **F-165** · F-163 · F-164 |
| **«resuelvo un proveedor y aparece otro muro distinto»** | **F-165** |
| **«There is no active transaction» al autorizar** | **F-166** |
| **«falló el S3 después de firmar»** (`s3_put_failed_after_sign`) | **F-166** |
| **«en serie pasa y en paralelo no»** | **F-166** |
| **«el crédito quedó con un plazo que no ofrecemos»** | **F-167** |
| **«se valida un campo y se usa otro»** | **F-167** |
| **«llegó a estado 11 pero el lender no lo tiene»** | **F-168** |
| **«el runner dice que cerró y el crédito no se radicó»** | **F-168** |
| **«Attempt to read property "fga" on null»** | **F-169** |
| **«el rotativo falla generando documentos»** | **F-169** |
| **«¿cómo avisa una entidad rt=1 el resultado?»** | **F-170** |
| **«el webhook devuelve Unauthorized con el token correcto»** | **F-170** |
| **«no puedo cerrar un rt=1 en pruebas»** | **F-170** |
| **«el código de compra se reutilizó y no se bloqueó»** | **F-171** |
| **«Undefined variable $transaction»** | **F-171** |
| **«el webhook de rt=0 da 404 y el pedido existe»** | **F-171** |
| **«Attempt to assign property "already_used_loan" on null»** | **F-172** |
| **«firmó todo y el último paso dio 500»** | **F-172** · F-166 |
| **«esta entidad rt=2 nunca cierra y las otras sí»** | **F-172** |
| **«probé Bancolombia y no cerró»** | **F-173** |
| **«la entidad lista en local y no existe en prod»** | **F-173** |
| **«el documento figura firmado y la URL da 404»** | **F-174** |
| **«no puedo abrir el PDF que produjo una corrida»** | **F-174** |
| **«instrumenté el servicio y no imprime nada»** | **F-161** |
| **«esta entidad no sale del listado y ninguna regla lo explica»** | **F-161** · F-113 |
| **«en el wizard sí aparece pero por API no»** (o al revés) | **F-161** |
| **«esta entidad nunca aparece en pruebas»** | F-158 · F-140 |
| **«hay muchísimas filas de un estado y no cuadra con los equipos»** | F-156 |
| **«salta el AML / no salta el AML y debería»** | F-155 |
| **«lo arreglé y por el otro camino sigue distinto» / «ese flujo ya no se usa»** | F-146 |
| **«la consulta de actividad reciente da CERO filas» / un timestamp que se lee 5 h en el futuro** | **F-183** |
| **«volví atrás y el monto cambió» / la entidad cotiza sobre el valor del vehículo** | **F-185** |
| **«la solicitud aparece Negada y nadie la negó»** | **F-186** |
| **«no hay entidades para vos» con el comercio bien cableado** | **F-214** |
| **«la pantalla se ve bien pero el botón no hace nada»** · un 404 del wizard | **F-215** |
| **«el endpoint da 500 y sin embargo todo funciona»** / un ambiente que decide por otro camino | **F-216** |
| **«este spec de Playwright falla siempre en el mismo paso»** / `getByTestId` que no aparece | **F-217** |
| **«el canal ecommerce muestra menos entidades»** / la sucursal tiene 3 habilitadas y el cliente ve 1 | **F-218** |
| **«me manda al celular y yo ya estoy acá»** / autogestión o ecommerce que igual entrega el proceso | **F-219** |
| **«No routes matched»** en la validación de identidad / pantalla muerta al ir a validar la persona | **F-220** |
| **«busco por teléfono y no lo encuentro»** / el mismo celular guardado con `+`, con indicativo pegado y sin nada | **F-175** · F-184 |
| **«al cliente le llegó el SMS a otro país»** / un celular colombiano guardado con `+1` | **F-184** |
| **«la corrida dice 0 cerraron, así que no escribió nada»** contra un ambiente compartido | **F-176** |
| **«pide datos laborales y no debería»** / `ONB004` con HTTP 200 en un comercio de otro país | **F-177** |
| **«dice que el documento ya existe» y es de otra persona, de otro país** / HTTP 409 al registrarse | **F-178** |
| **«creé la solicitud en qa y el forense no encuentra sus logs»** / `service_name` que no existe en Loki | **F-179** |
| **«la solicitud de HOY en dev/qa sale sin una sola línea de log»** / la hora de la BD y la de Loki no coinciden por 5 h | **F-241** |
| **«rotamos el certificado del SOAP de consumo de Credifamilia y la radicación sigue firmando con el anterior»** | **F-242** |
| **«en qa el OTP de Mediarte dice que la validación del código falló con un teléfono del bypass, y en Pullman el mismo bypass anda»** | **F-243** |
| **«en qa el pipeline de KYC gira y termina en "No pudimos verificar tu información"»** / `run_open: false` pidiendo un dato que ya se guardó | **F-244** |
| **«dicté el caso a la lambda de qa, salió ✓, y la central contestó otra persona»** / `JUAN CARLOS PEREZ GOMEZ` | **F-245** · F-139 |
| **«en local el mismo caso consulta Experian una vez sí y otra no»** · «la categoría cambia entre corridas idénticas» (comercio sin CreditopX ni disparador) | **F-246** |
| **«quedó en Seleccionó entidad y al asesor le sigue saliendo Gestionar, pero el cliente dice que pagó con Nequi»** | **F-247** |
| **«en el admin sale desembolsado un monto y el voucher dice otro»** | **F-248** |
| **«una migración dejó colgadas las consultas al historial de CreditopX»** · el ALTER espera y todo se encola detrás | **F-249** |
| **«faltan las credenciales» de una entidad que antes funcionaba sin integración** (Brilla en Sonría) · `credentials service returned non-200 status` | **F-250** |
| **«el crédito de Creditop X de un comercio nuevo cae al firmar»** · `DecevalSoap::createGirador(): Argument #2 ($credential) must be of type RiskCentralCredential` · «Error al generar pagaré Deceval» | **F-253** · F-163 |
| **«la salud dice 0/0, completa» de cualquier comercio en local** · el backoffice local no señala nada | **F-254** |
| **«Bancolombia Consumo se queda en «Estamos procesando la solicitud»»** · la solicitud sigue en 9 tras volver del banco · `LOAN999` · `Duplicate entry` en `lender_transactions_lender_id_order_id_unique` | **F-255** |
| **«Meddipay dice que aprobó (y desembolsó) y en Creditop sigue en «Seleccionó entidad»»** · el comercio no recibió aviso · en `logs`, `Error Webhook Meddipay` seis veces con un `order_id` que no está en `lender_transactions` | **F-256** · F-111 |
| **«Welli dice que desembolsó y la solicitud de Creditop está en «Formulario de perfil»»** · Welli no aparece en la solicitud · `Error en el webhook de Welli actualizando la transacción` con `No query results for model [App\Models\LenderTransaction]` | **F-257** · F-256 |
| **«la entidad CreditopX no sale en el listado de un comercio nuevo»** · el comercio no pide ocupación, ingresos ni fecha de expedición · sin log de por qué salió | **F-252** |
| **«`disbursed_lender` vacío en las desembolsadas»** · el backoffice no la da por congelada · «no aparece en la auditoría» un cambio de entidad o comercio | **F-251** |
| **«el backend se cayó bajo carga»** / muchos 504 a los 60 s exactos que igual terminaron escribiendo | **F-180** |
| **«el código serializa»** / medir concurrencia en local y ver las peticiones de a una | **F-181** |
| **«genera el documento en prod y en local tira 500»** / `Undefined variable` en una plantilla de Rent to Own | **F-182** · F-150 |

Un `F-xx` puede estar en varias filas a propósito: se entra por el síntoma, y el mismo hallazgo se ve
distinto según con qué pregunta llegues.

---

## Índice · los F-xx de una línea

| F | qué | estado |
|---|---|---|
| F-240 | Una ruta del recorrido apunta a un método borrado, armada tras cuatro ids quemados | TRAMPA · cinco redirecciones |
| F-241 | Desde el 2026-09-23 la BD compartida de dev/qa guarda la hora en Bogotá, no en UTC | TRAMPA |
| F-242 | El comando que siembra las credenciales del SOAP de consumo de Credifamilia escribe claves `credifamilia_consumo_*` que **ningún código en ejecución lee**: rotar el certificado por ahí no cambia la radicación | A MEDIAS · el comando se borró (`c6df269c`, 2026-12-16); los README siguen mandando a esas claves |
| F-243 | En la base compartida, un comercio del pipeline de KYC (`kyc_pipeline_allieds`, hoy sólo Mediarte) **no pasa el OTP con un teléfono de `qa_otp_bypass_phones`**: el bypass viejo desvía el envío y el código nunca llega al servicio de OTP ni a **#qa-messages**, que es el mecanismo de hoy; la validación v2 le preguntaba al servicio. Con un teléfono FUERA de la lista, el código sale en #qa-messages y valida | ARREGLADO en `main` (`dbcf666b2`) · sin medir en qa |
| F-244 | El pipeline de KYC **termina** cuando falta un dato personal, y el arranque que sigue al formulario, si llega antes de 30 s, da **429**: el wizard no reintenta y a los 120 s muestra «No pudimos verificar tu información». Además, el guardado v2 de datos personales acepta 4 por cédula y por hora | ABIERTO · en `develop` y `main` |
| F-245 | Lo dictado a la lambda de centrales de qa vive en UN contenedor: la confirmación sale verde y la consulta del pipeline cae en otro y contesta la persona por defecto | HISTORIA en qa: desde el 2026-12-15 contesta Mimic · dev y staging siguen en una lambda sin dictado (F-149) |
| F-249 | Un `Schema::table` sobre `creditop_x_requests_history` espera el bloqueo detrás de una consulta larga y encola todas las consultas al historial: va con `ALGORITHM=INSTANT` y `lock_wait_timeout` corto | regla de migraciones |
| F-250 | Una entidad que pasa a consultarse por pre-approvals empieza a exigir credencial: el comercio que la usaba sin integración ve «faltan las credenciales» | ABIERTO · por comercio |
| F-251 | Un trigger de la base que falta no da error: la regla deja de pasar. En prod, desde el 2026-11-24, sin `user_requests_congela_desembolsada` (`disbursed_lender` en NULL en todas las desembolsadas), sin `allied_branches_congela_hash` y sin la auditoría de `allieds`, `allied_flags`, `lenders`, `lenders_by_allieds` y `credit_line_by_lenders` | ABIERTO · prod |
| F-252 | Un comercio creado en el backoffice nace sin filas en `allied_flags`, y sin fila el flag vale `false`: no pide la fecha de expedición ni la información laboral, aunque el código diga que por defecto sí. Una entidad CreditopX con reglas sobre esos campos sale del listado sin log a nivel info | A MEDIAS · el alta ya los siembra (`bc4c74b` de merchant-api, 2026-12-17); los comercios de antes siguen sin fila |
| F-253 | Creditop X (37) firma el pagaré en Deceval con una credencial de la entidad o del comercio, y en dev sólo la tiene el comercio «Creditop» (24). Un comercio nuevo que la prende llega a la firma y cae con un `TypeError`; la salud no lo avisa y el backoffice nuevo no tiene dónde cargar esa credencial | TRAMPA · por comercio |
| F-254 | Las reglas de la salud del comercio (`merchant_health_rules`) son datos que ningún repo siembra: en una base local sin ellas, la salud de cualquier comercio dice «0/0, completa» | TRAMPA · local · se siembran con `artisan merchants:seed-health-rules` |
| F-255 | Fuera de producción el `trackingId` de Bancolombia Consumo es fijo por escenario y es el `order_id` de `lender_transactions`, que es único por entidad: el segundo desembolso de Consumo en la misma base choca y la solicitud no avanza | TRAMPA · no prod |
| F-256 | Una solicitud guarda UNA orden de Meddipay y cada registro la pisa con la más nueva: si el cliente termina en Meddipay una orden anterior, el aviso no encuentra la fila, falla seis veces y la solicitud queda en 3 con el crédito hecho | ARREGLADO en `main` y prod (Meddipay) · Prami, sin comprobar |
| F-257 | El listado crea la solicitud en Welli (`run_risk`) antes de que el cliente elija; si el cliente la termina por fuera, Welli desembolsa y avisa con un id que Creditop nunca guardó: la solicitud queda en 9 sin entidad | ABIERTO · medido desde el 2026-11-24 |
| F-247 | Nequi no avisa cuando el cliente aprueba y sólo la pantalla abierta le pregunta: si se cerró, el cobro aprobado no llega y la solicitud queda en «Seleccionó entidad» | ABIERTO · barrido sin agendar |
| F-248 | El voucher no cuadra con el monto del admin porque el monto se cambió a mano después de desembolsar: lo que se hace es anular y originar de nuevo | regla de operación |
| F-246 | En `local` y `development`, `validatePreApproveLender` se reemplaza por un booleano al azar al guardar los datos laborales: en un comercio que no dispara Experian, la consulta de viabilidad al buró corre o no según una moneda | TRAMPA |
| F-01 | El loader SSR esconde los 5xx del backend | TRAMPA |
| F-02 | "Firmar" rebota a los documentos sin ningún mensaje | cerrado |
| F-03 | Un `.catch(() => {})` convirtió una corrida rota en "1 passed" | cerrado |
| F-04 | `/lenders` da 500 en todo local (H2O sin host) | TRAMPA |
| F-05 | Elegir Bancolombia falla — y no era Bancolombia | TRAMPA |
| F-06 | `localhost` desde el backend NO es tu máquina | TRAMPA |
| F-07 | La pre-aprobación y el cupo de las tarjetas son inventados | cerrado |
| F-08 | Qué es REAL en un cierre CreditopX local | TRAMPA |
| F-09 | Con `standBy` NO hay pago por pasarela, y está bien | TRAMPA |
| F-10 | Captura de identidad (ADO) | TRAMPA |
| F-11 | Los PDFs del cierre no cargan | TRAMPA |
| F-12 | El OTP de la firma sale por Twilio | TRAMPA |
| F-13 | Wompi (cuota inicial) | cerrado |
| F-14 | El harness arrastraba al usuario de vuelta al listado | cerrado |
| F-15 | La ventana B era una caja negra | cerrado |
| F-16 | Un selector CSS pisaba el handler de otro botón | cerrado |
| F-17 | La CSP de la página de login rompe tus pruebas de fetch | TRAMPA |
| F-18 | `E2E_TARGET` default es `dev`, no `local` | cerrado |
| F-19 | La tabla de credenciales es POLIMÓRFICA | TRAMPA |
| F-20 | El `laravel.log` local está tapado de ruido | TRAMPA |
| F-21 | La originación distintiva de SmartPay no se dispara fuera de prod — **superado por F-155** | VIEJO |
| F-22 | CeluRD es el comercio del canal, y es RD (no Colombia) | TRAMPA |
| F-23 | El escaneo de IMEI no funciona en local (MDM con host falso) | TRAMPA |
| F-24 | `requires_imei` nunca se guarda (mass assignment silencioso) | a medias |
| F-25 | La mayoría de las entidades NO llama a nadie — no necesitan mock | TRAMPA |
| F-26 | Dos fallos que NO se arreglan mockeando | TRAMPA |
| F-27 | `new URL('//ruta', base)` no es la ruta que creés | TRAMPA |
| F-28 | Matriz de conductas por comercio × entidad (relevada, no supuesta) | TRAMPA |
| F-29 | Receta del cierre rt=2 100% por API (sin navegador) | TRAMPA |
| F-30 | DENTIX no cierra en local: su pagaré es Deceval (SOAP) | stale |
| F-31 | Credifamilia rt=4: la cadena real de bloqueos (no era el SOAP) | → credifamilia |
| F-32 | La regla de `promissory_type` tiene una excepción: el path IMEI difiere el desembolso | → smartpay |
| F-33 | zsh no hace word-splitting (trampa al verificar) | TRAMPA |
| F-34 | La conducta la decide la CREDENCIAL del par (comercio, entidad) — no la entidad | → creditop |
| F-35 | Matriz completa: 24 comercios barridos | TRAMPA |
| F-36 | El muro de Deceval NO es el host: son credenciales criptográficas (y por eso NO se mockea) | → deceval |
| F-37 | Netco solo lo usa Credifamilia — DENTIX no lo necesita | → credifamilia |
| F-38 | Rotativo (rt=3) SÍ existe y se distingue — pero no cierra por config del comercio | cerrado |
| F-39 | Servicing (cobranza por hardware): VERIFICADO end-to-end en local | TRAMPA |
| F-40 | Ecommerce: NO es ejercitable — la ruta de checkout ya no existe en el wizard | stale |
| F-41 | "Formulario no encontrado" = el flujo DINÁMICO sin su schema | → form-service |
| F-42 | Varios "servicios externos" existen como repo local | stale |
| F-43 | El formulario dinámico carga pero no deja avanzar: dos causas distintas | TRAMPA |
| F-44 | El flujo dinámico usa OTRA taxonomía de documentos (no CC/CE/PEP) | TRAMPA |
| F-45 | Flujo dinámico completo: los 5 pasos y qué exige cada uno | TRAMPA |
| F-46 | Elegir lender BORRA el asesor de la solicitud (y eso rompe Ábaco) | cerrado |
| F-47 | Ábaco: la mitad ya estaba mockeada en el código | TRAMPA |
| F-48 | Renting en v2: el discriminador es `product`, y estaba roto | stale |
| F-49 | Dónde vive el paso de Ábaco en el front (y por qué el harness se lo comía) | TRAMPA |
| F-50 | Renting cancelada después de Ábaco: una fila faltante que el front convierte en cancelación | TRAMPA |
| F-51 | El formulario de referencias del Figma: el mecanismo existe, la posición y los campos no | cerrado |
| F-52 | El scrub del harness borra la corrida anterior y deja el historial huérfano | TRAMPA (en local ya archiva; en la base compartida sigue borrando) |
| F-53 | La guarda de "estás tocando dev compartido" viene desarmada de fábrica | stale |
| F-54 | La entrada por ecommerce existe y funciona — hoy son DOS puertas, y la de Corbeta solo resuelve Bancolombia | TRAMPA |
| F-55 | El ruteo de validación de identidad tiene tres agujeros que CANCELAN el crédito | TRAMPA |
| F-56 | Cuatro de las cinco salidas de `/lenders` dan 404 fuera de `/merchant` | stale |
| F-57 | Rescate antes de borrar `backend-e2e` y `backend-mcp` | stale |
| F-58 | Un rechazo de la firma de flujo llega como HTTP 200 y el front lo toma como éxito | abierto |
| F-59 | `bin/advisor` moría mudo en el paso `frontend` porque un `grep` sin match mata al script | stale |
| F-60 | Sonría no sirve para probar la omisión de Experian: el throttle corta antes que el flujo | cerrado |
| F-61 | Staging falla el login del asesor porque es OTRO pool de Cognito sobre la MISMA base | TRAMPA |
| F-62 | En dev/staging está desplegada solo LA MITAD de la omisión de Experian: aparece el selector, per… | cerrado |
| F-63 | `RKV24027` (dato vigente) corta ANTES que la omisión por flujo — y se lee como si la omisión fal… | TRAMPA |
| F-64 | El "Recorrido del wizard" cambiaba de forma según el ambiente — y contra dev salía vacío por un … | cerrado |
| F-65 | El sembrado headless registraba al cliente en el backend LOCAL aunque el target fuera dev | cerrado |
| F-66 | El salto headless a `/lenders` "rebotaba" en staging — no era el front ni el estado, era una car… | cerrado |
| F-67 | El salto a `/lenders` se colgaba 90s en staging — no era la inserción del sintético, era `domcon… | cerrado |
| F-68 | El guiado AUTO de Motai renting/rto nunca pasaba por Ábaco — lo salteaba el driver del harness, … | cerrado |
| F-69 | "Advisor validation error" en el `/continue` del asesor para lenders None-identity + Ábaco — un … | cerrado |
| F-70 | La pantalla del asesor (`financial-profile`) muere con `fetch failed` en local — falta el MS fin… | cerrado |
| F-71 | En Creditop conviven DOS convenciones de tasa — nominal (el canon) y efectiva (Credifamilia) — y… | → lender-response-types |
| F-72 | Tres divergencias entre la calculadora de negocio y el código: el IVA cableado, el 4×1000 que no… | TRAMPA |
| F-73 | El backend de `qa` es OTRO servicio del mismo cluster — probar contra `dev` mide la rama equivoc… | TRAMPA |
| F-74 | El sweep resolvía el backend por su cuenta: contra `dev` registraba en LOCAL y dejaba la solicit… | cerrado |
| F-75 | El marketplace sale VACÍO si el lender que ofrece la sucursal no tiene `group_rules` propias | → lender-listing |
| F-76 | El backfill de una migración NO cubre las filas futuras: Motai perdió el PEP en dev/qa sin que n… | cerrado |
| F-77 | Mergear a `qa` NO aplica migraciones: el deploy solo actualiza el servicio ECS | TRAMPA |
| F-78 | El badge del marketplace lo decide PREAPROBADOS, que le pregunta a OTRO backend — un fix de cupo… | cambió: hoy pregunta a qa |
| F-79 | El canal del código de compra está APAGADO desde enero de 2026 — si no ves códigos, no es tu bug | TRAMPA |
| F-80 | `bnpl_transaction_id` "ausente en el 100 %" es un artefacto de medir sobre el histórico — hoy SÍ… | → purchase-code-lifecycle |
| F-81 | El sandbox del *In Store Billing Code* responde 409 a cualquier dato real, y no ejercita la segu… | → bancolombia |
| F-82 | El guard del código de compra está escrito en NEGATIVO y se lee al revés | → purchase-code-lifecycle |
| F-83 | El límite de 20 caracteres del `address` de Bancolombia no lo cumple ninguna de las dos fuentes | ARREGLADO en main (abrevia y trunca a 20) |
| F-84 | El `Message-Id` fijo de no-producción SÍ es un UUID v4 válido (y el que no lo es está comentado) | vigente (riesgo latente) |
| F-85 | Por el canal ASESOR un comercio Corbeta no cierra ahí: entrega el crédito al celular del cliente | → bancolombia |
| F-86 | El regreso de una pantalla externa no se puede deducir del `document.referrer`: cross-origin el … | TRAMPA |
| F-87 | `bin/mock-* start` reusaba el proceso viejo: editabas el mock y seguía sirviendo la versión ante… | cerrado |
| F-88 | El front valida cada respuesta del banco con zod, y el runner por consola no lo veía: dos verdes… | → bancolombia |
| F-89 | El regreso del banco tiene UNA sola URL y es un despachador: `/bancolombia/{tipo}/redirect` | TRAMPA |
| F-90 | Las perillas de falla del mock eran GLOBALES: cualquier error terminaba en `no-preapproved`, no … | cerrado |
| F-91 | Un error de NEGOCIO del banco cancela la solicitud y le dice al cliente «intenta de nuevo» — y `… | abierto |
| F-92 | Un 401 del gateway de Bancolombia no trae `errors` → revienta DENTRO del manejador de errores | a medias: arreglada la clase base, no BNPL ni Consumo |
| F-93 | `displayed_lenders` no es una tabla: es una columna JSON de `profiling_reviews` | → profiling |
| F-94 | El webhook `lender-result` no deja huella de recepción: «no llegó» y «llegó y falló» se ven igual | → aggregator |
| F-95 | El `response_type` de un lender cambia según el ambiente: verificarlo contra local miente | → entities |
| F-96 | `user_request_records` repite estados y no es cronológico: «la última fila» puede ser anterior a… | TRAMPA |
| F-97 | La BD guarda el documento FINAL, los logs guardan todos los intentos: buscar por cédula puede no… | → kyc |
| F-98 | Sin `GRAFANA_TEMPO_ENDPOINT` los logs no llevan `trace_id` — y el span lo abre un middleware con… | TRAMPA |
| F-99 | `LOG_CHANNEL=stack` en local puede romper el request: el canal incluye `dynamodb` con `ignore_ex… | TRAMPA |
| F-100 | `profiling_reviews.disbursed_lender` tiene TRES escritores: verlo lleno no prueba que llegó un w… | → formalization · hoy son más de diez |
| F-101 | `risk_centrals` mezcla dos momentos del flujo: leerla como «la lista de burós» pone ADO en la et… | → kyc |
| F-102 | Sólo el 13 % de las líneas de log dice a qué solicitud pertenece, y lo dice con tres nombres dis… | → architecture |
| F-103 | Una solicitud TRABADA no está «rota» en la BD: sigue en curso, y el estado 10 no significa que e… | → creditop |
| F-104 | El perfilador ML nuevo NUNCA corre en producción (falta la env), y el viejo lleva caído desde el… | → profiling |
| F-105 | `user_request_records` NO registra todas las transiciones: los estados 1 y 10 nunca dejan fila | → creditop · el 10 sí, desde el panel y la aprobación manual |
| F-106 | La fila de estado 9 en `user_request_records` se escribe al CREAR la solicitud: no prueba que el… | → creditop |
| F-107 | El vínculo buró↔solicitud NO es un hecho: lo calcula un stored procedure POR FECHA, y sólo cuand… | → db-routines |
| F-108 | Hay 14 tablas de LOG en la BD que ninguna herramienta lee — pero sólo 2 sirven para atar a una s… | → db-routines |
| F-109 | El «solo lectura» del `-sql` del trazador dependía del motor, no de su guarda: `INTO OUTFILE` pa… | ARREGLADO · `connectors/sql/readonly.go` |
| F-110 | El rotativo (rt=3) NO usa categorías: calcula un PLAZO MÍNIMO y por eso «desaparecen» las cuotas… | TRAMPA |
| F-111 | El webhook de Prami ata SÓLO por `order_id` y con `firstOrFail()`: si no matchea, la solicitud s… | A MEDIAS · avisa y deja log, pero el vínculo sigue siendo sólo `order_id` |
| F-112 | La compuerta de capacidad de endeudamiento NO mira los gastos que declara el cliente, y viene AP… | → profiling |
| F-113 | Credifamilia devuelve «APROBADO» con datos VACÍOS cuando la entrada es inválida, y nuestro códig… | → credifamilia · A MEDIAS |
| F-114 | El cupo rotativo se calcula DOS veces con motores distintos: el que se muestra no es el que se o… | → db-routines |
| F-115 | Un rechazo de cupo rotativo no deja NINGÚN rastro: ni log, ni fila, ni estado | → rotativo · A MEDIAS |
| F-116 | `ctop_debt` descarta las cuotas de los créditos CreditopX por precedencia de `??` en PHP | → rotativo · A MEDIAS |
| F-117 | Sin fuente de continuidad laboral, el rotativo castiga con 0 puntos — peor que el peor cliente | → rotativo |
| F-118 | `category_rules_acceptance`: una clave AUSENTE no es un criterio que pasó, y la misma regla tien… | → profiling · A MEDIAS |
| F-119 | `loan_limit` es un cupo «mensual» que nunca se reinicia: la categoría desaparece sola y sin aviso | ARREGLADO en `main` (`b5bf3521`, 2026-10-07): vuelve a 0 el día 1 |
| F-120 | Un documento CE en el lender 84 SALTA todo el motor de reglas y recibe una categoría fija | → hardcodes-entidades |
| F-121 | El pagaré es un PDF congelado y el cliente es una referencia viva: pueden decir personas distint… | → deceval · A MEDIAS |
| F-122 | El mismo guard de Deceval usa `||` en un repo y `&&` en el otro: en `legacy-application` NUNCA d… | → deceval |
| F-123 | El árbol describía 5 repos mientras producción corría 14 servicios | → microservicios |
| F-124 | El teléfono con prefijo NO estaba corrupto: E.164 es lo correcto. La hipótesis de «acumula prefi… | cerrado |
| F-125 | «¿Este comercio es Corbeta?» tiene CUATRO respuestas distintas — no cites una lista única | TRAMPA |
| F-126 | Reversar un pago RETENIDO revienta: el código busca «PAGO REVERSADO» y la fila se llama «REVERSADO» | TRAMPA |
| F-127 | La calculadora «por comercio» escribe dos tablas GLOBALES del lender: se pisan entre comercios y a rt≠2 se las borra | TRAMPA |
| F-128 | «Lo que recibe el comercio» se calcula con dos bases distintas según la pantalla (38 % difieren) | TRAMPA |
| F-129 | La única comisión que el código calcula es una tabla de 40 tramos hardcodeada en un export, y da 0 fuera de rango | TRAMPA |
| F-130 | `countries.iso_code_2` guarda el código de TRES letras y `iso_code_3` está vacío | TRAMPA |
| F-131 | La fila `countries.id=1` es «Afghanistan» y es el DEFAULT: 155 entidades y 215.844 usuarios apuntan ahí | TRAMPA |
| F-132 | Un «no coincide» en el SEGUNDO nombre/apellido se descartaba como campo no enviado (`0 == null`) | A MEDIAS · arreglado en `legacy-backend`, `legacy-application` sigue igual |
| F-133 | Con un solo apellido, el pagaré de Deceval lo registra dos veces (`Str::after` sin separador) | ARREGLADO en `main` (`941eeacd`) |
| F-134 | Una línea ausente en Loki no prueba que el código no corrió: sólo `TracerService` fija el canal | caso ARREGLADO en `main` · la regla sigue |
| F-135 | El OTP real de staging no se puede validar: el SMS sale, el código no vuelve de la caché y no queda fila | CAMBIÓ · el código ya no se lee de la caché; falta probar staging |
| F-136 | En un lender con path IMEI que no sea el 160, el voucher no lo genera nadie: se difiere a una rama que exige ese id | TRAMPA |
| F-137 | El comando que siembra las credenciales del SOAP de Credifamilia escribe tres claves que el Action no lee nunca | ARREGLADO en `main` (`c6df269c`, comando borrado) |
| F-138 | `update-user-request` no valida `lender_id`: entidad ajena → null, regla inventada → 500 | TRAMPA |
| F-139 | En local hay TRES simuladores de centrales apilados y gana el de más arriba | TRAMPA |
| F-140 | Una entidad rt=1 sin su integración mockeada DESAPARECE del listado en silencio | TRAMPA |
| F-141 | La pre-aprobación de rt≠0 la dispara el FRONT: por API no se ejercita | TRAMPA |
| F-142 | Una entidad con host nulo tira el listado ENTERO del comercio | TRAMPA |
| F-143 | Una entidad cableada a la sucursal pero no al comercio tira el listado entero | ARREGLADO en legacy-backend (`b940a5ab`); sigue en legacy-application |
| F-144 | El `status` de TusDatos tiene que ser `success` o el rechazo se lee como inconcluyente | TRAMPA |
| F-145 | Con CC, TusDatos no compara el nombre: el veto sale del `match_code` | TRAMPA |
| F-146 | El límite de intentos está INVERTIDO entre los dos monolitos, y el viejo no veta | ABIERTO |
| F-147 | Una categoría sin tope de cuotas = «tope cero»: al mejor cliente no se le cambia el plazo | ARREGLADO en `main` (`c9911f60`) |
| F-148 | El menú de fechas de un crédito vencido ofrece sólo fechas que el guardado rechaza | ARREGLADO en `main` (`af8ced52`, PR #1166) |
| F-149 | El lambda de mocks dejó de honrar lo dictado: acepta el POST y sirve datos aleatorios | TRAMPA |
| F-150 | El builder de documentos del Rent to Own se elegía por id quemado | ARREGLADO en `main` (`32e22122b`, ver F-188) |
| F-151 | `OTP_SERVICE_HOST` no está en ningún `.env.example`: la firma del codeudor cae con un 500 | ABIERTO |
| F-152 | El Rent to Own no tiene documentos sin codeudor: firma el contrato equivocado, o ninguno | ABIERTO |
| F-153 | Una regla con tarjetas revienta leyendo el buró; el mismo archivo sí se protege en otros 3 puntos | ABIERTO |
| F-154 | El rastro del documento firmado apunta a la fila equivocada: la busca de nuevo, sin la rama | ABIERTO |
| F-155 | Quién es SmartPay se decide en 4 lugares y fuera de prod no coinciden (supera a F-21) | ABIERTO |
| F-156 | Un lock fallido se reintenta sin tope y escribe una fila por intento: 28 equipos sin bloquear | ABIERTO |
| F-157 | `path = IMEI` no es el canal: 4 entidades lo tienen y desembolsan sin inscribir el equipo | ABIERTO |
| F-158 | Escribir el ingreso de Experian pisa la ocupación con «Empleado» quemado | ABIERTO |
| F-159 | El perfilamiento lee `Experian - Acierta` y el flujo sintético escribe `Acierta+Quanto` | ARREGLADO en `legacy-backend` · vigente en `legacy-application` |
| F-160 | Las reglas del dump local difieren de producción: se depura contra umbrales inexistentes | VIGENTE |
| F-161 | Hay DOS listados (`lenders` y `lenders-v2`) con clases distintas: v1 devuelve menos | ABIERTO |
| F-162 | Las reglas de grupo clasifican, no excluyen: 1.923 créditos las violan y se otorgaron | VIGENTE en tipos 0, 1 y 4 · en 2 y 3 la regla SÍ excluye |
| F-163 | La credencial de Deceval del dump local trae claves de Experian — y el error no lo dice | VIGENTE en local (dato) · la búsqueda que mezclaba centrales, ARREGLADA en `legacy-backend` |
| F-164 | Deceval: cuatro operaciones, cuatro contenedores y tres criterios de éxito distintos | VIGENTE |
| F-165 | Credifamilia (rt=4) necesita seis externos, y cada uno faltante se ve igual: estado 28 | arreglado en local (desde 2026-12-17, con Mimic) |
| F-166 | La firma de Credifamilia corre dentro de una transacción abierta, y al trabarse tres capas borran la causa | VIGENTE |
| F-167 | El plazo lo dicta el cliente: `confirm-payment-schedule` no valida contra los plazos simulados | VIGENTE en la ruta web · cerrado para entidades con bandas de monto y en la app |
| F-168 | «Autorizada» no es «radicada»: el crédito puede quedar en estado 11 sin haberse enviado al lender | VIGENTE |
| F-169 | El rotativo (rt=3) revienta si el cliente no tiene cupo previo: un acceso sin guarda | VIGENTE |
| F-170 | El webhook de las entidades rt=1 no vive en `legacy-backend`, y la mitad que sí está rechaza siempre | VIGENTE para Welli · desde 2026-12-19 el desenlace se prueba en `legacy-backend` con `testing/lender-outcome` |
| F-171 | El webhook de rt=0: dos guardas rotas, y una que no puede dispararse nunca | VIGENTE |
| F-172 | Un lender rt=2 sin categorías no autoriza: hoy con un 422 claro (antes un 500 por null); habilitarlo sin categorías sigue permitido | PARCIAL · guarda en `main` |
| F-173 | Bancolombia no entra por el onboarding, y la entidad que sí aparece ahí está muerta | VIGENTE |
| F-174 | En local los documentos no se guardan: la subida a S3 falla en silencio y la URL igual se escribe | arreglado en local |
| F-175 | El mismo celular se guarda con indicador o sin él según por dónde entre | lookup ARREGLADO · lo guardado espera backfill |
| F-176 | Contra un ambiente compartido, el guard de escrituras corta después de que el flujo ya escribió | VIGENTE |
| F-177 | En un país sin centrales de riesgo el paso laboral deja de ser opcional | VIGENTE (es lo correcto) |
| F-178 | El número de documento es único en toda la tabla, sin tipo ni país: un DNI choca con una cédula | VIGENTE · bloquea Perú |
| F-179 | En Loki, el backend de qa no se distingue del de dev | el título ya no es cierto (2026-09-23) |
| F-180 | Bajo carga, el gateway de qa corta a los 60 s con 504, pero PHP sigue y termina de escribir | VIGENTE |
| F-181 | Sail sirve PHP con `artisan serve`, una petición a la vez: local no sirve para medir concurrencia | arreglado en local |
| F-182 | Los documentos de Rent to Own sólo renderizan en producción: el builder se elige por `lender_id` quemado | ARREGLADO en `main` (`32e22122b`, por `lenders.product`; es F-188) |
| F-183 | La base de producción guarda en hora de Colombia aunque MySQL corre en UTC: `NOW()` pelado da cero filas | VIGENTE |
| F-184 | El indicativo se hornea en `users.cell_phone` al crear la persona, y la persona no es de un país | A MEDIAS · se sigue horneando al guardar; el envío del OTP ya resuelve el país del número |
| F-185 | Volver atrás reinyecta el monto viejo: el financiado vive sólo en la query | A MEDIAS · el atrás ya deja corregir el vehículo; el financiado sigue sólo en la query |
| F-186 | El gate de la entidad se vuelve a apretar con el atrás y niega una solicitud que ya siguió | A MEDIAS · la pantalla ya tiene guarda; la aprobación vive sólo en la cookie |
| F-187 | Un import estático deja `E2E_TARGET` en `dev`: el runner imprime «target local» y pega contra la BD compartida | cerrado |
| F-188 | El payload builder de los documentos se elegía por id de entidad QUEMADO: cualquier otra entidad reventaba al firmar | ARREGLADO en `main` (`32e22122b`, por `lenders.product`) |
| F-189 | La autogestión tiene flag y `legacy-application` lo ignora para rt=2: manda el WhatsApp igual, y el gemelo no | ABIERTO en `legacy-application` · `legacy-backend` ya lo decide por el origen |
| F-190 | El comercio se queda «pegado» al cambiarlo: su cookie de contexto viaja dentro del cache de sesión del harness | cerrado |
| F-191 | En autogestión el front manda al cliente a `/continue`, y esa ruta NO existe bajo `/self-service`: 404 | ARREGLADO en `main` |
| F-192 | El botón de la fecha de pago no hace NADA: el backend corta con 409 «requiere codeudor» y el front se traga el error | A MEDIAS · el front ya muestra el error; el backend sigue contestando distinto en sus dos puntas |
| F-193 | El caminado en verde no prueba la redirección: el harness NAVEGA al destino por su cuenta (y el `/confirmation` de escritorio muestra el QR por user-agent) | ABIERTO |
| F-194 | El despliegue del wizard se cae por un import sin usar de un módulo `.server`, y vitest/tsc/biome dicen que está bien | arreglado · proceso ABIERTO |
| F-195 | El arnés «se salta» personal-info: el scrub compara el teléfono por igualdad y el usuario está guardado con otro formato, así que sobrevive con su identidad | arreglado |
| F-197 | «La página expiró» al guardar en el admin local: `SESSION_DOMAIN=.localhost` + una migración del otro monolito + un file input vacío, apiladas | arreglado en local · el `.env.example` trae la clave comentada, sin el porqué |
| F-198 | Un `v-file-input` vacío manda `[]` y `nullable` no lo salva: la regla `image` falla sobre un campo que nadie tocó | arreglado |
| F-199 | Un id de entidad no significa lo mismo en cada base: el mismo spec clona otra familia de producto y agrega pantallas al flujo | arreglado en el sembrador, salvo los moldes: siguen por id, con un spec por base |
| F-200 | El backend local está en otra rama: la base tiene el dato y el código que lo lee no está, así que el síntoma parece del producto | disciplina, sin arreglo de código |
| F-196 | El canal QR cerraba en VERDE en local con el payload que el banco rechaza: tres huecos de fidelidad encadenados, los tres en el mismo campo | arreglado · en `legacy-backend`, BNPL manda `'CC'` fijo en todos los ambientes |
| F-201 | El motor HTTP del arnés dice «listó» donde el navegador se traba: postea la acción y se salta la validación del cliente (el selector de producto) | ABIERTO |
| F-202 | El front le pregunta al microservicio de pre-aprobados por entidades cuya clave NO existe: la arma con el `slug`, y en prod sólo 7 de 140 son válidas | ABIERTO: la clave sigue saliendo del `slug`; el «Reintentar» inútil ya no sale |
| F-203 | La tasa de la tarjeta es TEXTO LIBRE: el cliente ve «0» o «.» donde va un interés, y el mismo 1,88% está escrito de ocho formas | ABIERTO: el «0» se pinta; el «.» lo esconde la tarjeta |
| F-204 | El proceso viejo tiene el entorno de cuando arrancó: reiniciar el dev server «rompió» el OTP, y el mock que faltaba enchufar ya estaba corriendo | disciplina, sin arreglo de código |
| F-205 | Una constante de id en el front es de PRODUCCIÓN: en dev señala a otra entidad, así que la regla no aplica y nada falla | A MEDIAS: `show_available_credit` en `main`, la lista `[160]` sigue |
| F-206 | El dump local NO trae todos los índices de producción: medir rendimiento sobre él inventa cuellos de botella que allá no existen | disciplina, sin arreglo de código |
| F-207 | El listado tardaba 32 s y 30 eran el PERFILAMIENTO. Ya NO se reproduce (1,0-1,7 s el 2026-09-11) y el ×3 está arreglado; **por qué una llamada costaba ~10 s, sin respuesta** | no se reproduce |
| F-208 | `pdf_mapper` y `pdf_mapper_service` tienen de DEFAULT el host de PRODUCCIÓN: el ambiente que olvide la variable escribe allá, en silencio | ABIERTO |
| F-209 | Fuera de prod `legacy-backend` no tiene worker ni scheduler: con `QUEUE_CONNECTION=sync` lo encolado corre dentro del request, y lo agendado no corre | ABIERTO |
| F-210 | El registro general de MySQL cuenta las consultas de Laravel en `Execute`, no en `Query`: filtrar por `Query` da 16 donde hay 124. Sirve para CONTAR, no para cronometrar | receta |
| F-211 | Los backends de dev y qa tienen concurrencia efectiva UNO: el rendimiento es plano (~1,2 req/s) y la latencia crece lineal con los concurrentes. Todo tiempo medido ahí incluye la cola | ABIERTO |
| F-212 | El backend acepta `plans` o `terms` en el `calculator` y el front sólo lee `plans`: un RTO configurado como dice el docblock queda con la tarjeta muda, sin error | ABIERTO |
| F-213 | El `next_step` de la telemetría lo calcula un ESPEJO del árbol de decisión, no el árbol: ya divergieron y las 3 entidades de gestión manual se reportan mal | ARREGLADO en `main` |
| F-214 | Con `flow_id=2` (cupo ya confirmado) el listado se recorta a `rt=0`: en un comercio sin ninguna, la pantalla queda vacía y sin salida. El cableado está sano | ABIERTO · por diseño |
| F-215 | En un 404 el root emitía `window.ENV = undefined` y `entry.client` lo lee sin `?.`: la hidratación moría y la página quedaba muerta | ARREGLADO en `main` (`dc841834f`, el root emite `{}`) · sin comprobar corriendo |
| F-216 | `kyc_pipeline_allieds` ausente hace que `kyc-flow` dé 500, y el front cae al OTP v1 sin avisar: el ambiente parece sano y decide por otro camino | receta en local · fallback mudo ABIERTO |
| F-217 | El harness usa 21 `data-testid` y el wizard publica 6: los otros 15 vivían en stashes marcados «NO commitear». Tres helpers reescritos por rol | ARREGLADO |
| F-218 | Una rt=2 rechazada por reglas duras DESAPARECE del listado (y del conteo de rechazos); una rt=0 rechazada se muestra marcada. Parece filtro de canal y no lo es | CARACTERIZADO · herramienta arreglada |
| F-219 | Con una entidad en plataforma, el «link de autogestión» que se manda por WhatsApp es NUESTRA propia pantalla de continuación — y haberlo mandado es justo lo que impide continuar ahí mismo | ARREGLADO en `main` |
| F-220 | Falta una variable de entorno del proveedor de identidad y el resultado es una PANTALLA MUERTA: el backend devuelve una url a medias, el contrato la acepta y el front la reinterpreta como una ruta del flujo. Sólo local | CARACTERIZADO |
| F-221 | Una promesa RECHAZADA dentro del stream del loader no muestra el error de su tarjeta: rompe el listado entero. El `allSettled` que ya estaba cubre el `await`, no el valor que viaja | ARREGLADO en `main` |
| F-222 | Un `catch` cambió el error de la guarda de escrituras por un aviso fijo, y el síntoma reapareció dos pantallas después como falla del proveedor de OTP: 9 casos muertos y una hipótesis equivocada | ARREGLADO · permisos angostos (sentencia + ámbito por usuario) y el aviso nombra la causa |
| F-223 | El listado sale de la SUCURSAL y el orden del COMERCIO: una entidad habilitada abajo y sin fila arriba deja un null que tumba `/lenders-v2` con 500. En `main` y en `qa`, y sin rastro en Loki | código ARREGLADO en `main` · la guarda de configuración, ABIERTA |
| F-225 | Corregir el vehículo pasado el gate recotiza la pantalla pero NO reescribe `user_requests.amount`: el flujo sigue con 63.000 y la solicitud queda en 60.000. Y el marketplace cotiza sobre el valor del vehículo, no sobre el financiado | ABIERTO entre la corrección y la elección · a propósito: el monto se guarda al elegir la entidad |
| F-228 | Cinco `console.log` marcados «DEBUG-RF temporary» viven en `main` desde el 2026-07-15 en el flujo de crédito de Consumo. Corren **en el servidor** (dentro del `loader`) y escriben en los logs el `code` de autorización del banco y las respuestas enteras con `JSON.stringify`. El linter estaba silenciado a mano con `biome-ignore` en cada uno | ABIERTO: siguen en `main` al 2026-12-21 |
| F-237 | El valor `qa` que `.env.staging` y `.env.qa` usan para filtrar por ambiente **no existe** entre los valores de la etiqueta `environment` del stack de logs de dev, así que esos targets leían CERO y las herramientas lo atribuían a que la solicitud «la atendió otra rama de código». Medido con su control: `{environment="qa"}` sobre 30 días no devuelve nada y `{environment="development"}` sobre 24 h da 33.599 líneas | ARREGLADO: el aviso, y el filtro de qa y staging es `development\|develop` |
| F-238 | El panel cachea en memoria «ya asigné el asesor a este hash» y el cache ACUMULA: un asesor está en UNA sola sucursal, así que al volver a una ya visitada contesta «permiso ya confirmado» **sin escribir** y el asesor se queda en la anterior. El panel muestra A, habilita Lanzar y la corrida pega contra B — con la evidencia saliendo con el nombre equivocado | ARREGLADO |
| F-239 | Cinco peticiones en 6 h hacen entre 20.507 y 35.455 consultas **repetidas** de sólo 15-18 distintas —66 a 187 s de base— dominadas por un `find` por id sobre `lender_transactions`, hasta 4.241 veces en UNA petición. Sin error ni alerta: sólo se ve en el resumen por petición que entró el 2026-09-11. El resumen sale sin `trace_id`, así que no dice de qué endpoint salió | ⏳ ABIERTO · causa raíz hipótesis |
| F-236 | El documento sintético del harness tenía el LARGO del país pero no su RANGO: `syntheticDocument` toma la COLA de la base y tira el prefijo `10…` que la hacía válida, así que un `CC` colombiano salía de diez dígitos empezando en 9 — sobre el techo de **3.000.000.000** que exige TusDatos y que valida `legacy-backend` (`legacy-application`, no). `personal-info` contestaba **200** (no el 202 de redirección) con `errors.document_number`, y el caminador informaba «5 intentos sin que la pantalla avance» citando la casilla de identidad. **Ningún recorrido colombiano podía pasar esa pantalla** | ARREGLADO |
| F-235 | La clave que el front manda al microservicio de preaprobaciones **ES el slug del lender**, y en el dump local los slugs de Bancolombia 68/100 son los ESPAÑOLES con guion (`bancolombia-compra-y-paga-despues`) mientras prod tiene `bancolombia_bnpl`/`bancolombia_consumer_loan`. El microservicio no reconoce la clave, contesta 400, y el loader del marketplace lo TRAGA: la entidad no preaprueba y nada se pone rojo. 942 y 435 sucursales locales | ABIERTO el mecanismo · los dos slugs locales, corregidos el 2026-09-18 |
| F-234 | `make harness-loki` no fijaba `E2E_TARGET`, así que caía al default **dev** y consultaba el Loki COMPARTIDO buscando un uReq **local**: contestaba «cero anclas» con los logs ahí mismo. Y el modo de falla peor es el otro — un uReq local puede EXISTIR en dev y devolverte la corrida de otra persona | ARREGLADO · hoy `TARGET` es obligatorio |
| F-233 | El overlay de `react-scan` —que el wizard inyecta sólo en dev— cubre el viewport e INTERCEPTA LOS CLICKS con viewport angosto. Parecía un defecto de móvil del producto y no lo era. Lo tapaba además un `.catch` vacío en `clickAdvance`, que devolvía `ok: true` aunque el click fallara: el log decía «click «X»» sin haber clickeado | ARREGLADO |
| F-232 | El código del front dice que el simulador de Cuotéalo no se puede embeber porque BCP manda `X-Frame-Options: SAMEORIGIN`. **Ya no es cierto**: ese host no manda XFO y su `frame-ancestors` habilita los tres dominios de Creditop. El paso debería verse en qa, staging y producción; sólo `localhost` queda afuera, y para eso está `bin/mock-cuotealo` | ABIERTO · el comentario del front sigue; la URL ahora la arma el backend y su host por defecto es otro, sin medir |
| F-231 | El generador de móviles del harness fijaba sólo el PRIMER dígito (`3`), pero el front valida `^3[0-5][0-9]{8}$`: el segundo salía de la base de la corrida y podía caer 6-9. El canal de asesor moría en la primera pantalla con «Ingresa un número de teléfono colombiano válido», unas corridas sí y otras no | ARREGLADO |
| F-230 | Sin `ADO_HOST` en el `.env`, `config('services.ado.host')` es null y la URL del proveedor de identidad queda **RELATIVA**: el navegador la resuelve contra el wizard, cae en una ruta que no existe y el recorrido muere sin botón. Un host nulo no falla — produce una URL con pinta de válida | ABIERTO · config de local |
| F-229 | `walk-qr.ts` restauraba el escenario del mock con una lista A MANO que se quedó vieja: no incluía `hasQuota`, así que una corrida con esa perilla dejaba al mock sin cupo y **la siguiente moría en `no-preapproved` a los 3 pasos**. Se lee como «BNPL perdió el cupo» | ARREGLADO |
| F-227 | La pantalla del código de compra dice «(Vence hoy a las 8:30 p.m.)» **siempre**: es un default quemado que `SuccessView` nunca pasa. El contador está bien; el texto miente en toda compra cerrada después de las 20:30, que es cuando el plazo se corre al día siguiente. Medido en prod: **14 de 507** (2,8 %) en 180 días, y está en `main` | ABIERTO |
| F-226 | `make harness-sandbox` da «20 casos se apartaron de lo medido» y NINGUNO es del contrato: el WAF (Imperva) delante del gateway de Bancolombia devuelve **503 a todo** desde esta red, incluido `HEAD /health` pelado. El único oráculo capaz de contradecir nuestros mocks quedó fuera de alcance | ABIERTO · mitigado con `channel/qr-bancolombia-gateway.spec.ts` |
| F-224 | El panel admin exige el permiso en el MENÚ y no en la ruta: 114 de 130 rutas de `admin.php` sin `can:`. Al perfil de riesgo del cliente —score de Datacrédito incluido— se llegaba por el ojo del listado, que miraba el dominio y no el permiso; el único filtro era un `v-if` de Vue y el payload viajaba igual. Y `ExperianRequest` devolvía `true`, dejando consultar el buró (facturable) a cualquiera. ⚠ Al desplegarlo en dev dejó al Administrador con 403: el pipeline NO corre migraciones, así que el `can:` llegó sin la fila que reparte el permiso | ARREGLADO en `main` (`81e462b2`, 2026-09-24) · sin comprobar que la migración del permiso corrió en prod |

---

### F-01 · El loader SSR esconde los 5xx del backend

**Síntoma:** `/lenders` muestra "Error al obtener las opciones de financiamiento" y el log del harness no reporta nada; parece que el salto a lenders "no funcionó".
**Causa raíz:** el loader de `/lenders` corre en el **servidor** (SSR de react-router). Un 500 del backend nunca llega al browser como status 5xx — llega como HTML del error boundary. Los listeners de `page.on('response')` no lo ven.
**Evidencia:** el 500 solo aparece pegándole directo al endpoint: `curl .../api/onboarding/loan-application/lenders-v2/<ur>`.
**Arreglo:** `preflightLenders()` en `guided.spec.ts` consulta el endpoint **antes** de navegar e imprime el `message` del backend.
**Estado:** resuelto.

### F-02 · "Firmar" rebota a los documentos sin ningún mensaje

**Síntoma:** en `sign-documents` apretás Firmar y volvés a la misma pantalla, sin error. Repetible infinitas veces.
**Causa raíz:** el action de `sign-documents.tsx` envía el OTP del pagaré y, si fallaba, caía en un `catch` que solo reportaba la excepción y **devolvía `undefined`** → sin `redirectTo` → el componente no navegaba. El error era invisible por diseño.
**Evidencia:** `laravel.ERROR: Failed to send OTP {"error":"[HTTP 401] Unable to create record: Authenticate"}` (Twilio).
**Arreglo:** ver F-12 (el bypass de OTP).
**Estado:** ARREGLADO en `main` (`b8466f5f`, 2026-09-10), comprobado leyendo el código el 2026-12-21: el `catch` de ese action devuelve un error y la pantalla lo muestra con `ActionErrorBanner` ("No pudimos continuar con la firma…"). El mismo patrón en otra pantalla: F-192.

### F-03 · Un `.catch(() => {})` convirtió una corrida rota en "1 passed"
> **Incidente cerrado** (resuelto en el spec). Crónica completa: `closed.md`.

### F-04 · `/lenders` da 500 en todo local (H2O sin host)

**Síntoma:** ninguna solicitud puede listar entidades.
**Causa raíz:** el listado le pregunta primero al perfilador nuevo (`NEW_PROFILER_ML_HOST`) y, si no contesta bien o no tiene host, cae a H2O. Ahí, si falta `H2O_API_HOST` → `config()` da `null` → `->baseUrl(null)` → **TypeError**. No lo atrapa ningún `catch (Exception)` del profiler (`TypeError` extiende `Error`, no `Exception`) ni `profileWithFallback`, que **no tiene try/catch**. El fallback a matrices internas, que existe justamente para esto, nunca corre.
**Evidencia:** `PendingRequest::baseUrl(): Argument #1 ($url) must be of type string, null given` en `ProfilerMLController:96`.
**Arreglo:** `H2O_API_HOST=http://127.0.0.1:9` → falla rápido con `ConnectionException` (que **sí** extiende `Exception`) → cae al fallback. Restaura el comportamiento que antes daba el corto-circuito `return 404`, hoy ausente en `main`.
**Estado:** resuelto en local + `preflightLenders()` sugiere el fix si detecta la firma del error.

### F-05 · Elegir Bancolombia falla — y no era Bancolombia

**Síntoma:** "No pudimos procesar tu solicitud · código `<uReq>-63`".
**Causa raíz:** el lender #8 tiene en BD `action = App\Actions\Lenders\Payvalida` (el proveedor de **recaudo**). Sin `PAYVALIDA_HOST`, el template `{+host}/api/v3/porders` se resuelve **sin host**. La solicitud nunca salía hacia el banco.
**Evidencia:** `cURL error 3: URL rejected: No host part in the URL for /api/v3/porders`.
**Arreglo:** `mock-payvalida` (:8097) + `PAYVALIDA_HOST=http://host.docker.internal:8097`.
**Estado:** resuelto.

### F-06 · `localhost` desde el backend NO es tu máquina

**Síntoma:** el mock está arriba y responde por curl, pero el backend no lo alcanza.
**Causa raíz:** legacy-backend corre en Docker: `localhost` es el contenedor.
**Evidencia:** `docker compose exec laravel.test curl localhost:8097` → **HTTP 000**; `host.docker.internal:8097` → **HTTP 200**.
**Arreglo:** usar `host.docker.internal` en las env que apuntan a mocks del harness.
**Estado:** resuelto. **Ojo:** el truco inverso también aplica — para que algo falle *rápido* a propósito (F-04), `127.0.0.1:<puerto cerrado>` es ideal.

---

### F-73 · El backend de `qa` es OTRO servicio del mismo cluster — probar contra `dev` mide la rama equivocada

**Síntoma:** Ábaco responde `MOTV1000` ("no requiere") contra el ambiente remoto para Motai Renting #158, con la tabla `lender_requirements` correctamente sembrada (`abaco_is_enabled=1`) y el código mergeado en `qa`. Se lee como "el feature está roto" o "falta el deploy".
**Causa raíz verificada — dos servicios distintos, nombre del cluster engañoso.** En el cluster `inertia-develop` conviven **`legacy-backend`** (sirve la rama **`develop`**, workflow `main-dev.yaml`) y **`legacy-backend-qa`** (sirve **`qa`**, `main-qa.yaml` con `on: push: branches: [qa]`). El `.env.staging` del harness apuntaba su API a `legacy-backend.inertia-develop`, o sea **front desplegado de qa + backend de develop**. Y como la **BD sí es compartida** entre ambos, los datos se ven desde los dos y todo *parece* consistente: lo único que cambia es **qué código responde**. `develop` todavía decide Ábaco por los modos deprecados (`$isAbacoRequired = $this->isAbacoRequired($alliedMode->config)`) → sin modo activo (nadie los escribe desde junio) → `false` → `MOTV1000`.
**Evidencia:** mismo request a los dos hosts → `legacy-backend.inertia-develop` sin `allowed_document_types` (no tiene motai-v2), `legacy-backend-qa.inertia-develop` **con** el campo; las rutas del merge de Ábaco dan **404** en el primero y **405** (existe) en el segundo; ningún commit de `qa` es ancestro de `origin/develop` (14 vs 12 commits divergidos). Con el host de qa: `MOTV1001` + cadena completa.
**Arreglo:** `.env.staging` → `E2E_API_BASE_URL=http://legacy-backend-qa.inertia-develop/api` (hoy eso vive en `.env.qa`; `.env.staging` apunta a `legacy-backend-stg`) (la BD queda igual: es compartida a propósito). Documentado en `.env.staging.example`, en el `CLAUDE.md` de my-tools (decía "staging comparte BD/API con dev" — comparte BD, **no** API) y en la tabla de targets del `CLAUDE.md` de `harness`.
**Estado: resuelto y verificado.** Truco para saber qué rama tenés enfrente sin adivinar: pedir algo que exista sólo en esa rama. Entonces servía `allowed_document_types` en `GET /api/loans/allied/{hash}`, que sólo estaba en `qa`; ⚠ ya no: hoy está en `main`, en `qa` y en `develop` (2026-12-21), así que hay que elegir otro campo o ruta. **Lección:** cuando un feature "no funciona" en un ambiente remoto, lo primero es probar que ese host sirve la rama que creés — un dato en la BD compartida no dice nada del código desplegado.

---

### F-76 · El backfill de una migración NO cubre las filas futuras: Motai perdió el PEP en dev/qa sin que nadie tocara nada
> **Incidente cerrado** (la causa de fondo también está ARREGLADA en `main` (`9db4dbc3a`, 2026-08-26), comprobado leyendo el código el 2026-12-21: los tipos se leen de `lenders.document_types` y las filas nuevas del backoffice los copian). Crónica completa: `closed.md`.

### F-77 · Mergear a `qa` NO aplica migraciones: el deploy solo actualiza el servicio ECS

**Síntoma:** el PR está mergeado en `qa`, el deploy salió verde, el código nuevo responde… y el comportamiento que **depende de una migración** sigue como antes. Se lee como "la migración falló" o "el backfill no hizo nada".

**Causa raíz verificada — el workflow de deploy no corre `artisan migrate`.** `.github/workflows/main-qa.yaml` (y su gemelo de dev) solo delega en `Creditop-SAS/config-ci/.github/workflows/deploy-ecs-service.yaml`: construye la imagen y actualiza el servicio. Las migraciones viven en un workflow **aparte y manual**, `.github/workflows/run-migrations.yml`, que es `workflow_dispatch` y **pide a mano** imagen + host + usuario + base + password. Nadie lo dispara solo.

**Evidencia:** en la BD compartida dev/qa, la tabla `migrations` tiene las tres de `lender_requirements` (batches 188, 190, 191) pero **ninguna** de las dos que mergeé en el PR #1028 (`2026_07_28_100000_backfill_abaco_is_enabled_from_lender_product`, `2026_07_28_110000_drop_allied_modes_and_user_request_modes_tables`). Consecuencia concreta: `allied_modes` y `user_request_modes` **siguen existiendo** en dev/qa, y el backfill nunca corrió — que Ábaco siguiera pidiéndose fue **suerte**: la fila de `lender_requirements` del 158 ya existía desde el 2026-07-14 (la puso el trabajo de Fercho), no el backfill.

**Ojo con el workflow manual.** Leyendo `run-migrations.yml` tiene dos problemas de forma (no lo ejecuté, es lectura): usa `inputs.aws_key_id`, `inputs.aws_secret_access_key`, `inputs.aws_region` y `inputs.aws_bucket`, que **no están declarados** en `on.workflow_dispatch.inputs`; y al `docker run` le faltan las barras de continuación después de `--env AWS_ACCESS_KEY_ID=…`, así que el comando se corta antes de `php artisan migrate`. Tal como está, es probable que ni corra.

**Arreglo / procedimiento:** después de mergear algo con migraciones a `dev`/`qa`, **disparar `run-migrations` a mano** (o pedirlo a quien tenga los secretos) y **verificar en la tabla `migrations`** que la fila apareció. No dar por aplicada una migración porque el deploy salió verde. Emparejar con [F-73] (el backend de `qa` es otro servicio) y [F-76] (un backfill no cubre filas futuras): las tres son formas distintas de creer que un cambio está en un ambiente cuando no está.

---

### F-07 · La pre-aprobación y el cupo de las tarjetas son inventados

**Síntoma:** una tarjeta dice "Pre aprobado · Cupo disponible $25.000.000 · 1,88% M.V".
**Causa raíz:** salía de `mock-preapprovals` (`MOCK_PA_CUPO=25000000`, `MOCK_PA_RATE=0.0188`), no de la lógica real.
**Evidencia:** el crédito quedó con **tasa 1,82**, no 1,88 → los términos finales sí los calcula el backend; la *decisión* de mostrarlo pre-aprobado, no.
**Arreglo:** el mock se borró; en local contesta el pre-approvals-service de verdad (`:8086`, perfil `lenders-mimic`). Antes se elegía con `E2E_REAL_PREAPPROVALS=1`.
**Estado:** ARREGLADO en my-tools (`b7a7c7ef8`, 2026-12-17), comprobado leyendo el código el 2026-12-21. **Implicancia que queda:** lo que contesta una entidad externa en local es lo que se le dictó a Mimic, no una decisión de esa entidad.

### F-08 · Qué es REAL en un cierre CreditopX local

Auditado contra la BD tras cerrar un crédito completo. ⚠ Es la foto de esa corrida: desde el 2026-12-17 la preaprobación la contesta el pre-approvals-service de verdad y TusDatos, Mimic, así que esas dos filas de la derecha ya no valen:

| Real | Simulado / ausente |
|---|---|
| Máquina de estados (llega a **Estado 11 "Autorizada"** con `request_number`) | Pre-aprobación y cupo de las tarjetas (F-07) |
| Términos calculados por el backend (tasa 1,82 · 12 cuotas · final 1,6M · inicial 800k) | Siembra del `user_request` (INSERT directo: saltea monto/teléfono/OTP/datos) |
| Registro `creditop_x_user_requests_records` | Link por WhatsApp (messaging service :8082 caído) |
| Filas de `otps` (el bypass persiste el registro igual que uno real) | AML TusDatos (driver fake, `job-fake-12345`) |
| Generación de documentos en el backend (14KB/10KB/435KB) | `user_request_documentations` y `netco_signing_documents` quedan **vacías** (sin S3) |

**Además:** el **voucher de desembolso falla** post-Estado-11 (`Voucher generation failed: Trying to access array offset on null`) — sin diagnosticar.

### F-09 · Con `standBy` NO hay pago por pasarela, y está bien

**Síntoma:** el crédito llega a Estado 11 sin ninguna fila en `payment_gateway_transactions`, pese a tener `initial_fee = 800.000`.
**Causa raíz:** es correcto. Con `standBy` el flujo NO pasa por `initial-fee-payment` (el guard `&& !response.data.standBy`); fuera de ecommerce, en la rama in-platform la cobra el comercio y no pasa por la pasarela. ⚠ En **ecommerce** sí se cobra, desde septiembre de 2026: por la pantalla `down-payment` (Wompi), y el pagaré queda frenado hasta que haya un pago aprobado (`ValidateInitialFeePaid`).
**Estado:** no es un bug fuera de ecommerce; en un pedido de ecommerce, la falta de esa fila sí es una señal. Anotado porque **parece uno**.

---

### F-10 · Captura de identidad (ADO)

Foto del documento contra un proveedor externo: imposible con usuario sintético. Es **client-side**, así que no deja rastro en el backend — una corrida se trabó 20 minutos en silencio absoluto. Se saltea navegando directo a `first-payment-date`.

### F-11 · Los PDFs del cierre no cargan

`sign-documents` previsualiza consentimiento/pagaré/garantía desde `local-mock.s3.amazonaws.com`, host que **no existe** en local → "Error al cargar el documento" ×3 → no se puede firmar. Resuelto con `pkg/pdf-mock.ts` (PDF mínimo válido + CORS; solo intercepta buckets falsos, así que contra dev no toca nada).

### F-12 · El OTP de la firma sale por Twilio

401 en local. El backend **ya tiene** bypass de QA: si el teléfono está en el setting `qa_otp_bypass_phones` y el modo QA está prendido (`QA_MODE_ENABLED=true`, o el nombre viejo `OTP_QA_BYPASS_ENABLED`; desde `95ea48a4`, 2026-09-22, ya no depende de `APP_ENV`, salvo que en producción está siempre apagado), no manda SMS y el código son los **últimos 6 dígitos del celular**. El teléfono del harness (`3131010101`) no estaba en la lista. Agregado.

> **Ojo con la pista falsa:** buscar una *tabla* `qa_otp_bypass_phones` da "no existe" y lleva a concluir que el bypass no está implementado. Es una **fila de `settings`** (migración `add_qa_otp_bypass_phones_to_settings_table`).

### F-13 · Wompi (cuota inicial)
> **Incidente cerrado** (aplicado). Crónica completa: `closed.md`.

### F-14 · El harness arrastraba al usuario de vuelta al listado
> **Incidente cerrado** (resuelto). Crónica completa: `closed.md`.

### F-15 · La ventana B era una caja negra
> **Incidente cerrado** (resuelto). Crónica completa: `closed.md`.

### F-16 · Un selector CSS pisaba el handler de otro botón
> **Incidente cerrado** (resuelto). Crónica completa: `closed.md`.

### F-74 · El sweep resolvía el backend por su cuenta: contra `dev` registraba en LOCAL y dejaba la solicitud huérfana
> **Incidente cerrado** (resuelto). Crónica completa: `closed.md`.

### F-17 · La CSP de la página de login rompe tus pruebas de fetch

Un `fetch` cross-origin de prueba fallaba con "Failed to fetch" y parecía que el mock no servía. Era que el wizard había redirigido a `login.creditop.com`, cuya CSP bloquea fetches externos. **Verificá desde un origin sin CSP.**

### F-18 · `E2E_TARGET` default es `dev`, no `local`

Un script de diagnóstico consultaba **dev** sin avisar, y los datos no cuadraban (fechas de otro día, filas inexistentes). **Estado:** ARREGLADO en my-tools (`ec5d1e901`, 2026-12-12), comprobado leyendo el código el 2026-12-21: sin `E2E_TARGET`, el harness va a `local`. Otro ambiente se pide con `E2E_TARGET=` o `TARGET=`; ante datos que no cuadran, mirá primero a cuál le estás preguntando.

### F-19 · La tabla de credenciales es POLIMÓRFICA

`lender_allied_credentials` no tiene `allied_branch_id`: usa `allied_type` + `allied_id`, y la credencial puede colgar del **comercio** o de la **sucursal**. Buscar solo por sucursal da un falso "no tiene" (Motai la tiene a nivel comercio, id 554).

### F-20 · El `laravel.log` local está tapado de ruido

Llegó a **1,2 GB** de `Driver [loki] is not supported`: `GRAFANA_LOKI_ENABLED=false` no registra el driver, pero el canal `stack` de `config/logging.php` lo sigue listando. Los errores reales **sí** llegan, pero enterrados: buscar en una ventana chica del final da "no hay nada". Truncar con `: > laravel.log` (no `rm`: php-fpm lo tiene abierto y no liberarías el espacio). `LOG_CHANNEL=daily` acotaría el crecimiento.

---

### F-21 · La originación distintiva de SmartPay NO puede dispararse fuera de producción

> ⚠ **SUPERADO POR [F-155] — este cuerpo describe el estado ANTERIOR al 2026-08-19.** El hardcode se
> corrigió (hoy es `production ? 160 : 152`), así que **fuera de producción `isSmartPay()` ya NO es
> siempre falso**. Pero el arreglo replicó el condicional con un número distinto al de la config, y la
> inconsistencia cambió de forma en vez de desaparecer. Lo que corre hoy está en **F-155**; lo de abajo
> se conserva porque explica de dónde viene.

**Síntoma:** se prueba el canal SmartPay en local (o dev) y el flujo se comporta como un CreditopX rt=2 común: no salta el AML, no aparece el "Acuerdo de bloqueo de dispositivo", no hay desembolso diferido.

**Causa raíz — una inconsistencia dentro del propio código:**

```php
// legacy-backend/app/Models/UserRequest.php:248-259 (releída en main el 2026-09-29)
public function isSmartPay(): bool
{
    // desde el 2026-08-19 el id quemado depende del ambiente, y el propio comentario
    // del código dice que «la solución real es sacar este id a configuración».
    $smartpayLenderId = app()->environment('production') ? 160 : 152;

    return $this->isImeiPath() && (int) $this->lender?->id === $smartpayLenderId;
}
```

```php
// config/lenders.php:24  — el MISMO canal, resuelto por entorno
'smartpay_lender_id' => env('APP_ENV') === 'production' ? 160 : 153,
```

El branding del mailer (`Lender::isSmartpayChannel()`) usa el **config consciente del entorno**; la originación usa un **160 hardcodeado**. Como fuera de producción el lender de SmartPay es el 153, `isSmartPay()` es **siempre false** en local y en dev.

**Qué queda gateado detrás de ese hardcode** (o sea: NO testeable fuera de prod):
- `TusDatosService:442` → el **skip del AML** de fondo
- `DeviceLockAgreementService:51` → el **acuerdo de bloqueo de dispositivo** (el contrato distintivo, en vez de pagaré + garantía + Netco)
- `ContinueUserFlowController:91` → su rama del flujo de continuación

**Qué SÍ funciona igual** (porque cuelga de `isImeiPath()` o del path del lender, no del id):
- `AddOriginationFlowType:54` emite `metadata.lender_path = lender->path->name` → **el wizard corre la rama IMEI** (selección de equipo y escaneo de IMEI)
- `AdoController:256` → credenciales de ADO por-lender
- Los crons de servicing device-lock (leen lenders con path IMEI)

**Evidencia:** en el dump local existen el **152** (`smartpay`, rt=2, path IMEI) y el **153** (`SmartPay`, rt=1, path IMEI); **no existe el 160**. Con el 152 el listado y la rama IMEI del front funcionan, pero los tres puntos de arriba no.

**Arreglo:** ninguno aplicado — es una decisión de producto, no del harness. Dos caminos: (a) clonar un lender con `id=160` en la BD local (patrón de `close-lender.ts`) para destrabar el flujo completo sin tocar código; (b) que `isSmartPay()` consuma `config('lenders.smartpay_lender_id')` como su hermano `isSmartpayChannel()` — **probablemente el bug real**, porque hoy la feature no es ejercitable en ningún entorno de prueba.

**Estado:** abierto · **vale reportarlo al equipo.**

### F-22 · CeluRD es el comercio del canal, y es RD (no Colombia)

**Síntoma:** al probar SmartPay los montos salen en `RD$` y el formato cambia.
**Causa raíz:** no es un bug: el canal es dominicano. `CeluRD Test` (allied **270**, sucursal `1bfb8cd0`) tiene `country_id = 60` (RD), y el seeder y el contrato por defecto del canal también son RD (locale `es_DO`, moneda `DOP`).
**Evidencia:** el listado renderiza `RD$ 2,000,000` y la sucursal aparece como "Celu Rd Santo Domingo".
**Estado:** informativo. Ojo al comparar cifras con los comercios colombianos — **no son la misma moneda**.

### F-23 · El escaneo de IMEI no funciona en local (MDM con host falso)

**Síntoma:** el flujo SmartPay llega hasta el handoff del asesor y el escaneo del IMEI no completa.
**Causa raíz:** `AlliedProductService::enroll` hace **dos** llamadas al merchant-gateway (Trustonic), ambas con header `X-Lb-Tenant-Id` = `allieds.trustonic_tenant_key`:
1. `POST /device-locking/devices/enroll` `{ imei }`
2. `GET /device-locking/devices/status?deviceIds=<imei>` → `{ devices: [ { marketName, model, manufacturer } ] }`

Con la respuesta de (2) **crea el Product y asocia el IMEI** al `user_request`. Si `devices` viene vacío, corta con "No se encontró el IMEI". En local `MERCHANT_GATEWAYS_HOST=https://merchant-gateways.fake` → no resuelve. Además `CeluRD.trustonic_tenant_key` estaba en **null**.
**Arreglo:** hoy, Candado: `bin/candado backend on` pone `MERCHANT_GATEWAYS_HOST=http://host.docker.internal:5274/api/v1` (el merchant-gateways real en local, que exige la tenant) + tenant key sembrada. Hasta el 2026-12-17 era `mock-mdm` (:8098), que se borró. Si el equipo vuelve sin `marketName` ni `model`, el backend lo rechaza («El dispositivo no reporta modelo»).
**Evidencia:** `POST device/register {imei:'356938035643809', user_request_id}` → `"Dispositivo registrado correctamente"`, con fila en `user_request_products` (imei asociado) y el producto creado desde la respuesta del MDM.
**Estado:** resuelto.

> **Dato práctico:** el IMEI se valida con `size:15` (exactamente 15 caracteres) en `AssociateImeiRequest`. El equipo NO se elige de un catálogo previo: **lo determina el MDM** a partir del IMEI escaneado.

### F-24 · `requires_imei` nunca se guarda (mass assignment silencioso)

**Síntoma:** ningún producto de la base tiene `requires_imei = 1`, ni siquiera los que crea el enrolamiento de IMEI.
**Causa raíz:** `AlliedProductService::enroll` hacía `Product::firstOrCreate([...], ['requires_imei' => 1, ...])`, pero **`requires_imei` no está en `Product::$fillable`** → Eloquent lo descartaba sin avisar. El producto se crea con el default de la columna (0).
**Evidencia:** producto #194 creado por un enrolamiento real quedó con `requires_imei = 0`; `SELECT COUNT(*) FROM products WHERE requires_imei = 1` → **0** en toda la base.
**Impacto:** ya no es sólo latente. Desde el 2026-11-10 (`40926cc6`) el catálogo del comercio en el backoffice lee la columna (`MerchantSectionsService`, `requiresImei`), y nadie la escribe: un equipo enrolado sale como que no pide IMEI.
**Arreglo:** la escritura que se descartaba se quitó (`3961ac30`, 2026-09-04). Falta decidir quién llena la columna, o dejar de mostrarla: si se necesita la ruta IMEI, la dice el `path` de la entidad.
**Estado:** A MEDIAS, comprobado leyendo el código el 2026-12-21: ya no hay una escritura que se pierda, pero el dato sigue siempre en 0 y ahora alguien lo lee.

---

### F-25 · La mayoría de las entidades NO llama a nadie — no necesitan mock

**Síntoma:** se asume que ninguna entidad se puede probar en local porque los hosts del `.env` son `*.fake`.
**Causa raíz:** falso. Probando entidad por entidad contra el backend real, la mayoría **no hace ninguna llamada saliente** al seleccionarla: devuelve un modal con la URL del portal del proveedor, que sale de config, no de una API.

| Entidad | Al seleccionar | ¿Mock? |
|---|---|---|
| Sufi #7 (rt0) | modal "Continua el proceso con el asesor comercial" | **no** |
| Su+pay #11 (rt1) | modal | **no** |
| Meddipay #39 (rt1) | modal | **no** |
| Addi #6 (rt0) | modal "Se ha enviado un mensaje de WhatsApp con un link" | **no** |
| Sistecrédito #9 (rt1) | `GET /getCreditToken` | **sí** |
| Bancolombia #8 (rt1) | Payvalida `POST /api/v3/porders` | **sí** (F-05) |

**Implicancia:** toda la rama **agregador / self-management** —la del modal "seguí en tu celular"— ya era testeable en local sin construir nada. La `action` del lender en BD dice quién integra: `(sin action)` = no llama.

**Estado:** relevado. A los que sí integran los contesta Mimic desde el 2026-12-17 (antes `mock-lenders`, :8099, borrado); Payvalida sigue con su mock (F-05).

### F-26 · Dos fallos que NO se arreglan mockeando

Aparecieron en el mismo relevamiento y conviene reconocerlos para no perder tiempo:

- **Banco de Bogotá #5** → `Undefined variable $certPath` en `BancoDeBogota.php:138`. Es un **bug de PHP que tapa el error verdadero**: `register()` primero pide la autorización al banco (`authorize()`) y recién después asigna `$certPath`; si la autorización falla (host que no resuelve, certificado o credencial mal), el `finally` usa una variable que no existe y ese es el error que se ve. El que hay que buscar es el de la autorización. Sigue en `legacy-backend` (2026-12-21); en `legacy-application` ya no pasa, porque arranca las variables en `null`.
- **Welli #23 / Approbe #41 / BancolombiaBnpl #68** → `Attempt to read property "url_utm" on null`. No es el proveedor: la entidad **no está configurada para esa sucursal** (falta la fila en `lenders_by_allied_branches`). Error de método al probar — hay que usar un comercio que sí la tenga.

**Lección:** antes de culpar a un servicio externo, mirar si el error es un `Undefined variable` o un `on null` — eso es código o config, no red.

### F-27 · `new URL('//ruta', base)` no es la ruta que creés

**Síntoma:** un mock propio respondía siempre desde su handler raíz y su log quedaba vacío, pese a que el backend claramente lo llamaba.
**Causa raíz:** el backend arma la URL con **doble barra** (`baseUrl` + `/{pos}/getCreditToken` con `{pos}` vacío → `//getCreditToken`). En JS, `new URL('//x', base)` se interpreta como URL **protocolo-relativa**: `host='x'`, `pathname='/'`.
**Evidencia:** `new URL('//getCreditToken?a=1','http://localhost:8099').pathname` → `'/'`.
**Arreglo:** colapsar las barras iniciales antes de parsear: `String(req.url).replace(/^\/{2,}/, '/')`.
**Estado:** resuelto. **La pista fue el log VACÍO** — si el mock responde pero no registra nada, no está viendo lo que creés.

---

### F-28 · Matriz de conductas por comercio × entidad (relevada, no supuesta)

Al seleccionar una entidad, el backend responde una COMBINACIÓN de rasgos (no uno solo): `standBy` · `showModal` · `openProcessModal` (2ª variante de modal: "seguí en el punto de venta / en la app del lender", con `showModal=false`) · `validateLenderOtp` · `url` (a veces junto con modal). Resumen de lo relevado (7 comercios, ~35 selecciones):

| Conducta | Entidades (ejemplos) |
|---|---|
| standBy (in-platform) | TODOS los rt=2 · **Credifamilia rt=4 #24** (¡sin llamar al WSDL!) |
| modal + url del portal | Addi #6, Sufi #7, Su+pay #11, Abanta #50, Global Care #14, Brilla #19 |
| processModal (sin url) | Lagobo #35, Davivienda #36, Meddipay #39 (en sonria) |
| otp-lender (`validateLenderOtp`) | Sistecrédito #9 — origination in-house con OTP del lender |
| ERROR | BdB #5 (solo en algunos comercios, F-26) · Prami #12 (`array offset on null`) |

Hallazgos puntuales:
- **Credifamilia rt=4 selecciona con `standBy` y CERO llamadas externas** → la parte in-platform del flujo rt=4 (confirmation → fechas → firma) se puede recorrer en local sin VPN; el SOAP de radicación es de la formalización, no de la selección.
- **`Brilla Guajira #123` NO lista en el marketplace pero SÍ se deja seleccionar por API** → listado y seleccionabilidad son decisiones independientes.
- **La conducta depende del COMERCIO, no solo de la entidad**: BdB #5 funciona en celucambio (url→slm.bancodebogota.com) y en sonria (url→**bit.ly**) pero revienta con `$certPath` en godentist; Bancolombia #68/#100 en pullman devuelven url→**originaciones-stg.dev.creditop.com** (la URL sale de config por comercio — `url_utm` —, no de una API); Meddipay #39 da processModal en sonria y modal en godentist.

### F-29 · Receta del cierre rt=2 100% por API (sin navegador)

Secuencia verificada que lleva una solicitud de cero a **Estado 11 "Autorizada" con `request_number`** (Celupresto #96 y Mediarte 0% #94):

```
POST /api/onboarding/loan-application/update-user-request/{ur}   (select → standBy)
GET  /api/loans/requests/{ur}                                    (continue index)
POST /api/loans/requests/confirm {user_request_id}               → next_step: identity_validation
                                                                   (aws_validation · document_and_facial_recognition = el ADO;
                                                                    headless NO bloquea los pasos siguientes)
GET  /api/loans/requests/promissory-note/{ur}/select-payment-date  → { nextPaymentDates:[{date,day}], selectedCycle }
POST /api/loans/requests/promissory-note/{ur}/confirm-payment-date { payment_date }
GET  /api/loans/requests/promissory-note/{ur}/simulate-payment-schedule
POST /api/loans/requests/promissory-note/{ur}/confirm-payment-schedule { fee_number, selected_cycle, … }
GET  /api/loans/requests/promissory-note/{ur}          ← GENERA los documentos (es lo que hace el loader
                                                          de sign-documents); SIN esto, authorize muere con
                                                          "PromissoryNote no encontrado"
POST …/promissory-note/validate/send-otp                (bypass QA → sin SMS)
POST …/promissory-note/validate/verify-otp {otp: últimos 6 del celular}  → estado 28
POST …/promissory-note/validate/authorize               → estado 11 + request_number
```

Gotchas: las rutas de fechas/cronograma viven bajo el prefijo `promissory-note` (un 404 lo enseñó); el estado **28 "Autorizado pendiente desembolso" es el intermedio real** entre verify-otp y authorize; todo con UA de iPhone.

### F-30 · DENTIX no cierra en local: su pagaré es Deceval (SOAP)
> ⚠ **Stale** — corregido por F-31 y afinado por F-37 → `credifamilia`. Crónica completa: `closed.md`.

### F-31 · Credifamilia rt=4: la cadena real de bloqueos (no era el SOAP)
> **Graduó** → `credifamilia` — el hecho vive allá; la crónica, en git.

### F-32 · La regla de `promissory_type` tiene una excepción: el path IMEI difiere el desembolso
> **Graduó** → `smartpay` — el hecho vive allá; la crónica, en git.
> *(2026-09-21: acá decía `harness`, que es una herramienta y no la casa de un hecho del producto. El hecho —`authorize` no se llama en el path IMEI, la secuencia es `device/register` → `device/{ur}/disburse`— sí estaba en `smartpay`, con más detalle.)*

### F-33 · zsh no hace word-splitting (trampa al verificar)

**Síntoma:** un loop `for L in "slug 77"; do set -- $L; cmd $1 $2` pasó `"slug 77"` como UN argumento; la herramienta reportó "sin branch_hash" para un comercio que sí lo tenía, y por un momento pareció un bug de datos.
**Causa raíz:** a diferencia de bash, **zsh no divide en palabras las expansiones sin comillas**. `set -- $L` deja `$1="slug 77"`.
**Arreglo:** `${=L}` en zsh, o evitar el truco: `for pair in slug:77; do S="${pair%%:*}"; L="${pair##*:}"`.
**Estado:** anotado en la sección de trampas — el error se veía como "el dato no existe" cuando era el shell.

### F-34 · La conducta la decide la CREDENCIAL del par (comercio, entidad) — no la entidad
> **Graduó** → `creditop §invariante 1` — el hecho vive allá; la crónica, en git.

### F-35 · Matriz completa: 24 comercios barridos

Cobertura del barrido headless sobre **todos** los comercios de `.flows.json`. Conductas observadas, agrupadas:

- **standBy (in-platform)** — todos los rt=2 y Credifamilia rt=4. Único grupo que puede cerrarse en local (ver F-32 para las excepciones).
- **modal + url de config** — el caso más común, sin tráfico saliente: Addi, Sufi, Servicrédito, Brilla, Global Care, Abanta, Su+pay, Welli, Meddipay, y **Bancolombia #68/#100**, cuya url apunta a `originaciones-stg.dev.creditop.com` (staging de Creditop, no del banco).
- **processModal** (`openProcessModal` con `showModal:false`) — Lagobo, Davivienda, Meddipay en sonria.
- **otp-lender** — Sistecrédito donde hay credencial POS.
- **ERROR** — Banco de Bogotá donde hay credencial (F-26/F-34); Prami #12 (`array offset on null`).

**Dato útil:** los comercios de electro (alkosto, alkomprar, k-tronix) son idénticos entre sí — solo Bancolombia #68/#100 — así que como escenarios de prueba son intercambiables y no aportan cobertura nueva.

### F-36 · El muro de Deceval NO es el host: son credenciales criptográficas (y por eso NO se mockea)
> **Graduó** → `deceval` · `credifamilia` — el hecho vive allá; la crónica, en git.
> *(2026-09-21: acá decía `harness`. El hecho —certificado y llave, sin los cuales Deceval rechaza cualquier operación— vive en `deceval`; lo que era del arnés es que por eso no se mockeaba. ⚠ Ya no: desde el 2026-12-17 a Deceval lo contesta Mimic en local y en qa.)*

### F-37 · Netco solo lo usa Credifamilia — DENTIX no lo necesita
> **Graduó** → `credifamilia` — el hecho vive allá; la crónica, en git.
> ⚠ *(2026-12-21: ya no es exclusivo de Credifamilia. Desde octubre de 2026 una entidad firma con Netco si tiene su fila en `netco_lender_settings` con `enabled = 1`; las migraciones cargan Credifamilia y Alta, apagadas. DENTIX sigue sin necesitarlo.)*

### F-38 · Rotativo (rt=3) SÍ existe y se distingue — pero no cierra por config del comercio
> **Incidente cerrado** (lo cierra F-57). Crónica completa: `closed.md`.

### F-39 · Servicing (cobranza por hardware): VERIFICADO end-to-end en local

Es la única parte del post-Estado-11 ejercitable localmente, y **funciona**. Los 3 crons viven en `legacy-backend` (`app/Console/Kernel.php`): lock 04:00 · unlock 05:00 · unroll 06:00. Desde entonces se sumó `app:sync-device-locks` a las 03:00, que alinea `device_locks` con la plataforma, y el lock de las 04:00 no corre si `DEVICE_LOCKING_ENGINE=v1` (ahí lo hace `device-locking:tick`).

**Receta verificada** (primera vez que se corre el ciclo completo):
1. Tener una solicitud con **IMEI enrolado** (`user_request_products.imei`).
2. Sembrar una fila en el ledger **`creditop_x_requests_history`** con `creditop_x_requests_status_id = 2` (mora) y `days_past_due >= 8` — clonar una fila existente y cambiar esos campos.
3. `php artisan app:lock-devices-past-due` → *"Dispatched 1 device locking jobs"*.
4. El job llama al MDM y persiste en **`device_locks`**: `status = locked`, `locked_at`, y el `api_response` completo.

**El ledger tiene 214.746 filas en el dump local** — o sea hay material real para ejercitar mora sin inventar casi nada.

**Gotcha del contrato (nos mordió):** `lock`/`unlock`/`release` NO usan el mismo contrato que `enroll`. El cuerpo de `lock` es `{ devices: [{deviceId, title, message}] }`; el de `unlock` y `release`, `{ deviceIds: [...] }`. La respuesta trae `results`, uno por equipo, y los jobs la leen por `deviceId`. Un mock que devuelva `{deviceId, state}` plano deja el `device_lock` en **`failed`** aunque responda `success: true` — silencioso y confuso. Se corrigió en `mock-mdm`, que se borró el 2026-12-17: hoy el MDM local es Candado.

**Lo que sigue sin cubrir del post-11:** el resto del servicing CreditopX (cascada de cobranza, mora, intereses, seguros, capital) es código de **`legacy-application`**, no de legacy, y desde el 2026-10-22 lo lanza de noche el worker de `loan-servicing` (el `Kernel` de application lo tiene apagado) — fuera del alcance de este stack local.

### F-40 · Ecommerce: NO es ejercitable — la ruta de checkout ya no existe en el wizard
> ⚠ **Stale** — CORREGIDO por F-54, y desde entonces cambió más: la ruta `/ecommerce/{hash}/checkout` ya está en `main` (2026-12-21), sirve a cualquier comercio y arranca en `/solicitar`. Crónica completa: `closed.md`.

### F-41 · "Formulario no encontrado" = el flujo DINÁMICO sin su schema
> **Graduó** → `form-service` — el hecho vive allá; la crónica, en git.

### F-42 · Varios "servicios externos" existen como repo local
> ⚠ **Stale** — superado por F-123 + el nodo `microservicios` (criterio: vivo en prod, no clonado en disco). Crónica completa: `closed.md`.

### F-43 · El formulario dinámico carga pero no deja avanzar: dos causas distintas

Continuación de F-41. Con el schema servido, el formulario **renderiza** pero rechaza todo: ciudad vacía, *"No pudimos validar tu correo"*, *"Selecciona un tipo de documento válido"*. Son **dos mecanismos independientes**, y ninguno se ve en la pantalla:

**(a) Los desplegables salen del PROPIO schema.** `PersonalInfoForm` lee `fields.cityOfResidence.options` y `fields.documentType.options`. Si el schema no trae `cityOfResidence`, el select queda vacío y el form bloquea con *"Selecciona tu ciudad para continuar"*.

> **Dato útil:** `PersonalInfoForm` es el **único paso realmente data-driven**. `AmountForm`, `PhoneForm`, `OtpForm` y `FinancialInfoForm` **no leen `fields`** — su contenido no depende del schema. O sea, para un schema mockeado, el único paso que hay que modelar con cuidado es el de datos personales.

**(b) El veredicto de correo/documento viaja en un campo `code`, no en el HTTP status.** El wizard compara contra constantes de `request-personal-info.shared.ts`; con **200 OK pero sin el `code` esperado** muestra el error de validación igual:

| Endpoint | Disponible | Ya registrado |
|---|---|---|
| `POST /v1/dynamic/full/find-user-by-email` | `OFS6001` | `OFS6000` |
| `POST /v1/dynamic/full/find-user-by-document-number` | `OFS7001` | `OFS7000` |

**Arreglo:** ambos en `mock-forms`. El mock acepta `?taken=1` (o `MOCK_FORMS_TAKEN=1`) para devolver el veredicto de "ya registrado" y ejercitar ese camino sin ensuciar datos.

**Patrón que se repite en este flujo:** *200 OK con cuerpo inesperado* se ve exactamente igual que *servicio caído*. Ya nos pasó tres veces (F-41 forma del schema, F-43 código de veredicto, F-39 contrato de lock). **Cuando algo del flujo dinámico "no anda", comparar el CUERPO contra lo que el consumidor espera — no mirar solo el status.**

### F-44 · El flujo dinámico usa OTRA taxonomía de documentos (no CC/CE/PEP)

**Síntoma:** se escribe un número de identidad válido y aparece **"Selecciona un tipo de documento válido"** — y el mensaje sale **debajo del campo NÚMERO**, no del selector, así que parece que el número está mal.

**Causa raíz:** el flujo dinámico (RD/VE) **no comparte la taxonomía de documentos del flujo clásico colombiano**. `dynamic-step-one.ts::isSupportedDocumentType` admite exactamente cuatro tipos, cada uno con su patrón:

| Tipo | Qué es | Patrón |
|---|---|---|
| `CED` | cédula dominicana | exactamente **11 dígitos** |
| `CI_VE` | cédula de identidad venezolana | 6 a 11 dígitos |
| `PAS` | pasaporte | 6 a 9 alfanuméricos |
| `PAS_VE` | pasaporte venezolano | 6 a 9 alfanuméricos |

**`CC`, `CE` y `PEP` NO están soportados** — cualquiera de ellos hace fallar la validación pase lo que pase en el número. Un schema (real o mockeado) que ofrezca los tipos colombianos deja el flujo dinámico **intransitable**.

**Evidencia:** con `10311385677` (11 dígitos, cédula dominicana válida) el form rechazaba mientras `documentType` fuera `CC`; con `CED` valida.

**Arreglo:** `mock-forms` ahora ofrece `CED/CI_VE/PAS/PAS_VE` y permite alfanuméricos en el número (para pasaporte).

**Implicancia de negocio:** el eje **país** no es solo formato de moneda (F-22) ni de pantallas (F-41) — también cambia **qué documentos existen**. Cualquier trabajo sobre el flujo dinámico debe asumir la taxonomía RD/VE, no la colombiana.

### F-45 · Flujo dinámico completo: los 5 pasos y qué exige cada uno

Cierre de F-41/F-43/F-44. El flujo dinámico (RD) recorre **cinco rutas** y cada una tiene su propio requisito; fallar cualquiera deja una pantalla que no explica la causa:

| Paso | Ruta | Qué exige | Si falla |
|---|---|---|---|
| 1 | `request-amount` | `GET /dynamic/{hash}/schema` **con forma válida** (`theme` + `components.logo.boxs.image` + `.userName`) | "Formulario no encontrado" (F-41) |
| 2 | `request-phone` | — | — |
| 3 | `request-otp` | `POST …/send-otp` y `…/validate-otp` | — |
| 4 | `request-personal-info` | `fields.cityOfResidence.options` en el schema + veredicto en `code` (`OFS6001`/`OFS7001`) + tipo de documento de la taxonomía RD/VE | ciudad vacía · "No pudimos validar tu correo" · "Selecciona un tipo de documento válido" (F-43, F-44) |
| 5 | `request-financial-info` | el submit debe devolver **`{ redirect }`** | 502 `submit_missing_redirect` → "espera unos minutos e intenta nuevamente" |

**Sobre el paso 5:** el servicio real orquesta el alta contra el legacy por **endpoints backdoor** (`create-temporary-user` → `accept-terms` → `resolve-lenders-redirect`), autenticados con `Authorization: Bearer <BACKDOOR_API_KEY>` (está en el `.env` de legacy) y con el teléfono en **E.164** (`+57…`, el patrón exige `^\+[1-9]\d{0,2}…`). Se intentó replicar esa cadena; la auth y el formato se resolvieron pero `create-temporary-user` devuelve `BD000` sin traza útil.

**Decisión:** `mock-forms` crea la solicitud por el **mismo camino que el resto del harness** (register + INSERT + `synthFill`, como `dev/sweep.ts`). El resultado es **equivalente** —un `user_request` real que `/lenders` consume— aunque el *cómo* difiera del servicio real. Verificado: submit → `{redirect:"/merchant/1bfb8cd0/464477/lenders?amount=8900", userRequestId:464477}`, la solicitud existe con el documento y monto enviados, y lista `smartpay rt2`.

> **Deuda anotada:** si alguna vez importa ejercitar la orquestación REAL (que crea el usuario como lo hace producción), hay que resolver el `BD000` de `create-temporary-user`. Para el objetivo de "recorrer el flujo dinámico en local", el atajo alcanza.

---

### F-46 · Elegir lender BORRA el asesor de la solicitud (y eso rompe Ábaco)

**Síntoma:** el login y los results de Ábaco mueren con `SQLSTATE[23000] … Column 'corporate_user_id' cannot be null` al insertar en `user_request_additional_information`.

**Causa raíz — la llamada no se identificaba, y el backend lo tomaba como «sin asesor».** Hasta octubre de 2026, en `UserRequestService:278`:

```php
$corporate_user_id = (auth()->check()) ? auth()->user()->id : $request->corporate_user_id;
```

`update-user-request` (la selección de lender) **reescribía** el campo: si la petición no estaba autenticada y no mandaba `corporate_user_id` en el cuerpo, lo dejaba en **NULL** — borrando el asesor que la solicitud ya tenía.

El wizard no sufre esto porque manda el header **`x-cognito-identity-id`** (lo arma `default-layout`), que el middleware `ResolveCognitoUser` convierte en usuario autenticado. Las solicitudes históricas creadas por UI conservan el asesor; las creadas por API pura, no.

**Evidencia** (aislado paso a paso):

| Momento | `corporate_user_id` |
|---|---|
| tras el INSERT | 1827080 |
| tras `synthFill` | 1827080 |
| **tras `update-user-request`** | **NULL** |

**Arreglo:** `dev/sweep.ts` manda `x-cognito-identity-id` con el sub del asesor en todas sus llamadas. **Lección general: una llamada por API que no manda ese header no es equivalente a la del wizard** — podía borrar datos en silencio.

**Estado:** ARREGLADO en `main` (`6a1f9874`, 2026-10-27), comprobado leyendo el código el 2026-12-21: `OriginatingAdvisor::forUpdate` conserva el asesor registrado si la llamada no trae uno, y sólo acepta a un usuario con perfil Comercial. Una solicitud que nació sin asesor sigue sin tenerlo.

### F-47 · Ábaco: la mitad ya estaba mockeada en el código

Ábaco es 100% externo (no hay código del proveedor), pero **antes de mockear conviene mirar qué ya está resuelto**:

| Endpoint | ¿Sale al proveedor en local? | Por qué |
|---|---|---|
| `/results` | **sí, desde el 2026-08-13** | el fixture (`AbacoFixture::generateDynamicMock()`) pasó a ser OPCIONAL (`abaco_config.fixture_enabled`, commit `130e1ac95`); sin él → Mimic (hasta el 2026-12-17, `mock-abaco` :8102) |
| `/platforms` | **no** | el setting `abaco_config.platforms_check_enabled = false` lo sirve desde la config en BD |
| `/init/gig-economy` | **sí** | → Mimic |
| `/login` | **sí** | → Mimic. Desde el 2026-09-29, `abaco_config.use_mock` + `mock_host` también eligen el proveedor desde la base |

**Gotchas del contrato** (`app/Actions/RiskCentrals/Abaco.php`):
- Los POST van **form-encoded** (`Http::asForm()`), no JSON.
- La respuesta de `init` debe traer `customer_id`/`token`/`redirect_url` **en la RAÍZ**: el cliente ya envuelve como `['success'=>…, 'data'=>$response->json()]`. Anidarlos bajo `data` devuelve **200 "initialized successfully" con los campos VACÍOS** — cuarta aparición del patrón "200 con cuerpo inesperado".
- Si `init` devuelve `redirect_url`, el backend le hace GET y extrae la cookie **`sessionid`**.

**Cómo se controla el veredicto:** el fixture keyea por `platforms[SLUG].auth === '200 - OK'`, marca que escribe el **paso 2** del login (no el 1). Con el `auth` puesto, `abaco_config.mock_pass` decide: `true` → `{"UBER":"success"}` · `false` → `{"UBER":"error"}`.

**Uso:** `node dev/sweep.ts abaco <slug> <lenderId>` corre la cadena entera.

⚠ **Y la primera fila dejó de ser cierta sin avisar (medido el 2026-09-25).** Con el fixture apagado, el
backend le pide `/results` al mock, y el mock contestaba `{success, data: {"gig-economy": []}}`: envuelto
en `data` —el mismo error del `init`, ahora en otro endpoint— y vacío. El backend lo leyó como «pendiente»,
no guardó la consulta viva, y el paso de Ábaco se volvió a pedir: el wizard cayó a las instrucciones de
identidad y la solicitud terminó **cancelada** (467005). Detrás había un segundo muro: el catálogo local de
`risk_centrals` llegaba hasta la 9 y la consulta de Ábaco se guarda con la **12**, con clave foránea.
Arreglo: el mock contesta con la forma del fixture, en la RAÍZ, por las plataformas del login (el login no
trae `customer_id`: se lo encuentra por el token de `init`), y los runners del harness agregan al catálogo
local las centrales 10–13 de prod (`wireRiskCentrals`). Comprobado con `sweep.ts abaco motai 169`: la
consulta queda guardada con la 12 y `AbacoStepResolver` deja de pedir el paso.

### F-48 · Renting en v2: el discriminador es `product`, y estaba roto
> ⚠ **Stale** — el puente `lenders.product` fue reemplazado por `lender_requirements` → `motai`. Crónica completa: `closed.md`.

### F-49 · Dónde vive el paso de Ábaco en el front (y por qué el harness se lo comía)

**Síntoma:** una corrida de Motai R (`product='renting'`) llegó a `loan-approved` **sin pasar nunca por Ábaco**, pese a que el backend respondía `MOTV1001 requiere Abaco`.

**Causa raíz — el muro lo ponía el harness.** La bifurcación NO está donde uno la buscaría (en una pantalla propia del renting) sino en el **`action` de `/confirmation`**:

> **Actualización (verificada contra `main`):** el fragmento que estaba aquí —`if (abacoRequirement.code === AbacoRequirementCode.REQUIRED)` en `routes/loan-confirmation.tsx`— **ya no existe**. Hoy el `action` de `/confirmation` llama `confirmLoanRequestUc.execute` (`loan-confirmation.tsx:221`) y elige el destino con un mapa `stepRouteMap` según `response.payload.step_details` (`abaco` en :233-236). Que `/abaco` se decide en ese `action`, al tocar "Continuar" y antes del ADO, sigue en pie, pero por ese mecanismo y no porque el front consulte el requerimiento ahí. El resto de esta trampa no se volvió a auditar.

O sea: se dispara **al tocar "Continuar" en confirmation**, y por lo tanto **ANTES del ADO**. El harness saltaba de `confirmation` directo a `first-payment-date` para esquivar la captura de identidad (F-10) — y con eso se comía exactamente el paso que se quería ver.

**Dónde aparece Ábaco en el front** (los que consultan el requerimiento van todos al mismo endpoint del backend):

| Archivo | Para qué |
|---|---|
| `routes/loan-confirmation.tsx` | la entrada real a `/abaco` (action del "Continuar"); ya no consulta el requerimiento: lo decide `step_details` del backend |
| `routes/identity-validation-status.tsx` | `resolveInitialAbacoRequired()` en el loader: sólo arma el estado inicial del polling (`buildCompletionPath()` ya no existe) |
| `routes/api/validation-status.tsx` | expone `validationStatusAbaco: {required, completed}` al polling |
| `routes/loan-continue.tsx` | elige la pantalla del asesor en `/continue` |
| `routes/abaco/layout.tsx` | el layout de las pantallas de Ábaco: si el cliente puede saltearlo (`canSkip`) |

**Respuesta a "¿cómo se hacía antes con modes?":** el **frontend nunca supo de modos**. Siempre preguntó lo mismo (`POST /api/onboarding/motai/check-abaco-requirement`) y ramificó por el código de respuesta. Lo único que cambió en v2 es **cómo decide el backend**: antes `allied_modes.config.isAbacoRequired` del modo de la solicitud; ahora `lender_requirements.abaco_is_enabled`, por entidad (`AbacoRequirementService`; en el medio fue `lenders.product`, F-48). La ruta `motai/check-abaco-requirement` quedó como alias viejo de `abaco/check-requirement`. Por eso la des-motaización no tocó estas rutas.

**Arreglo:** `guided.spec.ts` pregunta el requerimiento **antes** de saltear: si es `MOTV1001`, deja a B en `confirmation` (y avisa que el "Continuar" lleva a `/abaco`); si no, saltea el ADO como siempre. Verificado en el mismo comercio: `#169 Motai R` → se queda · `#168 Motai C` → saltea.

**Lección transferible:** cuando un flujo "no pasa por X", revisar primero si el harness **saltea** el punto donde X se decide. Los atajos que compensan pasos no automatizables pueden tapar justo la rama bajo prueba.

### F-50 · Renting cancelada después de Ábaco: una fila faltante que el front convierte en cancelación

**Síntoma:** la solicitud **464498** (`#169 Motai R`, tel 3131010101) pasó Ábaco entera y a los ~90s quedó **Cancelado**. Rastro en BD:

```
user_requests.user_request_status_id = 8            (Cancelado)
user_request_records: 3 → 8 "Cancelación no voluntaria código 5001"
```

**Ojo con la columna:** `user_requests.status` (=1) **no es** el estado de la solicitud; el estado vive en **`user_request_status_id`**. Mirar la columna equivocada hace creer que la solicitud está sana.

**Causa raíz — un dato que la migración de v2 no sembró.** `lender_identity_validation_types` no tiene fila para los lenders nuevos de Motai (**158, 168, 169, 170**). Todos los demás rt=2 sí la tienen. Y el resolutor la lee con un default silencioso:

```php
// ValidationStatusService.php:368
(int) ($userRequest->lender?->primaryIdentityValidationType?->identity_validation_type_id ?? 0)
```

Sin fila → `0` = **`Unknown`** (¡no `None`, que es `1`!) para el polling. En la confirmación, `CreditopXFlowService::getIdentityNextStepData` corta antes del resolutor: sin fila devuelve `next_step: 'error'`, `type: 'no_validation_configured'`. El `default` de `IdentityValidationStepResolver` (`unsupported_validation`) queda para una fila con un tipo que no mapea. Los dos terminan igual en el front.

**Y ahí el front lo convierte en cancelación, en tres saltos, todos "fallback":**

| # | Dónde | Qué hace con un tipo que no conoce |
|---|---|---|
| 1 | `abaco/platform-otp-validation.tsx:378` | fallback → `identity-validation-instructions` |
| 2 | `identity-validation-instructions.tsx:244-288` | el `action` contempla `ado_validation`, `crosscore_validation` y, desde entonces, `aws_validation`; el `return` final → `request-canceled` (desde entonces, el codeudor con `no_validation_required` va a `cosigner-validating`) |
| 3 | `request-canceled.tsx:33` | **cancela en el `loader`** (no es una pantalla pasiva; hoy se exceptúa al codeudor): `CancelLoanRequestUc` sin código → default **5001** "Error genérico de validación", `voluntary=false` |

`loan-confirmation.tsx:344-359` tiene el mismo fallback, así que el flujo normal (sin Ábaco) llega al mismo pozo.

**Lo peligroso es la forma, no el dato:** un tipo de validación no soportado —una condición de **configuración**— termina cancelando el crédito del cliente, sin mensaje ni código propio. `request-canceled` es una ruta que *ejecuta* la cancelación con solo aterrizar en ella, y es el destino de todos los fallbacks del wizard.

**Pista que lo delataba:** `identity.validation_type.drift_detected {"lender_id":169,"primary_validation_type":0,"legacy_validation_type":2}` repetido cada ~30s antes del cancel. El warning existe justo para esto: la fuente primaria (tabla) y la legacy (`lenders.validation_type`) discrepan y **gana la primaria**, aunque valga `0`.

**Arreglo local (solo BD, dump local):** sembrar la fila con `identity_validation_type_id = 1` (`None`) para 158/168/169/170 → el resolutor devuelve `no_validation_required` → post-Ábaco enruta a `first-payment-date` y el flujo cierra.

```sql
INSERT INTO lender_identity_validation_types (lender_id, identity_validation_type_id, `order`, status, created_at, updated_at)
SELECT l.id, 1, 1, 1, NOW(), NOW() FROM lenders l WHERE l.id IN (158,168,169,170)
  AND NOT EXISTS (SELECT 1 FROM lender_identity_validation_types t WHERE t.lender_id=l.id AND t.`order`=1);
```

**Dos cosas a decidir con el equipo (no las decide el harness):**
1. **Qué validación de identidad debe usar renting.** El dato legacy se contradice a sí mismo: `#158 Motai Renting` tiene `validation_type=1` (None) y `#169 Motai R` tiene `2` (AWS). Se sembró `None` porque es lo que deja correr el flujo en local y es coherente con el resto del harness (el ADO ya se finge validado, F-10). **La migración de v2 debería sembrar esta tabla explícitamente.**
2. **El fallback que cancela.** Un `unsupported_validation` debería terminar en una pantalla de error de configuración, no en una cancelación no voluntaria con código genérico.

**Verificado en la práctica (uReq 464499, mismo comercio y lender):** con la fila sembrada el flujo de renting cierra entero — `confirmation → abaco → abaco/platforms → abaco/platform-otp-validation → first-payment-date → payment-schedule → sign-documents → otp-validation → loan-approved`, con rastro `3 → 28 → 11` (Autorizada).

### F-51 · El formulario de referencias del Figma: el mecanismo existe, la posición y los campos no
> **Incidente cerrado** (comparación de un día contra dump local). En `main` la posición ya existe: el formulario dinámico por entidad va entre la confirmación y Ábaco, y Ábaco se puede saltear (leído el 2026-12-21; los campos son configuración y no se miraron). Crónica completa: `closed.md`.

### F-52 · El scrub del harness borra la corrida anterior y deja el historial huérfano

**Cómo apareció:** al verificar el cierre de la uReq 464499 (F-50), la fila de `user_requests` **ya no existía**, pero sus `user_request_records` sí, con el rastro completo `3 → 28 → 11`.

**Causa:** `scrubphone` (`pkg/advisor.ts:236`) borra los users cliente del teléfono de prueba y, con ellos, sus `user_requests` (`deleteUsers` en `pkg/advisor.ts:178`, FK checks off). Como **cada corrida arranca scrubbeando**, la corrida N destruía la evidencia de la N-1. **Hoy, en local, ya no**: `scrubphone` archiva al cliente anterior con sus solicitudes (salvo `HARNESS_SCRUB=delete`). En la base compartida sigue borrando, pero antes vuelca solicitudes e historial a `harness/.runs/ureq-<id>.json`. La 464499 la borró la corrida siguiente (464500, otro user_id, 33s después).

**Y el borrado es parcial:** `user_request_records` **no está** en la lista `childTables`, así que sus filas sobreviven al borrado del padre.

```
huérfanos en user_request_records:  873 / 1288  (68%)
```

**Dos implicancias opuestas, las dos importantes:**
- *A favor:* el historial huérfano es lo único que permitió reconstruir F-50 después de que la solicitud desapareciera. Sin él, la corrida cancelada no habría dejado rastro alguno.
- *En contra:* consultar `user_requests` por el id que imprimió una corrida vieja devuelve **vacío**, lo que se lee como "nunca existió" en vez de "lo borró el scrub". Es una trampa de verificación del mismo tipo que las de la sección F.

**Regla práctica (fuera de local):** para hacer forense de una corrida, consultarla **antes** de lanzar la siguiente; o leer su volcado en `harness/.runs/`; o buscar por `user_request_records`, que sobrevive. Y al mirar una solicitud vieja, recordar que la columna de estado es `user_request_status_id`, no `status` (F-50).

### F-53 · La guarda de "estás tocando dev compartido" viene desarmada de fábrica
> ⚠ **Stale** — herramientas citadas BORRADAS; la regla sigue viva: el guard se exporta A MANO en la shell, nunca en un `.env` (CLAUDE.md raíz). Crónica completa: `closed.md`.

### F-54 · La entrada por ecommerce existe y funciona — pero hoy solo resuelve Bancolombia

**Corrige a F-40**, que concluía que el eje ecommerce estaba muerto porque "no hay ruta `checkout` en el wizard". Es más matizado: lo que falta es la **landing**, no el mecanismo.

**Lo que SÍ funciona hoy (verificado contra el backend local, no supuesto):**

```
GET /api/onboarding/checkout/{allied_branch_hash}?o=&p=&t=&u=&ps=[&config=]
```

Los 5 parámetros van en **base64** (`CorbetaCheckoutController.php:269-296`): `o`=order (debe traer `billing` y `total`), `p`=products, `t`=token, `u`=return_url, `ps`=process_endpoint. Si falta uno → `SP20754` sin explicación.

El backend decodifica, **crea la solicitud** y responde **302** a
`{FRONTEND_URL_DEV}/bancolombia/self-service/{hash}/resolve-ecommerce-flow/{uReq}` (`Modules/Onboarding/App/Http/Controllers/CorbetaCheckoutController.php:1577`).
Esa ruta **sí existe** en la rama actual (`routes.ts:348-351`). Probado con Pullman (`13874eb6`): creó la uReq y redirigió correctamente.

**El muro real: ese resolvedor es de BANCOLOMBIA.** `routes/bancolombia/ecommerce/resolve-ecommerce-flow.tsx` tiene título *"Validando información - Bancolombia"*, importa de `@creditop/bancolombia-origination` y su `SupportedFlowType` es `"bnpl" | "consumo"`. Con un comercio **CreditopX** el flowType sale `no_preapproved` y el propio loader llama `cancelCorbetaCheckout`:

```tsx
if (flowType === "no_preapproved") {
      await cancelCorbetaCheckout({ … });     // ← la solicitud nace CANCELADA
```

Evidencia: la uReq 464508 (Pullman, $1.5M) quedó en estado **8** con `Cancelación no voluntaria código 5001` **en el mismo segundo** de su creación. Es el mismo código genérico de F-50 — otra ruta que cancela desde el `loader`.

**Dónde está la pieza que falta.** *(CADUCÓ — re-medido el 2026-09-15: **la landing genérica YA EXISTE**.
La agregó el PR `frontend-monorepo#997` como `route("checkout", "routes/ecommerce/checkout.tsx")` bajo
`:flow/:partner_hash`. El revert `#1013` la sacó de `main` y volvió con `357a3d07` (2026-09-24);
comprobado leyendo el código el 2026-12-21. Así que hoy **hay DOS puertas**, y conviene no mezclarlas: la genérica
`/ecommerce/{hash}/checkout`, que decodifica el contrato en el FRONT y arranca en `/solicitar`; y la de
**Corbeta** `GET /api/onboarding/checkout/{hash}`, que es la de este hallazgo y sigue aterrizando en el
resolvedor de Bancolombia. El resto de F-54 —que ese resolvedor cancela con un comercio no-Corbeta—
**sigue vigente**: verificado contra `origin/qa` y `origin/main`, `CorbetaCheckoutController` sigue
redirigiendo a `resolve-ecommerce-flow` y su loader sigue llamando `cancelCorbetaCheckout` cuando el
`flowType` sale `no_preapproved`.)*

Lo que decía antes: la landing genérica multi-flujo —`route("checkout", "routes/checkout-redirection.tsx")` + `route("waiting-room", "routes/ecommerce-continue.tsx")`— existía **solo** en `feat/ecommerce-checkout-integration` (abril 2026), y no en `main`, `develop`, `feature/motai-v2`, `feature/onboarding/ecommerce-web-origination` ni `feature/onboarding/ecommerce-continue-route`. ⚠ Y la **sala de espera** (`waiting-room`) sí sigue sin existir: su mitad de backend entró por `legacy-backend#1392`, la pantalla no.

Dato de contexto: `feature/onboarding/ecommerce-continue-route` (junio, ya en `develop`) registró `/ecommerce/.../continue` — el handoff de CreditopX. O sea **develop tiene el medio del árbol ecommerce, pero no la puerta**.

**Trampas de entorno que costaron dos intentos:**

| Síntoma | Causa |
|---|---|
| 302 a `originaciones.dev.creditop.com` | `resolveFrontendBaseUrl()` (`Modules/Onboarding/App/Http/Controllers/CorbetaCheckoutController.php:1487`) cae al default de `config/app.php`. **Sin `FRONTEND_URL_DEV` en `legacy-backend/.env`, el flujo local se ESCAPA A DEV sin avisar.** |
| `BP12700001` "user conflict" | el teléfono/documento ya tiene usuario con otra identidad (`Modules/Onboarding/App/Http/Controllers/CorbetaCheckoutController.php:425`). Scrubbear antes. |
| 404 mudo al armar la URL | `E2E_API_BASE_URL` ya trae `/api` en local → `/api/api/…`. |

**Qué quedó en el harness:** `pkg/checkout-b64.ts` arma y sigue la URL base64 (`urlCheckout` / `followCheckout`), y `E2E_ENTRY=ecommerce` en `guided.spec.ts` entra por ahí. **Ojo:** cada GET al checkout **crea una solicitud**, así que no se puede pre-seguir headless *y* navegar el browser — genera dos y deja la primera huérfana.

**Confirmación desde el navegador (no solo por API).** La corrida visual con `E2E_ENTRY=ecommerce` sobre Pullman lo dejó a la vista, y la traza contrastada lo cazó en el **paso 1**:

```
01 A /bancolombia/self-service/13874eb6/resolve-ecommerce-flow/464508 │ BD 8 «Cancelado» ← DESENLACE MALO
04 A /bancolombia/self-service/13874eb6/no-preapproved                │ BD 8 «Cancelado»
```

El wizard aterriza en **`/no-preapproved`** —la pantalla de "no preaprobado" de Bancolombia— y la corrida termina en timeout esperando una pantalla a la que nunca va a llegar. Sin la traza, eso se veía como un cuelgue mudo de 5 minutos; con ella, el diagnóstico está en la primera línea.

**Confirmado desde el OTRO extremo: el plugin de WooCommerce.** `my-tools/creditop-woocommerce` (v1.0.20, lo que el comercio instala; borrado de my-tools el 2026-09-24, sigue en `git show 2b9d13be:creditop-woocommerce/class-creditop-gateway.php`) es el productor real de esa URL, y en `class-creditop-gateway.php:507` apunta a:

```php
$redirect_url = $base . '/ecommerce/' . $hash . '/checkout' . '?o=' . …
```

O sea **el plugin apuntaba a una landing que esa rama no tenía** (hoy está en `main`). El propio comentario del plugin avisa del cambio de path (`/ecommerce/{hash}/checkout`, no `/checkout/{hash}` como el monolito viejo), así que la ruta se movió y el wizard de `main`/`develop` tardó en acompañarla.

**Detalle de serialización, para quien reimplemente el contrato:** el plugin manda `o` y `u` **PHP-serializados** (`serialize()`) y `p` como JSON. Las dos formas funcionan: `deserializeData` (`CorbetaCheckoutController.php:948-968`) intenta `unserialize`, cae a `json_decode`, y castea array→objeto en ambos casos. El harness manda todo JSON y el backend lo acepta igual.

**Para correr un comercio CreditopX (Pullman) por ecommerce se entra por la landing genérica, `/ecommerce/{hash}/checkout`**, que ya está en `main`. La puerta del backend (`GET /api/onboarding/checkout/{hash}`) sigue teniendo sentido sólo para comercios Bancolombia.

### F-55 · El ruteo de validación de identidad tiene tres agujeros que CANCELAN el crédito

**Amplía a F-50.** Aquel arregló el síntoma (sembrar la fila faltante para 4 lenders). Auditando **todas** las bifurcaciones del wizard aparecieron tres agujeros más, del mismo mecanismo: el front no contempla un valor, cae en un fallback, y el fallback termina en `request-canceled` — **cuya ruta cancela en el `loader`**.

**1 · El backend emite 7 tipos de paso de identidad; el front mapea 5** (después se sumaron `dynamic_form`, `abaco` y `ado_validation_status`, los tres mapeados). Verificado por grep sobre `apps/` y `modules/`:

```
aws_validation · ado_validation · crosscore_validation · evidente_validation · no_validation_required   → mapeados
unsupported_validation      → 0 ocurrencias en TODO el frontend
no_validation_configured    → 0 ocurrencias
```

Los dos huérfanos salen de `IdentityValidationStepResolver.php:100-111` (rama `default`) y `CreditopXFlowService.php:164-178` (lender sin `primaryIdentityValidationType`). Caen en el fallback de `loan-confirmation.tsx:344-359` → `identity-validation-instructions` → su action no matchea → `apps/loan-request-wizard/app/routes/identity-validation-instructions.tsx:287-288` → cancelación.

**Lo importante para F-50:** el enum `IdentityValidationType` tiene 7 casos y el resolver mapea 5 (1,2,4,5,6). **`Unknown=0` y `Questions=3` son valores REALES que caen en el default.** Sembrar la fila no alcanza si el valor sembrado es `3`: un lender con `identity_validation_type_id = 3` mata la solicitud igual.

Y el backend **ya avisa**: marca esos casos con `next_step => 'error'`. El front lee solo `step_details.type` (`loan-confirmation.tsx:248` y `:305`) e ignora `next_step` — descarta la señal explícita.

**2 · Un fallo en el loader cancela el crédito.** Cuando se escribió, el `catch` del loader envolvía el `GetAlliedThemeUc` (el fetch del branding del comercio) y un problema de theming mataba una solicitud viva. En `main` de 2026-11 el loader ya no carga el tema, pero el `catch` sigue igual: `identity-validation-instructions.tsx:93-101` manda **cualquier** error del loader (hoy, las propiedades de analítica del comercio) a `request-canceled`. Esa pantalla tiene **cinco** salidas a cancelación en el `action` y sus ayudantes (`:139, :151, :242, :280, :290`) más la del loader.

**3 · Renting + Evidente se cancela solo.** `abaco/platform-otp-validation.tsx` mapea 3 tipos (`aws`, `ado`, `no_validation_required`) — grep de `evidente` da **0**. Al terminar Ábaco, un lender con Evidente cae en el fallback `apps/loan-request-wizard/app/routes/abaco/platform-otp-validation.tsx:378-382` → instructions → cancelación. `crosscore` zafa de casualidad porque instructions sí lo maneja.

**Contraste que muestra que es arreglable:** el mismo tipo huérfano **sí** está contenido en `identity-validation-status.tsx:143` (cambio de proveedor en caliente), donde el `default` cae a `defaultPath` en vez de a instructions. La misma clase de valor se maneja bien en un lugar y mal en el otro.

**Qué haría falta (decisión del equipo):** que el front honre `next_step === 'error'` con una pantalla de error de configuración, y que `request-canceled` deje de cancelar desde el `loader` — hoy **navegar o recargar esa URL cancela la solicitud** (salvo que quien llegue sea el codeudor).

### F-56 · Cuatro de las cinco salidas de `/lenders` dan 404 fuera de `/merchant`
> ⚠ **Stale** — rama mergeada a qa el 2026-07-29; el análisis de `standBy` era de esa rama → `motai`. En `main` (2026-12-21) `continue` y `validate-lender-otp` ya están también en el árbol público; `gestionar` sigue sólo en `/merchant`. Crónica completa: `closed.md`.

### F-57 · Rescate antes de borrar `backend-e2e` y `backend-mcp`
> ⚠ **Stale** — el rescate se hizo; los hechos rescatados viven en sus nodos — las citas a `backend-e2e/docs/*` ya no resuelven. Crónica completa: `closed.md`.

### F-58 · Un rechazo de la firma de flujo llega como HTTP 200 y el front lo toma como éxito
> El nodo `kyc` ya no existe. **Sigue abierto en `main`** (leído el 2026-12-21): `signFlow` (`pre-approval-flow.repository.ts`) devuelve éxito con que el HTTP salga bien, y el rechazo `URV13004` viaja en 200 (`FlowSignatureService::getHttpCode`). La solicitud sigue en el flujo normal, Experian se consulta y no queda rastro. Arreglo: que `signFlow` exija `URV13000`. La crónica, en git: `git show 44fa10bb4:context/server/data/flows/findings/doc.md`.

### F-59 · `bin/advisor` moría mudo en el paso `frontend` porque un `grep` sin match mata al script
> ⚠ **Stale** — el `env/` compartido se eliminó; la regla viva: bajo `set -euo pipefail`, un `VAR="$(grep …)"` sin match ABORTA el script sin mensaje. Crónica completa: `closed.md`.

### F-60 · Sonría no sirve para probar la omisión de Experian: el throttle corta antes que el flujo
> **Incidente cerrado** (la tabla que traía ya no valía (se auto-invalidó)). Crónica completa: `closed.md`.

### F-61 · Staging falla el login del asesor porque es OTRO pool de Cognito sobre la MISMA base

**Síntoma.** Contra `staging` el login de Cognito pasa sin problema, pero el wizard responde **"No tienes un comercio asignado"**. Se ve como un problema de permisos del comercio; no lo es.

**Causa raíz verificada.** Cuando se escribió, staging **no tenía backend propio** (hoy sí: `legacy-backend-stg`, que sirve la rama `staging`); la base sigue siendo la misma que la de dev. Pero el **frontend de staging entra por otro pool**:

| | puerta de Cognito | client |
|---|---|---|
| dev / local | `login.creditop.com` | `14lo4ra4khrdaomd78f0sqh2l4` |
| **staging** | `auth.merchant.creditop.com` | `il7p9uebtjjaoaqc6q9brg6f` |

Dos pools ⇒ la misma persona tiene **dos `sub` distintos**. Y del lado del backend hay **una sola fila** `users` con **un solo** `cognito_id`. Con el asesor de dev (`users` 1827080, `a.arismendy@uniandes.edu.co`, `cognito_id = 319b25f0-…`), entrar por staging le manda al backend un `sub` que esa fila no tiene → no lo encuentra → "no tienes un comercio asignado".

**Por qué no alcanza con "crear otra fila".** En `users`, `email`, `document_number` y `cell_phone` son **índices únicos**: no se puede duplicar a la misma persona con el otro `sub`. Pisarle el `cognito_id` a la fila de dev funciona, pero es **excluyente** — mientras esté el de staging, dev deja de andar.

**Solución (aplicada).** Una **cuenta de asesor por pool**, y que todo lo de Cognito sea **por target**:

- `pkg/config.ts` — `loadCognitoCreds()` pasó de `process.env` pelado a la cadena `env()`, así que las credenciales pasaron a `harness/.env.<target>` en vez de un `.cognito.json` único que habría que pisar para alternar. *(Hoy tampoco viven ahí: la cuenta es la del asesor de prueba del comercio, `E2E_ADVISOR_ACCOUNT`, y la clave sale de `connectors/`.)*
- `pkg/cognito.ts` — el cache de sesión pasó de `.auth/cognito-state.json` a `.auth/cognito-state.<clave>.json`. ⚠ **Y la clave NO es el target**, aunque casi siempre coincida: era `SESSION_KEY = FRONT_LOCAL ? 'dev' : TARGET`, así que **con el front local dos targets compartían un mismo archivo de sesión** (recomprobado el 2026-09-19). ⚠ **Ya no vive ahí** (2026-10-06): la sesión del asesor la guarda el conector, con el archivo armado por target, ORIGEN del front y cuenta (`connectors/auth/sessions.ts:76-84`), así que hoy no se pisan ni por front ni por comercio. **No era cosmético**: el archivo viejo tenía cookies de los **dos** pools mezcladas (`login.creditop.com` **y** `.auth.merchant.creditop.com`), y con un único archivo la sesión de dev se inyecta en la corrida de staging — el front queda autenticado para Cognito y desconocido para el backend, **sin que aparezca el login** que lo corregiría.
- `bin/advisor` — `E2E_ADVISOR_SUB` / `E2E_COGNITO_USER` de `.env.<target>` pisaban al `asesor` de `.flows.json` (que describía al de dev). Hoy `E2E_ADVISOR_SUB` lo exporta la propia corrida, con el asesor de prueba del comercio.

En dev existe una familia de cuentas QA `oscar+<comercio>@creditop.com`, una por sucursal (`oscar+mediarte` ya está en la 375 de Mediarte, `miguel8a` en la 844 de DENTIX). Son las candidatas naturales para el pool de staging.

**Lo que queda abierto.** El `sub` de staging **no se puede deducir offline** (los de ambos pools son UUIDv7, sin nada que los distinga) y el storageState cacheado **no guarda JWT** — solo cookies. Se confirma en el primer login: si el wizard abre el comercio, el `cognito_id` que la fila ya tenía era el de staging; si repite "no tienes un comercio asignado", era del otro pool y hay que leer el real del id_token de esa sesión.

### F-62 · En dev/staging está desplegada solo LA MITAD de la omisión de Experian: aparece el selector, pero nada lo aplica
> **Incidente cerrado** (lo cierra F-63 (PR #988 desplegado)). Crónica completa: `closed.md`.

### F-63 · `RKV24027` (dato vigente) corta ANTES que la omisión por flujo — y se lee como si la omisión fallara

**Síntoma.** Con la tarea ya desplegada y el flujo firmado (`flow_id = 2`), dos de las tres variaciones de Experian devuelven `RKV24029` (omitido por flujo) pero la tercera devuelve **`RKV24027`**. Leído como "no todas se omitieron", parece que la omisión funciona a medias. No es así.

**Causa raíz verificada.** Las etapas de `CheckExperianTriggerService` corren en orden, y **"¿ya hay dato vigente para esta central?" (`RKV24027`) se evalúa antes** que la ventana de frecuencia y que la omisión por flujo (`RKV24029`). Si el usuario ya tiene un reporte fresco de esa central, la evaluación corta ahí y **nunca llega** a la etapa del flujo. `RKV24027` también significa "no se consulta" — solo que por otro motivo.

O sea: esa central **no participa de la medición**, no es que falle.

**Cómo leerlo bien.** Los únicos códigos que significan "sí, consultá" son `RKV24000` / `RKV24020` / `RKV24021` / `RKV24030` (éste, porque hay una entidad CreditopX; `RKV24007` se retiró y ya no se emite. ⚠ `dev/experian-api.ts` todavía tiene la lista vieja, sin el 24030). Todo lo demás es una razón para no consultar. La prueba de la tarea es el **cambio**: centrales que devolvían uno de esos **antes** de firmar y devuelven `RKV24029` **después**. Contar como fallo a las que ya venían en `RKV24027` es un falso negativo — fue exactamente el primer veredicto equivocado de `dev/experian-api.ts`, ya corregido.

**Medición real (staging, 2026-07-21, con `91aaad3b` desplegado):**

| central | antes de firmar | después |
|---|---|---|
| `experian-acierta` | `RKV24021` (sí consulta) | **`RKV24029`** ✅ |
| `experian-quanto` | `RKV24021` (sí consulta) | **`RKV24029`** ✅ |
| `experian-acierta-quanto` | `RKV24027` (caché) | `RKV24027` — no participó |

Firma `URV13000`, `flow_id` 1 → 2. **Lo único que cambió entre ambas mediciones fue la firma** ⇒ la omisión de la tarea funciona.

**Cierra F-62:** el PR #988 se mergeó (`91aaad3b`) y se desplegó. La huella del build viejo era `URV13005` al firmar en estado 9; con el nuevo, `URV13000`.

### F-64 · El "Recorrido del wizard" cambiaba de forma según el ambiente — y contra dev salía vacío por un error que el panel se comía
> **Incidente cerrado** (fix aplicado). Crónica completa: `closed.md`.

### F-65 · El sembrado headless registraba al cliente en el backend LOCAL aunque el target fuera dev
> **Incidente cerrado** (aplicado). Crónica completa: `closed.md`.

### F-66 · El salto headless a `/lenders` "rebotaba" en staging — no era el front ni el estado, era una carrera post-login del harness
> **Incidente cerrado** (RESUELTO y verificado en los tres targets). Crónica completa: `closed.md`.

### F-67 · El salto a `/lenders` se colgaba 90s en staging — no era la inserción del sintético, era `domcontentloaded` esperando el stream de pre-aprobaciones
> **Incidente cerrado** (aplicado). Crónica completa: `closed.md`.

### F-68 · El guiado AUTO de Motai renting/rto nunca pasaba por Ábaco — lo salteaba el driver del harness, no la des-motaización
> **Incidente cerrado** (aplicado). Crónica completa: `closed.md`.

### F-69 · "Advisor validation error" en el `/continue` del asesor para lenders None-identity + Ábaco — un `validated=false` en una validación NO requerida
> **Incidente cerrado** (aplicado). Crónica completa: `closed.md`.

### F-70 · La pantalla del asesor (`financial-profile`) muere con `fetch failed` en local — falta el MS financial-health (:4000) → mock que lee la BD real
> **Incidente cerrado** (mock creado). Crónica completa: `closed.md`.

### F-75 · El marketplace sale VACÍO si el lender que ofrece la sucursal no tiene `group_rules` propias
> **Graduó** → `lender-listing` — el hecho vive allá, con su excepción: una entidad con todas sus filas de `lender_base_rules` apagadas pasa sin filtrar (`LenderValidationService::waivesHardRules`). La crónica, en git.

### F-78 · El badge del marketplace lo decide PREAPROBADOS, que le pregunta a OTRO backend — un fix de cupo mergeado en `qa` no mueve la tarjeta
> El nodo `ms-preapprovals` ya no existe. El mecanismo sigue: «Sin cupo disponible» lo decide `pre-approvals-service`, que consulta `/api/loans/lender/available-quota` en el backend que tenga configurado. **Cambió cuál**: desde el 2026-11-26 dev, qa y staging le preguntan al de **qa** (`harness/CLAUDE.md` §«Qué es real en cada target»), así que hoy el cambio que no mueve la tarjeta es el que sólo está en `develop` o `staging`. El segundo motor de cupo del listado (el `if` de la entidad 160) también se quitó. La crónica, en git: `git show 44fa10bb4:context/server/data/flows/findings/doc.md`.

### F-71 · En Creditop conviven DOS convenciones de tasa — nominal (el canon) y efectiva (Credifamilia) — y ya divergieron en producción: 1,82 % N.M. vs TEA 28,79 %
> Los nodos `creditopx` y `rotativo` ya no existen. Las dos convenciones siguen en `main` (2026-12-21): `PaymentCalculationService` parte de la tasa nominal de `credit_line_by_lenders`, y el motor del riel 4 (`app/Services/PaymentPlan/DelegatedOrigination`) capitaliza una efectiva anual. Lo vigente, en `lender-response-types`. La crónica, en git: `git show 44fa10bb4:context/server/data/flows/findings/doc.md`.

### F-72 · Tres divergencias entre la calculadora de negocio y el código: el IVA cableado, el 4×1000 que no existe, y una fianza "mensual" que no es un total repartido

Hermana de [F-71](#f-71): ahí eran dos convenciones de **tasa**; acá son dos definiciones del mismo **costo**. Y la trampa es peor, porque las tres divergencias van en la misma dirección — transcribir el `.xlsm` a código **cobra de más**.

**Síntoma.** Al reproducir la fianza de un crédito de salud desde la `Calculadora PV V20251009.xlsm` el valor a financiar sale distinto al que arma el backend, con la misma tarifa y el mismo monto. La diferencia es chica (miles de pesos sobre millones), así que se lee como redondeo y no como tres reglas distintas.

**Causa raíz verificada.** El `.xlsm` y `PaymentCalculationService` modelan la fianza de forma distinta en tres puntos. En lo único que **coinciden** es en la base, y eso importa decirlo para que nadie lo "arregle".

| | `.xlsm` (negocio) | `PaymentCalculationService` (producción) |
|---|---|---|
| **base** | `guaranteeBase = principal + deviceCost`, y `principal` viene de `marginBase = assetCost − downPayment + setupFee` | `($amount + $administrativeCosts)` con `$amount = original_amount − initial_fee` |
| **IVA** | campo aparte (`guaranteeVatRate`); en Alta va en **0** porque el 9,64 % de Novafianza ya lo trae adentro | **cableado al 19 % y multiplicado adentro**: `* (1 + (19 / 100))` |
| **4×1000 (GMF)** | lo **cobra**: `guaranteeTax = (guaranteeCost + guaranteeVat) * 0.004` | **no existe** — ninguna mención en todo `Modules/Loans/App/Services/PaymentSchedule/` |
| **mensualizada** | reparte un **total**: `totalGuarantee * (1 − guaranteeUpfront) / installments` | **% mensual del total financiado**: `guarantee_fixed_monthly_percentage% × totalAmountNoFee`, cobrado en **cada** cuota |

La base **sí coincide**: los dos descuentan la cuota inicial **antes** de calcular la fianza. Es un % de lo que se va a financiar *antes de sumarse ella misma* — ni del monto pedido, ni del valor final (eso sería circular).

La cuarta divergencia es la más peligrosa porque no es un redondeo: **la "fianza mensual" del `.xlsm` y la de producción son mecanismos diferentes.** Un `0,50 %` en `guarantee_fixed_monthly_percentage` a 36 cuotas suma **18 %** del financiado, no 0,5 %.

**Evidencia.**
- `Modules/Loans/App/Services/PaymentSchedule/PaymentCalculationService.php:119-123` → `GuaranteeFund::cost($amount + $administrativeCosts, guarantee_fund_percentage, country_id)`, que incluye el IVA. Cuando se escribió, el IVA era un 19 % fijo; hoy es 19 % salvo en República Dominicana, donde es 0 (y sin `country_id` se conserva el 19 %).
- `PaymentCalculationService.php:263-284` (`calculateInitialAmount`) → resta la cuota inicial (`initial_fee` o, si es 0, la que resuelve `initialFeePolicyResolver`, :265-269) y después aplica el ajuste de capital por plazo (:273-283). El fragmento `$amount = original_amount; if (initial_fee > 0) { $amount -= initial_fee; }` que citaba esta línea ya no existe, pero el orden es el mismo: ese resultado entra como `amount` a `performCalculation`, que recién ahí calcula la fianza (comprobado el 2026-12-21).
- `PaymentCalculationService.php:140` → `$guaranteePerMillionFixedMonthly = ($inputs['guarantee_fixed_monthly_percentage'] / 100) * $totalAmountNoFee;`
- `grep -rn "gmf\|GMF\|0.004" Modules/Loans/App/Services/PaymentSchedule/` → **sin resultados**. ⚠ Vale para este motor: el del riel 4 (`app/Services/PaymentPlan/DelegatedOrigination`) sí cobra el 4×1000 sobre la fianza, si la ficha de la entidad lo pide.
- `engine/reference/full-sheet.js` (exploración de Miguel, ya fuera de my-tools: `~/Desktop/CREDITOP/temp/engine`; la hoja verificada 30/30 contra los `.xlsm`) → `guaranteeBase` · `guaranteeCost` · `guaranteeVat` · `guaranteeTax` · `monthlyGuarantee`.

**Y el dato que ordena cuál importa.** En la copia local, `lenders_by_allieds` (994 filas):

| columna | comercios | valores |
|---|---|---|
| `guarantee_fund_percentage` (anticipada) | **338** | 5 % a 36,5 % · moda 13 · 15 · 10 · 12 · 14 |
| `guarantee_fixed_monthly_percentage` | **2** (lender 139) | 0,50 % |
| `administrative_costs_percentage` | **225** | — |
| `life_insurance_percentage` | 48 | — |
| `guarantee_insurance_per_million` | 0 | sin uso |

O sea: **la fianza anticipada es el caso real** (338 comercios) y la mensualizada es una excepción de dos filas. Y `administrative_costs_percentage`, que usan **225 comercios**, **entra a la base de la fianza** — cualquier normalización que lo omita calcula la fianza de menos.

**Qué hacer.**
- **Al transcribir un `.xlsm`**, mirar las tres: si el IVA ya viene en la tarifa, el campo va en 0; el GMF probablemente no se cobra; y si la fianza es mensual, confirmar si es un total repartido o un % por cuota — no son lo mismo.
- **Al normalizar**, el `administrative_costs_percentage` no es opcional: es parte de la base.
- **El IVA al 19 % cableado debería ser un dato con fecha**, no una constante en el código: fue 16 % hasta 2017. Misma deuda que el techo de usura.
- Prototipo con las dos bases (neto y bruto) como opción explícita: la exploración `engine`, hoy en `~/Desktop/CREDITOP/temp/`, sin validar.

### F-79 · El canal del código de compra está APAGADO desde enero de 2026 — si no ves códigos, no es tu bug

**Síntoma:** vas a ejercitar el código de compra en punto de venta (el PIN que el cliente presenta en caja de Alkosto/K-TRONIX/Alkomprar) y no encontrás casos vivos: ninguna solicitud reciente en el estado que habilita el endpoint, ningún código emitido. Se lee como "el ambiente está mal sembrado" o "rompí algo".

**Causa raíz verificada — el canal dejó de emitir, aunque el tráfico sigue entrando.** Medido sobre la copia local de la BD (dump fresco al **2026-07-30**, o sea NO es falta de datos recientes):

| | |
|---|---|
| `purchase_codes` emitidos por mes | oct-25 **6.605** · nov-25 **9.682** · dic-25 1.905 · ene-26 **18** · feb-26 **3** · mar-26 **5** · abr–jul **0** |
| Solicitudes en estado **25** (`Pendiente de facturación`) con lender 68 | 119 en total, la última de **2026-03**; **cero** desde abril |
| Solicitudes de los retail Corbeta (209/210/211) | **siguen entrando**: mar-26 111 · abr 112 · may 56 · jun 68 |
| Estado **26** (`Facturado`) en toda la historia del dump | **10**, todas entre sep y dic de 2025 |
| Dónde terminan las de 2026 | 99 en estado 9 · **85 Canceladas** · 22 Autorizadas (11) · **0 en estado 25** |

Es decir: los comercios siguen originando, pero el camino ya **no pasa por el estado 25**, que es requisito duro del guard del código (ver F-82). Y el ciclo completo (facturar en caja → estado 26) se cerró 10 veces en total.

**Evidencia adicional:** en el mismo período `ecommerce_requests` sólo tiene filas de **jun-26 (22)** y **jul-26 (4)** → el canal ecommerce unificado es reciente y chico. De las 119 solicitudes en estado 25, **118 no tienen `ecommerce_request`**: son del camino clásico de `legacy-application`.

**Qué hacer.** Antes de depurar el código de compra o de sembrar un caso, asumí que **no hay tráfico vivo** y construí el caso a mano por el flujo del QR. Y antes de estimar un reemplazo de proveedor, preguntá **por qué se apagó**: cambiar quién emite el código no arregla un embudo que se corta antes.

**Dónde se corta, afinado (2026-07-31).** No es que las solicitudes no lleguen al estado 25: **llegan con todo listo y no reciben código.** De las 4 solicitudes de mar-26 en estado 25 (todas **Alkosto, allied 209, sucursal 946**), las 4 tienen la secuencia BNPL completa en el flow (`user_request_id`, `bnpl_transaction_id`, `retrieve_quota`, `retrieve_terms`, `acceptance_terms`) pero **sólo 2 tienen fila en `purchase_codes`**. El último código emitido para Alkosto es del **2026-03-02** (279 en total para ese comercio) y la solicitud del **2026-03-13** —la más reciente que alcanzó el estado 25, con `transactionId` presente— **no tiene código ni PIN**. O sea el embudo funciona hasta la puerta del código y ahí muere.

**Por qué la copia local no puede decir POR QUÉ.** Dos límites, los dos verificados:
- La tabla `logs` (donde el cliente de Corbeta escribe `CORBETA - register` / `Corbeta - query`) sólo retiene **2026-06-03 .. 2026-07-19** (1.017 filas) — los casos de marzo quedaron fuera de la ventana. Dato lateral: en esa ventana hay **cero** llamadas a Corbeta logueadas.
- El camino del código **falla sin pasar por `allied_errors_captures`**: con un HTTP 400 y sin seed de `LenderErrorCode` para `App\Actions\Allieds\Corbeta`, `handleException` retorna `void` y `register()` hace `return $apiResponse` **nunca asignada**. *(Corregido el 2026-12-21 leyendo `main`: Laravel lo convierte en `ErrorException`, que sí es `Exception`; `CodeGenerationService::getFromCorbeta` la atrapa, manda un SMS interno y devuelve «Error: …». Antes de eso `register()` ya escribió `Error CORBETA - register` en `logs`.)* Así que la ausencia de filas en `allied_errors_captures` **no prueba** que no se intentó: hay que mirar `logs`.

**Lo que sí muestra `allied_errors_captures`** (retiene desde 2026-01-30): **todas** las capturas relacionadas con Corbeta vienen de `CorbetaCheckoutController::show` — la entrada **ecommerce**, no la del código — y con los códigos de los **casos de prueba cableados** (`CORB006`, `BP20755`, `BP20790`, `BP409XXX3`, `BP50020550`, `SP20754`). Concentradas en los primeros días de **junio de 2026**, que es cuando aparecen las únicas 22 filas de `ecommerce_requests`. Lectura: lo que se ejercitó últimamente es el **checkout ecommerce** (probablemente un barrido de QA), no el camino de caja.

**Estado:** el apagado está medido y es reproducible. La CAUSA (comercial, técnica o de flujo) **sigue sin determinar** y no se puede cerrar desde la copia local: hace falta el log de producción de marzo de 2026, o preguntarle a negocio. Quien lo investigue: mirá primero en `logs` las filas `Error CORBETA - register` de esos días.

---

### F-80 · `bnpl_transaction_id` "ausente en el 100 %" es un artefacto de medir sobre el histórico — hoy SÍ se escribe
> El nodo `bancolombia` ya no existe. Sigue cierto en `main` (2026-12-21): `retrieve-quota` guarda `bnpl_transaction_id` en `lender_integration_flows`, y la emisión del código lo lee de ahí (`purchase-code-lifecycle`). La crónica, en git: `git show 44fa10bb4:context/server/data/flows/findings/doc.md`.

### F-81 · El sandbox del *In Store Billing Code* responde 409 a cualquier dato real, y no ejercita la seguridad
> El nodo `bancolombia` ya no existe. El hecho es del sandbox del banco (leído de su OpenAPI el 2026-07-31), no de nuestro código: compara el body con ejemplos literales, y cualquier otro da `409 BP12700001`. La crónica, en git: `git show 44fa10bb4:context/server/data/flows/findings/doc.md`.

### F-82 · El guard del código de compra está escrito en NEGATIVO y se lee al revés
> **Graduó** → `purchase-code-lifecycle` — el hecho vive allá (el estado 25 **habilita**); la crónica, en git.

### F-83 · El límite de 20 caracteres del `address` de Bancolombia no lo cumple ninguna de las dos fuentes

**Síntoma:** el contrato del *In Store Billing Code* declara `address` con **`maxLength 20`** y lo describe
como "dirección de residencia del cliente". Suena a un detalle de validación; es un bloqueante.

**Medido en la copia local (2026-07-31), las tres fuentes candidatas:**

| Fuente | Filas | Exceden 20 | % | Máximo |
|---|---|---|---|---|
| `allied_branches.address` — **todas** | 1.692 | **1.134** | **67 %** | 134 |
| `allied_branches.address` — sólo Corbeta (24/209/210/211) | 133 | **82** | **62 %** | 86 |
| **Dirección de residencia del CLIENTE** (`fields.id = 44`, «Dirección de Residencia», vía `user_field_values`) | 2.267 | **630** | **28 %** | 90 |

Se creía que se mandaba la de la **sucursal**, que es justo la peor de las tres; el código prefiere la del
**cliente** (campo 44) y usa la de `alliedBranch->address` sólo si falta. Y truncar no es una salida: un ejemplo real de Corbeta,
`«Centro comercial mall plaza, Local A1033, Avenida Kevin Angel entre calles 56 y 57G»` (86 chars), queda
en **`«Centro comercial mal»`** — cortado a mitad de palabra e inservible como dirección. Si Bancolombia
usa ese dato para la factura, además hay consecuencia fiscal.

**Lo que esto cierra y lo que abre.** Cierra la duda de magnitud: **no es un caso borde, es la mayoría**.
Abre la pregunta operativa, que es para el banco y no para nosotros: **¿qué hace Bancolombia con una
dirección de más de 20?** ¿Trunca, rechaza con `SA400`, o el campo es informativo? Sin esa respuesta, las
tres opciones (truncar, mandar la del cliente, mandar la de la sucursal) son igual de arbitrarias.

**Dato lateral útil:** existir un campo propio para la dirección del cliente **con el flujo Bancolombia
como razón de ser** (el field 44 se usa en su aceptación de términos, y el diccionario lo describe "sin
acentos, sin símbolos") es indicio de que el banco espera la del cliente, no la del punto de venta.
Indicio, no confirmación.

**Estado:** ARREGLADO en `main` (`5fc27a96`, 2026-11-13), comprobado leyendo el código el 2026-12-21: al emitir con
Bancolombia, `CodeGenerationService::ajustarDireccion` abrevia el tipo de vía («Carrera» → «Cra») y trunca a 20, con un
log por cada una que corta. La medición de arriba sigue sirviendo para saber cuántas se cortan. Qué hace el banco con
una dirección cortada no se sabe.

---

### F-84 · El `Message-Id` fijo de no-producción SÍ es un UUID v4 válido (y el que no lo es está comentado)
> El nodo `bancolombia` ya no existe. Sigue cierto en `main` (2026-12-21): la constante viva está en `BancolombiaBnpl.php` y es v4; la que no lo es (v1) sigue comentada en `BancolombiaConsumerLoan.php`. No la descomentes. La crónica, en git: `git show 44fa10bb4:context/server/data/flows/findings/doc.md`.

### F-85 · Por el canal ASESOR un comercio Corbeta no cierra ahí: entrega el crédito al celular del cliente
> El nodo `bancolombia` ya no existe. Las piezas siguen en `main` (2026-12-21, leído, no corrido): al elegir Bancolombia, `UserRequestService` arma `/bancolombia/{tipo}/explicacion-de-flujo/{code}` y se la manda al cliente por WhatsApp; el asesor no completa nada. La crónica, en git: `git show 44fa10bb4:context/server/data/flows/findings/doc.md`.

### F-86 · El regreso de una pantalla externa no se puede deducir del `document.referrer`: cross-origin el browser manda sólo el origen

**Síntoma:** en el canal QR, después de la pantalla de autenticación simulada de Bancolombia (mock :8104),
el cliente aterrizaba en **`/login`** — el login de **asesor** (Cognito) — dentro de un canal que es
autogestión pura. La traza del run:

```
05 A /bancolombia/bnpl/start/JNDDQZFECD
06 A /_login-simulado
07 A /login        ← acá no debería estar nunca
```

**Hipótesis descartadas (verificadas contra `origin/main`):**

| se sospechó | se comprobó |
|---|---|
| `loan-info` exige sesión | `layouts/bancolombia/origination-layout.tsx` no tiene loader ni sesión ni redirect |
| el loader manda a login | `GET /bancolombia/bnpl/loan-info/{code}?code=…` responde **200 sin sesión** |
| algún redirect a `/login` en la ruta | en TODO el monorepo sólo hay 3 (`backoffice/logout`, `auth/callback`, y el action de `personal-info`), ninguno alcanzable desde ahí |

**Causa raíz:** el harness deducía el destino de regreso transformando `document.referrer`
(`/start/` → `/loan-info/`). Pero el wizard vive en el puerto `5174` y el mock en el `8104`: **son orígenes
distintos**, y la política default del browser (`strict-origin-when-cross-origin`) recorta el referrer a
**`http://localhost:5174/`, sin path**. El `replace('/start/', …)` no encontraba nada, el destino quedaba
en `/` — y **`/` → 302 `/merchant` → `/login`** (verificado con `curl -D -`). El `/login` no era una falla
del flujo de Bancolombia: era el wizard haciendo lo correcto con una URL raíz.

Ojo con el diagnóstico: el referrer **no llegaba vacío**, llegaba *truncado*. Por eso el guard
`if (!ref)` no saltaba y no había ningún error — sólo un destino silenciosamente equivocado.

**Arreglo:** el retorno se **registra**, no se adivina. El mock expone `POST /_control/retorno {url}` y el
harness se lo dice en cuanto la URL del wizard muestra `/bancolombia/{tipo}/start/{encryptCode}` — ahí
están el código y el producto, exactos. El referrer queda sólo como respaldo y **únicamente si trae
`/start/`**; sin destino conocido la página ya no navega a ninguna parte, avisa.

**Regla general:** cualquier mock que sirva una pantalla en su propio puerto y tenga que devolver el
control al front está en esta situación. El referrer sirve para *loguear*, no para *navegar*.

---

### F-87 · `bin/mock-* start` reusaba el proceso viejo: editabas el mock y seguía sirviendo la versión anterior
> **Incidente cerrado** (resuelto — los mocks nuevos publican huella de código). Crónica completa: `closed.md`.

### F-88 · El front valida cada respuesta del banco con zod, y el runner por consola no lo veía: dos verdes que no se cruzaban
> El nodo `bancolombia` ya no existe. El arreglo sigue: `harness/dev/bancolombia-contract.ts` (`npm run contrato:bancolombia`) valida las respuestas del mock contra los zod del front. La lección también: un verde por consola dice que el backend cierra, no que la pantalla acepte la respuesta. La crónica, en git: `git show 44fa10bb4:context/server/data/flows/findings/doc.md`.

### F-89 · El regreso del banco tiene UNA sola URL y es un despachador: `/bancolombia/{tipo}/redirect`

**Síntoma:** con el retorno apuntado a `loan-info` el primer salto al banco volvía bien, pero el
**segundo** —la clave dinámica al firmar— dejaba al cliente parado en la página del banco.

**Causa raíz (verificada):** el recorrido sale al banco **dos veces** (autenticación al empezar, clave
dinámica al firmar) y el wizard tiene una ruta dedicada para el regreso:
`routes/bancolombia/bnpl/redirect.tsx` y su gemela `loan/redirect.tsx` (`routes.ts:390` y `routes.ts:420`). Su
`clientLoader` lee la sesión del cliente y decide solo:

```
step === 'session'      → loan-info/{code}?code=…      (ecommerce → ecommerce-loan-processing)
step === 'dynamic_key'  → processing/{code}?code=…      (ecommerce → payment-success, y antes POSTea origination)
(fallback)              → loan-info/{code}?code=…
```

Ése es el de BNPL. El de Consumo difiere en ecommerce: en `session` va siempre a `loan-info`. Y en BNPL ecommerce, si
la originación da `BP20753` o `BP20794`, va a `business-error` en vez de `payment-success`.

Que ese despachador exista **es la evidencia de que el banco vuelve siempre al mismo sitio**: si el
proveedor pudiera volver a una pantalla distinta por paso, no haría falta. Apuntar el retorno a una
pantalla concreta funciona por casualidad en el primer salto.

**Arreglo:** el harness registra `/bancolombia/{bnpl|consumo}/redirect?code=…` y deja que el wizard rutee.
Sirve para los dos saltos y para los dos productos sin conocer el paso.

**Estado:** verificado en BNPL (los dos saltos). Ver también F-86 (por qué el retorno se registra en vez de
deducirse del referrer).

---

### F-90 · Las perillas de falla del mock eran GLOBALES: cualquier error terminaba en `no-preapproved`, no en la pantalla de error
> El nodo `bancolombia` ya no existe. **Arreglado en el harness**: `errorEn` limita el `errorCode` a los paths que contengan ese texto (`harness/mock-bancolombia/server.mjs`). La regla: una perilla de falla sin alcance sólo ejercita el primer paso que la toca. La crónica, en git: `git show 44fa10bb4:context/server/data/flows/findings/doc.md`.

### F-91 · Un error de NEGOCIO del banco cancela la solicitud y le dice al cliente «intenta de nuevo» — y `business-error` no existe para autogestión
> El nodo `bancolombia` ya no existe. **Sigue abierto en `main`** (leído el 2026-12-21): con `BP20790` en `retrieve-quota`, `BancolombiaBnplController` cancela la solicitud y `bnpl/loan-info` muestra «Por favor, intenta de nuevo». A `business-error` sólo se llega desde el canal ecommerce. La crónica, en git: `git show 44fa10bb4:context/server/data/flows/findings/doc.md`.

### F-92 · Un 401 del gateway de Bancolombia no trae `errors` → revienta DENTRO del manejador de errores

**Síntoma:** una integración Bancolombia con credencial mal aprovisionada no falla con un error de negocio legible: tira un `Error` de PHP 8 (`Undefined array key "errors"`) **desde el propio `catch`**, así que el mensaje que llega arriba no habla de credenciales.

**Causa raíz verificada.** `Bancolombia::getRequestExceptionCode()` (`app/Actions/Lenders/Bancolombia.php:27`) accede por índice directo:

```php
return $exception->response->collect()['errors'][0]['code'];
```

Todos los errores **de negocio** del banco traen `errors[]` (`SA400`, `BP21000`, `BP12700001`, `SP500`…), así que el acceso parece seguro. Pero el **401 lo emite el gateway, no el servicio**, y su cuerpo tiene otra forma —comprobado contra `gw-sandbox-qa` el 2026-08-04:

```json
{"httpCode":"401","httpMessage":"Unauthorized","moreInformation":"Invalid client id or secret."}
```

Sin `errors`, `['errors'][0]['code']` lanza. Y como lo llama `Integration::handleException()` (`app/Actions/Lenders/Integration.php:82`), la excepción nace **dentro del manejador**, fuera del `try` de la Action.

⚠ **Corrección (2026-12-21, leyendo `main` de los dos monolitos):** `handleException()` sólo busca el código cuando el status es **400 o 409** (`$handleStatusCodes`). Un **401** sale antes, como `ValidationException` (`integration_client_error`) con el mensaje HTTP, así que por ese camino no llega al acceso roto. Lo que sí revienta es un 400 o 409 cuyo cuerpo no traiga `errors`. Y en Laravel no es un `Error` de PHP: es un `ErrorException`, que un `catch (\Exception)` de más arriba sí atrapa.

**No es teórico:** de las 4 credenciales Bancolombia distintas que hay en `lender_allied_credentials` (lenders 68/100), **sólo una** (#1124, `application_name = creditop`) está aprovisionada en el sandbox; las otras tres —incluida la de los 167 comercios `creditop-bnpl`— dan 401. Cualquiera de ellas contra ese host recibe el 401.

**Qué hacer.** `?? null` en el acceso (`['errors'][0]['code'] ?? null`), y que el `null` se trate como "código desconocido". `BancolombiaBillingCode` **no** está afectado: atrapa `\Exception` directo y su `traceFailure()` ya contempla la respuesta sin forma esperada. Los afectados son `BancolombiaConsumerLoan` y `BancolombiaBnpl`, que sí pasan por `handleException`.

**Estado:** A MEDIAS. En `legacy-backend` el `?? null` está sólo en la clase base `Bancolombia` (`4036a5a4`, 2026-08-04); `BancolombiaBnpl` y `BancolombiaConsumerLoan` redefinen `getRequestExceptionCode()` sin él, así que siguen expuestas. En `legacy-application` no se arregló ninguna de las tres. Comprobado leyendo el código el 2026-12-21. La forma del 401 se vio el 2026-08-04 llamando al sandbox con `Client-Id` y `Client-Secret` inválidos. Relacionado: F-81.

---

### F-93 · `displayed_lenders` no es una tabla: es una columna JSON de `profiling_reviews`
> **Graduó** → `profiling` — el hecho vive allá; la crónica, en git.

### F-94 · El webhook `lender-result` no deja huella de recepción: «no llegó» y «llegó y falló» se ven igual
> **Graduó** → `aggregator §la vuelta` — el hecho vive allá; la crónica, en git.

### F-95 · El `response_type` de un lender cambia según el ambiente: verificarlo contra local miente
> **Graduó** → `entities · creditop §invariante 8` — el hecho vive allá; la crónica, en git.

### F-96 · `user_request_records` repite estados y no es cronológico: «la última fila» puede ser anterior al resto

**Síntoma.** Dos problemas que aparecen juntos al reconstruir el historial de una solicitud:

1. El "historial" muestra el mismo estado muchas veces seguidas, así que **contar filas miente** sobre cuántas veces avanzó el flujo.
2. Ordenando por `created_at`, **la última fila puede tener una hora anterior** a otras etapas del flujo. Una línea de tiempo armada así se lee como que la solicitud fue hacia atrás.

**Causa raíz verificada.** La tabla escribe **una fila por cada toque**, no por cada transición: si algo actualiza la solicitud cinco veces sin cambiarle el estado, quedan cinco filas iguales. Y las filas **no están garantizadas en orden de flujo** — hay solicitudes con el estado final registrado antes que estados intermedios (reutilización, backfill, o escrituras fuera de secuencia; no se determinó cuál).

**Evidencia.** La uReq 464168 tiene **cinco filas consecutivas de estado 9** («Formulario de perfil») entre 22:35 y 23:04. Y la uReq 464432 (staging) tiene el estado 8 «Cancelado» registrado a las 10:38 mientras el estado 3 «Seleccionó entidad» está a las 16:29 — el desenlace **antes** de la selección.

**Arreglo.** Dos cosas, y las dos hacen falta:

- **Colapsar estados consecutivos repetidos** al leer el historial. Sin eso, cualquier métrica de "cuántos pasos dio" está inflada.
- **No usar «la última fila» como el evento más reciente.** Si se necesita cuándo ocurrió un estado puntual, buscar ese estado; y si las horas de las etapas no son monótonas, **avisarlo** en vez de reordenar por hora — reordenar esconde el dato y pone la etapa en el lugar equivocado del flujo.

**Estado:** verificado el 2026-08-05 contra dev y staging. Se implementó en el trazador personal (colapso + aviso de no-monotonía), que se borró el 2026-10-13.

---

### F-97 · La BD guarda el documento FINAL, los logs guardan todos los intentos: buscar por cédula puede no encontrar
> **Graduó** → `kyc` — el hecho vive allá; la crónica, en git.

### F-98 · Sin `GRAFANA_TEMPO_ENDPOINT` los logs no llevan `trace_id` — y el span lo abre un middleware con alias, no global

**Síntoma.** Los logs llegan a Loki correctamente pero **sin `trace_id`**, así que no se pueden agrupar las líneas de una misma petición: una traza queda como una lista plana de eventos sueltos. Y en el camino contrario, un `php artisan tinker` que loguea a propósito tampoco lleva trace, lo que hace pensar que la instrumentación está rota.

**Causa raíz verificada.** Son **dos condiciones independientes** y las dos tienen que cumplirse:

1. **El processor que estampa el trace solo se registra si Tempo está habilitado.** `app/Providers/GrafanaServiceProvider.php::configureLogging` envuelve el `pushProcessor` en `if (config('grafana.tempo.enabled'))`, y ese processor es el único que escribe `$record->extra['trace_id']`. Además `initializeOpenTelemetry()` arranca con `if (!$endpoint) { return; }` — **sin `GRAFANA_TEMPO_ENDPOINT` el SDK de OpenTelemetry nunca se inicializa**, así que no hay span y `Span::getCurrent()` no está grabando.
2. **El span de la petición lo abre `App\Http\Middleware\OpenTelemetryMiddleware`**, que está registrado como **alias `'otel'`** en `app/Http/Kernel.php:71` — **no es global**. Una ruta que no lo declare no tiene span, y por lo tanto sus logs no llevan trace aunque Tempo esté configurado. Fuera de una petición HTTP (comandos de artisan, crons, colas) no hay span automático: sólo lo tiene el código que lo abre a mano con `TracerService`, como hacen hoy varios comandos (`app/Console/Commands/LockDevicesPastDueCommand.php`).

**Evidencia.** Verificado el 2026-08-05 con un Tempo local en Docker: con `GRAFANA_TEMPO_ENABLED=true` y `GRAFANA_TEMPO_ENDPOINT=http://…:4318/v1/traces`, un `Log::channel('loki')` desde `tinker` sale **sin** trace, y una petición a `POST api/onboarding/loan-application/update-user-request/{id}` —que sí tiene el middleware, comprobado con `artisan route:list`— sale **con** un trace de 32 hex, recuperable después en Tempo (`GET /api/traces/<id>` → 200, span `POST api/onboarding/phone/register`).

**Arreglo.** Para que los logs sean agrupables hacen falta las dos cosas: el endpoint de Tempo configurado **y** que la ruta pase por el middleware `otel`. El sampler es `AlwaysOnSampler` mientras `grafana.sampling.rate` sea ≥ 1.0 (el default), así que el muestreo no hay que tocarlo.

**El detalle que cuesta una hora.** El endpoint lleva el path: `…:4318/v1/traces`. `OtlpHttpTransportFactory->create($endpoint, …)` usa la URL tal cual y **no le agrega la ruta**, así que con solo `http://host:4318` el `trace_id` igual aparece en los logs (el span existe) pero las trazas se van a un 404 — funciona a medias y no avisa.

**Estado:** verificado el 2026-08-05 contra un Tempo local.

---

### F-99 · `LOG_CHANNEL=stack` en local puede romper el request: el canal incluye `dynamodb` con `ignore_exceptions => false`

**Síntoma.** Se quiere ver los logs de la app en local, se pone `LOG_CHANNEL=stack` (que es el canal que incluye Loki) y empiezan a fallar peticiones que antes andaban.

**Causa raíz.** En `config/logging.php` de `legacy-backend` (en `legacy-application` el `stack` toma sus canales de `LOG_STACK`, por defecto `stderr`) el canal `stack` es `['dynamodb', 'loki']` con **`'ignore_exceptions' => false`**. El canal `dynamodb` usa el `DynamoDbHandler` de Monolog contra la tabla `inertia_logs`, con un `new DynamoDbClient([...])` construido **dentro del array de configuración**. En local no hay credenciales de AWS, así que ese handler falla — y con `ignore_exceptions` en `false` la excepción **no se traga**: se propaga desde la llamada a `Log::`.

**Evidencia.** Leído en `config/logging.php` (canal `stack` y canal `dynamodb`) el 2026-08-05. ⚠ **La consecuencia no se probó**: al detectar la configuración se eligió `LOG_CHANNEL=loki` para evitarla, así que "rompe el request" es la lectura del código, no una observación. La configuración sí está verificada.

**Arreglo.** En local usar `LOG_CHANNEL=loki` (un solo destino, el único que existe ahí). Si se quieren archivo **y** Loki, hay que agregar un canal a `config/logging.php` — archivo versionado del repo de la compañía. En los ambientes desplegados `stack` funciona porque sí hay credenciales de AWS.

**El dato de contexto.** En producción la etiqueta `channel` de Loki tiene **dos** valores (`loki` y `production`), o sea que allá llegan logs por más de un canal — consistente con que `stack` esté activo.

**Estado:** configuración verificada el 2026-08-05; la consecuencia es inferida del código y está sin comprobar.

---

### F-100 · `profiling_reviews.disbursed_lender` tiene TRES escritores: verlo lleno no prueba que llegó un webhook
> **Graduó** → `formalization` — el hecho vive allá; la crónica, en git.
> **En `main`, leyendo el código el 2026-12-21:** los escritores ya son más de diez entre los dos monolitos (la autorización, el panel, los webhooks de varias entidades), y el webhook `lender-result` no es uno de ellos: escribe `displayed_lenders`. La lección es la misma.

### F-101 · `risk_centrals` mezcla dos momentos del flujo: leerla como «la lista de burós» pone ADO en la etapa equivocada
> **Graduó** → `kyc` — el hecho vive allá; la crónica, en git.

### F-102 · Sólo el 13 % de las líneas de log dice a qué solicitud pertenece, y lo dice con tres nombres distintos
> **Graduó** → `architecture §observabilidad` — el hecho vive allá; la crónica, en git.

### F-103 · Una solicitud TRABADA no está «rota» en la BD: sigue en curso, y el estado 10 no significa que el desembolso ocurrió
> **Graduó** → `creditop §invariante 4 · trazador` — el hecho vive allá; la crónica, en git.

### F-104 · El perfilador ML nuevo NUNCA corre en producción (falta la env), y el viejo lleva caído desde el 2026-08-05
> **Graduó** → `profiling §orden del listado` — el hecho vive allá; la crónica, en git.

### F-105 · `user_request_records` NO registra todas las transiciones: los estados 1 y 10 nunca dejan fila
> **Graduó** → `creditop §invariante 4 · trazador` — el hecho vive allá; la crónica, en git.
> **En `main`, leyendo el código el 2026-12-21:** el flujo normal sigue sin dejar fila del 10, pero el cambio de estado desde el panel (`legacy-backend`) y la aprobación manual (`legacy-application`) sí la escriben.

### F-106 · La fila de estado 9 en `user_request_records` se escribe al CREAR la solicitud: no prueba que el formulario se completó
> **Graduó** → `creditop §invariante 4 · trazador` — el hecho vive allá; la crónica, en git.

### F-107 · El vínculo buró↔solicitud NO es un hecho: lo calcula un stored procedure POR FECHA, y sólo cuando alguien lo corre a mano
> **Graduó** → `db-routines` — el hecho vive allá; la crónica, en git.

### F-108 · Hay 14 tablas de LOG en la BD que ninguna herramienta lee — pero sólo 2 sirven para atar a una solicitud
> **Graduó** → `db-routines` § «Las 14 tablas de LOG» · `deceval` — el hecho vive allá; la crónica, en git.
> *(2026-09-21: la mitad de esta graduación no se había completado — el censo y la medición seguían sólo en un nodo de herramienta. Ya está en `db-routines`.)*

### F-109 · El «solo lectura» del `-sql` del trazador dependía del motor, no de su guarda: `INTO OUTFILE` pasaba
> **Graduó** → `connectors/sql/readonly.go` — ARREGLADO, comprobado leyendo el código el 2026-12-21: la guarda frena `INTO OUTFILE` y `DUMPFILE`, con su prueba. El trazador se borró el 2026-10-13; la crónica, en git.
> *(2026-09-21: apuntaba al nodo `trazador`, que se retiró del árbol. El hecho es de la herramienta, no de Creditop, así que su casa es el `CLAUDE.md` que vive al lado de su código.)*

### F-110 · El rotativo (rt=3) NO usa categorías: calcula un PLAZO MÍNIMO y por eso «desaparecen» las cuotas parametrizadas

**Síntoma.** Negocio parametriza los plazos de un comercio —por ejemplo 1, 3 y 6 cuotas— y al cliente le
aparece **sólo la más larga**. Se lee como un error de configuración y no lo es. Reportado en #tech-ops
el 2026-08-03 por **dos personas distintas en el mismo día** («solo le sale a 6 cuotas cuando está
parametrizado a 1, 3 y 6» · «este cliente lo quería a 3 pero quedó a 1»), lo que lo vuelve un patrón y
no un caso.

**Causa raíz** (verificada en código, y confirmada por la dueña de política). El rotativo **no pasa por
el motor de categorías** de rt=2. Tiene su propia cadena en
`application/app/Services/lenders/RevolvingLoanConfigService.php`, y el paso 8 dice literal:

```php
//8. Calcular el plazo mínimo. Dividir el cupo aprobado por la capacidad de pago.
$min_fee_number = ceil($available_amount / $payment_capacity) + 1;
```

O sea: **el plazo mínimo se CALCULA a partir del cupo y la capacidad de pago**, y recorta por abajo las
opciones que el comercio dejó configuradas. Si el cupo aprobado son 6 veces la capacidad mensual, el
mínimo da 6 y las de 1 y 3 desaparecen. El enganche y el FGA, en la misma función, salen de
`creditop_x_profiling_down_payments_fga` por **`multiplier_risk`**, no por categoría.

**Evidencia.** El hilo de #tech-ops del 2026-08-03: *«Rotativo NO tiene categorías»* · *«esas
condiciones se manejaron con reglas duras»* · *«la política de rotativo es estándar para todos, y
dependiendo del riesgo puede arrojar un plazo mín, por eso se le acota»* · *«pero estaba revisando y no
lo pueden ver en redash»*. Y el código: `RevolvingLoanConfigService.php:64` (ingreso), `RevolvingLoanConfigService.php:73` (gastos),
`RevolvingLoanConfigService.php:77` (capacidad), `RevolvingLoanConfigService.php:80` (multiplicador), `RevolvingLoanConfigService.php:86` (multiplicador ≤ 3 ⇒ rechazo), `RevolvingLoanConfigService.php:90-93` (cupo capado por
`lenders.max_rev_credit` y redondeado de a 50.000), `RevolvingLoanConfigService.php:95` (el plazo mínimo), `RevolvingLoanConfigService.php:99-104` (enganche/FGA por
`multiplier_risk`).

⚠ **Y por qué no se puede diagnosticar con los datos**: al 2026-08-07 ni el multiplicador ni la
capacidad de pago se persistían. Hoy los dos monolitos los guardan en la historia del cupo, y `legacy-backend` además
registra cada cálculo en `creditop_x_revolving_credit_calculation_logs` (`a7e1bf06`, 2026-10-01); en
`legacy-application` el rechazo por multiplicador ≤ 3 sigue sin guardarse. Ahí el multiplicador lo calcula `FN_CreditopX_Revolving_Credit_Multiplier` — una función
almacenada **sin fuente en ningún repositorio** (ver el nodo `db-routines`). La frase «no lo pueden ver
en redash» no es una queja: es una consecuencia estructural.

**Arreglo.** Documental, aplicado: el nodo `creditopx` afirmaba que rt=2 y rt=3 comparten «el motor de
categorías» — falso para rt=3, corregido con la fórmula completa. Del lado del producto no se propone
nada: que el plazo mínimo se calcule puede ser exactamente lo que riesgo quiere. Lo que faltaba era que
estuviera escrito, para que soporte no lo persiga como un error de parametrización.

**Estado:** verificado el 2026-08-07 contra el código de `main`. Releído el 2026-12-21: el recorte ocurre
en el backend de los dos monolitos y `min_fee_number` se guarda con el cupo. `legacy-backend` tiene su propio cálculo
(`RevolvingCreditConditionsCalculator`): divide el tope de la entidad (`max_rev_credit`) por la capacidad, trunca y suma 1.
**No verificado**: si el front además filtra.

⚠ **La lección de método**: esta regla no estaba en el código de forma legible ni en ningún doc — estaba
en la **respuesta de una persona en un hilo de soporte**. Las preguntas de #tech-ops son un detector de
huecos de documentación: cuando alguien pregunta «¿por qué el sistema hizo X?», la respuesta suele ser
una regla de negocio que nadie escribió.

---

### F-111 · El webhook de Prami ata SÓLO por `order_id`: si no matchea, la solicitud se queda en «Seleccionó entidad» para siempre

**Síntoma.** «Aprobado por Prami / el cliente ya firmó, pero en Creditop sigue en *Seleccionó entidad*».
Reportado **seis veces en una semana** en #tech-ops (2026-08-01 al 2026-08-04, cuatro personas
distintas). Se ve idéntico a «el agregador no llamó», y no lo es: el agregador llamó y Creditop descartó
la llamada.

**Causa raíz** (verificada en código; el diagnóstico original lo dio un dev en el hilo del 2026-08-02).
`application/app/Http/Controllers/Api/PramiController.php:44-47`:

```php
$transaction = LenderTransaction::query()
    ->where('lender_id', $lender->id)
    ->where('order_id', $request->validated('order_id'))
    ->first();           // ← antes era `firstOrFail()`: LANZABA y no se actualizaba nada
```

El único vínculo es el `order_id`. **No hay respaldo por cliente, documento ni solicitud.** Si el
cliente cotizó dos veces —o si el `order_id` que devuelve Prami no es el de la cotización guardada—
`firstOrFail()` cortaba la transacción entera y la solicitud quedaba intacta (hoy corta igual, pero avisando — ver abajo). Textual del hilo: *«hay dos
solicitudes desde Prami, pero ninguno de los `order_id` que llega coincide con la solicitud del cliente
… por esta razón nunca se actualiza»*.

⚠ **CORREGIDO A MEDIAS en `main`, verificado el 2026-09-16 — y la mitad que queda es la que duele.** Acá el bloque decía `firstOrFail()`; hoy es `first()` más un `if (! $transaction)` explícito que hace `rollBack` y contesta **404 con el motivo** (`application/app/Http/Controllers/Api/PramiController.php:49-56`), y `rejectWebhook` (`application/app/Http/Controllers/Api/PramiController.php:384`) además deja una fila en `logs` con el `order_id` que no matcheó. Lo trajo el commit `68ece53c` *«answer Prami's webhook with the reason it rejected the call»* (CORE-319). **Lo que NO cambió: el único vínculo sigue siendo el `order_id`** (`application/app/Http/Controllers/Api/PramiController.php:45-46`), así que la solicitud se sigue quedando en «Seleccionó entidad». O sea: el fallo dejó de ser MUDO —ahora hay un log y Prami se entera— pero el síntoma que soporte reportó seis veces sigue pasando igual. Y ahora se puede MEDIR cuántas veces: esas filas de `logs`.

**Y dos cosas más que el mismo código revela:**

1. **De acá salen los estados 7 y 20** — los que ninguna etapa del trazador mapeaba (F-105/F-106 los
   dejaron como hueco). El webhook traduce el estado del agregador al nuestro (`application/app/Http/Controllers/Api/PramiController.php:129-133`):
   `No_Completado`→**7** «No terminó proceso» · `Rechazado`→**6** «Negada» ·
   `Aprobado`→**20** «Aprobada no desembolsada» · `Originado`→**11** «Autorizada».
   ⚠ **Meddipay NO usa el mismo mapeo** (antes acá decía que sí): tiene tres estados y no `Originado`, y
   su `Aprobado` va directo a **11** «Autorizada» (`application/app/Http/Controllers/Api/MeddipayController.php:91-93`;
   medido en local el 2026-10-06: el webhook `Aprobado` llevó una solicitud de 3 a 11). O sea que **7 es
   estado de AGREGADOR y 20 sólo de los que separan aprobar de originar (Prami)**, no del flujo
   in-platform: por eso no aparecían en el recorrido de rt=2.
2. **El webhook PISA el monto** (salvo si la solicitud ya está en 11: desde `1ec36b3a`, 2026-10-06, ahí se registra y no se aplica): `'final_amount' => $request->amount` (`application/app/Http/Controllers/Api/PramiController.php:136`). Si hubiera matcheado, el
   valor de la solicitud pasaba a ser el que manda Prami — y en el caso del hilo diferían ($799.000 del
   webhook contra $918.900 de la solicitud). Cuando el `order_id` no matchea, esa discrepancia queda
   invisible; cuando matchea, gana el agregador sin avisar.

⚠ Y el lender se resuelve por **nombre**: `Lender::where('name', 'Prami')->firstOrFail()` (`application/app/Http/Controllers/Api/PramiController.php:42`, releída en `main` el 2026-12-21).
Renombrar la entidad en el admin rompe el webhook entero, en silencio. Es el anti-patrón 3 de
`hardcodes-entidades`.

**Evidencia.** El código citado. El hilo de #tech-ops del 2026-08-02 con el diagnóstico del dev, y seis
reportes del mismo síntoma entre el 2026-08-01 y el 2026-08-04 (Prami ×4, Welli ×1, y uno de firma).

**Arreglo.** Ninguno propuesto: el fallback correcto —¿buscar por cliente? ¿por la última transacción
pendiente?— es una decisión de negocio, porque elegir mal ataría el resultado a la solicitud equivocada.
Lo que faltaba era saber que el síntoma «se quedó en seleccionar entidad» tiene **dos causas
indistinguibles desde la BD**: el agregador no llamó (F-94), o llamó y el `order_id` no matcheó (ésta).

**Estado:** verificado el 2026-08-07 contra `main`. **No verificado**: con qué frecuencia falla el match
en producción — entonces el webhook no dejaba registro cuando `firstOrFail()` lanzaba, y por eso se veía
como si el agregador no hubiera llamado. Hoy cada rechazo deja una fila en `logs` y se puede contar (releído el 2026-12-21).

---

### F-112 · La compuerta de capacidad de endeudamiento NO mira los gastos que declara el cliente, y viene APAGADA por defecto
> **Graduó** → `profiling` — el hecho vive allá; la crónica, en git.

### F-113 · Credifamilia devuelve «APROBADO» con datos VACÍOS cuando la entrada es inválida, y nuestro código lo acepta como pre-aprobado
> **Graduó** → `credifamilia` — el hecho vive allá; la crónica, en git.
> **En `main`, leyendo el código el 2026-12-21:** a medias. `pre-approvals-service` rechaza un APROBADO sin monto; `PreApprovedLenderService` de `legacy-backend` lo sigue aceptando.

### F-114 · El cupo rotativo se calcula DOS veces con motores distintos: el que se muestra no es el que se otorga
> **Graduó** → `db-routines · rotativo` — el hecho vive allá; la crónica, en git.
> **En `main`, leyendo el código el 2026-12-21:** siguen siendo dos motores, pero uno por monolito. `legacy-backend` reemplazó el procedimiento almacenado por código PHP, que calcula el cupo y también lo guarda; `legacy-application` mantiene su cálculo, con otras reglas (rechaza con multiplicador ≤ 3 y redondea distinto).

### F-115 · Un rechazo de cupo rotativo no deja NINGÚN rastro: ni log, ni fila, ni estado
> **Graduó** → `rotativo` — el hecho vive allá; la crónica, en git.
> **En `main`, leyendo el código el 2026-12-21:** a medias. `legacy-backend` deja log y registra cada cálculo (`a7e1bf06`, 2026-10-01); en `legacy-application` el rechazo por multiplicador ≤ 3 sigue sin rastro.

### F-116 · `ctop_debt` descarta las cuotas de los créditos CreditopX por precedencia de `??` en PHP
> **Graduó** → `rotativo` — el hecho vive allá; la crónica, en git.
> **En `main`, leyendo el código el 2026-12-21:** a medias. `legacy-backend` ya suma bien; `legacy-application` sigue igual (`app/Services/lenders/RevolvingLoanConfigService.php`).

### F-117 · Sin fuente de continuidad laboral, el rotativo castiga con 0 puntos — peor que el peor cliente
> **Graduó** → `rotativo` — el hecho vive allá; la crónica, en git.
> **En `main`, leyendo el código el 2026-12-21:** en `legacy-backend` depende de las reglas. Con las reglas base la continuidad no se puntúa; con las propias de la entidad, sin dato sigue dando 0 (`7917d9cc`, 2026-10-24). `legacy-application` usa una función de la base cuyo código no está en los repos.

### F-118 · `category_rules_acceptance`: una clave AUSENTE no es un criterio que pasó, y la misma regla tiene dos grafías
> **Graduó** → `profiling · trazador` — el hecho vive allá; la crónica, en git.
> **En `main`, leyendo el código el 2026-12-21:** a medias. Una clave ausente sigue siendo «no se evaluó». La doble grafía ya no se escribe: los dos monolitos usan `occupation`, y `ocupations` queda en las filas viejas.

### F-119 · `loan_limit` es un cupo «mensual» que nunca se reinicia: la categoría desaparece sola y sin aviso
> **Graduó** → `profiling (y el ejemplo canónico de Confluence-contradicha en context/CLAUDE.md)` — el hecho vive allá; la crónica, en git.
> **En `main`, leyendo el código el 2026-12-21:** ARREGLADO (`b5bf3521`, 2026-10-07). Un comando programado deja el contador en 0 el día 1 de cada mes. Dentro del mes la categoría todavía se puede agotar, y ahora queda un evento.

### F-120 · Un documento CE en el lender 84 SALTA todo el motor de reglas y recibe una categoría fija
> **Graduó** → `hardcodes-entidades` — el hecho vive allá; la crónica, en git.

### F-121 · El pagaré es un PDF congelado y el cliente es una referencia viva: pueden decir personas distintas, y nada lo detecta
> **Graduó** → `deceval` — el hecho vive allá; la crónica, en git.
> **En `main`, leyendo el código el 2026-12-21:** a medias. El pagaré sigue sin guardar el nombre ni el documento del firmante, y nada los compara. Ya existe la auditoría `users_audit` (en `creditop-db-toolkit`), que registra los cambios de los clientes que tenga en su alcance; no se comprobó en qué ambientes está instalada.

### F-122 · El mismo guard de Deceval usa `||` en un repo y `&&` en el otro: en `legacy-application` NUNCA detecta un rechazo
> **Graduó** → `deceval` — el hecho vive allá; la crónica, en git.

### F-123 · El árbol describía 5 repos mientras producción corría 14 servicios
> **Graduó** → `microservicios (+ tools/roots.py)` — el hecho vive allá; la crónica, en git.

### F-124 · El teléfono con prefijo NO estaba corrupto: E.164 es lo correcto. La hipótesis de «acumula prefijos» la refutó el dato
> **Incidente cerrado** (la hipótesis se refutó: era ruido de pruebas en producción). Crónica completa: `closed.md`.

### F-125 · «¿Este comercio es Corbeta?» tiene CUATRO respuestas distintas — no cites una lista única

- **Síntoma:** un comercio entra al flujo Corbeta por una puerta y no por otra; o una consulta/doc asume
  `[24,209,210,211,311]` y los números no cuadran con lo que hace el código.
- **Causa raíz (verificada 2026-08-08):** no existe UNA lista de allieds «Corbeta» — hay al menos cuatro
  que DIVERGEN: `settings.corbeta_allieds` (BD, dump de dev) = `[24,209,210,211]` **con DOS filas
  duplicadas de la misma key** (id 21 y 26); el cutover/redirect ecommerce del monolito agrega el 311
  (Kalley), hardcodeado en `Customer/WoocommerceController` + `Api/BancolombiaController` +
  `Api/EcommerceReplayController` de `legacy-application`; `User.php` en AMBOS repos usa `[209,210,211]` **sin
  el 24**; y `BancolombiaBnpl.php:387` (`$aliadosConPrefijo`) tiene 8 ids.
- **Evidencia:** `SELECT id,code,`key`,value FROM settings WHERE `key` LIKE '%corbeta%'` (2 filas) +
  grep de los cuatro literales con archivo:línea. La tabla completa: nodo `corbeta` §gate.
- **Arreglo:** no hay uno único — al razonar pertenencia, mirá la lista del SITIO exacto que ejecuta.
  Deuda: unificar todo en el setting y borrar la fila duplicada.
- **Estado:** trampa viva.

### F-126 · Reversar un pago RETENIDO revienta: el código busca «PAGO REVERSADO» y la fila se llama «REVERSADO»

- **Síntoma:** desde el admin de cartera, reversar un pago tira **500** (`Attempt to read property "id"
  on null`). Reversar otros pagos del mismo crédito funciona, así que se lee como intermitente.
- **Causa raíz (verificada 2026-08-08):** `application/app/Http/Controllers/Admin/CreditopXPaymentController.php:1676`
  resuelve el tipo con `CreditopXPaymentType::where('name', 'PAGO REVERSADO')->first()->id`, pero en
  `creditop_x_payment_types` **la fila se llama `REVERSADO`** (id 8). `first()` devuelve `null` y el
  `->id` es fatal. No hay `try` que lo cubra: el `catch` del método envuelve más abajo.
- **Por qué parece intermitente:** la línea vive dentro de la rama `if ($payment->paymentType->name == 'RETENIDO')`
  (`application/app/Http/Controllers/Admin/CreditopXPaymentController.php:1675-1676`), o sea **solo los pagos que entraron ANTES de la fecha de corte y todavía no se aplicaron**.
  Las otras dos ramas —ya aplicado (`application/app/Http/Controllers/Admin/CreditopXPaymentController.php:1694-1695`) y ya reversado (`application/app/Http/Controllers/Admin/CreditopXPaymentController.php:1685-1686`)— no tocan el catálogo y andan bien.
- **Evidencia:** `SELECT id,name FROM creditop_x_payment_types WHERE name LIKE '%REVERSAD%'` → una sola
  fila, `8 · REVERSADO`. Y `SELECT payment_type_id, COUNT(*) FROM creditop_x_payments GROUP BY 1` da
  **56 pagos en `payment_type_id=1` (RETENIDO)** en el dump local: el camino es alcanzable, no teórico.
- **Arreglo:** cambiar el literal a `'REVERSADO'` — o mejor, resolver por id contra una constante, que es
  lo que evita que el próximo rename de una fila de catálogo tumbe un flujo de plata.
- **Estado:** vivo en `main` de `legacy-application`. No aplicado: es un repo de la compañía.

### F-127 · La calculadora «por comercio» escribe dos tablas GLOBALES del lender: los comercios se pisan, y a rt≠2 se las borra

- **Síntoma:** un comercio configura el fondo de garantía o el método de pago de una entidad, y al rato
  «se le cambió solo» — o directamente desapareció. Otro comercio tocó la misma entidad, o alguien
  guardó esa pantalla en una entidad que no es rt=2.
- **Causa raíz (verificada 2026-08-08):** la pantalla es
  `admin/aliados/{allied}/entidades/{lendersByAllied}` —por comercio— pero
  `application/app/Http/Controllers/Admin/AlliedLenderController.php:242` y `application/app/Http/Controllers/Admin/AlliedLenderController.php:253` hacen
  `LenderGuaranteeCriteria::where('lender_id', …)->delete()` y
  `PaymentMethodsByLender::where('lender_id', …)->delete()`. **Ninguna de las dos tablas tiene columna
  de comercio**: en BD son `lender_id` + payload, o sea configuración GLOBAL de la entidad. La UI
  promete por-par y el esquema es por-entidad.
- ⚠ **CORREGIDO 2026-08-09 con contexto de negocio + medición.** La primera versión decía «51 comercios
  en riesgo» y **sobreestimaba el daño**. En CreditopX el lender es la **marca blanca del comercio**
  (Pullman → CrediPullman), así que casi siempre lender y comercio son 1:1 y «global por lender» ES
  «por comercio»: medido, **71 de los 74 lenders rt=2 están en UN solo comercio**. El daño 1 solo
  aplica a las **3 excepciones** que sí comparten: `Crediteame` (3 comercios), `DENTIX FINANCIAL
  SERVICES` (2) y una más. El daño 2 no depende de eso y aplica siempre.
- **Dos daños distintos:**
  1. **Pisada entre comercios — solo en los lenders compartidos.** Gana el último que guarde. Con el
     modelo 1:1 no pasa; con `Crediteame` y `DENTIX`, sí.
  2. **Borrado sin reposición** — el `delete()` corre siempre, pero el `create()` está condicionado a
     `$lendersByAllied->lender->response_type == 2` (`application/app/Http/Controllers/Admin/AlliedLenderController.php:243`, `application/app/Http/Controllers/Admin/AlliedLenderController.php:254`). Guardar la calculadora de un
     lender rt≠2 **borra y no repone**. Hay **1 fila de garantía viva de un lender rt=3**.
- **Evidencia:** `SHOW COLUMNS FROM lender_guarantee_criteria` y `… payment_methods_by_lender` → solo
  `lender_id`, sin `allied_id`. `SELECT l.response_type, COUNT(*) … GROUP BY 1` → garantía: 54 en rt=2
  y **1 en rt=3**; métodos de pago: 69, todos rt=2.
- **Arreglo:** es decisión de diseño, no parche — o las tablas ganan `allied_id` (y la config pasa a ser
  por par, como sugiere la pantalla), o la pantalla deja de ofrecerlas por comercio (y pasa a la ficha
  de la entidad, como dice el esquema). Mientras tanto: acotar el `delete()` y sacar el `rt == 2` de la
  condición de recreate, que es el que destruye datos.
- **Estado:** vivo en `main` de `legacy-application`. No aplicado: es un repo de la compañía. **Es
  material obligatorio para quien construya el panel nuevo de configuración** (→ `merchants` §9).

### F-128 · «Lo que recibe el comercio» se calcula con DOS bases distintas según la pantalla, y difieren en el 38 % de las solicitudes

- **Síntoma:** un comercio ve dos cifras distintas del neto que le queda por el mismo crédito según
  desde qué pantalla lo mire. Nadie lo reporta como bug porque cada pantalla es internamente coherente.
- **Causa raíz (verificada 2026-08-09):** la comisión sale de un único accessor,
  `application/app/Models/UserRequest.php:130` (`getCommissionValueAttribute`) =
  `(comission_percentage / 100) × final_amount`. Pero al restarla, las vistas no usan la misma base:
  - `resources/js/components/requests/RequestInfoCard.vue:189` → `final_amount - commission_value`
  - `resources/js/pages/customer/requests/ResponseRequestRegistration.vue:44` → `final_amount - commission_value`
  - `resources/js/pages/customer/corporate/requests/RequestsTable.vue:670` → **`amount - commission_value`**

  `amount` y `final_amount` **no son lo mismo**: `final_amount` es capital + administración **sin** el
  fondo de garantía (`PromissoryNoteService::calculateAmounts`), y `amount` sí lo incluye porque es la
  base de las cuotas (→ `formalization`).
- **Evidencia:** `SELECT COUNT(*), SUM(amount<>final_amount) FROM user_requests WHERE final_amount>0`
  → **30.749 de 81.877 difieren (38 %)**, con una diferencia promedio de ~79.482 y casos en las dos
  direcciones (uReq 412384: `amount` 2.000.000 vs `final_amount` 500.000).
- **Por qué importa más de lo que parece:** el comercio es **el cliente que decide** y en CreditopX es
  **quien puso el capital** (→ `negocio`). La cifra en discusión es exactamente cuánto le vuelve.
- **Arreglo:** definir cuál es la base correcta —es decisión de negocio, no de código— y dejar UNA
  fuente. Hoy ni siquiera hay un método que devuelva «neto del comercio»: la resta se hace en el
  template, tres veces.
- **Estado:** vivo en `main` de `legacy-application`. No aplicado: es un repo de la compañía.

### F-129 · El único cálculo de comisión del código es una tabla de 40 tramos hardcodeada dentro de un export, y falla ABIERTO (comisión cero) fuera de su rango

- **Síntoma:** la comisión de un crédito Corbeta sale en cero, o sale con valores viejos después de
  renegociar el acuerdo comercial. No hay error: la celda simplemente trae 0.
- **Causa raíz (verificada 2026-08-09):** `application/app/Exports/UserRequestsCorbetaExport.php:43`
  define un JSON con **40 tramos** (1.000.000 → 40.000.000, uno por millón) y `application/app/Exports/UserRequestsCorbetaExport.php:172` lo recorre buscando
  el tramo por **igualdad exacta**: `if ($row['monto'] == $millones)`, donde
  `$millones = floor($user_request->final_amount / 1000000) * 1000000` (`application/app/Exports/UserRequestsCorbetaExport.php:170`). Si el monto truncado no
  está en la tabla, `$consumoTotal` **queda en 0** y no hay `else` ni log. Los dos huecos:
  - `final_amount < 1.000.000` → `floor` da **0**, que no está en la tabla → comisión 0.
  - `final_amount >= 41.000.000` → fuera del último tramo → comisión 0.
- **Hoy es LATENTE, no activo:** medido en la copia local, de **27** solicitudes del lender 100 con
  `final_amount`, **ninguna** cae fuera del rango (0 por debajo de 1M, 0 por encima de 40M). Es
  coherente con la regla de producto —consumo es para tickets > 1 millón— así que el hueco se abre solo
  si esa regla se relaja o si suben los topes.
- **El riesgo que sí es estructural** es otro: la tabla es un literal en un archivo de export. Si cambia
  el acuerdo con Corbeta, **nada obliga a actualizarla** y el reporte sigue saliendo con las cifras
  viejas, sin avisar. Es la única fuente de ese número.
- **Contexto:** ese archivo es **el único lugar del código donde se calcula un ingreso de Creditop**
  (Consumo: el total se parte 50/50 con Corbeta; BNPL: 1 % Creditop + 0,5 % Bancolombia). El
  `comission_percentage` configurable por par comercio-entidad **no se usa para cobrar** (F-128 y el
  nodo `negocio`), y la liquidación real la hace otro departamento a mano desde el «Reporte de Recaudo».
- **Arreglo:** sacar la tabla a configuración (o a la BD, junto al resto del acuerdo comercial) y elegir
  el tramo por rango (`>=`) en vez de por igualdad, para que un monto fuera de la grilla no devuelva 0
  en silencio.
- **Estado:** vivo en `main` de `legacy-application`. No aplicado: es un repo de la compañía.

### F-130 · `countries.iso_code_2` guarda el código de TRES letras, y `iso_code_3` está vacío

- **Síntoma:** se manda a un tercero el ISO del país leyendo la columna que «suena» a dos letras y el
  proveedor rechaza el valor, o al revés: se busca `COL` en `iso_code_1` y no matchea nada.
- **Causa raíz (verificada 2026-08-09 contra la copia local):** los nombres están corridos una posición.
  `iso_code_1` trae el **alfa-2** (`CO`, `DO`, `AF`), **`iso_code_2` trae el alfa-3** (`COL`, `DOM`,
  `AFG`) y **`iso_code_3` está vacío en todas las filas**. O sea que el sufijo numérico **no es la
  cantidad de letras**, aunque se lea así.
- **Evidencia:** `SELECT id,name,iso_code_1,iso_code_2,iso_code_3 FROM countries WHERE id IN (1,47,60)`.
- **Arreglo:** no renombrar — hay otro repo con deploy propio que consulta `countries` (el form-service
  lee la fila completa), así que un rename rompe queries ajenas. Lo correcto es documentar la semántica
  donde se use y, si hace falta el alfa-3, leer `iso_code_2` a conciencia.
- **Estado:** trampa viva. Sin consumidor conocido que la sufra hoy, pero cualquier integración nueva
  por país la pisa.

### F-131 · La fila `countries.id = 1` es «Afghanistan» y es el DEFAULT: 155 entidades y 215.844 usuarios apuntan ahí

- **Síntoma:** una consulta por país devuelve entidades o usuarios que no tienen nada que ver, o un
  reporte «por país» sale con un país absurdo.
- **Causa raíz (verificada 2026-08-09):** las columnas `country_id` nacieron con `DEFAULT 1`, y la fila 1
  del catálogo es **Afghanistan** — con `dial_code`, `phone_code`, `locale` y `currency` **vacíos o
  NULL**. Como es el default, «sin definir» y «definido mal» son **indistinguibles**: no se puede saber
  si alguien eligió esa fila o si nadie eligió nada.
- **Evidencia:** `SELECT COUNT(*) … WHERE country_id=1` → **155 lenders · 215.844 usuarios · 0
  comercios**. Los comercios en cero son la clave de por qué hoy es inocuo: el camino vivo resuelve el
  país **por el comercio**, que sí apunta a la fila correcta.
- **Arreglo:** es destructivo y va aparte — cambiar el default obliga a revisar en el mismo cambio las
  consultas con id de país fijo, o el listado de crédito queda vacío. Mientras tanto: **no derivar el
  país del usuario ni de la entidad**; derivarlo del comercio.
- **Ampliación (2026-08-31):** el usuario NO nació siempre así — **hubo un día en que dejó de guardarse
  el país**. Medido sobre los `TEMPORAL USER` de la base compartida: los **1.007** creados entre
  2023-08-01 y **2024-03-18** tienen `country_id = 47` (Colombia); los **19.618** creados desde ese día
  hasta hoy tienen **1**. O sea que el default no es una omisión histórica que nadie tocó: algo cambió el
  18/3/2024 y desde entonces ningún usuario temporal lleva país. Hoy ninguno de los dos caminos que lo
  crean lo seteaba. **En `main` de 2026-11 ya lo hacen los dos**, con el arreglo que se proponía arriba:
  `Onboarding/App/Services/RegisterCellPhoneService.php:436` y `Onboarding/App/Services/UserService.php:191`
  toman el país del comercio donde está parada la persona (`MerchantCountryService`) y **omiten** el campo cuando
  no se puede resolver, así que esa fila sigue cayendo al default 1. Los usuarios temporales viejos siguen en 1.
- **Estado:** vivo. ⚠ Y no confundir con las cifras de otra medición (186 / 364.527): esas son de otro
  ambiente. Las de arriba son de la copia local.

### F-132 · Un «no coincide» de la central en el SEGUNDO nombre/apellido se descartaba como si el campo no se hubiera enviado

- **Síntoma:** un cliente queda guardado con el segundo apellido mal escrito y **no hay ningún error**.
  El crédito avanza, los documentos se firman con ese nombre y la entidad lo acepta. Desde soporte llega
  como «se guardó un usuario solo con un nombre y con un apellido».
- **Causa raíz (verificada 2026-08-13):** `TusDatosService.php:219` decide si un no-match cuenta como
  error. La tolerancia es correcta y deliberada —un cliente puede **no tener** segundo nombre o segundo
  apellido, y entonces el campo no se envía y TusDatos devuelve `match_code = null`— pero estaba escrita
  con comparación laxa: `$matchCode == null`. En PHP **`0 == null` es `true`**, y `0` es el código de
  TusDatos para **«no coincide»**. O sea que «está mal» se descartaba con el mismo silencio que «no lo
  mandé». El `match` de `TusDatosService.php:204` es estricto y sí construye el mensaje «Segundo apellido no coincide»; el
  `if` lo tira.
- **Evidencia:** `SELECT` sobre `kyc_name_checks` en prod (4.874 chequeos de TusDatos desde 2026-07-23):
  **198** validaciones pasaron con un no-coincide declarado — 87 de segundo apellido, 87 de segundo
  nombre, 24 de segundo apellido sin segundo nombre. Caso testigo uReq 523201: `{first_name: 1,
  middle_name: null, first_surname: 1, second_surname: 0}` y `passed = 1`.
- **Arreglo:** `=== null`. **YA EN `main`** — `TusDatosService.php:219`, verificado el 2026-09-18 y releído el 2026-09-29.
  Mergeó primero a `staging` el 2026-08-15 (PR #1098, `eb429dda`; la rama original sobre `main` quedó
  como respaldo y su PR #1082 se cerró), y de ahí llegó. *(La marca `⏳ PENDIENTE DE MERGE` estuvo un
  mes de más.)*
  El manual del proveedor lo confirma desde su lado («Verificación exprés» v1.0, 2025-07-24):
  `0` = **no coincide** (<89,9 % de similitud) y `null` = no proporcionado. No eran lo mismo.
- **Estado:** a medias en `main`, comprobado leyendo el código el 2026-12-21: arreglado en `legacy-backend`; `legacy-application` sigue con la
  comparación laxa (`app/Http/Controllers/Customer/TusDatosController.php:265`). ⚠ **El arreglo NO cierra el agujero**, solo tapa la fuga de la última
  línea de defensa: TusDatos es el ÚLTIMO de la cascada y solo se consulta si Ágil y Mareigua fallan, así
  que para la mayoría de los clientes ese aviso nunca se pide. Ver **kyc** § «El nombre».

### F-133 · Con un solo apellido, el pagaré de Deceval lo registra DOS veces

- **Síntoma:** el pagaré sale con el mismo apellido en primer y segundo apellido. Nadie lo ve hasta que
  Deceval rechaza por conflicto de identidad (`SDL.DA.0439`), al final del embudo.
- **Causa raíz (verificada 2026-08-13; así era):** `DecevalSoap` partía el apellido con
  `Str::before($user->surname, ' ')` y `Str::after($user->surname, ' ')`. En Laravel, **`Str::after` devuelve la
  cadena COMPLETA si no encuentra el separador**, así que con `surname = "LICONA"` salían
  `primerApellido_Nat = LICONA` **y** `segundoApellido_Nat = LICONA`.
- **Evidencia:** comprobado contra el vendor del contenedor: `Str::after("LICONA", " ")` → `"LICONA"`.
  De las 1.574 solicitudes de Credifamilia en estado 11, **37** tienen un solo nombre y un solo apellido.
  Caso testigo uReq 519533: la traza confirma girador creado y pagaré firmado.
- **Arreglo:** `DecevalSoap::splitSurname` saca el primer apellido con `FirstSurname::extract` (conserva las partículas:
  «DE LA TORRE GOMEZ» → «DE LA TORRE» / «GOMEZ») y el segundo es lo que queda, o `''` si no queda nada.
- **Estado:** ARREGLADO en `main` (`941eeacd`, 2026-11-18; entró a `main` el 2026-11-23), comprobado leyendo el código el
  2026-12-21. Los pagarés firmados antes conservan el apellido repetido.

### F-134 · Una línea que no aparece en Loki NO significa que el código no corrió: mirá por qué canal sale

- **Síntoma:** se despliega un cambio, se busca su log en Grafana, no está — y se concluye que el
  despliegue no llegó. La conclusión es falsa y cuesta horas: el código corría, el log no viajaba.
- **Causa raíz (verificada 2026-08-15):** en este repo **sólo `TracerService::log()` fija el canal**
  (`app/Otel/TracerService.php:353`, `Log::channel('loki')`). Cualquier otro `Log::` usa el canal por
  defecto, que depende de `LOG_CHANNEL` del entorno — y varios `.env` del repo lo ponen en `single`,
  o sea un archivo dentro del contenedor. `app/Support/Logging/OnboardingLogger.php` delegaba en
  `Log::getFacadeRoot()`, así que sus eventos (`kyc.*`, `otp.*`) podían no llegar nunca a Grafana.
- **Evidencia:** solicitud 464872 en staging, 2026-08-15 03:09Z. La traza aparece completa —93 líneas,
  todas de `TracerService`, incluidas `Validating identity with AgilData` y `AgilData OK`— pero el
  evento `kyc.name_adoption`, que ese mismo código emite, **no está**. Se leyó como «el arreglo no
  está desplegado» cuando el deploy había terminado 51 minutos antes.
- **Arreglo:** que `OnboardingLogger` fije `Log::channel('loki')` con el mismo fallback de
  `TracerService`, y cae al canal por defecto si falla.
- **Estado:** ARREGLADO en `main` (entró el 2026-09-14, comprobado el 2026-12-21). La regla general sigue valiendo: **antes de
  concluir que un código no corrió por la ausencia de su log, verificá por qué canal sale.** Un log
  que no llega no sólo no informa — desinforma, porque su ausencia se lee como evidencia.

### F-135 · El OTP real de staging no se puede validar: el proveedor manda el SMS y el código no vuelve de la caché

- **Síntoma:** el usuario recibe el SMS, digita el código y la validación responde `NO_PREVIOUS_OTP`.
  Desde afuera parece que digitó mal o que la sesión expiró. **Y el registro del teléfono responde
  `success`**, así que nada avisa en el paso anterior.
- **Causa raíz (verificada 2026-08-15):** `Modules/Onboarding/App/Services/OtpService.php:480` lee el
  código generado desde la caché (`readOtpFromRedis`) en todos los entornos salvo `local`, que tiene
  el atajo `1111`. Si la caché no lo entrega, el flujo aborta con `ONB014_OTP_GENERATION_FAILED` y
  **no persiste la fila de `otps`** — deliberadamente, para no dejar un espejo en `0`. Sin esa fila,
  `validateOtpCode` no encuentra nada y devuelve `NO_PREVIOUS_OTP`.
- **Evidencia:** staging, 2026-08-15 03:48Z. La traza muestra
  `OtpService::sendOtpCode: cache did not deliver the generated code, returning ONB014` y, dos líneas
  después, `Skipping unsigned legal document (no Credifamilia or OTP failed)` — pero el controlador
  igual devolvió `success` («Result contains user, returning success response»).
- **Arreglo:** dos caminos. (a) arreglar la caché de staging; (b) `ONBOARDING_DRIVER_CACHE=fake` junto
  con `ONBOARDING_DRIVER_OTP=fake`: el fake de OTP escribe el código en la caché él mismo
  (`FakeOtpServiceRepository::generateOtp`), así que el paso deja de fallar. ⚠ El driver fake de OTP
  **solo no alcanza**: reemplaza al proveedor, no al `CacheServiceInterface` que `OtpService:42`
  inyecta para leer de vuelta. No aplicado.
- **Estado:** cambió en `main`, comprobado leyendo el código el 2026-12-21: el código ya no se lee de la caché, se le pide al otp-service
  (`decryptOtp`; `2afb9bab`, 2026-08-27), y si no llega el registro del teléfono contesta error, no `success`. El atajo `1111` de
  `local` tampoco está. La causa y el arreglo de arriba describen el código anterior. Falta probarlo en staging. **Rodeo si vuelve a pasar:** un teléfono de `settings.qa_otp_bypass_phones` (código =
  últimos 4 dígitos) sí pasa, porque `OtpBypassService` retorna **antes** del chequeo de fila vacía.

### F-136 · «El voucher todavía no se ha generado» en un lender IMEI no es un error temporal: no lo genera nadie

- **Síntoma:** la solicitud está en **estado 11 «Autorizada»** —el admin lo muestra, Redash lo confirma,
  el cliente recibió sus documentos— y el voucher de desembolso no existe. El mensaje del panel
  («todavía no se ha generado») se lee como *«esperá un rato»*, y esperar no cambia nada. Llega
  reportado como «error de hoy» porque hoy alguien fue a buscar un voucher, no porque hoy empezara.
- **Causa raíz (verificada 2026-08-15):** el voucher se genera en **dos ramas mutuamente excluyentes**, y
  hay lenders que no caen en ninguna. `Modules/Loans/App/Services/LoanAuthorizationService.php:926` calcula
  `$isImeiFlow = lender->path->name === 'IMEI'` y con eso **saltea** `generateVoucher`,
  `updateDisbursedLender` y `completeRequest` (`Modules/Loans/App/Services/LoanAuthorizationService.php:935-951`), difiriéndolos al desembolso. El único lugar que
  los ejecuta después es `handlePostDisbursementSideEffects:591` (`Modules/Loans/App/Services/LoanAuthorizationService.php:611` el voucher), dentro de
  `disburseImeiRequest` — y `Modules/Loans/App/Http/Controllers/Customer/DeviceController.php:104`
  sólo llega ahí si `isSmartPay()`, que es
  `isImeiPath() && lender->id === $smartpayLenderId` —160 en producción, 152 fuera— (`legacy-backend/app/Models/UserRequest.php:257-259`). Un lender con `path_id=2`
  que **no** sea el 160 se cierra por `authorize()`, o sea por la rama que acaba de saltear el voucher.
  El que **saltea** mira el path; el que **ejecuta** mira el id. Es el hardcode de **F-21** visto desde
  producción: allá impedía probar SmartPay fuera de prod, acá deja sin voucher a otro lender real.
- **Alcance real: son CUATRO lenders, no uno** (re-medido en prod el 2026-08-15, independientemente).
  Todos los `path_id=2` que no son el 160 caen en el hueco: **164 CREDIMOVIL** · **162 Crédito Directo
  X** · **187 Crédito Directo X LB** · **172 My tech ya**. El 160 SmartPay es el único cubierto. El
  164 es apenas el 62% del problema; el resto se estaba pasando por alto porque el reporte llegó por
  Credimovil.
  <br>⚠ **Y NO se puede medir con `profiling_reviews.disbursed_lender`**, aunque tiente: esa columna
  se escribe junto al voucher en casi todos los call sites, **pero también** cuando un comercio marca
  la solicitud como desembolsada desde el panel
  (`Modules/Partner/App/Services/UserRequestManagementService.php:34`, `STATUS_DISBURSED = 11`), que
  **no genera voucher**. Medir por ahí exonera al 162 por error: su ratio alto es vía de ingreso
  distinta, no vouchers. La huella en BD del voucher **no existe** — `VoucherService::generateVoucher`
  solo escribe el PDF a S3 y no deja fila; el log `Voucher generated` lo emite el
  `LoanAuthorizationService`, no el service. Confirmar solicitud por solicitud pide listar S3.
- **Evidencia:** prod, lender **164 CREDIMOVIL** (`path_id=2`, `path='IMEI'`, rt=2). Solicitud 528704:
  IMEI registrado 13:55:56, estado 11 a las 13:55:58, `Notifications sent` 13:56:20 — y **ni una línea
  de voucher** en la traza. En Loki prod: `Voucher generation failed` **0 líneas en 24 h** (no falla:
  no se llama), `Voucher generated` 15 líneas en 12 h (los no-IMEI andan) y
  `Voucher generated (IMEI disbursement)` 1 línea (el 160, cuando sí llega). En BD, **999 solicitudes
  del 164 en estado 11 desde el 2026-03-27**: Credimovil no tuvo voucher nunca. **Y sigue vivo:** la
  re-medición del día siguiente dio **1002, con tres entradas de ese mismo día** — no es un incidente
  cerrado que quedó en la historia, es un goteo de ~7 diarias.
- **Arreglo:** que el ejecutor tenga la misma condición que el que saltea — `disburse` bifurcando por
  `isImeiPath()`, o `disburseImeiRequest` sin el 160. **No** agregar el 164 al hardcode: el próximo
  lender IMEI vuelve a caer en el hueco. No aplicado. **Rodeo:** el botón manual del panel (permiso
  `regenerate request voucher`, id 67 en prod, otorgado a 4 usuarios) genera el que falte, de a uno.
- **Estado:** vivo en `main`. La regla que sobrevive al arreglo: **cuando un side-effect se «difiere»,
  verificá que quien lo ejecuta se active con la misma condición que usó quien lo salteó.** Si difieren,
  el hueco no tira excepción ni deja log — y su ausencia se lee como «todavía no».

### F-137 · El comando que siembra las credenciales del SOAP de Credifamilia escribe tres claves que el Action no lee nunca

- **Síntoma (hasta el 2026-12-21):** se corría `credifamilia-consumo:seed-credentials`, contestaba OK, y la radicación
  SOAP fallaba igual por credencial; o andaba, y parecía que el comando había servido.
- **Causa raíz (verificada 2026-08-15):** el comando escribía `credifamilia_consumo_cert`, `credifamilia_consumo_key` y
  `credifamilia_consumo_cert_password` en `lender_allied_credentials.credential`, y el Action lee las del **REST**:
  `app/Actions/Lenders/CredifamiliaConsumo/CredifamiliaConsumo.php:423-424` (`credifamilia_cert` /
  `credifamilia_key`) y `app/Actions/Lenders/CredifamiliaConsumo/CredifamiliaConsumo.php:438`
  (`credifamilia_password`). La siembra era **inerte**.
- **Arreglo:** el comando se borró (`c6df269c`, CORE-562; entró a `main` el 2026-12-21). La credencial se carga en las
  claves que el Action lee: `lender-credential-sources#quien-usa-certificado-y-como-lo-lee`.
- **Estado:** ARREGLADO en `main`, comprobado el 2026-12-21. ⚠ Queda un rastro que confunde: el docblock de
  `app/Console/Commands/TestCredifamiliaConsumoSoapCommand.php:16` todavía dice que el Action lee
  `credifamilia_consumo_{cert,key}`, y una credencial guardada sólo con esos nombres sigue sin leerse. La regla
  general: **la clave de un JSON entre el que escribe y el que lee es un contrato sin compilador**.

### F-138 · `update-user-request` no valida `lender_id`: una entidad ajena revienta con un null, y una regla inventada tira 500

- **Síntoma:** seleccionar una entidad que el comercio **no tiene cableada** no devuelve un error de
  validación sino un 500 de PHP: `Attempt to read property "id" on null` (o `"url_utm" on null`). Y una
  entidad que **sí está cableada pero no salió en el listado** se acepta sin chistar. O sea: el endpoint
  no distingue «no es tuya», «no existe» y «no te la ofrecí» — dos revientan igual y la tercera pasa.
- **Causa raíz (verificada 2026-08-17, contra `main`):** `app/Http/Requests/Customer/UserRequest/UpdateRequest.php:22-38`
  es el FormRequest de la ruta, y **`lender_id` no figura en `rules()`**. Sólo se exige `amount`. Sin
  `exists` ni una regla que ate la entidad a `lenders_by_allied_branches`, el id entra crudo y
  `ListLenderController@updateUserRequest`
  (`Modules/Onboarding/App/Http/Controllers/ListLenderController.php:61-69`) lo pasa al servicio, que
  deshace una relación que vino `null`.
- **Y hay un segundo defecto en el mismo `rules()`:** tres campos declaran `'optional'`, que **no es una
  regla de Laravel** (las reales son `sometimes` / `nullable`). Mientras el campo no venga, no pasa nada;
  el día que alguien manda `ecommerce_request_id`, el request muere con
  `BadMethodCallException: Method Illuminate\Validation\Validator::validateOptional does not exist`.
  Es una validación que sólo falla cuando por fin se usa.
- **Evidencia:** medido contra `local` (`main`) el 2026-08-17 con `harness/dev/case.ts`, comercio
  Amoblando Pullman (sucursal `e9409aff`, 7 entidades cableadas):
  `lender 160` (SmartPay, existe pero no es de ese comercio) → `"id" on null`; `lender 24`
  (Credifamilia, ídem) → `"url_utm" on null`; `lender 999` (no existe) → **el mismo error que 160**;
  `lender 39` (Meddipay, cableada y ausente del listado) → **aceptada**, devuelve modal de autogestión.
  El `BadMethodCallException` se reprodujo mandando `ecommerce_request_id: 123` por curl.
- **Arreglo:** agregar a `rules()` `'lender_id' => ['required','integer','exists:lenders,id']` y, encima,
  una regla que verifique la arista `lenders_by_allied_branches` para la sucursal de esa solicitud —
  que es la que convierte un 500 en un 422 honesto. Y reemplazar los tres `'optional'` por `'sometimes'`.
  **No aplicado:** falta decidir si aceptar una entidad cableada-pero-no-listada es un bug o un permiso
  deliberado (el listado clasifica además de filtrar), y esa respuesta no está en el código.
- **Estado:** vivo en `main`. La regla general: **un FormRequest que no nombra un campo no lo está
  dejando pasar a propósito — no lo está mirando**, y el que revienta después es el que sí lo usa.

### F-139 · En local hay TRES simuladores de centrales apilados, y el de más arriba contesta siempre lo mismo

- **Síntoma:** dictás la respuesta de un buró para una cédula, corrés el flujo, y el backend guarda
  datos que nadie pidió — **siempre los mismos**. Peor: el flujo **termina bien**, así que uno concluye
  «el ingreso no cambia el listado» cuando el ingreso nunca llegó. Con tres corridas variando el
  ingreso 21× salió el mismo `last_payment_value` en las tres.
- **Causa raíz (verificada 2026-08-17 contra `main`, medido en local):** conviven **tres** mecanismos
  y el orden de precedencia no está escrito en ningún lado —
  **drivers fake → `mock_rules` → lambda → red**:
  1. `ONBOARDING_DRIVER_<CENTRAL>=fake` hace que `app/Providers/OnboardingDriverServiceProvider.php:110-139`
     registre un `Http::fake()` que intercepta **en la capa HTTP**, arriba de todo. Gana siempre.
  2. `mock_rules` (MOBA1002, fila en BD) marca `$isMock` sólo si el **teléfono** del usuario coincide
     con su `phone_number` (en local: `3099000000`).
  3. Recién si ninguno aplica, `app/Actions/RiskCentrals/*` evalúa `$useLambdaMock`, que además exige
     `filled(config('services.<central>.mock_host'))` y que el entorno no sea producción.
  4. Desde el 2026-11-27 (`5be16f9c`) hay además un conmutador por cédula y central, `RiskCentralOverrides`, apagado
     si no está `RISK_CENTRAL_OVERRIDES_SCOPE`. Se pregunta antes que 2 y 3: `fail` contesta como proveedor caído y
     `real` saltea los dos.
- **Evidencia:** con `ONBOARDING_DRIVER_AGILDATA=fake` el log trae `kyc.fake.http_drivers_registered`
  y `user_summaries.agildata` queda con `last_payment_value: 2910715` en toda corrida, sea cual sea lo
  dictado. Poniendo los cuatro drivers en `real` y con los `*_MOCK_HOST` cargados, la misma corrida
  devuelve el ingreso dictado (700.000 / 2.500.000 / 15.000.000, uno por caso) y Loki registra
  `Resolved response source` con `source: lambda`.
- **⚠ Un control negativo que NO sirve:** apuntar el `*_MOCK_HOST` a un puerto muerto **no prueba
  nada**. El Action hace `->throw()`, cae al **fixture** y el flujo termina igual de
  rápido. Antes caía en silencio; hoy deja un error en la traza («lambda mock failed, falling back to the local fixture»). La única evidencia válida de que la lambda participó es el log `source=lambda`.
- **Cómo se probaba con la lambda** (desde el 2026-12-17 las centrales las atiende Mimic en local, que se dicta por
  cédula: `harness/CLAUDE.md`): dictar en el admin de Mockoon la respuesta de cada central bajo
  la clave de esa central y una **cédula nueva** (`agildata_<cédula>`, `mareigua_<cédula>`,
  `tusdatos_<cédula>` y la variante de Experian que corresponda); correr
  `register → otp-validate → personal-info`; comprobar en los logs `source=lambda`; y purgar el estado
  del admin al terminar. La cédula debe ser nueva o hay que borrar su fila de
  `risk_central_user_data`, porque esa caché dura un mes y evita la llamada al mock. El teléfono de
  bypass también debe estar libre de usuarios y solicitudes abiertas; su OTP son los últimos cuatro
  dígitos. Para usuarios temporales, `otp-validate` entrega `user_request_id` dentro de
  `errors.payload`. Mockoon acepta JSON roto y lo devuelve con 200, por lo que hay que validarlo antes
  de guardarlo. TusDatos exige `status: "success"`; para CC, la coincidencia se decide mediante
  `data.findings.<campo>.match_code`, donde `0` significa que no coincide.
- **Arreglo:** para ejercitar centrales de verdad en local, los tres tienen que estar alineados: los
  cuatro `ONBOARDING_DRIVER_*` de KYC en `real`, los cuatro `*_MOCK_HOST` apuntando a la lambda, y
  `php artisan config:clear`. **No aplicado en el repo** — es configuración de `.env`, que no se
  versiona.
- **Estado:** vivo en `main`, pero **resuelto por decisión** (Miguel, 2026-08-18): los drivers fake de
  burós quedan **sin usar** y el mecanismo es el lambda, que cubre lo mismo y se dicta por cédula sin
  desplegar. Los de OTP y CACHE siguen en `fake` — el de OTP no pasa por `Http::fake` y el lambda no
  lo reemplaza. Queda migrar los specs del harness que todavía inyectan escenarios de burós para que
  usen la lambda. La regla general: **cuando tres
  mecanismos resuelven lo mismo y ninguno declara su precedencia, el que gana es el que intercepta más arriba** — y como todos devuelven algo
  plausible, la única forma de saber cuál contestó es que cada uno deje su marca en el log.

### F-140 · En local, una entidad rt=1 cuya integración no esté mockeada DESAPARECE del listado sin decir nada

- **Síntoma:** un comercio tiene N entidades cableadas y el listado devuelve N-1. La que falta **no
  sale con «Probabilidad muy baja»** ni con ningún mensaje: no está en la respuesta. Y no es la
  conducta que uno esperaría del rechazo, porque las reglas la **aprobaron**.
- **Causa raíz (verificada 2026-08-17 contra `main`, medido en local):** las entidades `rt=1` se
  autentican contra la **API del proveedor** antes de entrar al listado. En local los hosts apuntaban
  hasta el 2026-12-17 a un mock genérico (`harness` :8099, `{"mock":"lenders-gateway"}`) que respondía **200 a cualquier
  ruta** con un cuerpo genérico. `app/Actions/Lenders/Meddipay.php:239-241` pide algo concreto:
  `if (!$auth || !isset($auth['data']['token']))` → sin esa clave da la autenticación por fallida y la
  entidad queda fuera. El mock contestaba `{"status":"OK","approved":true,…}`: **200 y sin `data.token`**.
- **Evidencia:** Amoblando Pullman (sucursal `03d5dea0`) tiene 7 entidades cableadas y el listado
  devuelve **6**; falta Meddipay (39). En los logs, para esa misma corrida:
  `Resultado de evaluación de reglas para entidad {"lender_id":39,"result":"aprobado"}` y, más
  adelante, `Autenticando con Meddipay {"allied_branch_id":389}` seguido de
  `Fallo en la autenticación con Meddipay`. Las credenciales **existen** (`lender_allied_credentials`
  tiene fila para lender 39 + Pullman), así que no es una fila faltante.
- **⚠ Cómo NO diagnosticarlo:** comparando configuración. Meddipay y Sistecrédito (que sí aparece) son
  idénticas en `lenders`, en `lenders_by_allied_branches` y en `lenders_by_allieds`; ninguna de las dos
  tiene ciudades de cobertura. La diferencia no está en ninguna tabla: está en si el mock sabe
  contestarle a ESA integración.
- **Arreglo:** para probar una entidad rt=1 en local hay que mockear **su** contrato, no alcanzar con
  el gateway genérico. **Aplicado el 2026-12-17** (`b7a7c7ef8`): el mock
  genérico se borró y las entidades las contesta Mimic con el contrato de cada una. Sigue valiendo: **una ausencia en el listado local no prueba
  una regla de negocio** — hay que mirar los logs de la corrida antes de concluir.
- **Estado:** vivo en `main` (comprobado el 2026-12-21): si la integración no contesta lo que se espera, la entidad
  sale del listado sin aviso; en local hoy pasa si Mimic no responde. La regla general: **un mock que responde 200 a todo convierte un fallo de
  integración en una ausencia silenciosa**, que es indistinguible de una exclusión por reglas. Un mock
  que devolviera 404 en las rutas que no conoce haría ruido — y el ruido acá sería la señal.

### F-141 · La pre-aprobación de `rt≠0` la dispara el FRONT, así que una corrida por API no la ejercita

- **Síntoma:** corrés el flujo entero por API —sin navegador— hasta el listado, y concluís sobre qué
  entidades quedaron pre-aprobadas. La conclusión es **incompleta y no avisa**: para la mayoría de las
  `rt≠0` la pre-aprobación **nunca se consultó** en esa corrida.
- **Causa raíz (verificada 2026-08-18 contra `main` de `frontend-monorepo`):** el listado del backend
  devuelve las cards, y es el **loader del wizard** quien dispara una promesa de pre-aprobación por
  entidad elegible contra el microservicio —
  `apps/loan-request-wizard/app/routes/lenders-marketplace/available-lenders.tsx:206`
  (`process.env.VITE_PREAPPROVALS_ENDPOINT`), server-to-server, con streaming por entidad. Sin front,
  ese paso no ocurre: el backend ya devolvió su respuesta y nadie llama al MS.
- **⚠ La excepción que confunde:** **Meddipay (39) SÍ se resuelve en el backend**, inline, dentro de
  `Modules/Onboarding/App/Services/lenders/PreApprovedLenderService.php:453` (`if ($lender->id == 39)`,
  id quemado). Y no es la única: el mismo servicio consulta inline a Sistecrédito (9), Bancolombia (68 y 100),
  Credifamilia (24) y Banco de Bogotá CeroPay (133). Así que una corrida por API **sí** ejercita la consulta de
  ésas y **no** la de las demás.
  Ver una entidad pre-aprobada en una corrida headless no autoriza a suponer que las otras pasaron por
  el mismo camino.
- **Evidencia:** el mock del MS (`harness/mock-preapprovals`, :8095, borrado el 2026-12-17) aceptaba el escenario por petición
  (`?status=`, header `x-mock-status`, `body.force_status`) — y en las corridas headless del
  2026-08-18 **no recibió una sola llamada**, mientras que el mock de integraciones (:8099) sí
  registró el `/User/Login` y el `/CREDITOP/Customer/CreateOrder` de Meddipay.
- **Arreglo:** para validar el MS hay dos caminos: levantar el wizard, o llamar al MS directamente con el
  contrato que el front usa. **Aplicado en el harness:** `make harness-case … PRE=1` replica esa llamada contra el
  servicio de verdad; sin `PRE=1`, la corrida por API la sigue salteando.
- **Estado:** vivo. La regla general: **cuando un paso del flujo vive en el cliente, una prueba
  server-to-server lo saltea sin fallar** — y el resultado se ve completo. Antes de concluir sobre una
  etapa, conviene preguntarse quién la dispara.

### F-142 · Una entidad con host nulo tira el listado ENTERO del comercio, y el síntoma parece «no ofrece nada»

- **Síntoma:** el listado de un comercio devuelve **cero** entidades, teniendo varias cableadas y con
  las reglas aprobándolas. Se lee como un hecho de negocio («ese comercio no ofrece nada»), y es una
  excepción de PHP.
- **Causa raíz (verificada 2026-08-18 en local contra `main`):** `app/Actions/Lenders/Credifamilia.php:69`
  hace `->baseUrl(config('services.credifamilia.host_oauth'))`, y esa clave sale de
  `CREDIFAMILIA_HOST_OAUTH` (`config/services.php:159`), que **no estaba en el `.env` local** (y no figura en `.env.example`). Con la
  variable ausente `config()` devuelve `null` y `PendingRequest::baseUrl()` tira
  `TypeError: Argument #1 ($url) must be of type string, null given`. La excepción **no queda contenida
  en esa card**: se lleva la construcción del listado completo.
- **Alcance medido:** **17 comercios** tienen a Credifamilia (lender 24) cableada en el dump local. En
  todos, el listado revienta igual. Es el mismo modo de falla que ya se conocía para `H2O_API_HOST`
  —donde la variable sí está, apuntando a un puerto cerrado a propósito, y por eso NO rompe—: la
  diferencia entre «apunta a algo muerto» y «no apunta a nada» es un `TypeError` contra un `cURL error`.
- **⚠ Cómo NO diagnosticarlo:** contando entidades. Una herramienta que reporte «0 entidades» sin mirar
  si la respuesta fue un error hace concluir exactamente lo contrario de lo que pasa. `dev/case.ts` lo
  hacía y se corrigió el mismo día: ahora distingue «el LISTADO falló» de «cero entidades».
- **Arreglo:** agregar `CREDIFAMILIA_HOST_OAUTH` al `.env` local (aunque apunte a un host muerto, como
  hace `H2O_API_HOST`), o hacer que el Action tolere el nulo. Lo primero **ya está hecho en local**
  (apunta a `127.0.0.1:9`, a propósito); lo segundo **no está aplicado** y es decisión de quien mantiene el Action.
- **Estado:** el código sigue igual en `main` (comprobado el 2026-12-21): sin la variable, el listado entero cae. En
  el local de hoy no se ve porque la variable está definida. La regla general: **una variable AUSENTE y una variable que apunta a algo
  muerto fallan distinto** — la segunda da un error de red que el código suele capturar, la primera un
  `TypeError` que nadie esperaba y que escala. Cuando se apaga una integración en un ambiente, conviene
  apuntarla a un puerto cerrado antes que borrarla.

### F-143 · Una entidad cableada a la SUCURSAL pero no al COMERCIO tira el listado entero

- **Síntoma:** el listado de un comercio revienta con `Attempt to read property "sort" on null`. No
  falla la card de esa entidad: **falla el listado completo**, y el comercio queda sin ofrecer nada.
- **Causa raíz (verificada 2026-08-18 en local contra `main`):** el listado se arma desde
  `lenders_by_allied_branches` (nivel SUCURSAL) pero el `sort` se busca en `lenders_by_allieds` (nivel
  COMERCIO) — `Modules/Onboarding/App/Services/lenders/LenderProbabilitySortingService.php:27-29`.
  Entonces el código hacía `$lender->sort = $lender_sort->sort;` sin comprobar null, y una entidad
  presente en la sucursal y ausente del comercio devolvía `null` y el acceso a `->sort` lanzaba.
- **Por qué la inconsistencia es POSIBLE:** los dos niveles son tablas separadas y **no hay herencia
  viva** entre ellas — habilitar una entidad copia filas, no las deriva. Nada impide que una sucursal
  tenga una entidad que su comercio no tiene.
- **Evidencia y alcance:** el comercio `Creditop` (allied 24) tiene en sus sucursales tres entidades
  que NO están en `lenders_by_allieds`: **57 (Crédito Claro), 11 (Su+pay) y 52 (Wompi)**. En el dump
  local, **5 comercios** tienen al menos una entidad en esa situación.
- **⚠ Se confunde con F-142.** Los dos se ven igual desde afuera —listado vacío, «el comercio no
  ofrece nada»— y son causas distintas: aquélla es una variable de entorno ausente, ésta es data
  inconsistente. Sólo el mensaje de la excepción los separa, y por eso el runner lo imprime en vez de
  reportar «0 entidades».
- **Arreglo:** en el servicio, tolerar el null. **YA EN `main` de `legacy-backend`** (`b940a5ab`, 2026-09-17) —
  `LenderProbabilitySortingService.php:56` hace `$lender_sort?->sort ?? self::SIN_ORDEN_DEFINIDO` y el
  tracer deja un warning (:71-75). Sigue sin decidirse en los datos si una entidad de sucursal sin fila
  de comercio es válida: hoy queda ordenada al final en vez de romper.
- **Estado:** arreglado en `main` de `legacy-backend` (comprobado leyendo el código el 2026-12-21). **Sigue en
  `legacy-application`**: `app/Services/lenders/LenderProbabilitySortingService.php:36` hace `$lender_sort->sort` sin
  comprobar null. El hueco de datos también sigue. La regla general: **cuando dos tablas describen lo mismo a distinto
  nivel y no hay herencia, la que consulta tiene que tolerar el hueco** — el `->` directo convierte un
  dato faltante de UNA entidad en una caída de TODAS.

### F-144 · Le dictás a TusDatos un rechazo y la solicitud AVANZA igual: el `status` tiene que ser la palabra `success`

- **Síntoma:** se le dicta al mock un veredicto de rechazo (`match_code: 0`) y la solicitud pasa
  lo mismo, guardando el nombre que tecleó el asesor. El mock respondió `200` y con el cuerpo pedido,
  así que todo parece bien.
- **Causa raíz (verificada 2026-08-18 contra `main`, medido en local):**
  `legacy-backend/Modules/Identity/App/Services/TusDatosService.php:172` corta con
  `if ($tusDatos->status !== 'success')` y retorna `errors => null`. Ese `errors` vacío es lo que
  `Modules/Onboarding/App/Services/OnboardingService.php:600-601` lee como **inconcluyente**, no como
  rechazo: sigue con los nombres del formulario y la solicitud avanza. Ninguna otra palabra sirve.
- **Evidencia:** dictando `{"status":"ok", …, "second_surname":{"match_code":0}}` la solicitud 464958
  avanzó y en la traza aparece `TusDatos inconclusive, falling back to form-provided names`. Con el
  mismo cuerpo y `"status":"success"`, la 464960 devolvió `ONB005 / KYC_VALIDATION_FAILED` con
  «Segundo apellido no coincide».
- **⚠ Cómo NO diagnosticarlo:** revisando si el mock contestó. Contestó `200` y el cuerpo llegó
  entero — se puede leer decodificando la fila de `risk_central_user_data`. El problema no es el
  transporte, es una palabra.
- **Arreglo:** dictar `status: "success"`, literal. **Estado:** vigente.

### F-145 · Con cédula colombiana, TusDatos NUNCA compara el nombre como cadena: su veto sale del `match_code`

- **Síntoma:** se le dicta a TusDatos un `nombre_completo` que es de otra persona y la solicitud pasa
  igual. Parece que la validación de nombre no funciona.
- **Causa raíz (verificada 2026-08-18 contra `main`):** para `document_type = 'CC'` el camino termina
  en el bucle de `match_code` de `TusDatosService.php:201-222` y, si ninguno reporta error, retorna
  éxito con **los nombres del formulario** — nunca compara `nombre_completo`. El `verifyCoincidence`
  que sí lo compara (`TusDatosService.php:376`) vive en la rama de **CE**.
- **Evidencia:** solicitud 464963 — Ágil abstenido, Mareigua devolviendo otra persona y TusDatos con
  `nombre_completo` ajeno pero todos los `match_code` en `1`: **ACEPTADA**. El mismo caso con
  `first_name`, `first_surname` y `second_surname` en `0`: `ONB005` (solicitud 464964).
- **⚠ Consecuencia al leer el código:** el arreglo del `0 == null` de CORE-420 vive en ese bucle, no
  en la comparación de cadena — por eso ese rechazo sí se podía probar en local aun cuando la
  comparación de nombre estaba relajada por entorno.
- **Arreglo:** para forzar un rechazo con CC hay que poner `match_code: 0`; dictar un nombre distinto
  no alcanza. **Estado:** vigente.

### F-147 · Una categoría SIN tope de cuotas se comporta como «tope cero»: al mejor cliente no se le puede cambiar el plazo

- **Síntoma:** `fee-number-options` devuelve **lista vacía** con `can_change: true`, y parece que el
  crédito no tiene plazos parametrizados. Del lado del cliente: «puedo cambiar la fecha pero el plazo no
  me ofrece nada».
- **Causa raíz (verificada 2026-08-20 contra `main`):** el filtro por categoría de
  `legacy-backend/Modules/Loans/App/Services/CreditChangeValidationService.php:456` comparaba
  `$feeNum <= $category->max_fee_number` **sin contemplar el NULL**. Una categoría sin tope tiene
  `max_fee_number = NULL`, y en PHP `3 <= null` es **false** —el null se convierte en 0—, así que el
  filtro descarta **todos** los plazos. El efecto queda al revés de la intención: «Segunda oportunidad»
  (tope 6) puede cambiar a 3 o 6 cuotas, y «Premium» —sin tope— no puede cambiar a ninguno.
- **Evidencia:** crédito 465094 en dev (CrediPullman): la línea ofrece `1,3,6,12`, va en la cuota 1 y
  `can_change` es `true`, pero `options` vuelve vacío. `users_category_log` dice que ese cliente resuelve
  a la categoría **12 «Premium»**, cuyo `max_fee_number` es NULL. Comprobado el comportamiento del
  lenguaje aparte: `php -r 'var_dump(3 <= null);'` → `false`. En dev, **58 de 144** categorías tienen el
  tope en NULL.
- **⚠ Cómo NO diagnosticarlo:** buscando datos faltantes. La línea de crédito **sí** tiene los plazos
  parametrizados y el crédito **sí** admite cambios; nada en la respuesta apunta a la categoría.
- **Alcance:** es código compartido, así que afecta **también el cambio de plazo de la app móvil**, no
  sólo al canal de soporte.
- **Arreglo:** `simulatePossibleFees` filtra por el tope sólo si `max_fee_number` no es null: sin tope ya no vacía las
  opciones de plazo.
- **Estado:** ARREGLADO en `main` (`c9911f60`, CRED-154, 2026-08-24), comprobado leyendo el código el 2026-12-21.

### F-148 · A un crédito con la fecha vencida, el menú de fechas ofrece SÓLO opciones que el guardado rechaza

- **Síntoma:** el cliente elige una de las dos fechas ofrecidas y el cambio falla con «la fecha tiene que
  ser de hoy en adelante». Con las dos opciones pasa lo mismo: un menú donde **todo** falla.
- **Causa raíz (verificada 2026-08-20 contra `main`):** `getNextPaymentCycles`
  (`legacy-backend/Modules/Loans/App/Services/CreditChangeValidationService.php:350`, releída el 2026-12-21) tomaba como punto de partida la fecha
  de pago **del crédito** y nunca la comparaba con hoy, así que calculaba «los próximos 5/16/28» a partir de
  una fecha que ya pasó. El guardado, en cambio, exige `after_or_equal:today`.
- **Evidencia:** crédito 412380 en local, con `next_payment_date` en 2026-07-16 (más de un mes viejo):
  ofrecía 2026-07-28 y 2026-08-05, las dos en el pasado. Con el punto de partida anclado en
  `max(fecha del crédito, hoy)` ofrece 2026-08-28 y 2026-09-05; y con fecha futura —el caso sano— el
  resultado no cambia.
- **La otra mitad, también cerrada:** las rutas de la app (`Consumer` y `Customer`) no validaban
  `after_or_equal:today` al guardar, así que por ahí se podía dejar una fecha de pago **en el pasado**. En
  `main` de 2026-11 sólo aceptan una fecha que el crédito ofrece (`isOfferedPaymentDate`), y lo ofrecido
  nunca queda en el pasado.
- **Arreglo:** el ancla es `max(fecha del crédito, hoy)` (PR #1166 del canal de soporte), y las escrituras
  (Consumer, Customer y el bot) ya sólo aceptan una fecha que el crédito ofrece (`isOfferedPaymentDate`). **Estado:**
  ARREGLADO en `main` (`af8ced52`, 2026-08-20, el ancla), comprobado leyendo el código el 2026-12-21: el ancla y la
  validación de entrada.

### F-146 · El mismo cliente con el nombre mal se comporta AL REVÉS según por qué monolito entre

- **Síntoma:** se corrige el comportamiento en el flujo nuevo y el viejo sigue distinto; o un caso
  que se reproduce por un camino no se reproduce por el otro, con la misma configuración.
- **Causa raíz (verificada 2026-08-18 contra `main`):** la misma función, con el mismo nombre y
  leyendo **las mismas claves de `settings`**, devuelve valores opuestos.
  `legacy-backend/Modules/Onboarding/App/Services/OnboardingService.php:1495-1502` retorna `false` al
  agotar los intentos; `application/app/Http/Controllers/Customer/PersonalInfoController.php:502`
  retorna `true`. El llamador es idéntico en los dos. Resultado: el flujo nuevo consulta la fuente
  registral en los dos primeros intentos y frena al tercero; el viejo **rechaza** los dos primeros y
  consulta al tercero.
- **⚠ Y en el flujo viejo el veto de la fuente registral NO EXISTE:** `PersonalInfoController.php:626-650`
  sólo mira el caso de éxito; ante cualquier error escribe los nombres del formulario y guarda. No hay
  rama para `errors`, y después del `save()` no queda ninguna otra validación de identidad.
- **Evidencia:** lectura de código línea por línea. Y el flujo viejo **sigue vivo**: 9.454 líneas/día
  en Loki de producción, con `PersonalInfoController::alliedsLendersValidator` corriendo hoy.
- **⚠ Cómo NO diagnosticarlo:** por logs. La cascada de identidad del monolito viejo **no emite
  ninguno**, así que buscar en Loki una frase del flujo nuevo da cero y parece que ese camino está
  muerto. No lo está.
- **Arreglo:** pendiente, con la decisión de cuál de las dos políticas es la correcta. **Estado:** abierto.

### F-149 · El lambda de mocks cambió y dejó de honrar lo dictado: acepta el POST y sirve datos aleatorios

- **Síntoma:** se le dicta al lambda qué debe contestar una central para una cédula, el POST responde
  `Global variable ... has been set to ...`, y la consulta devuelve **otra cosa**. Aguas abajo el
  síntoma no se parece a la causa: `personal-info` corta con `ONB004 laboral information is required`,
  y uno sale a buscar por qué ese comercio pide información laboral.
- **Causa raíz (medido el 2026-08-18, el mismo día que funcionaba):** el lambda fue **redesplegado
  con otra plantilla** y la nueva ignora las global-vars en la ruta de Agildata. Tres señales, todas
  comprobables en una petición:
  - el `type` de la respuesta pasó de `aorg.asofondos.agildata.domain.AfiliadoDetalladoa` a
    `xorg.asofondos.agildata.domain.AfiliadoDetalladox`;
  - el nombre dejó de ser fijo y ahora es **aleatorio por petición** — la MISMA cédula devolvió
    `Marcellus Dooley` y `Neha Douglas` en dos lecturas seguidas;
  - `GET /mockoon-admin/global-vars` responde `Cannot GET` (el POST sigue aceptando).
- **Por qué además rompe el flujo:** la plantilla nueva trae períodos de cotización viejos (`202510`,
  diez meses), así que el backend calcula `employed: false` y la solicitud no llega al listado.
- **⚠ Lo que hace visible el problema:** confirmar el dictado LEYENDO después de escribir. Sin esa
  comprobación el runner seguía adelante con datos que nadie pidió y el resultado se leía como un
  hecho de negocio. Con ella dice «la respuesta del buró no quedó dictada» y no corre.
- **Causa encontrada (2026-10-07):** no fue un cambio de comportamiento a propósito. El dictado entró
  con el PR #27 del lambda (2026-08-15) en una línea paralela, y el merge `1ed4911` del 2026-08-19 la
  juntó con `main` quedándose con la plantilla nueva («Change mock data») **sin** los
  `{{#if (getGlobalVar …)}}`: conservó el admin API (`index.js`) y perdió la lectura en las rutas. Desde
  el 2026-09-07 el admin API además exige `ADMIN_API_TOKEN` (#48).
- **Arreglo en el repo (mergeado y desplegado el 2026-10-07):**
  [#55](https://github.com/Creditop-SAS/risk-services-mockery-lambda/pull/55) restaura el dictado en Agil
  Data, Mareigua, TusDatos CC y las dos rutas de Experian, y
  [#56](https://github.com/Creditop-SAS/risk-services-mockery-lambda/pull/56) deja el admin API siempre
  encendido con un token fijo y público, `Bearer mock-admin` (Mockoon 9 no arranca el admin API sin
  token). Medido en `9b6r8ticg0…/development`: dictar, leer lo dictado y limpiar funcionan.
- **⚠ Pero qa NO le pregunta a ese lambda.** El workflow del repo despliega en la cuenta
  `697767917359` (`9b6r8ticg0`), y el backend de qa consulta **otro**, `ub79ck0htd…/development`
  (uReq 503352, 2026-10-08: la llamada saliente a Agil Data fue a ese host). Ese lambda sigue con el
  código viejo: admin API 404 y la default de `JUAN CARLOS PEREZ GOMEZ` con períodos `202510`. Lo
  dictado en `9b6r8ticg0` no llega al flujo de qa, y el cliente cae en `employment-info`.
  Se ve en una consulta: `{service_name=~".+"} |= "Llamada saliente" |= "agildata"` dice el host.
- **Arreglado en qa (2026-10-08):** en el secreto `dev/legacy-backend-qa` las 8 claves de host de las
  centrales (`AGILDATA_HOST`, `MAREIGUA_HOST`, `EXPERIAN_HOST`, los `*_MOCK_HOST` y
  `EXPERIAN_OPEN_CUSTOMER_INFO_HOST`) pasaron de `ub79ck0htd` a `9b6r8ticg0`, y se redesplegó
  `legacy-backend-qa`. uReq 503353: la llamada a Agil Data fue a `9b6r8ticg0` y el flujo llegó a
  entidades sin `employment-info`. **dev y staging siguen en `ub79ck0htd`** (sus secretos son
  `dev/legacy-backend` y `dev/legacy-backend-stg`). Volver atrás: invertir el reemplazo y redesplegar.
- **Estado:** vivo en dev y staging. La regla general: **un mock compartido es infraestructura de
  otro** — puede cambiar bajo los pies en mitad de una sesión, y sin read-after-write eso se convierte
  en resultados plausibles y falsos en vez de un error.

### F-150 · El builder de documentos del Rent to Own se elige por id QUEMADO, así que sólo funciona donde el clon quedó con ese id

- **Síntoma:** la entidad Rent to Own firma sus documentos con el payload equivocado y el render muere
  con «Undefined variable» — una firma caída, no un documento con huecos. No se ve venir: el catálogo
  está bien sembrado y las plantillas existen.
- **Causa raíz (verificada 2026-08-22 contra `main`, reproducida en local):**
  `Modules/Loans/App/Services/DocumentGeneration/CatalogDocumentPayloadResolver.php:45-49` mapeaba
  `lender_id => builder` con ids **literales** (`158 => MotaiRentingPayloadBuilder`,
  `205 => MotaiRentToOwnPayloadBuilder`) y caía en silencio al genérico:
  `self::BUILDERS_BY_LENDER[$lenderId] ?? OnboardingPayloadBuilder::class` (así estaba en `main` hasta `32e22122b`).
  Pero **el id del clon NO es estable entre ambientes** — y no es una hipótesis: las migraciones del
  Rent to Own resuelven por `lenders.slug` **justamente por eso**, y su comentario lo dice («en qa el
  clon es el 205»). Medido: al correr esas migraciones en local, el clon quedó con **id 173**.
- **Evidencia:** con `slug = 'rent-to-own'` en id 173, `builderFor(173)` no encuentra entrada y usa
  `OnboardingPayloadBuilder`, que emite claves como `linea_de_credito` / `credit_line`, mientras
  `resources/views/creditopxpdf/lenders/motai/rto/contrato_rto_con_codeudor.blade.php` pide
  `$documento_cliente`, `$documento_codeudor`, `$celular_cliente`. Ninguna coincide.
- **⚠ Lo sabía el propio archivo.** El docblock del resolver traía el TODO (se fue con el arreglo): «cambiar 158 y 205 por los ids
  de PRODUCCIÓN antes de desplegar… Mejor aún: resolver por `lenders.slug`, que sí es estable entre
  ambientes — es lo que ya hacen las migraciones del Rent to Own». O sea: **la mitad del sistema
  resuelve por slug y la otra por id literal**, y el desacople es el bug.
- **⚠ YA OCURRIÓ EN PRODUCCIÓN, un día después de que se agregara el mapa.** `28b2d436` (21-ago):
  «The rent-to-own entry was mapped to 205, the QA id of the lender. Production uses **193**, so the
  resolver fell back to the onboarding builder there and the RTO documents were generated without the
  price breakdown and the non-possessory pledge variables». O sea: documentos emitidos SIN el desglose
  de precio y SIN las variables de la prenda. Y el arreglo fue cambiar `205 =>` por `193 =>` — **el
  mismo mapa quemado con otro número**, así que el próximo ambiente vuelve a romperlo. Medido en
  local, donde el clon quedó con id **173**, ninguno de los dos números aplica.
- **Reproducido de punta a punta (2026-08-22, local, solicitud 465276).** Con el clon en id 173 la
  firma del titular devuelve **500** con `Undefined variable $nombre_cliente` sobre
  `…/motai/rto/contrato_rto_con_codeudor.blade.php`. Agregando **una sola línea** al mapa
  (`173 => MotaiRentToOwnPayloadBuilder::class`) y sin tocar nada más, la misma llamada devuelve
  **200** y el flujo cierra en estado **11 · Autorizada** con el codeudor `formalized`. El id es la
  única variable: eso descarta plantilla, catálogo y datos del cliente como causa.
- **Arreglo: resolver por `lenders.slug`, y está PROBADO** (2026-08-22, en una rama local sin
  commitear). El slug se verificó **idéntico en producción y en local** —`motai-renting`,
  `rent-to-own`—, así que el mapa deja de depender del ambiente. El fallback no cambia: un slug no
  mapeado sigue cayendo al builder de onboarding. Con eso, el flujo completo con codeudor cierra en
  **estado 11** y las tres suites de firma siguen en 19 verdes. Lo que entró a `main` fue otra
  llave, `lenders.product`: un comercio nuevo con el mismo producto trae otro slug y volvía a caer al genérico.
- **Estado:** ARREGLADO en `main` (`32e22122`, 2026-09-10), comprobado leyendo el código el 2026-12-21 (ver F-188).
  La regla general: **cuando una parte del sistema resuelve por una clave
  estable y otra por una inestable, la que manda es la inestable** — y el modo de falla es silencioso,
  porque el fallback devuelve un builder válido en vez de fallar.

### F-151 · La firma del codeudor muere con un 500 opaco porque `OTP_SERVICE_HOST` no está en ningún `.env.example`

- **Síntoma:** `POST /cosigner/signature/otp` devuelve `URV25003 · «Error interno del servidor.»`. Todo
  lo anterior funcionó —el codeudor ve el contrato y sus documentos—, así que parece un problema del
  documento o del token, no de configuración.
- **Causa raíz (verificada 2026-08-22 contra `main`):** la firma del codeudor no usa el OTP viejo del
  monolito sino el **microservicio** (`Modules/AuthV1/App/Http/Clients/OtpClient.php:40`, que hace
  `Http::baseUrl(config('services.otp_service.host'))`). Esa variable la leen cinco archivos y **no
  está en `.env.example`**, así que en un local recién armado es `null`: el cliente queda con base
  vacía, el POST no llega a ningún lado y el error de transporte sube convertido en 500.
- **Evidencia:** en Loki, `Error in OtpClient::post` → `SendOtpService::sendOtpOrchestrator` con el
  stack de `PendingRequest->send()`. `grep -n "^OTP_SERVICE" .env.example` no devuelve nada, y el
  cliente entró a `main` el 2026-08-03 (`feature new services`).
- **⚠ Es la misma clase que F-142, y por eso vale como regla:** una variable de entorno que nadie
  declara no falla al arrancar — falla en el punto más profundo del flujo, con el mensaje menos
  parecido a su causa. Antes de depurar un 500 en un camino que estrena microservicio, comprobá que su
  host esté definido.
- **Arreglo:** en local, apuntarla a Mimic, que atiende el OTP (`make harness-mimic USE=local` la escribe en el
  `.env`; el `mock-bureaus` que servía esas rutas se borró el 2026-12-17); el contrato es mínimo — **2xx con `success: true`**, ya
  que el id del OTP lo crea este backend (`SendOtpService.php`, `$otp->id`) y los tiempos caen al
  fallback de config. En el repo de la empresa faltaría declararla en `.env.example`. **Estado:** vivo
  en `main`.
- ⚠ **El código ya no se puede leer de la BD:** la fila de `otps` guarda el literal
  `delegated-to-otp-service` en vez del código. Quien valide en local depende del mock o del bypass de
  QA por teléfono de `ValidateOtpService`.

### F-152 · El Rent to Own no tiene documentos para quien NO necesita codeudor, y el síntoma cambia según el ambiente

- **Síntoma:** dos caras de la misma causa, y ninguna falla con error. En qa/prod, el cliente del Rent
  to Own **firma un contrato de renting** —arrendamiento sin opción de compra, lo contrario del
  producto que compró—. En un local armado sólo con las migraciones del repo, **no se genera ningún
  documento del producto**: el flujo sigue como si la entidad no tuviera catálogo, por el camino de siempre
  (`generateLegacyDefaultPathDocuments`: consentimiento, pagaré y plan de pagos genéricos).
- **Causa raíz (verificada 2026-08-22 contra `main`):** `lender_signing_documents` se consulta por
  rama —`SigningDocumentResolver::resolveForPolicy()` hace `where('requires_cosigner', $requiresCosigner)`—
  y del Rent to Own **sólo existe la rama `true`**. La migración que la siembra
  (`2026_08_20_120000_seed_rent_to_own_cosigner_documents`) lo declara en su cabecera: *«legal entregó
  únicamente las versiones con deudor solidario… ES UN HUECO CONOCIDO»*, y agrega que **no todas las
  categorías del RTO piden codeudor** — la que se llama justamente «Codeudor» está en
  `requires_cosigner = 0`.
- **Evidencia:** medido en local, el catálogo del clon tiene cinco filas y **todas** en la rama con
  codeudor (`lease_agreement`, `cosigner_agreement`, `promissory_note`, `chattel_mortgage`,
  `payment_schedule`), mientras el renting del 158 tiene las **dos** ramas pobladas. Y el nodo
  `codeudor` ya dice qué pasa con una rama vacía: `SigningDocumentResolver` devuelve vacío, no se
  difiere, no se re-renderiza — **la ausencia de configuración ES el fallback**.
- **⚠ Por qué los dos ambientes difieren:** la rama falsa de qa/prod la pobló
  `2026_08_18_120000_copy_renting_config_to_rent_to_own_lender`, que **no existe en ninguna rama ni
  commit** del repositorio. Es la segunda pieza de la config del RTO que puso una migración fantasma
  (la otra es la calculadora). **Consecuencia práctica: lo que valides en un ambiente no predice el
  otro, y ninguno se reconstruye desde el código.**
- **⚠ MEDIDO EN PRODUCCIÓN el 2026-08-22, y es peor que el hueco: `main` no describe lo que corre.**
  El ledger de migraciones de prod para esta entidad **diverge del repo en las dos direcciones**.
  Corrieron dos que no existen en ninguna rama ni commit (`..._copy_renting_config_to_rent_to_own_lender`
  del 18-08 y `..._set_rent_to_own_calculator_to_weekly_terms` del 19-08) y **no corrió ninguna de las
  dos que sí están en `main`** (`..._seed_rent_to_own_cosigner_documents` y
  `..._set_motai_payment_schedule_template`, ambas del 20-08) — aunque las filas de la rama con
  codeudor **existen igual**, escritas el 20-08 16:39. O sea que la configuración del Rent to Own en
  producción **no la produjeron las migraciones del repositorio**, y leer `main` para predecir prod
  lleva a la conclusión equivocada con toda la confianza.
- **⚠ Lo que en prod PARECE este hallazgo y NO lo es.** La solicitud `533540` tiene sus cinco
  documentos firmados y sus filas de catálogo salen de ramas distintas —el contrato y el pagaré
  apuntan a la rama SIN codeudor—, lo que se lee como «firmó el documento equivocado». **No lo es:**
  ese vínculo es sólo rastro (**F-154**), y el conjunto generado prueba lo contrario — incluye
  `chattel_mortgage`, que existe **únicamente** en la rama con codeudor, así que el resolver devolvió
  la rama correcta. Antes de escalar un caso así, mirá **qué tipos** se generaron, no a qué fila
  apuntan.
- **Dos personas ya cayeron en la categoría del hueco** (la 235, que se llama «Codeudor» y tiene
  `requires_cosigner = 0`) de 21 que pasaron por la entidad, y ninguna solicitud del Rent to Own llegó
  todavía al estado 11. O sea: **la trampa está armada y aún no cobró** — que es la ventana para
  cerrarla.
- **Arreglo:** definir las versiones sin codeudor de los documentos, o cerrar la categoría que no lo
  pide. Es decisión de negocio y legal, no de código. **Estado:** vivo en `main`, declarado por la
  propia migración, **y con evidencia en producción**.

### F-153 · Una regla de categoría con tarjetas revienta LEYENDO el buró, no evaluándolo — y el mismo archivo sí se protege en otros tres lugares

- **Síntoma:** la evaluación de categoría muere con `Undefined array key "status"` y el flujo reporta
  un error de cupo (`QUOTA_CHECK_ERROR`). Parece que el usuario no califica, o que el motor de cupo
  está roto; en realidad nunca llegó a decidir nada.
- **Causa raíz (verificada 2026-08-22 contra `main`):**
  `legacy-backend/Modules/Loans/App/Services/LenderUserCategoryService.php:1877` y `legacy-backend/Modules/Loans/App/Services/LenderUserCategoryService.php:1880` leen
  `$creditCard['status']['account']['businessAccountStatus']` y
  `$creditCard['status']['payment']['businessBureauEvent']` con **acceso directo**, sin `isset`. El
  guard existe sólo para la clave externa (`legacy-backend/Modules/Loans/App/Services/LenderUserCategoryService.php:1867` chequea `creditCard`), y el comentario declara la
  intención: *«Lógica de producción: acceso directo»* — se asume que el buró real siempre trae esa
  forma. Un datacrédito con la forma corta (sólo `quotaAvailable`, o un payload recortado) tumba la
  regla antes de evaluarla.
- **⚠ Lo que lo vuelve un hallazgo y no una preferencia de estilo:** el **mismo archivo** lee ese
  payload **defensivamente en tres lugares** (`legacy-backend/Modules/Loans/App/Services/LenderUserCategoryService.php:1775-1776` con `?? []`, `legacy-backend/Modules/Loans/App/Services/LenderUserCategoryService.php:1939-1944` con `isset`) y directo en
  uno solo — y el directo es el que corre para las reglas de categoría (`legacy-backend/Modules/Loans/App/Services/LenderUserCategoryService.php:905`,
  `$criteria['credit_cards']`). O sea que la robustez del archivo depende de por qué camino entraste.
- **Evidencia:** inyectando `creditCard: [{quotaAvailable: 5000000}]` el cupo del codeudor falla con
  ese error; inyectando la forma larga que usa el propio harness (`status.account` + `status.payment`
  + el vector de comportamiento) devuelve `{"cosignerStatus":"approved","eligible":true}` sin tocar
  ninguna otra cosa.
- **⚠ Y los tests no lo cubren:** los de elegibilidad del codeudor **mockean el motor de cupo**
  (`shouldReceive('getCosignerQuota')`), así que prueban la máquina de estados y este camino nunca se
  ejercita. Su rojo o su verde no dicen nada de esto.
- **Arreglo:** para PROBAR, inyectar el buró con la forma completa. Para arreglar de verdad haría
  falta que la lectura sea tan defensiva como los otros tres puntos del archivo — código de la empresa.
  **Estado:** vivo en `main`.

### F-154 · El rastro de un documento firmado apunta a la fila de catálogo equivocada: la busca de nuevo, y sin la rama

- **Síntoma:** en `user_request_signing_documents`, los documentos de una misma solicitud referencian
  filas de `lender_signing_documents` de **ramas distintas** —unas con codeudor y otras sin—, lo que
  se lee como que el cliente firmó un juego mezclado. En una entidad cuyas dos ramas tienen plantillas
  de productos distintos, se lee como que firmó el contrato equivocado.
- **Causa raíz (verificada 2026-08-22 contra `main`):** la generación y el registro resuelven la fila
  **dos veces y con criterios distintos**. `DocumentSigningService` pide
  `SigningDocumentResolver::resolveForSigner()`, que sí filtra por rama, y genera cada documento con el
  `template` de la fila resuelta. Pero después `SigningDocumentRecorder::record()` **no recibe esa
  fila**: la vuelve a buscar en `catalogEntryId()` por `(lender_id, signer_role, document_type)`
  —**sin `requires_cosigner`**— y cierra con `->value('id')` sin `orderBy`. Cuando un `document_type`
  existe en las dos ramas, esa consulta es ambigua y se queda con el id más bajo.
- **Evidencia:** solicitud `533540` en producción. Los tres tipos que existen en **ambas** ramas
  (`lease_agreement`, `promissory_note`, `payment_schedule`) quedaron apuntando a las filas de la rama
  sin codeudor —ids 12, 13 y 14, más bajos— y los dos que existen **sólo** en la rama con codeudor
  (`cosigner_agreement`, `chattel_mortgage`) apuntan bien. Que `chattel_mortgage` se haya generado
  **prueba que el resolver devolvió la rama con codeudor**: no existe en la otra.
- **⚠ Qué está mal y qué no.** El documento entregado es el correcto —lo elige la fila resuelta, no
  esta consulta—. Lo que queda mal es la **evidencia**: en un flujo de firma electrónica, la fila que
  dice de qué configuración salió cada documento firmado apunta a otra. El propio docblock declara el
  alcance («el vínculo sirve para trazar, no para decidir»), así que el defecto no es de diseño sino de
  que la búsqueda quedó por debajo de lo que el catálogo pasó a poder expresar cuando se le agregó la
  rama.
- **Reproducido en local y medido en prod (2026-08-22).** Corriendo la consulta **tal cual** contra
  Motai Renting —que tiene las dos ramas— devuelve dos filas y el `LIMIT 1` implícito se queda con la
  de la rama sin codeudor. En producción, **18 documentos firmados** de solicitudes **que sí tienen
  codeudor** apuntan a filas de la rama sin codeudor: 15 de Motai Renting y 3 del Rent to Own. O sea
  que no es un caso raro del producto nuevo — **es todo el que tenga catálogo con las dos ramas**.
- **⚠ Modo de falla silencioso y con sesgo:** no hay error, y como gana el id más bajo, **siempre**
  pierde la rama que se sembró después. Toda entidad cuyo catálogo haya crecido en dos tandas tiene el
  mismo sesgo.
- **Aislado con un A/B local (transacción revertida, catálogo sembrado en las dos ramas como lo tiene
  prod):** con `main`, el rastro sale de la rama sin codeudor (`contrato_renting_sin_codeudor`); con el
  filtro agregado, sale de la correcta (`contrato_rto_con_codeudor`). Mismos datos y misma solicitud —
  **lo único que cambia es el código**, lo que descarta config y datos como causa.
- **Arreglo:** pasarle al recorder la fila ya resuelta, o agregar `requires_cosigner` al filtro. Ojo con
  el atajo de recalcular la política dentro del recorder: **evaluarla es caro** (corre reglas y consulta
  centrales) y la generación ya la paga una vez. Código de la empresa. **Estado:** vivo en `main`.

### F-155 · Quién es SmartPay se decide en CUATRO lugares y fuera de producción no coinciden: una entidad tiene la originación y otra el branding

- **Síntoma:** el canal SmartPay no se puede probar entero fuera de producción y no se ve por qué. La
  entidad que salta el AML y firma el acuerdo de bloqueo **no es** la que manda el correo con la marca
  SmartPay. Cada mitad funciona, así que ninguna prueba falla — simplemente nunca coinciden.
- **Causa raíz (verificada 2026-08-22 contra `main`):** la identidad del canal está resuelta con un
  literal por entorno, repetido en cuatro sitios, y **dos de ellos no dicen lo mismo**:

  | dónde | producción | fuera de producción |
  |---|---|---|
  | `config/lenders.php` (`smartpay_lender_id`) | 160 | **153** |
  | `app/Models/UserRequest.php` (`isSmartPay()`) | 160 | **152** |
  | `Modules/Onboarding/App/Services/BackDoorService.php` | 160 | **152** |
  | `Modules/Onboarding/App/Services/BackDoorUserService.php` | 160 | **152** |

  `Lender::isSmartpayChannel()` lee la config (**153**) y gatea el branding del mailer; `isSmartPay()`
  usa **152** y gatea la originación distintiva —salto de AML, acuerdo de bloqueo, desembolso
  diferido—. En producción los cuatro dicen 160 y el problema no se ve.
- **Evidencia (corrido en local, no deducido):** con `APP_ENV=local` y las dos entidades de path IMEI
  que trae el dump, `isImeiPath` es verdadero para las dos, pero `isSmartPay` sale **sí para la 152 y
  no para la 153**, mientras `isSmartpayChannel` sale **al revés**. O sea que **ninguna de las dos es
  SmartPay entera** fuera de producción.
- **⚠ Los números no son inocuos: en producción nombran entidades VIVAS y ajenas.** Medido el
  2026-08-22 en prod: la **152 es Refurbicredit** y la **153 es Crediemo**, las dos con desembolsos, y
  ninguna con path IMEI. La seguridad de todo esto descansa en que `app()->environment()` no se
  equivoque nunca, y **eso no está afirmado en ningún lado**. Lo que cuelga de esa identidad no es
  cosmético: `ContinueUserFlowController::confirm` **se salta el AML de TusDatos** cuando
  `isSmartPay()` es verdadero.
- **⚠ Y el comentario del código dice otra cosa que el código.** Junto al guard se lee «IMEI path skips
  AML validation», pero el guard es `isSmartPay()`, que exige **path IMEI *y* el id mágico**. Una
  entidad con path IMEI que no sea ese id **sí** corre el AML. Quien lea el comentario y no la función
  concluye al revés.
- **⚠ Esto SUPERA a F-21, que quedó viejo.** F-21 decía que fuera de producción `isSmartPay()` era
  siempre falso y que la originación distintiva estaba muerta. Se arregló el 2026-08-19 (el propio TODO
  del código cuenta que reventaba `confirm` al leer `expedition_date` en usuarios temporales), pero el
  arreglo **replicó el condicional con un número distinto al de la config**, que es como nació esta
  divergencia. El TODO ya nombra la salida correcta: sacar el id a configuración en vez de repetirlo.
- **Arreglo:** una sola fuente —la config que ya existe— y que los cuatro sitios la lean. Hay además dos
  literales fijos en 160 en todo ambiente, que fuera de producción no son SmartPay:
  `app/Console/Commands/ReminderCreditopXRequestsCommand.php:41` y, en `legacy-application`,
  `app/Models/CreditopXPrincipalPaymentType.php:30`. Código de la
  empresa. **Estado:** vivo en `main`.

### F-156 · Un bloqueo de dispositivo que falla se reintenta para siempre y escribe una fila por intento: la garantía por hardware no se ejerce y nadie se entera

- **Síntoma:** ninguno. El cron de mora informa «Dispatched N device locking jobs» todos los días y
  termina bien. No hay error, ni alerta, ni estado que quede en rojo — sólo una fila más en
  `device_locks`. Del lado del negocio, un equipo en mora que el sistema cree estar bloqueando y no
  bloquea.
- **Lo que SÍ está verificado contra `main`:** `failed` no está en **ninguna** de las dos listas que
  deciden si hay que actuar. El cron (`LockDevicesPastDueCommand`) excluye los productos con
  un `openDeviceLock` (`['pending','locked','unlock_failed']`; al medirlo era `['locked','pending']`), y `activeDeviceLock` (`app/Models/UserRequestProduct.php:63`)
  considera activo sólo `['locked','unlock_failed']`. Un lock en `failed` no aparece en ninguna, así
  que **el producto vuelve a ser elegible al día siguiente**. Y el job **crea** la fila
  (`DeviceLock::create`), no la reutiliza.
- **⚠ PERO EL MECANISMO DE LA MULTIPLICACIÓN NO ESTÁ CONFIRMADO, y conviene saberlo antes de
  «arreglarlo».** Se intentó reproducir en local y **no se reproduce**: partiendo de cero, tres
  corridas del cron dejan **una** fila, no tres — con la cola en `sync` y también montando una cola
  asíncrona de verdad. Un intento fallido quema ~10 ids de auto-incremento (= `MAX_TRANSIENT_RETRIES`),
  o sea que los reintentos **sí** crean filas, pero se revierten y sobrevive una sola. En producción
  sobreviven todas, y **por qué difieren sigue abierto**. **Medido en producción, y NO es una carrera:** las filas
  de un mismo equipo salen **2 por día, separadas ~12 segundos, a la misma hora, todos los días** —
  secuenciales, no concurrentes. O sea que hay **dos multiplicadores encadenados**: el cron despacha
  **un job por fila del histórico de mora, no por solicitud** (medido: con 3 filas imprime
  `Dispatched 3`), así que un atraso de N días dispara N jobs; y como `failed` no excluye, **eso se
  repite cada día**. Lo que queda sin explicar es por qué en local esos N jobs dejan **una** fila y en
  producción dejan N.
- **Evidencia (medido en producción el 2026-08-22):** las proporciones lo delatan solas —
  `locked` va 1 fila por producto y `unlock_failed` también, pero `failed` va **323 filas sobre 41
  productos**, casi 8 por equipo. Repartidas por día: un producto acumuló **18 filas en 9 días
  seguidos** y otros dos vienen fallando **desde el 24 de junio**. Y lo que importa: **40 de esos 41
  equipos NUNCA llegaron a bloquearse** — ni una sola fila `locked` en toda su historia.
- **⚠ La consecuencia no es la tabla, es el producto.** El canal existe porque el celular ES la
  garantía y la cobranza se ejerce por hardware. Para esos 40 equipos —todos en mora, porque el cron
  sólo mira `days_past_due >= 8`— esa garantía **no se está ejerciendo**, y el reintento diario da la
  apariencia contraria: el sistema hace algo todos los días.
- **⚠ Y contamina cualquier conteo sobre `device_locks`.** Contar filas por estado no cuenta
  dispositivos: hay que contar `DISTINCT user_request_product_id`. Con filas, `failed` parece el
  estado más común del sistema; con dispositivos, es una minoría chica y atascada.
- **Lo que local SÍ permite** (sembrando a mano el ledger de mora `creditop_x_requests_history` —que en
  producción escribe **`legacy-application`**, no legacy— y con el mock del MDM al que se le puede **dictar el
  fallo**): ejercitar los tres comandos de punta a punta. El bloqueo y el desbloqueo funcionan y dejan
  **una** fila. Lo que no se puede reproducir ahí es la multiplicación.
- ⚠ **Un intento de arreglo que NO prosperó, anotado para que nadie lo repita:** reutilizar la fila
  `failed` en vez de crear una nueva. Medido en local con el A/B completo, **no cambia nada** —las dos
  ramas dejan una fila— porque local no reproduce el problema. **Arreglar esto a ciegas es escribir
  código que no se puede validar**; primero hay que entender por qué producción difiere.
- **⚠ POR QUÉ FALLAN — y la respuesta NO estaba en los logs, estaba en la base.** El job persiste la
  respuesta del proveedor en `device_locks.api_response`, así que la causa de cada fallo se consulta
  con SQL en vez de rastrear Loki. Las 323 filas la tienen. **Antes de ir a los logs por un job que
  falla, mirá si el job guardó la respuesta.**
- **⚠ El «40 equipos» necesita triaje: 13 son de un comercio de PRUEBA.** El comercio 292 «Comercio
  Prueba» aporta 13 equipos y 60 filas, y **no tiene `trustonic_tenant_key`** — el proveedor contesta
  «X-Lb-Tenant-Id header is required». (En el código de hoy el job sale antes si falta el tenant,
  sin crear la fila.) O sea que hay datos de prueba en producción generando carga
  diaria y ensuciando cualquier métrica del canal. **Los equipos reales son 28, en 6 comercios.**
- **Y de esos 28, la causa NO es una sola** — son dos familias que se arreglan en lugares distintos:

  | causa | de quién es | equipos reales |
  |---|---|---|
  | el equipo está en otro estado (`DEVICE_INVALID_STATE` / *State transition*) | del proveedor / del equipo | **18, todos de un mismo comercio** |
  | el equipo no existe en el MDM (`device_not_found`) | inscripción que no cuajó | 5 |
  | `external_service` | transitorio del proveedor | 6 |
  | tenant inválido o ausente | **config nuestra** | 2 reales (+13 del comercio de prueba) |

  El grueso es **un solo cluster**: un comercio con 18 equipos que el MDM se niega a accionar. Eso es
  una conversación con el proveedor, no un arreglo de código — y es donde está el 64% del daño real.
- **Arreglo:** son dos, y separarlos importa. **(a)** la multiplicación de filas — pero **primero hay
  que entender el mecanismo**, porque no se reproduce en local y el arreglo obvio (reutilizar la fila)
  no se puede validar ahí. Descartada la carrera, lo que queda por entender es
  por qué los N jobs de un mismo día dejan N filas en producción y una sola en local — y ahí el
  candidato es la diferencia de entorno de cola, no el código.
  **(b)** las causas de arriba, cada una en su dueño. ⚠ **Arreglar (a) sin (b) deja a los mismos
  equipos igual de desprotegidos, sólo que con menos filas** — y encima les quita la única señal
  visible de que algo pasa. Código y config de la empresa. **Estado:** vivo en `main` (comprobado el
  2026-12-21), también en el motor nuevo `DeviceLockingV1`, donde `failed` tampoco excluye. Los **28 equipos
  reales** sin bloquear en producción son la medición del 2026-08-22.

### F-157 · `path = IMEI` NO significa «el celular es la garantía»: cuatro entidades lo tienen y desembolsan sin inscribir el equipo

- **Síntoma:** se lee que el canal IMEI existe porque el celular financiado ES la garantía, se mide
  cuántos créditos desembolsados tienen equipo inscrito, y sale que **casi la mitad no lo tiene**. La
  conclusión fácil —«se está desembolsando sin garantía»— es **falsa**, y por qué lo es importa más que
  el número.
- **Causa raíz (verificada 2026-08-22 contra `main` y medida en producción):** hay **dos**
  discriminadores y gatean cosas distintas. `UserRequest::isImeiPath()` (el `path` de la entidad) gatea
  el **servicing** —los crons de bloqueo—; `UserRequest::isSmartPay()` (path IMEI **y** el id del
  canal) gatea la **originación distintiva**: el salto de AML, el acuerdo de bloqueo, el desembolso
  diferido y el `device/register`. Una entidad puede tener `path = IMEI` **sin ser SmartPay**, y
  entonces origina como un CreditopX cualquiera: autoriza derecho, **sin inscribir ningún equipo**.
- **Evidencia (producción):** de las cinco entidades con `path = IMEI` que tienen desembolsos, **la del
  canal SmartPay tiene el equipo inscrito en el 100 % de los casos**. Las otras cuatro no: una acumula
  **596 desembolsos sin equipo contra 6 con equipo**, otra 158 sin contra 966 con. O sea que el grueso
  de los créditos con `path = IMEI` **nunca pasó por el enrolamiento**, y no por un fallo: porque ese
  camino no se les aplica.
- **⚠ Qué NO concluir.** Que esos créditos «perdieron la garantía» — no puede perderse algo que su
  originación nunca constituyó. Si esas entidades se venden como cobranza por hardware es una pregunta
  de negocio; el código sólo dice que no la ejercen. **Y al revés: para medir la salud del canal, filtrá
  por la entidad del canal, no por `path = IMEI`** — el path incluye entidades que juegan otro juego.
- **⚠ Y un riesgo latente que sí es del código:** `LoanAuthorizationService::authorize()` **no tiene
  ninguna guarda para el path IMEI**. Tiene la del codeudor (`deferred_for_cosigner`) pero no ésta, así
  que llamar al `authorize` estándar sobre una solicitud del canal la lleva a **estado 11 sin equipo
  inscrito**. Reproducido en local: la misma entidad cerrada por el camino correcto queda con IMEI, y
  cerrada por `authorize` queda con `NULL`. En producción **no está ocurriendo** (0 casos en la entidad
  del canal) porque el wizard sigue la secuencia buena — pero ⚠ **la respuesta del `verify-otp` devuelve
  `next_step: "authorize"`**, o sea que la API le está indicando al cliente justo el camino que la
  saltearía. Dos guardas simétricas, una sola implementada.
- **Arreglo:** para el riesgo latente, la misma guarda que ya existe para el codeudor. Para la lectura,
  no usar `path = IMEI` como sinónimo del canal. Código de la empresa. **Estado:** vivo en `main`.

### F-158 · Escribir el INGRESO de Experian pisa la OCUPACIÓN con «Empleado» quemado, y con eso ninguna regla que exija «Independiente» puede cumplirse

- **Síntoma:** una entidad no aparece en el listado y su regla se lee razonable. Se dicta el buró para
  cumplirla, se confirma que el buró llegó bien, y la entidad **sigue sin salir**. Del lado del
  usuario: «esta entidad nunca sale en pruebas».
- **Causa raíz (verificada 2026-08-23 contra `main`, en logs y en BD):** al persistir el ingreso
  promedio de *quanto*, `app/Actions/RiskCentrals/Experian.php:800-812` **también escribe el campo 29
  (ocupación) con el literal `'Empleado'`**. No es una decisión sobre la persona: es un efecto
  secundario de escribir el campo 87. Y pisa lo que **sí** se dedujo del historial laboral —
  `AgildataService` compara el nombre del empleador contra el de la persona y devuelve `Independiente`
  cuando coinciden (quien se cotiza a sí mismo).
- **Evidencia:** en una misma solicitud, los logs muestran `Storing labor info (flow A)` con
  **`Independiente`** una vez —el resultado correcto de Agildata— y después
  `UserFieldValue field 87 updated, writing field 29 (employment_situation = Empleado)`. En la base
  queda **una sola fila** del campo 29, con `Empleado`, mientras `user_summaries.agildata` conserva
  `self_employed: true`. **Los dos datos conviven contradiciéndose**, y el que leen las reglas es el
  pisado.
- **⚠ La consecuencia no es cosmética:** la regla de Credifamilia (`lender_rules` del `group_rule`
  7751) exige `ocupación = Independiente`. Con este pisado, **esa condición es inalcanzable por este
  camino** — la regla falla siempre, sin que nada señale que el dato se pisó. En una entidad tipo 4, como
  ésta, eso no la saca del listado: la deja con probabilidad muy baja y al final (F-162). A una tipo 2, o a
  una tipo 3 sin cupo aprobado, sí la saca.
- **⚠ Y hay TRES implementaciones de `storeLaboralInformation`** —`AgildataService`, `MareiguaService` y
  `OnboardingService`—; el propio código lo marca con un *«TODO: refactor this duplicated method»*.
  Con tres escritores del mismo campo, **el resultado depende del orden**, y el orden no está declarado
  en ninguna parte. Antes de concluir de dónde salió una ocupación, mirá cuál escribió última.
- **⚠ Al depurar esto NO alcanza con verificar que el buró llegó.** Llegó, se interpretó bien, y el
  resultado correcto quedó escrito — y después se perdió. Un chequeo de «¿el dato llegó?» pasa en verde
  (es la trampa de F-139 con otra cara): hay que mirar el valor FINAL del campo, no el del buró.
- **⚠ Y arreglarlo NO alcanza para que Credifamilia liste** — medido el 2026-08-23 en una rama local
  con el pisado desactivado. Con la ocupación en `Independiente`, edad 25, ingreso 3.000.000, sin
  reportes y score 760, la regla de grupo pasa a **`aprobado`** en la forense… y la entidad **sigue sin
  aparecer en el listado**. O sea que hay **al menos un filtro más abajo, y ese no loguea nada**: la
  forense de reglas no lo ve. Los tres gates ya descartados (ocupación, la regla de grupo 7751 y el
  score mínimo de `lender_datacredito_rules`, que para esa sucursal es **710**) quedan documentados
  para no volver a recorrerlos.
- **Arreglo:** que escribir el ingreso no escriba la ocupación. Código de la empresa. **Estado:** vivo
  en `main`.

### F-159 · El perfilamiento por datacrédito lee OTRA central que la que escribe el flujo sintético: en local esa etapa entera no corre, y no avisa

- **Síntoma:** ninguno. El listado sale, las reglas se evalúan, la corrida termina bien — y una etapa
  completa de validación **nunca se ejecutó**. Al depurar por qué una entidad aparece o no, se razona
  sobre reglas que en local no llegaron a correr.
- **Causa raíz (verificada 2026-08-23 contra `main`):**
  `ProfilingRulesService::applyProfilingAndRiskCentralRules` buscaba la central por **nombre exacto** (en
  `legacy-application` todavía lo hace):
  `RiskCentral::firstWhere('name', 'Experian - Acierta')` (id **1**), y sólo si encuentra una fila con
  score para ese usuario llama a `validateRulesByRiskCentral`. El recorrido sintético del harness
  persiste bajo **`Experian - Acierta+Quanto`** (id **9**), que es otra fila. Sin coincidencia, el
  bloque entero se saltea **sin log de que se salteó**.
- **Evidencia:** las dos centrales existen como filas distintas en el catálogo. En **producción se
  escriben las dos** —la id 1 con ~117 mil filas y la id 9 con ~35 mil, ambas vigentes—, así que allá
  el perfilamiento sí encuentra su fila. En local, el usuario sintético queda sólo con la id 9.
- **⚠ Por qué importa más de lo que parece:** el comercio también tiene que estar en
  `datacredito_frequencies` para que el bloque corra. Son **dos condiciones**, y cualquiera de las dos
  que falte produce el mismo silencio. Antes de concluir que «el perfilamiento no excluye», comprobá
  que corrió.
- **⚠ Misma familia que F-139 y F-140:** en local, lo que falta no falla — se saltea. El resultado es
  plausible y está incompleto.
- **Arreglo:** en `legacy-backend` el perfilamiento lee `$user->datacredito`, que acepta las dos centrales
  (`Experian - Acierta` y `Experian - Acierta+Quanto`), así que ya no hace falta sembrar la id 1. La
  condición de `datacredito_frequencies` sigue. **Estado:** ARREGLADO en `main` de `legacy-backend`
  (`575bfdc8`, 2026-08-21), comprobado leyendo el código el 2026-12-21; vivo en `legacy-application`
  (`app/Services/lenders/ProfilingRulesService.php`).

### F-160 · La configuración de reglas del dump local NO es la de producción: se depura contra umbrales que allá no existen

- **Síntoma:** una entidad no aparece en el listado local, se encuentra la regla que la excluye, se
  ajusta el caso para cumplirla… y en producción esa regla **ni siquiera está activa**. Se depuró
  contra una condición inventada por el dump.
- **Causa raíz (medido el 2026-08-23, la misma entidad y la misma sucursal en los dos lados):** la
  regla de datacrédito de Credifamilia difiere de forma drástica.

  | | score mínimo | antigüedad en el sector | moras permitidas |
  |---|---|---|---|
  | **producción** | **0** | **0** | 1000 |
  | **dump local** | **710** | **12** | 10 |

  En producción la regla está prácticamente desactivada; en local exige score 710 y doce meses de
  historia. **Ninguna de las dos es «la» configuración** — pero sólo una es la que corre para clientes
  reales.
- **⚠ Lo que esto invalida:** cualquier conclusión de la forma «esta entidad no sale porque no cumple
  X» sacada en local, **si X es un umbral de reglas**. Antes de escribir esa frase, comparalo con
  producción: `lender_datacredito_rules` y `lender_rules` son dos consultas.
- **⚠ Y no es sólo el umbral: el padrón también difiere.** La misma sucursal tiene **8 entidades
  activas en producción y 5 en local**. Un listado local puede omitir entidades que allá se ofrecen, y
  eso se lee como una regla de negocio.
- **⚠ Lo que NO explica:** alineando la regla local con la de producción, la entidad **sigue sin
  listar**. O sea que esta divergencia es real e importante, pero **no es la causa** de esa ausencia —
  la causa sigue abierta (→ ver el nodo `credifamilia`).
- **Cómo se encontró, que vale como método:** en vez de seguir preguntando «por qué no sale acá», se
  buscó en producción **una solicitud donde sí salió** y se compararon las dos configuraciones. Contra
  catorce cortes descartados leyendo código, la comparación con producción dio dos hechos en minutos.
- **Arreglo:** para depurar reglas, comparar siempre local contra producción antes de concluir. Para el
  dump, sería refrescar esa configuración. **Estado:** vigente.

### F-161 · Hay DOS `getLenders` y el que se lee no es el que corre: la clase hija nunca se ejecuta

- **Síntoma:** se depura el listado leyendo `LenderListingService::getLenders`, se descartan cortes uno
  por uno, y ninguno explica la ausencia de una entidad. Instrumentar ese método **no imprime nada**,
  aunque el código esté en el contenedor y los logs de esa solicitud sí lleguen.
- **Causa raíz (verificada 2026-08-23 contra `main`):** hay **DOS RUTAS DE LISTADO Y DOS CLASES**, y
  cada ruta usa la suya:

  | ruta | controlador | servicio |
  |---|---|---|
  | `lenders/{ur}` (v1) | `ListLenderController` | `LenderRetrievalService::getLenders` (**el padre**) |
  | `lenders-v2/{ur}` | `LenderListingController` | `LenderListingService::getLenders` (**la hija**) |

  `LenderListingService` **extiende** `LenderRetrievalService` y las dos definen `getLenders` con la
  misma firma. Ninguna está muerta — pero **leer una para explicar el comportamiento de la otra es
  leer código que no corre en ese camino**, y eso fue exactamente lo que pasó.
- **⚠ Y las dos implementaciones NO son iguales**, que es lo que vuelve el error caro: la del padre
  tiene lógica que la hija no —una compuerta por créditos previos del cliente en ese comercio, y una
  **exclusión de entidades por id quemado** que la hija no tiene—. O sea que las conclusiones sacadas
  leyendo la hija no sólo no aplican: pueden ser lo contrario de lo que pasa.
- **Evidencia, y es contundente porque las dos rutas responden a la MISMA solicitud:** v1 devuelve
  **3 entidades** y v2 devuelve **5**. Las dos que faltaban en v1 son justo las que se estaban
  persiguiendo. Además, instrumentar la hija mientras se llamaba a v1 no produjo **una sola línea** —
  ausencia total, no parcial, que es la firma de un método que no corre por ese camino.
- **⚠ Y NO devuelven lo mismo porque v1 arrastra cortes que v2 no tiene**, entre ellos la lista de ids
  quemada `[12, 23, 141, 142, 166]` y las salidas de la pre-aprobación. **El wizard usa v2**, así que
  medir contra v1 es medir un listado que ningún cliente ve — y una ausencia ahí se lee como regla de
  negocio cuando es el endpoint equivocado.
- **⚠ Cómo detectarlo rápido la próxima vez:** antes de leer un servicio, **mirá qué inyecta el
  controlador de la ruta**. Un `extends` con el mismo nombre de método es invisible desde adentro del
  archivo; sólo se ve en el punto de inyección.
- **Lo que estaba tapando:** dos ausencias que costaron catorce descartes. **Welli y Credifamilia no
  aparecían… en v1.** En v2 aparecen las dos, sin tocar nada más. Los cortes que las sacaban —la lista
  quemada y las salidas de la pre-aprobación— viven en el camino viejo.
- **⚠ Cómo detectarlo rápido la próxima vez:** antes de concluir de una ausencia, **pedí las DOS rutas
  para la misma solicitud y compará**. Son dos `curl` y descarta de un saque todo lo que acá costó
  horas.
- **Arreglo:** para el diagnóstico, entrar por el controlador. Para el código, que dos clases de la
  misma jerarquía no definan el mismo método público con implementaciones distintas. **Estado:** vivo
  en `main`.

### F-162 · Las reglas de grupo CLASIFICAN, no excluyen — y confundirlas hace ver «mala configuración» donde no la hay

- **Síntoma:** se abre la configuración de una entidad, se ve que su regla exige una ocupación
  concreta, se compara con los clientes reales y **no coincide**. Parece un error de parametrización
  que estaría dejando gente afuera.
- **Lo que en realidad pasa (medido en producción el 2026-08-23):** en las sucursales cuya regla exige
  **sólo `Independiente`**, la misma entidad cerró **1.923 créditos de clientes `Empleado`** —más que
  de independientes (755)—, además de 294 pensionados y hasta un desempleado. **La regla no impide
  nada**: la entidad sigue apareciendo y el crédito se otorga igual.
- **⚠ Depende del tipo de la entidad** (código leído el 2026-12-21): lo de arriba vale para los tipos **0, 1
  y 4** (Credifamilia, la medida, es 4). En las tipo **2** (CreditopX) la regla fallida **sí saca a la entidad
  del listado**, y en las tipo **3** también si el cliente no tiene cupo aprobado
  (`LenderValidationService::dropsWhenRulesFail`). En `legacy-application` saca a las tipo 2.
- **Por qué importa:** en los tipos 0, 1 y 4, la conclusión «esta entidad no aparece porque el cliente no
  cumple la regla de grupo» es **falsa por construcción**. Ahí esas reglas mueven la *clasificación* —la
  probabilidad y el orden—, no la presencia en el listado. Quien busque una ausencia ahí va a encontrar una
  discrepancia real y **una explicación equivocada**.
- **⚠ La configuración además es dispar, y eso confunde más:** la misma entidad tiene **cinco formas
  distintas** de esa regla repartidas entre sus sucursales —desde `Independiente` sola hasta las cuatro
  ocupaciones juntas—. La dispersión invita a leerla como intencional; los números dicen que da lo
  mismo.
- **Cómo se descartó, que es el método:** en vez de discutir si la regla estaba bien puesta, se contó
  **cuántos créditos reales la violan y se otorgaron igual**. Con 1.923 casos, la pregunta se contesta
  sola.
- **Arreglo:** ninguno de código. Lo que hay que arreglar es **dónde se busca la causa de una
  ausencia** → ver el mapa de exclusiones en el nodo `creditopx`. **Estado:** vigente para los tipos 0, 1 y 4;
  en 2 y 3 la regla excluye.

### F-163 · La credencial de Deceval del dump LOCAL trae claves de Experian — y el error no lo dice

- **Síntoma:** cerrar una solicitud de Credifamilia en local muere con `Undefined array key
  "deceval_username"` → `DecevalIntegrationException` → HTTP 502, y la solicitud queda en **estado 28**.
  El mensaje señala una clave ausente, así que se lee como código que olvidó un campo.
- **Lo que en realidad pasa (medido el 2026-08-23):** `DecevalSoap` pide la credencial con
  `RiskCentralCredential::findForUserRequest($decevalCentral, $userRequest, $userRequest->lender_id)`,
  que **prefiere la fila del LENDER sobre la del comercio**. En local esa fila (id 6, `Lender#24`)
  contiene `experian_username` / `experian_password` — **claves de otra central** — donde deberían ir
  `deceval_username` / `deceval_password`. Las filas del comercio (ids 4 y 5) sí las traen, pero nunca
  se consultan.
- **⚠ NO es un bug de producción, y eso se midió antes de escribirlo:** en prod, Credifamilia lleva
  **550 solicitudes en 90 días, 296 en estado 11 y CERO trabadas en 28** (la última del 2026-08-22).
  Además las filas **no son las mismas**: prod tiene `Lender#24` en el **id 7** —otra fila— y una
  `Lender#181` que en local no existe. O sea, la de local es deriva del dump, no una copia de prod.
- **⚠ Y había un error de código con el mismo síntoma** (leído el 2026-12-21): `findForUserRequest` buscaba la
  central con `RiskCentral::find($modelo)`, que trae varias centrales a la vez. Al pedir Deceval podía volver
  la credencial de `Experian - Acierta` si la entidad tenía las dos. ARREGLADO en `main` de `legacy-backend`
  (`cbf82d82`, 2026-11-18); en `legacy-application` sigue. Antes de culpar a la fila, mirá a qué central
  pertenece (`risk_central_id`).
- **Por qué importa:** es una trampa de las caras. El síntoma apunta a una clave que el código olvidó, y
  el dato malo vive en una tabla cifrada que no se puede leer con un `SELECT` —hay que decodificarla
  desde la aplicación—. Sin este hallazgo, el camino natural es depurar `DecevalSoap` durante horas.
- **Arreglo (sólo local):** completarle a la fila las dos claves copiándolas de la del comercio:

      $src = json_decode(json_encode(RiskCentralCredential::find(5)->credential), true);
      $dst = RiskCentralCredential::find(6);
      $cur = json_decode(json_encode($dst->credential), true);
      $cur['deceval_username'] = $src['deceval_username'];
      $cur['deceval_password'] = $src['deceval_password'];
      $dst->credential = $cur; $dst->save();

  **Estado:** vigente en local por el dato. En producción la fila local no aplica; la mezcla de centrales está
  arreglada en `legacy-backend` y sigue en `legacy-application`.

### F-164 · Deceval: cuatro operaciones, cuatro contenedores y TRES criterios de éxito distintos

- **Síntoma:** un mock de Deceval que devuelve un sobre con todos los nodos que el parser lee —y con
  `exitoso=true`— falla igual, con **«sin respuesta»** o con **«no exitoso»**. Los dos mensajes se leen
  como que el proveedor no contestó o rechazó, cuando contestó y aceptó.
- **Lo que en realidad pasa:** `DecevalSoap.php` entra por el **contenedor**, con
  `getElementsByTagNameNS('http://deceval.com/sdl/services/', …)`, y el contenedor **tiene otro nombre
  en cada operación**. Un sobre con los hijos correctos pero el contenedor equivocado da
  `count() === 0`, que el código traduce a «sin respuesta» — indistinguible de «no llegó nada».

  | petición | contenedor de la respuesta | cómo juzga el éxito |
  |---|---|---|
  | `CreacionGiradoresCodificados` | `RespuestaCrearGiradorDaneServiceDTO` | `exitoso === 'true'` |
  | `CreacionPagaresCodificado` | `RespuestaDocumentoPagareDaneServiceDTO` | `exitoso === 'true'`, o el código `SDL.DA.0312` (el pagaré ya existe) |
  | `consultarPagares` | `RespuestaConsultarPagaresDTO` | `exitoso`, y además lee `estadoPagare` |
  | `firmarPagares` | `RespuestaFirmarPagaresDTO` | **ignora `exitoso`**: pide `descripcion` empezando con `SDL.SE.0000` |
- **⚠ La cuarta es la que muerde.** `signPagare` no mira `exitoso` en absoluto: exige que `descripcion`
  arranque con el código `SDL.SE.0000`. Un sobre con `exitoso=true` y una descripción en prosa se
  rechaza, y el log dice **«signPagare no exitoso»** — apuntando al nodo que sí estaba bien.
- **El namespace es obligatorio** en el contenedor (la búsqueda es NS-aware) y **no** en los hijos, que
  se leen con `getElementsByTagName`, por nombre calificado.
- **Arreglo:** ninguno de código — es cómo habla el proveedor. Lo que se arregla es **saberlo antes**:
  desde el 2026-12-17 Deceval lo contesta Mimic, que ya ramifica por operación (`providers/deceval.json` en
  `mimic-service`); el mock local `harness/mock-deceval/` se borró. **Estado:** vigente.

### F-165 · Credifamilia (rt=4) necesita SEIS externos, y cada uno faltante se ve igual: estado 28

- **Síntoma:** una solicitud de Credifamilia no llega a estado 11 y queda en **28**, con un mensaje que
  habla del proveedor. Cada muro tapa al siguiente: se resuelve uno y aparece otro, con otro mensaje.
- **La fila completa, medida el 2026-08-23 arrancando desde «no lista» hasta estado 11:**

  | # | muro | qué se ve | qué faltaba |
  |---|---|---|---|
  | 1 | el listado | la entidad no aparece | se consultaba `lenders` (v1) y el wizard usa **`lenders-v2`** (F-161) |
  | 2 | pre-aprobación | HTTP 500 | `PRE_APPROVALS_BASE_URL` sin apuntar al mock |
  | 3 | plan de pagos | falta `transaction_data` | el mock no devolvía las cinco claves del builder |
  | 4 | documentos legales | `vinculacion` sin generar | `mock-pdf-mapper` (:8100) no lo levanta nadie |
  | 5 | pagaré | `Error al generar pagaré Deceval` | Deceval: credencial (F-163) + mock (:8106, F-164) |
  | 6 | firma | `NETCO_PASSWORD_DERIVATION_SECRET is missing` | Netco: cinco variables + mock (:8107) |
- **Por qué importa:** ninguno de los seis mensajes nombra al mock que falta. Los seis se leen como
  hechos del negocio —«el proveedor rechazó», «falta un dato de la solicitud»— y llevan a depurar el
  código. Es el mismo modo de falla de F-139, F-140 y F-142, ahora con seis piezas en fila.
- **Arreglo:** desde el 2026-12-17 Deceval, Netco y la radicación de Credifamilia los contesta **Mimic**
  (`make harness-mimic USE=local`), y la preaprobación el `pre-approvals-service` real. Los mocks de la tabla y
  sus launchers (`bin/mock-deceval`, `bin/mock-netco`) se borraron; el del PDF (`bin/mock-pdf-mapper`, :8100)
  sigue haciendo falta. El prevuelo de `harness/dev/case.ts` ya no comprueba Deceval ni Netco por separado.
  **Estado:** resuelto para local.
- **⚠ Y lo que esto NO prueba:** ni el pagaré ni la firma son reales. Un pagaré desmaterializado vale
  justamente porque no se puede simular, y el «PDF firmado» que devolvía el mock de Netco era el mismo
  que entró. Un verde acá dice «la orquestación corre», nunca «el título es válido».

### F-166 · La firma de Credifamilia corre DENTRO de una transacción abierta — y cuando se traba, tres capas borran la causa

- **Síntoma:** dos autorizaciones simultáneas de Credifamilia y el cliente recibe
  `HTTP 500 · Error al procesar la autorización del crédito: There is no active transaction`. La
  solicitud queda en **estado 28**. El mensaje habla de transacciones, así que se lee como un bug del
  framework o de un `commit` mal puesto.
- **Reproducido el 2026-08-23 en local:** la misma suite de tres casos cierra **3/3 en serie** y
  **1/3 en paralelo**. No es aleatorio: es concurrencia.
- **⚠ Y el borde es más angosto de lo que parece — se midió:** lo que choca son **dos autorizaciones
  de la MISMA entidad rt=4**, no el paralelo en general. `pullman + motai + una Credifamilia` cierra
  **3/3 en estado 11**; agregándole una **segunda** Credifamilia, esa segunda es la única que cae —las
  otras tres siguen cerrando—. Tiene sentido con la causa: el lock está en `netco_signing_documents`, y
  entonces **sólo rt=4 firmaba con Netco**: los rt=2 no tocaban esa tabla y no competían. Hoy cualquier
  entidad habilitada en `netco_lender_settings` también firma con Netco y sí puede competir.
- **Regla práctica mientras no se arregle:** en una corrida paralela, **una sola solicitud de
  Credifamilia a la vez**; el resto de los comercios y entidades pueden ir en paralelo sin problema.
- **⚠ Y EN rt=2 EL MISMO DISEÑO SE MANIFIESTA COMO LENTITUD, NO COMO DEADLOCK — medido.** Con nueve
  casos en paralelo, la generación de documentos de **CrediPullman y Motai tardó 90.002 ms**: clavó el
  límite de espera del runner. En aislamiento los mismos casos cierran, y el paso tarda **3 s**
  (Credifamilia), **18 s** (DHI X) o **35 s** (Motai). No es saturación de máquina —medido con load 2,29
  sobre 12 CPUs y el contenedor al 0,14 %—: es la transacción abierta serializando el trabajo.
- **⚠ Y eso se leía como una caída.** El runner reportaba «devolvió HTTP 0», que manda a buscar un
  backend muerto. Ahora distingue: «se pasó de los 90 s de espera (no falló: tardó)». La diferencia
  cambia dónde se busca la causa.
- **Lo que en realidad pasa, y son tres capas de enmascaramiento encadenadas:**
  1. **`LoanAuthorizationService` abre `DB::beginTransaction()` y llama a `generateAllDocuments()`
     dentro.** Ahí adentro se firman los seis documentos, y firmar significa **una llamada HTTP a Netco
     y un `put` a S3 por documento** (`DocumentSigningService:453` → `NetcoSignerProvider`). O sea que
     los locks de fila se sostienen durante **doce viajes de red**. Con dos solicitudes a la vez,
     `update netco_signing_documents` se traba: `SQLSTATE[40001] · 1213 Deadlock found`.
  2. **El `catch` que lo atrapa se llama `$s3Error`, pero su `try` NO envuelve sólo el S3**: encierra
     también el `$row->update([...])` que va después. Un deadlock de base de datos sale por ahí y se
     registra como **`netco.s3_put_failed_after_sign`**, con `s3_error_class` y `s3_error_message` — y
     se **persiste** en `netco_signing_documents.last_error_code` con el prefijo `S3_FAILED:`. La
     etiqueta equivocada queda guardada en la base, no sólo en el log.
  3. **La recuperación de ese `catch` repite el mismo `update` que acaba de fallar** — MySQL ya abortó
     la transacción entera al detectar el deadlock, así que vuelve a fallar. Cuando el `catch` de
     arriba hace `DB::rollBack()`, ya no hay nada que revertir: **`There is no active transaction`**, y
     esa excepción **reemplaza** a la original. Eso es lo único que ve el cliente.
- **Por qué importa:** quien depure esto entra por «no hay transacción activa» (capa 3), y si consigue
  llegar al log encuentra «falló el S3» (capa 2). **Ninguna de las dos nombra el deadlock**, que es la
  causa. Y el dato que quedó guardado en la fila miente igual.
- **⚠ HOY NO PASA EN PRODUCCIÓN, y se midió antes de escribirlo:** cero líneas con `Deadlock` en
  `legacy-backend` en 24 h (control: `Exception` da 120 en la misma ventana, así que la consulta
  funciona), cero solicitudes de Credifamilia trabadas en 28, y 296 de 550 en estado 11 en 90 días. **Lo
  que lo tapa es el volumen**: son ~6 solicitudes de Credifamilia por día, y dos rara vez se solapan.
  Es un defecto **latente**, no uno activo — pero el que lo despierte va a ser el crecimiento, y para
  entonces el diagnóstico ya viene con dos etiquetas falsas puestas.
- **Arreglo (propuesto, NO aplicado):** tres cosas, en orden de valor —
  **(a)** sacar las llamadas remotas de adentro de la transacción, o acotar la transacción a la
  escritura final; **(b)** angostar el `try` para que el `catch` de S3 atrape sólo el S3, y que un
  `QueryException` se propague con su nombre; **(c)** no reintentar dentro del `catch` el mismo
  `update` que falló. **Estado:** vigente, sin tarea abierta.

### F-167 · El plazo del crédito lo dicta el cliente: `confirm-payment-schedule` no valida contra los plazos simulados

- **Síntoma:** no hay síntoma. Ése es el punto — el crédito queda con un número de cuotas que la
  entidad nunca ofreció y todo lo demás se ve normal: cierra en estado 11, con sus documentos y su
  pagaré.
- **Lo que en realidad pasa (verificado en el código y reproducido el 2026-08-23):**
  el controlador (`PaymentScheduleController`) usa `PromissoryNote\ConfirmPaymentScheduleRequest`, que valida
  `fee_number` con **`required|integer|min:1|max:120`** — cualquier entero de 1 a 120, no uno de los plazos
  simulados. ⚠ Hay otra clase con el mismo nombre, `PaymentSchedule\ConfirmPaymentScheduleRequest`, que valida
  `selected_cycle.fee_number`: no la usa nadie.
- **Dónde sí se compara** (leído el 2026-12-21): las entidades con bandas de monto (`f00616d2`, 2026-11-09;
  Credifamilia Salud, la 24, no tiene y acepta cualquiera) y la confirmación de la app, que exige un plazo
  simulado (`e37c92de`, 2026-12-09).
- **Reproducido:** con la entidad simulando **6, 12, 18 y 24**, se confirmó con **36** y la solicitud
  cerró en estado 11 con `user_requests.fee_number = 36`. El plazo no estaba en la simulación y nadie
  lo objetó.
- **Por qué importa:** el número de cuotas no es un dato cosmético — determina la cuota, el plan de
  pagos y lo que dice el pagaré. Si el cliente lo elige libremente, el título puede quedar emitido por
  un plazo que la entidad no aprobó.
- **⚠ Lo que NO se puede afirmar:** que esto haya pasado en producción. En 180 días, Credifamilia
  muestra 36 (409), 24 (321), 6 (123), 12 (52), 18 (43), 9 (12) y una cola de **4 (6) y 3 (4)**, más
  35 en `0` —que son solicitudes que nunca eligieron plazo, no un plazo raro—. Esa cola de diez filas
  **podría** ser el hueco ejercido o podría ser un catálogo que en su momento las ofrecía: no se sabe
  qué plazos estaban vigentes cuando se crearon, así que **queda como pregunta abierta, no como hecho**.
- **Arreglo (aplicado sólo en esos dos casos):** validar el plazo contra los términos que devolvió la
  simulación para esa solicitud. **Estado:** vigente en la ruta web, sin tarea abierta.

### F-168 · «Autorizada» no es «radicada»: el crédito puede quedar en estado 11 sin haberse enviado al lender

- **Síntoma:** no hay síntoma. La solicitud queda en **estado 11**, el endpoint de autorización
  responde **HTTP 200** y cualquier runner reporta que cerró. El crédito **nunca llegó al lender**.
- **Lo que en realidad pasa (medido el 2026-08-23):** la radicación —mandarle a Credifamilia el
  paquete de documentos por SOAP (`transaccionConsumo` + `guardarDocumentoOpenKm`)— es un paso
  **posterior** al estado 11 y **no lo mueve**. Si falla, se registra en `lender_transactions` con
  estado `CREDIT_ERROR` y nada más cambia: ni el estado de la solicitud, ni el código HTTP.
- **Cómo se destapó:** en local el backend salía al **sandbox real del lender**
  (`pruebas.credifamilia.com.mx`), que desde acá da **504**. La transacción quedaba en `CREDIT_ERROR` y
  la corrida decía «CERRÓ en estado 11». Se vio sólo yendo a mirar la tabla.
- **⚠ Y hay un segundo problema en eso mismo:** hasta que se apuntó al mock, **cada corrida local
  mandaba una solicitud sintética al ambiente de pruebas de Credifamilia**. No es sólo lentitud.
- **Por qué importa:** «llegó a 11» es la vara con la que se mide si un flujo funciona, y **no alcanza**
  para esta familia. Un tablero, una prueba o un reporte que cuente estados 11 puede estar contando
  créditos que el lender nunca recibió.
- **Cómo se comprueba:**

      SELECT s.name FROM lender_transactions t
        LEFT JOIN lender_transaction_statuses s ON s.id = t.status_id
       WHERE t.user_request_id = ? ORDER BY t.id DESC LIMIT 1;

  `CREDIT_COMPLETED` es lo único que significa radicado. `CREDIT_REGISTERED` es a mitad de camino: la
  operación se registró pero el documento no se envió.
- **⚠ Un catálogo sin sembrar lo empeora:** si faltan los `lender_transaction_statuses` del lender, el
  intento de registrar el error tira `RuntimeException` y **tapa la causa real**. El mensaje al menos
  nombra el seeder (`Database\Seeders\Lenders\CredifamiliaConsumoSeeder`, idempotente).
- **Arreglo:** en el harness, `dev/case.ts` ahora **lee y reporta** el estado de la radicación en cada
  cierre, y las suites pueden exigirlo con `"radicacion": "CREDIT_COMPLETED"`. Comprobado que la guarda
  atrapa: con el mock en modo rechazo, las tres corridas llegan a estado 11 y la suite **falla**.
  **Estado:** vigente — el producto sigue sin distinguir las dos cosas fuera de esa tabla.

### F-169 · El rotativo (rt=3) revienta si el cliente NO tiene cupo previo — un acceso sin guarda entre tres que sí la tienen

- **Síntoma:** una solicitud de una entidad rotativa muere generando documentos con
  `HTTP 500 · Attempt to read property "fga" on null`. No es una regla de negocio: es un crash de PHP.
- **Dónde:** `Modules/Loans/App/Services/GuaranteeService.php:223`

      $revolvingCredit = $this->revolvingCreditRepository->getByUserAndLender(...);
      $guarantee = !$alreadyHasGuaranteeAcceptance && $revolvingCredit->fga > 0;   // ← sin guarda

  **Los otros tres lugares que leen lo mismo sí preguntan primero** (`if ($revolvingCredit)`):
  `ConsentService:271`, `GuaranteeService:255` y `PaymentCalculationService:223`. O sea que la asimetría
  es de este renglón, no del diseño.
- **Qué lo dispara:** una solicitud rt=3 de un cliente **sin fila en `creditop_x_revolving_credits`**
  para esa entidad. Reproducido en local el 2026-08-23 con un cliente nuevo.
- **⚠ En producción NO ocurre hoy, y se midió:** de **122 solicitudes rt=3 en 90 días, las 122 tenían
  cupo previo** — ninguna excepción. El rotativo se le ofrece a quien ya tiene la línea.
- **⚠ Y lo que NO está establecido:** **por qué** no ocurre. En local la entidad rotativa **sí aparece
  en el listado** de un cliente sin cupo —el runner la eligió de ahí—, así que el camino existe. Si en
  producción no aparece, es por algo que no se identificó; si aparece, el crash está a un clic. Esa
  pregunta queda abierta y es la que decide si esto es una corrección menor o un 500 esperando.
- **Dónde queda la solicitud:** en **estado 10 «Pendiente de autorización»** — no en 3 como las que
  deciden afuera, ni en 28. O sea que el rotativo **avanza más** que rt=0/1 y muere justo antes de la
  autorización, en la generación de documentos.
- **Arreglo (propuesto, NO aplicado):** la misma guarda que tienen los otros tres.
  **Estado:** vigente.

### F-170 · El webhook de las entidades rt=1 NO vive en `legacy-backend` — y la mitad que sí está, rechaza siempre

- **La pregunta que contesta:** «las rt=1 avisan el resultado por webhook, ¿se puede simular?». Sí
  avisan, pero **no por donde uno buscaría**, y por eso conviene tener el mapa antes de intentarlo.
- **Lo medido en producción (90 días, `response_type = 1`):** llegan a estado final **6.146**
  solicitudes, y **el asesor es el canal principal, no el ecommerce**: 4.690 autorizadas por asesor
  contra 240 por ecommerce. Las que autorizan son **Welli (2.631), Meddipay (1.538), Bancolombia (534)
  y Prami (227)**.
- **⚠ Y ninguna de ésas la cierra un webhook de `legacy-backend`.** Para Welli hay una consulta de estado
  (`StatusCheck` → `Welli::updateStatus`): pregunta hasta 30 minutos después del registro y puede dejar la
  solicitud en 11, pero se detiene en el primer estado conocido, también en `approved`. El otro cierre es el
  `switch ($lender->name)` de `ValidateOtpController::validateLenderOtp`, y sólo tiene casos para
  **`Compensar`** y **`Sistecrédito`** — que suman **cero** autorizaciones en esos 90 días. O sea que el
  camino que existe acá no es el que se usa.
- **Dónde está el que se usa: en `legacy-application`**, el monolito viejo, y con **dos mecanismos
  distintos** que no conviene confundir:
  - **webhook server→server** — Bancolombia: `bnpl/webhook`, `consumer-loan/webhook` y sus variantes
    `-by-user-request`; también Welli, Meddipay y Prami;
  - **URL de retorno** (vuelve el navegador del cliente, no el lender) — Meddipay
    `/meddipay/respuesta-exitosa/{userRequest}`, Bancolombia consumo
    `/consumo/respuesta-en-proceso/{userRequest}`.
- **La mitad receptora ya está escrita en `legacy-backend`, pero desconectada:** `Welli` tiene su
  `STATUS_MAP` completo (`fulfilled`→11, `pendiente_desembolso`→11, `dismissed`→8, `fraud`→6, …) y un
  `authorize()` que valida un bearer token. Le faltan **dos cosas**:
  1. **no hay ninguna ruta** que reciba el webhook de Welli — ni en `webhooks.php` ni en el módulo
     `LenderWebhooksV1`, que nació el 2026-11-23 y por ahora sólo recibe a Brilla;
  2. **`authorize()` lee `services.welli.webhook_token`, que NO está declarado en `config/services.php`**
     (sólo está `host`). Con la clave ausente el token esperado es `null` y el guard **lanza
     `Unauthorized` siempre**, aunque el llamante traiga el token correcto.

  El propio código lo dice: `// Not used yet, uncomment when Welli webhook is migrated`.
- **Consecuencia para probar:** el **webhook** de un rt=1 no se puede probar contra `legacy-backend`. El
  **desenlace** sí, desde el 2026-12-19: `POST /api/partners/testing/lender-outcome` (`approve`, `reject` o
  `undo`) lo anota como lo haría el comercio en su gestión manual, para tipos 0 y 1. Sólo existe con
  `MIMIC_ENABLED` prendida; si no, da 404. La solicitud tiene que estar en estado 3.
- **⚠ Y no confundirlo con `simulator/aggregator-result`**, que existe en `legacy-backend` y parece la
  solución: exige que la solicitud esté ligada a un `ecommerce_request` y devuelve 422 si no. Sirve para
  el canal ecommerce, **no** para el flujo de asesor — que es justo donde rt=1 cierra el 95% de las veces.
- **⚠ PERO SÍ SE PUEDE PROBAR, y sin simular el receptor.** `legacy-application` **corre en local**
  (`php artisan serve --port=8000`) contra la MISMA base, así que se le puede disparar el webhook de
  verdad: `POST api.localhost:8000/welli/webhook` con `{timestamp, application_id, status}` y bearer
  token. Comprobado el 2026-08-23 de punta a punta — el handler real resuelve la transacción, aplica su
  `STATUS_MAP` y mueve la solicitud en la base que ve `legacy-backend`. Lo único simulado es **la entidad
  que llama**. En el harness: `@webhook=fulfilled`, opt-in.
- **⚠ Y LOS DOS `STATUS_MAP` DIFIEREN — demostrado corriendo, no leyendo.** `pendiente_desembolso` da
  **28** (el de legacy-application) y está escrito como **11** en `legacy-backend`; además `fraud` y
  `risk_in_process` sólo existen en el nuevo. Son 12 estados iguales y 3 distintos. Cuando el webhook
  migre, **uno de esos tres cambia de desenlace** — y el TODO que lo marca (`[PARIDAD]`) ya está en el
  código, pero sin decir cuál gana.
- **Tres trampas del camino, todas silenciosas:** el monolito viejo **rutea por subdominio** (el webhook
  está en `api.localhost`, y pegarle al host pelado da **405 «Supported methods: GET, HEAD»** por la ruta
  fallback, no 404); **`fetch` de Node descarta el header `Host`** sin avisar, así que el subdominio va en
  la URL; y sin `WELLI_WEBHOOK_TOKEN` en el `.env` de legacy-application el guard rechaza con 401.
- **⚠ Y rt=0 TAMBIÉN avisa por webhook — es la familia MÁS GRANDE y se pasa por alto.** Medido en
  producción (90 días): rt=0 lleva **15.339 solicitudes (46 % del total) y 4.196 autorizadas**, o sea
  que «redirige y nadie decide en plataforma» describe la ida, no la vuelta. Vuelven por un webhook
  **genérico**, no uno por entidad: `POST api.localhost/self-manager/webhook`
  (`SelfManagerController@webhook`), con
  `{lender_id, order_id, code_id, available_amount, purchase_amount, invoice_number, status}`. Lo
  domina **Addi** (3.529 de las 4.196); después PayJoy (224), Brilla (192), Sistecrédito (108). Mismo
  receptor real, misma técnica que el de rt=1 — sólo cambia el payload.

  ⚠ **Pero NO toda la familia lo recibe, y la partición importa:** de las 20 entidades rt=0 con
  solicitudes en 90 días, **sólo 3 tienen clase `action`** —y se llevan **13.471 de las 15.339
  solicitudes (88 %)**—; las otras **17 tienen `action` en NULL**: son redirección pura, sin webhook.
  Esas 17 igual acumulan **559 autorizadas**, así que cierran por otro camino que **no está
  identificado** (probablemente a mano, desde el panel). Queda como pregunta abierta.
- **⚠ Los ids de la familia Welli están QUEMADOS en el handler** (`whereIn('lender_id', [23,141,142,166])`)
  y en el runner. Una quinta variante dada de alta por configuración **no la encuentra el webhook**.
- **Arreglo:** ninguno acá; es trabajo de la migración. Lo que este hallazgo aporta es **dónde mirar**,
  **qué falta** y **cómo probarlo hoy**. **Estado:** vigente.

### F-171 · El webhook de rt=0: dos guardas rotas, y una que no puede dispararse nunca

- **Contexto:** `self-manager/webhook` (en `legacy-application`) es el que cierra a **rt=0**, la familia
  con más volumen —15.339 solicitudes en 90 días, 46 % del total—. Al recorrerlo de punta a punta
  aparecieron tres cosas en el mismo bloque, y ninguna se ve desde afuera.
- **1 · Una condición que es imposible por construcción:**

      if ($purchaseCode->barcode_checked && ($lender->id == 68 && $lender->id == 133))

  `$lender->id` no puede valer 68 **y** 133 a la vez: el `&&` de adentro tendría que ser `||`. La
  guarda que existe para rechazar un **código de compra ya usado** es, hoy, código muerto: nunca
  devuelve «El código ya fue utilizado». Para esas dos entidades el mismo código podría reutilizarse.
- **2 · `$purchaseCode` se lee sin comprobar que exista.** Una solicitud sin fila en `purchase_codes`
  tira `Attempt to read property "barcode_checked" on null` — un 500 de PHP en vez de un rechazo
  legible. Es el mismo modo de falla que F-169, en otro archivo.
- **3 · El `catch` referencia una variable que puede no estar definida.** Con un `order_id` inexistente
  el `firstOrFail()` corta antes de asignar `$transaction`, y el manejador de error revienta con
  `Undefined variable $transaction` — así que un webhook con un pedido desconocido no da un 404 claro
  sino otro 500, y el mensaje habla de una variable, no del pedido.
- **⚠ El `lender_id` del payload es el SLUG, no el número — y el slug NO es estable entre ambientes.**
  El lender 6 es `addi` en producción y **`credifamilia-addi`** en el dump local. Un runner que lo queme
  funciona en un lado y falla en el otro con un 404 que parece del webhook.
- **Cómo se recorre en local (los dos pasos, porque el webhook no crea nada):** primero la
  `LenderTransaction` y el código de compra —que en producción los deja el navegador del cliente al
  finalizar la compra (`FinalizePurchaseQrController`)—, y después el webhook, que los encuentra por
  `order_id`. En el harness: `@webhook=completed`, con `SELFMANAGER_TOKEN`.
- **El mapeo, comprobado corriendo:** `completed` → **11 Autorizada** (por el caso especial de los
  lenders 6 y 9; para el resto sería **26 Facturado**), `failed` → **6 Negada**, `cancelled` → **7 No
  terminó proceso**.
- **Arreglo:** los tres son de una línea cada uno, y los tres viven en `legacy-application`.
  **Estado:** vigente.

### F-172 · Un lender rt=2 sin categorías revienta al AUTORIZAR — y hay 6 así, activos, en producción

- **Síntoma:** el cliente recorre todo el flujo, firma, y en el último paso recibe
  `HTTP 500 · Attempt to assign property "already_used_loan" on null`. La solicitud queda en **estado
  28**. No hay nada en el mensaje que hable de configuración.
- **Dónde:** `Modules/Loans/App/Services/CreditopXRequestHistoryService.php:635-644` (así era antes de la guarda):

      if ($userRequest->lender->response_type == 2) {
          $category = $this->promotionsByLenderRepository->getUserCategory(...);
          $category->already_used_loan += $userRequest->final_amount;   // ← sin guarda
          $this->promotionsByLenderRepository->saveCategory($category);
      }

  `getUserCategory` devuelve **null** cuando la entidad no tiene ninguna categoría configurada, y el
  `+=` lo asume presente.
- **Qué lo dispara, medido el 2026-08-23:** una entidad **rt=2 con cero filas en
  `lender_users_categories`**. Reproducido en local con **UOF credit** y **Osani X** (0 categorías,
  revientan) contra **DHI X** (1) y **Motai C** (4), que cierran bien. La diferencia es exactamente esa.
- **⚠ EN PRODUCCIÓN HAY SEIS ENTIDADES ASÍ, Y ESTÁN ACTIVAS.** Seis lenders rt=2 tienen cero categorías
  **y al menos una sucursal habilitada**; **Osani X está en 6 sucursales**. No han disparado porque
  ninguna registró tráfico en 90 días —de las 38 rt=2 con solicitudes, todas tienen categorías y hay
  **cero** trabadas en 28—, pero **están ofrecibles**: alcanza con que un cliente elija una.
- **Por qué importa más de lo que parece:** el crash NO es al listar ni al elegir, sino **al autorizar**
  — o sea después de que el cliente completó datos, pasó el buró, aceptó condiciones y firmó. Es el peor
  lugar posible para descubrir un dato de configuración faltante.
- **Y el mensaje no ayuda:** «Attempt to assign property on null» manda a leer código. La causa es una
  entidad dada de alta sin terminar de configurar, que es un problema de operación, no de desarrollo.
- **Arreglo:** la mitad está en `main`. El null ahora se guarda (`CreditopXRequestHistoryService.php:638-643`): sin
  categoría, autorizar responde **422** con «El usuario no tiene una categoría vigente con la entidad para registrar el
  consumo de cupo.», en vez del 500 que mandaba a leer código. La otra mitad sigue sin hacer: **no dejar habilitar una
  rt=2 sin al menos una categoría**, que es donde el error se evita de verdad; hoy el cliente igual llega firmado hasta
  ahí y no autoriza. **Estado:** síntoma arreglado en `main`; la configuración incompleta sigue pudiendo ofrecerse (las
  seis entidades de producción no se volvieron a medir).

### F-173 · Bancolombia NO entra por el onboarding — y la entidad que sí aparece ahí está muerta

- **Síntoma:** se prueba «Bancolombia» pidiéndola en el listado del onboarding, sale prolijo, y el
  resultado no dice nada del negocio real. Nada avisa.
- **Lo que en realidad pasa (medido el 2026-08-23, 90 días de producción):** hay **tres** entidades con
  ese nombre y sólo dos vivas:

  | id | nombre en producción | rt | solicitudes |
  |---|---|---|---|
  | 100 | Bancolombia - Crédito de consumo | 1 | **2.812** |
  | 68 | Bancolombia - Compra y paga después (BNPL) | 1 | **1.687** |
  | 8 | **Bancolombia (No activo)** | 1 | **0** |

  Las dos vivas entran **por el canal QR (Corbeta)**, no por el onboarding. La que aparece en el
  listado del onboarding es la **8**, que está apagada.
- **⚠ Y el nombre no la delata donde se prueba:** el sufijo «(No activo)» existe en **producción**; el
  dump **local** guarda «Bancolombia» a secas. O sea que la única marca que distinguiría a la entidad
  muerta **no viaja al ambiente donde se corre**.
- **Su desenlace tampoco es el 11.** El canal QR cierra en **estado 25 «Pendiente de facturación»** con
  un código de compra emitido; el desembolso ocurre después y por afuera. Medir Bancolombia con la vara
  del estado 11 da cero por construcción.
- **Sí está cubierto, con otra herramienta:** `make harness-qr PRODUCT=bnpl|consumo` (por API) y
  `make harness-walk` (clickeando). Verificado el 2026-08-23: los dos productos cierran en 25 con
  código. Necesita `bin/mock-bancolombia` (:8104) y `bin/mock-corbeta` (:8103).
- **Por qué importa:** un barrido por el onboarding **parece** cubrir Bancolombia y no lo hace, en los
  dos sentidos — ejercita una entidad apagada y usa un estado terminal que no es el suyo. Es la forma
  más fácil de creer que un canal está probado cuando no se lo tocó.
- **Arreglo:** ninguno de código. El runner de casos avisa si el nombre trae la marca, pero **no se
  puede confiar en su silencio** por lo del dump. **Estado:** vigente.


### F-174 · En local los documentos NO se guardan: cada subida a S3 falla en silencio y la URL igual se escribe

- **Síntoma:** ninguno. La corrida informa «7 documentos firmados», las filas existen en
  `netco_signing_documents` / `user_request_signing_documents` con su `signed_at` y su
  `signed_pdf_url`, y todo se ve bien. **Los archivos no existen.**
- **Medido el 2026-08-23 en local:**

      Storage::disk('s3')->put(...)   → devuelve **false**, en **509 ms**
      Storage::disk('s3')->url(...)   → devuelve la URL igual
      GET de esa URL                  → **HTTP 404**

- **Por qué falla:** el disco `s3` apunta a **AWS real** (`endpoint = NULL`) con
  `AWS_BUCKET=local-mock`, un bucket que no existe. Y **por qué no se nota**:
  `filesystems.disks.s3.throw` está en **`false`**, así que Flysystem devuelve `false` en vez de
  lanzar — y **casi nadie mira ese booleano**. La URL no se consulta al bucket: se **construye** a
  partir del nombre, así que sale bien formada apunte a donde apunte.
- **El costo doble:** medio segundo por documento **gastado en fallar** (viaje a AWS y vuelta), unas
  seis veces en el camino de firma ≈ **3 s por caso**, y encima el artefacto no queda.
- **Lo que esto le quita al harness:** no se puede **abrir el PDF que produjo una corrida**. Se puede
  afirmar que el flujo llegó a firmar, no que el documento salió bien — que es justamente la mitad que
  las plantillas Blade deciden (ver F-150).
- **⚠ Y el único plan B tampoco salva este caso:** `NetcoSignerProvider` guarda el base64 en
  `signed_base64` «para recovery sin re-firma», pero sólo si algo **lanza**: no mira el booleano de `put`.
  Con `throw => false`, una subida que devuelve `false` pasa de largo y guarda la URL de un archivo que no
  existe (leído el 2026-12-21). Los otros cinco puntos de subida no tienen plan B.
- **Arreglo (local), APLICADO y medido el 2026-08-23:** un MinIO en el puerto `9000` con el bucket `local-mock`
  y tres líneas en el `.env` de `legacy-backend`:

      AWS_ENDPOINT=http://host.docker.internal:9000     # lo consume el CONTENEDOR
      AWS_USE_PATH_STYLE_ENDPOINT=true
      AWS_URL=http://localhost:9000/local-mock          # lo consume el NAVEGADOR

  ⚠ **Las tres hacen falta y no son intercambiables.** `AWS_ENDPOINT` es a dónde escribe el backend;
  **`AWS_URL` es lo que se GUARDA en la base**, porque `url()` arma la dirección a partir del nombre del
  bucket y **no** del endpoint — sin él el archivo se guarda bien y la URL sigue apuntando a AWS, o sea
  que el 404 no se va. Y llevan hosts distintos a propósito: `host.docker.internal` para el contenedor,
  `localhost` para quien abra el link.
  **Resultado:** `put` pasó de **`false` en 509 ms** a **`true` en 25 ms**, los documentos se descargan
  (`%PDF-`, 14 archivos tras dos corridas) y un caso de Motai bajó de 27 s a **19,6 s**.
  **Estado:** resuelto en local; el hueco de diseño —`throw => false` y una URL que se construye sin
  consultar— sigue ahí.
**(2026-08-28) Re-verificación asistida de los 22 archivos derivados** (worker → 7; CERO
invalidaciones: los cambios CONFIRMAN los findings — el corte semanal cierra F-147/F-148 desde el
backend, los mocks locales cubren F-140/F-156/F-165, y el panel ganó radicación/webhooks/debug). Los
F-xx citados siguen vigentes salvo los que sus propias entradas ya marcan cerrados.

### F-175 · El mismo celular se guarda con indicador o sin él según por dónde entre: el flujo normal lo pega, el alta por asesor del formulario dinámico no

- **Síntoma:** en `users.cell_phone` conviven tres formas del mismo dato — con `+`, con el indicativo
  pegado sin `+`, y sin indicativo—, y una búsqueda por teléfono encuentra unos registros y otros no.
  Aparece al comparar dos altas del «mismo» cliente hechas por caminos distintos.
- **Causa raíz (verificada 2026-08-31):** el único lugar que antepone el indicativo es
  `Modules/Onboarding/App/Services/UserService.php`, en `getOrCreateUser`:

      if ($dialCode !== "") { $cellPhone = $dialCode . $cellPhone; }

  `$dialCode` es el **cuarto parámetro y su default es `""`**, así que pegar el indicativo depende de que
  el llamador lo pase — y no todos lo pasan:

  | camino | llamada | ¿pega el indicativo? |
  |---|---|---|
  | flujo normal (`send-otp-code`) | `Onboarding/App/Services/OtpService.php:390` pasa `$sendOtpCodeRequest->dialCode ?? ""` | **sí**, cuando el front lo manda |
  | alta por asesor del formulario dinámico | `Onboarding/App/Services/DynamicFormsService.php:904` usa argumentos con nombre y **omite `dialCode`** | **no, nunca** |

  Los dos terminan en el mismo `createTemporalUser`, que guarda `cell_phone` **tal como se lo pasan**: la
  diferencia no está en el guardado sino en quién llama. ⚠ El `+` no lo produce ninguno de estos dos: lo
  manda el **consumer-hub** del front, que arma el valor como `` `+${dialCode}` ``
  (`modules/loan-request-wizard/consumer-hub/src/lib/infrastructure/phone-number.repository.ts`). El
  wizard de originación no manda `dialCode` en absoluto.
- **Evidencia:** sobre los `TEMPORAL USER` de la base compartida, contando por forma exacta —
  **13.475** de **11 caracteres que empiezan con `57`**, **6.228** de 10 dígitos, **645** de 9, **167**
  de 8, **29** con `+`, **22** con el sufijo `-comadv-` y **49** en NULL.

  ⚠ **Los de 11 NO son «el indicativo pegado», y esto es lo más caro del hallazgo:** un celular
  colombiano son 10 dígitos, así que `57` + 10 daría 12. Con 11 hay `57` y **nueve** dígitos. Cruzado
  contra `otps` —que guarda el número al que de verdad se envió—, **el número real del usuario es OTRO**:
  lo guardado perdió un dígito y no se puede reconstruir desde `users`. Es una ventana de bug ya cerrada,
  entre el **2025-03-08** y el **2026-01-26**. Quitarles el `57` los disfrazaría de válidos, así que
  cualquier normalización tiene que **dejarlos como están**. Y los `-comadv-` son otra cosa todavía:
  `PhoneUtils::makeAdvisorPhoneUnique()` le pega `-comadv-<timestamp>` al teléfono del asesor para que
  varias solicitudes suyas convivan bajo el índice único, así que ese largo no habla del indicativo.
- **Arreglo:** normalizar en un solo lugar en vez de en cada llamador. Hoy `UserService::getOrCreateUser`
  ya limpia con `cleanPhoneNumber()` **para buscar** pero guarda el original, así que la forma canónica
  existe y no se usa al escribir. Mientras tanto, **al buscar por teléfono no asumas una sola forma**.
- **Estado:** el LOOKUP quedó arreglado (busca por variantes, medido A/B el 2026-09-01: el mismo número
  por dos caminos daba 2 usuarios antes y da 1 después); lo YA guardado sigue como está hasta que corra
  el backfill.

  ⚠ **No confundirlo con «el dinámico guarda distinto el país»**: el país no lo guardaba **ninguno** de
  los dos (ver **F-131**, y desde el 1/9 los dos lo guardan), y la asimetría del indicativo va en la
  dirección contraria a la que sugiere el nombre de los flujos — el que lo pega es el normal.

  ⚠ **Y el wizard de originación NO puede producir estas formas.** Su endpoint de registro rechaza con
  **422** un teléfono que traiga el indicativo pegado: la regla de `phone_number` no admite el `+`, y el
  largo por país descarta los 12 dígitos. O sea que los duplicados con indicativo **no salieron de ahí**
  — salieron de los caminos que componen el número antes de guardarlo. Importa al depurar: reproducirlo
  por el wizard da 422 y hace creer que el problema no existe.

  ⚠ **El sufijo `-comadv-` es OTRA cosa y no es un duplicado.** Sólo se aplica cuando el teléfono
  pertenece a un **asesor comercial** del comercio, no a un cliente, y existe para que varias solicitudes
  del mismo asesor convivan bajo el índice único. Que vuelva a crear fila en cada entrada es lo esperado;
  «arreglarlo» rompería el alta por asesor.

### F-176 · Contra un ambiente compartido, el guard de escrituras corta DESPUÉS de que el flujo ya escribió: el runner reporta «0 cerraron» pero los usuarios quedaron creados

- **Síntoma:** una corrida del runner de casos contra un target compartido termina con **`0/N cerraron`**
  y, en cada caso, `Error: escritura a DB compartida (…) bloqueada: exportá
  I_KNOW_THIS_TOUCHES_SHARED_DEV=1`. Se lee como «no pasó nada, el guard lo frenó a tiempo». **Sí pasó:**
  el flujo ya había creado sus usuarios y sus solicitudes en la base compartida.
- **Causa raíz:** el guard cubre **una sola de las dos vías de escritura**, y es la que menos escribe.
  `assertWriteAllowed()` vive en la capa de MySQL del harness y sólo protege sus escrituras **directas**
  —cierres, scrubs, y las inyecciones de buró, que hoy pasan sin la variable
  por un permiso angosto—. El recorrido del flujo, en cambio, escribe **por la API del
  ambiente**: registrar el celular, crear la solicitud, guardar los datos personales. Esa vía no pasa por
  el guard, y no debería: contra un ambiente compartido, esas llamadas **son** la prueba. Lo que engaña es
  el orden — la API escribe primero y el guard corta después, en el primer paso que necesita la BD.
- **Evidencia:** corrida contra `qa` el 2026-09-01 a las 15:44 UTC. Salida: `0/6 cerraron`, seis veces el
  error del guard, ningún `uReq` impreso. En la base compartida quedaron **seis usuarios nuevos con sus
  seis solicitudes**, creados entre las 15:44:24 y las 15:44:30 — tres en el comercio colombiano y tres en
  el dominicano.
- **Arreglo:** ninguno en el guard —hace lo que debe—, pero **no leas «0 cerraron» como «no escribí»**.
  Contra un ambiente compartido, antes de repetir una corrida fallida comprobá qué quedó:
  `SELECT id, cell_phone, created_at FROM users WHERE created_at >= '<hora de la corrida>'`. Y si de
  verdad querés la corrida completa, exportá el flag a mano **decidiéndolo**, no para «destrabar» un
  error que ya te dejó datos adentro.
- **Estado:** vivo. ⚠ Tiene un lado bueno que conviene aprovechar: **para verificar un cambio que se
  observa en la fila creada** —qué país, qué tipo de documento, qué canal— la corrida «fallida» alcanza,
  porque el alta ya ocurrió. Fue justo así como se comprobó en `qa` que el cliente nace con el país de su
  comercio, sin exportar ningún flag.

### F-177 · En un país sin centrales de riesgo el paso LABORAL deja de ser opcional: no hay buró de donde derivar el ingreso, y el flujo lo pide por pantalla

- **Síntoma:** un comercio de un país sin centrales configuradas (Perú, República Dominicana) llega a
  `personal-info` y recibe **`ONB004` con HTTP 200** — «user has no laboral information». El mismo caso
  contra un comercio colombiano pasa de largo. Se lee como que el flujo internacional está roto.
- **Causa raíz:** no está roto, es la consecuencia directa del gate de país. `risk_centrals` está
  declarada **por país** y sus filas son todas colombianas, así que `RiskCentralCountryGate` salta el
  buró para cualquier otro país — que es su diseño. Pero en Colombia el ingreso y la ocupación **los
  deriva el buró** (el histórico de empleo de Agildata). Sin buró no hay de dónde derivarlos, y el único
  que puede ponerlos es la persona: por eso el backend responde «pedíselos en la pantalla siguiente».
  **`ONB004` no es un error: es enrutamiento**, y por eso viaja con 200.
- **Evidencia:** medido en local el 2026-09-01. El comercio dominicano se frenaba en `personal-info`
  hasta que el recorrido incluyó `POST laboral-info`; con ese paso **cierra en estado 11** con la entidad
  rt=2 del comercio. El colombiano cierra sin ese paso porque el buró ya dejó los datos.
- **Arreglo:** ninguno en el backend. Lo que hay que entender es que **fuera de Colombia el paso laboral
  es EL camino, no una rama**: cualquier recorrido, prueba o integración que asuma «el ingreso lo trae el
  buró» sólo funciona en Colombia. ⚠ Y la clave del payload es **`errors.error_code`**, no
  `errors.error_subcode`: leer la segunda devuelve vacío y el fallo se imprime sin código.
- **Estado:** vivo, y es el comportamiento correcto. ⚠ Al abrir un país nuevo, revisar qué MÁS derivaba
  el buró en Colombia y hoy nadie provee: el ingreso es el que ya se detectó, pero la ocupación viaja
  por el mismo camino.

### F-178 · El número de documento es único en TODA la tabla, sin tipo ni país: un DNI peruano choca contra una cédula colombiana y no hay salida

- **Síntoma:** una persona de un país nuevo intenta registrarse con un número de documento perfectamente
  válido allá y el alta responde **HTTP 409 «document number already in use»** — en el primer paso, antes
  de ver un formulario. El número le pertenece a otra persona, de otro país, con otro tipo de documento.
- **Causa raíz:** `users.document_number` tiene un índice único **sobre la columna sola**
  (`idx_users_document_number_unique`; verificado en producción). No entra ni el tipo ni el país, así que
  los espacios de numeración de todos los países comparten una sola llave. El DNI peruano son 8 dígitos y
  la cédula colombiana también los tiene en ese rango, de modo que se pisan de frente.
- **Evidencia:** medido en producción el 2026-09-01 — **119.188 documentos de 8 dígitos ya ocupados**
  (119.115 de ellos `CC`). Por serie inicial: 0-3 → 45.463 · 4 → 16.218 · 5 → 18.742 · 6 → 5.892 ·
  7 → 18.028 · 8-9 → 14.845. Descontando las series que RENIEC no emite (5, 8, 9), quedan **85.601
  números que un peruano no va a poder usar**. El número **crece solo**: cinco días antes eran 84.656.
  Reproducido en local contra un comercio peruano: 409 en `register`, y el índice también rechaza la
  inserción directa de un `DNI` con un número que ya existe como `CC`.
- **Hay TRES guardas y se comportan distinto**, lo que hace que el diagnóstico dependa de dónde se mire:

  | | qué mira | veredicto |
  |---|---|---|
  | `register` (`validateDocumentConflict` → `findByDocument`) | número **solo** | falso positivo |
  | `personal-info` (`OnboardingController` → `findByDocumentAndType`) | número **y tipo** | correcto |
  | el índice de la base | número **solo** | el muro final |

  Por eso arreglar sólo el código no alcanza, y arreglar sólo el índice tampoco.
- **Arreglo:** cambiar el índice a `(document_type, document_number)`. **Relajar un `unique` nunca falla
  por datos** —lo que era único bajo la llave vieja lo sigue siendo bajo la nueva—, así que la migración
  no necesita limpieza previa. Lo que sí hay que auditar son las **búsquedas por número solo**, que pasan
  a poder devolver la persona equivocada: **14 en `legacy-backend` y 16 en `legacy-application`**.
  ⚠ Ese número no es el de «usos de la columna» (72), que es otra cuenta y asusta de más: la mayoría son
  escrituras, `LIKE` de buscadores del admin, o consultas que ya filtran por tipo.
- **Estado:** vivo y bloqueante para Perú. ⚠ **El frontend no interviene**: sólo valida forma (6 a 11
  dígitos, numérico) y la unicidad la resuelve el backend, así que el arreglo no le pide nada. ⚠ Y la
  lista negra de CreditopX **sí** filtra por tipo, así que ahí no hay falso positivo.

### F-179 · En Loki, el backend de qa NO se distingue del de dev: los dos loguean `service_name="CreditopDev"` y `environment=development`

- **Síntoma:** el forense de una solicitud creada contra `qa` dice «SÍ tiene logs, pero no en el ambiente
  de este target» y pide correr con `dev`. Y una consulta a mano con `{service_name="legacy-backend"}` o
  `{service_name="legacy-backend-qa"}` devuelve **cero líneas** aunque el servicio esté vivo.
- **Causa raíz:** el PHP de los dos servicios ECS (`legacy-backend` y `legacy-backend-qa`) se despliega
  con la misma imagen y el mismo `APP_ENV=development`, y el canal de Loki etiqueta por app, no por
  servicio: `service_name="CreditopDev"`. El nombre del servicio ECS no llega a ningún label.
- **Evidencia:** 2026-09-02. Seis solicitudes creadas contra el backend de qa (verificable: llevan el país
  del cliente, que en ese momento sólo qa escribía) aparecen en Loki bajo `CreditopDev` /
  `development`. Las etiquetas disponibles: `app channel deployment_environment environment level
  service_name span_id trace_id` — ninguna vale `qa`.
- **Arreglo:** ninguno en el harness; es el despliegue. Mientras tanto: **para el forense de algo
  probado en qa, el target es `dev`**, y para contar o leer a mano el selector es
  `{service_name="CreditopDev"}`. Si hace falta separar qa de dev, hay que hacerlo por el DATO (una
  solicitud, un usuario), no por el label.
- **Estado:** ⚠ **el título ya no es cierto (2026-09-23).** Medido pegándole a cada backend desplegado
  —25 `GET /api/loans/allied/a8221e67` contra cada uno, y cada ráfaga cayó entera en un solo stream—:
  **dev** (`legacy-backend`) loguea hoy como `service_name="legacy-backend"` y **qa**
  (`legacy-backend-qa`) sigue como `CreditopDev`. Los dos con `environment=development`, así que la
  separación es por `service_name`. El `service_name` sale del secreto `GRAFANA_TEMPO_SERVICE_NAME` de
  cada despliegue y cambió sin commit, así que puede volver a cambiar. El trazador personal se retiró
  el 2026-10-13; hoy el servicio de cada target (`LOKI_SERVICE`) lo lee `connectors/logs/logs.go`, y no filtra: una solicitud pasa
  por los dos backends (la 502633, creada en qa, tiene 442 líneas en `CreditopDev` y 159 en
  `legacy-backend`). Detalle: `git show 0d3439c18^:trazador/README.md`, §«El ambiente es el STACK».

### F-180 · Bajo carga, el gateway de qa corta a los 60 s y reporta 504 — pero PHP sigue y termina de escribir. Y el techo es la CAPACIDAD de qa, no el código

- **Síntoma:** 42 flujos en paralelo contra `qa`: **0/42** para el runner, mitad `register HTTP 504` y
  mitad `otp-validate … (HTTP 504)`, todos a los **60 s exactos**. Parece que el backend se cayó.
- **Causa raíz, en dos capas:**
  1. **El ALB corta a los 60 s** (`idle_timeout`, default del módulo `ecs-application-v2`; hoy qa cuelga del de `modules/internal-alb`, también 60) mientras la
     petición sigue en cola. PHP la atiende después y **termina**: de los 42 register, PHP procesó **41**
     (contado en Loki), y los 41 usuarios quedaron **íntegros** — con rol, con OTP y con el país de su
     comercio. El 504 es del gateway, no de PHP: la misma trampa que F-176, un piso más arriba.
  2. **qa no puede con 42 a la vez.** Dentro de PHP la concurrencia máxima fue **5** (pool de fpm) y los
     arranques entraron cada ~2 s: la tarea `legacy-backend-qa` corre con **cpu 256 (¼ vCPU), 512 MB,
     `desired_count` = 1** (default del módulo), contra dev que tiene 2 tareas de 512/1024. Cinco workers
     sobre un cuarto de CPU rinden ~1 register cada 2 s; 42 en cola son ~84 s, y todo lo que esperó más
     de 60 s recibió el 504. Con 6 casos a la vez el mismo backend cerró 6/6.
- **Evidencia:** 2026-09-02 14:12–14:15 UTC. Latencias de los 21 register que sí respondieron: 29 → 58 s
  en pasos de ~1,4 s (firma de cola de un servidor casi serial). Loki: 41 `Starting
  …processCellPhoneRegistration`, 41 fines, concurrencia máxima 5, gap medio entre arranques 2,02 s.
  Infraestructura: `environments/development/ecs-application/terragrunt.hcl` (qa sin `desired_count`, `local.cpu
  = 256`, `local.memory = 512`) y `modules/ecs-application-v2/variables.tf` (`idle_timeout` 60,
  `desired_count` 1). ⚠ El valor exacto de `pm.max_children` NO se verificó: la imagen base
  (`creditop/php:8.3-fpm-alpine-nginx`) vive en ECR y no se lee desde acá; el 5 sale de lo observado.
- **Arreglo:** para PROBAR carga, no usar qa como está: es ¼ de vCPU. Para probar CORRECTITUD bajo
  concurrencia moderada, 6–10 a la vez alcanza y no toca el techo. Y **nunca leer «0/N cerraron» con 504
  como «no escribió»**: contar en la base lo que quedó (`users` desde la línea base) antes de repetir.
- **Estado:** vivo. ⚠ Y la otra mitad de aquel 0/42 no fue capacidad: los 21 `otp-validate` que llegaron
  a PHP fueron rechazados con **`CODE_INVALID`** — en qa el OTP es **real** (`ONBOARDING_DRIVER_OTP`
  default `real`, va a Slack) y el runner sin `--cerrar` no registra sus teléfonos en
  `qa_otp_bypass_phones`. Es el diseño del ambiente, no un bug.

### F-181 · Sail sirve PHP con `artisan serve`, que atiende UNA petición a la vez: local NO sirve para medir concurrencia

- **Síntoma:** la misma tanda de 42 en paralelo contra local tarda lo mismo que contra qa (~80 s) y
  crea los usuarios de a uno cada ~2 s. Se lee como «el código serializa» y manda a buscar un lock.
- **Causa raíz:** el contenedor `laravel.test` de Sail corre `php artisan serve`, que es el servidor
  embebido de PHP (`php -S`): **monohilo**. Verificado con `ps` dentro del contenedor. No hay lock en el
  código: hay una sola cola.
- **Evidencia:** 2026-09-02. `ps` en `legacy-backend-laravel.test-1`: `php … artisan serve --host=0.0.0.0
  --port=80` → `php8.4 -S 0.0.0.0:80 …/server.php`. 55 usuarios creados en 81 s, gaps de 0–5 s.
- **Arreglo (2026-09-03): `PHP_CLI_SERVER_WORKERS` en el `.env` de `legacy-backend`.** El servidor
  embebido de PHP acepta varios workers desde 7.4, y el `ServeCommand` de Laravel 10 **ya lo pasa** por
  su `$passthroughVariables`, así que no hay que tocar Sail ni cambiar a fpm+nginx: una línea en el
  `.env` y reiniciar. Medido con el caminador del wizard contra local, casos idénticos que cierran en
  estado 11:

  | | 1 worker | 6 workers |
  |---|---|---|
  | 1 caso | 73 s | 73 s |
  | 3 en paralelo | **237 s** | **74 s** |
  | 6 en paralelo | (no medido) | **112 s** |

  O sea que tres casos pasan a costar lo mismo que uno. En una sonda HTTP de un endpoint barato, seis
  peticiones simultáneas bajaron de 1,34 s a 0,65 s de pared.

  ⚠ **Reiniciar es reiniciar el CONTENEDOR, no matar el proceso.** El `artisan serve` lo levanta
  supervisord, pero `supervisorctl` no tiene socket en esa imagen y matar el PID deja el contenedor
  **arriba y sin nadie escuchando** — pasó al probar esto. `docker restart legacy-backend-laravel.test-1`
  y en ~20 s vuelve. Se comprueba con `ps` dentro del contenedor: un `-S` maestro y N hijos.
- **Lo que NO arregla, y por eso el título sigue valiendo:** `php -S` con workers **no es** fpm+nginx.
  Sirve para que una tanda en paralelo no haga fila —o sea, para ir más rápido y para ver si dos casos
  se pisan— pero **cualquier número de capacidad sacado de local sigue siendo sobre `php -S`**. Para
  medir capacidad hace falta un ambiente con fpm+nginx y tamaño conocido, y qa hoy tampoco lo es (F-180).
- **Estado:** arreglado en local (queda la limitación de arriba). ⚠ Se midió con Laravel 10; `main` pasó a Laravel 12 el
  2026-10-24 (`1925a132`) y con esa versión no se volvió a medir: tras actualizar `vendor`, contá los hijos de `php -S` con `ps`.

### F-182 · Los documentos catalogados de Rent to Own sólo renderizan en PRODUCCIÓN: el resolver elige el builder por `lender_id` quemado (193), y ese id es distinto en cada ambiente

- **Síntoma:** al cerrar un Rent to Own en local o en la base compartida (dev/qa/staging), la generación
  de documentos devuelve **HTTP 500** — `Blade PDF generation failed: Undefined variable $nombre_cliente
  (View: …/motai/rto/contrato_rto_con_codeudor.blade.php)`. La solicitud queda «autorizada» sin
  documento. Se lee como la vuelta de **F-150** (una plantilla que pide una variable que el builder no
  produce), y lo es, pero por otra puerta.
- **Causa raíz:** `CatalogDocumentPayloadResolver` elegía el builder de cada entidad **catalogada**
  (`lender_signing_documents`) con un mapa **por `lender_id`**: `158 => Renting`, `193 => RentToOwn`.
  El 193 es el id de **producción** (`28b2d436 · 2026-08-21 · «point rent-to-own payload builder to the
  production lender id»`). Pero los ids de `lenders` **no son estables entre ambientes**: el Rent to Own
  es **205** en la compartida y **173** en la copia local. Una entidad catalogada que no esté en el mapa
  cae a `OnboardingPayloadBuilder`, que produce `full_name` mientras TODAS las plantillas de Motai
  (`motai/*` y `motai/rto/*`, con y sin codeudor) piden `nombre_cliente` → «Undefined variable» en pleno
  render. El propio archivo lo anticipa en su TODO: *«resolver por `lenders.slug`, que sí es estable
  entre ambientes»*.
- **Alcance — sólo lo CATALOGADO.** Una entidad sin filas en `lender_signing_documents` no pasa por el
  resolver: va por el camino legacy y renderiza igual. Es el caso de **Motai RB (170, `rto`) en local**,
  que cierra en 11 con documentos aunque tampoco esté en el mapa — así que su rojo en la suite de Motai
  NO es esto (es el timeout del monohilo, F-181). Renting (158) se salva porque su id coincide en todos
  los ambientes.
- **Evidencia:** 2026-09-02. Catálogo: prod `193 → 8 documentos` · compartida `205 → 8` · local `173 → 5`
  (todos con codeudor) y `170 → 0`. Mapa en `qa`, `develop` y `main`: sólo 158 y 193. La suite
  `harness/suites/codeudor.json` (entidad 173) falla por esto en local — y lo dice en su nombre («falla
  si vuelve el mapa por id»). ⚠ Y el arreglo **ya está escrito y no salió**: la rama local
  `local/ajustes-de-pruebas` de `legacy-backend` (commit `29fef8f9`, 24/8) cambia el mapa a
  `BUILDERS_BY_SLUG` (`'motai-renting'`, `'rent-to-own'`) resolviendo `$userRequest->lender->slug`, con
  el mismo fallback al genérico. Por eso el 22/8 la suite del codeudor estuvo en verde y hoy está en rojo.
- **Arreglo:** salió con otra llave que la de la rama aparcada: el builder se elige por `lenders.product`
  (`renting` / `rto`), no por slug (F-188). Hasta entonces **el Rent to Own no se podía cerrar en dev/qa/staging**
  (su 205 estaba catalogado y no mapeado), y un verde de RTO en producción no decía nada de los otros ambientes.
- **Estado:** ARREGLADO en `main` (`32e22122b`, 2026-09-10), comprobado leyendo el código el 2026-12-21. Ya no hay mapa por id: si
  `codeudor` vuelve a rojo en local por una variable sin definir, mirá `lenders.product` de la entidad y la plantilla.

### F-183 · La base de producción guarda en hora de COLOMBIA aunque MySQL corre en UTC: cualquier ventana con `NOW()` pelado devuelve cero filas

- **Síntoma:** una consulta de actividad reciente (`WHERE created_at >= NOW() - INTERVAL 1 HOUR`) contra
  producción devuelve **0 filas** mientras entran solicitudes cada minuto. Se lee como «no hay
  actividad», no como «buscaste en el reloj equivocado». Y al revés: un `created_at` leído como UTC
  pone cada solicitud **5 horas en el futuro**.
- **Causa raíz (verificada 2026-09-03):** son DOS relojes. MySQL corre en UTC —`@@global.time_zone`,
  `@@session.time_zone` y `@@system_time_zone` valen los tres `UTC`—, así que `NOW()` devuelve UTC; pero
  la app escribe con el reloj de Colombia: `config/app.php:85` es `'timezone' => env('TZ', 'UTC')` y el
  contenedor de prod trae `TZ` en `America/Bogota`. O sea que `created_at` es hora Colombia (UTC-5) y
  `NOW()` está 5 h adelante de TODO lo escrito. Las dos mitades por separado parecen correctas.
- **Evidencia:** en el mismo minuto, `NOW()` = `2026-09-03 15:00:28` y el `MAX(created_at)` de
  `user_requests` = `2026-09-03 10:00:18` — 5 h exactas, cuando el rezago real de escritura era de 10 s.
  `SELECT COUNT(*) … WHERE created_at >= NOW() - INTERVAL 4 HOUR` → **0**, con ~40 solicitudes/hora
  entrando. Tercera fuente que lo confirma: la línea más nueva de Loki en ese mismo momento era de las
  `10:00:18` en hora Bogotá.
- **Arreglo:** en toda consulta a prod, «ahora» se escribe `NOW() - INTERVAL 5 HOUR`. Y ojo con los
  comercios que NO son colombianos: el sello es hora Colombia igual, así que un comercio de **República
  Dominicana** (UTC-4) tiene su hora local **una hora adelante** de lo guardado — de 232 solicitudes de
  RD en 90 días, 1 cae en la hora 23 de Colombia, que allá ya es el día siguiente. No derivar la hora
  local de un comercio de su timestamp sin sumarle el desfase de su país.
- **Estado:** vivo.

### F-184 · El indicativo se HORNEA en `users.cell_phone` al crear la persona, y la persona no es de un país: quien nació en el flujo dominicano arrastra `+1` para siempre

- **Síntoma:** un comercio COLOMBIANO —Mediarte, país 47— muestra clientes cuyo teléfono está guardado
  como `+13023398616`: un celular colombiano con **`+1` pegado adelante**. El OTP se emite contra ese
  número, así que el SMS sale al **NANP** (`+1 302…` es Delaware) y no al cliente.
- **Causa raíz:** el indicativo se **concatena dentro de `users.cell_phone`** cuando la persona se crea, y
  sale del **comercio de ese momento** — `BackDoorUserService::withCountryPhoneCode()` prefija con
  `findPhoneCodeByHash($alliedBranchId)`, y `UserService::getOrCreateUser` hace
  `$cellPhone = $dialCode . $cellPhone`. **En el momento de crearla eso es correcto.** Lo que está mal es
  que el dato quede horneado: `users` es UNA fila por persona y el país es del COMERCIO, no de ella. Quien
  nació comprando en un comercio dominicano queda con `+1` en la columna, y lo arrastra a cualquier
  comercio de cualquier país al que vuelva. El teléfono debería guardarse en forma NACIONAL y el país
  vivir en `users.country_id`.
- **Evidencia (producción, el caso reportado):** el usuario 312485 se creó el **2026-05-06 11:02:15**, el
  mismo segundo que su primera solicitud, en **Comercio Prueba · República Dominicana**
  (`countries.phone_code` = `+1`). Cuatro meses después, el **2026-09-03**, la misma persona origina dos
  veces en **Mediarte (Colombia)** — y sus seis OTP de ese día salieron igual contra `+13023398616`, por
  `mobile` y por `onboarding_web`. El comercio cambió de país; la fila del usuario no.
- **⚠ HAY UNA SEGUNDA PUERTA, distinta y con el mismo defecto de fondo:** otros **6 usuarios** quedaron con
  `+13…` **sin ningún comercio** (`users.allied_id` NULL, cero solicitudes), creados entre el 24/7 y el
  24/8, todos por `mobile`. Ahí el `+1` no sale del comercio sino del **cliente**: el móvil manda su propio
  `dialCode` y el backend lo pega. ⚠ Y la guarda anti-doble-prefijo del móvil no protege — compara con
  `str_contains($phoneNumber, $dialCode)` y el móvil manda `"+1"`, que ningún teléfono contiene; con un
  indicativo de un solo dígito sería peor, porque la comparación es una subcadena en cualquier posición.
  ⚠ Además `SendOtpCodeRequest` **no declara `dialCode`**, así que llega sin validar por el bolsón de
  input crudo, y nadie lo contrasta contra el país del comercio.
- **Alcance medido (30 días):** 16 OTP con `+1` sobre celulares colombianos, **8 usuarios**, del 2026-08-05
  al 2026-09-03. **Siete quedaron con `users.cell_phone = '+13…'`** y **seis no tienen ni una solicitud**:
  se registraron, el código se fue al NANP y nunca avanzaron. El octavo —el de Mediarte— terminó con el
  teléfono en NULL.
- **Arreglo:** dejar de hornear el indicativo. `users.cell_phone` en forma nacional, el país en
  `users.country_id` —que desde el 1/9 lo escribe el alta con el país del comercio— y el indicativo
  resuelto al ENVIAR, desde el comercio de ESA solicitud, que es lo que ya hacen `PhoneRoutingService` y
  `MerchantCountryService`. Mientras eso no pase, como mínimo: declarar `dialCode` en el request y
  rechazarlo si no coincide con el indicativo del comercio.
- **Estado:** a medias, comprobado leyendo el código el 2026-12-21. Sigue vivo el horneado al guardar. El envío del OTP, en cambio, ya no
  arma el destino con la columna: `PhoneRoutingService` recalcula el número nacional y en qué país es un móvil válido.
  ⚠ `otps.cell_phone` copia la columna de `users`; el destino queda en `otps.identifier`. Vivo en producción al 2026-09-03. ⚠ Es la MISMA raíz de **F-175** vista desde el daño: allá
  era una búsqueda que no encontraba, acá es un SMS que sale al país equivocado. Y explica por qué el
  arreglo de búsqueda por variantes no alcanzó: normaliza al LEER, y el problema está en la ESCRITURA.
  ⚠ El backfill `2026_09_01_130000_telefonos_pierden_el_indicativo_pegado` quita `+57`, `+1` y `+51` de
  los casos inequívocos, y salta los que colisionan con una fila ya normalizada. **Los de este hallazgo quedan afuera por
  otro motivo**: la regla del `+1` exige que el número empiece en 8 (dominicano), y un `+13…` no entra en ninguna.

### F-185 · Volver atrás en el flujo de la entidad REINYECTA el monto viejo: el financiado vive sólo en la query, y el rebote hacia adelante lo pisa con el del vehículo

- **Síntoma:** en el flujo vehicular de la entidad peruana, el asesor aprieta atrás para corregir el
  vehículo, el front lo devuelve hacia adelante — y a partir de ahí el marketplace cotiza sobre el
  **valor del vehículo** en vez del **monto a financiar**. Nada avisa: la pantalla se ve igual.
- **Causa raíz:** son dos piezas que por separado están bien.
  1. El monto a financiar (valor − cuota inicial − bono) **NO se persiste**: el formulario del vehículo
     lo calcula y lo manda **en la query** (`?amount=`), y `user_requests.amount` se queda con el valor
     del vehículo hasta que se elige entidad. Es deliberado y está escrito
     (`placement-form.tsx`: «NO SE TOCA `user_requests.amount`»).
  2. Pasado el gate, el formulario del vehículo **no era alcanzable** (hasta `24ac47b2`): el resolver honra `always_show`
     sólo mientras la etapa es `onboarding`, así que con la marca puesta lo salteaba y el loader
     **redirigía al paso siguiente** — con `withFunnelSearch(destino, url.search)`, o sea con la query
     de **la petición**. En un «atrás» esa query es la vieja: la del vehículo.
  Juntas: volver atrás no devolvía al formulario, y el rebote reescribía el monto con el anterior.
- **Evidencia (local, 2026-09-07, `make harness-bcp-return`):** vehículo 60.000, inicial 10.000, bono
  2.000 → a financiar **48.000**. Guardar el formulario redirige a `entidad/simulador?amount=48000` ✓.
  Pasado el gate, pedir `formulario/pre?amount=60000` (la URL que el navegador tiene en el historial)
  responde `→ formulario/post?amount=60000`. Y en el marketplace, la misma solicitud: con
  `?amount=48000` la entidad 207 cotiza **48.000**; sin la query, **180.000**. `user_requests.amount`
  quedó en 60.000 en las dos corridas.
- **Alcance:** la query se pierde con cualquier recarga sin parámetros, con un enlace pelado y con este
  rebote. El propio código lo anticipa (`route-helpers.ts`: «el monto es el caso que duele… ese monto
  es el que termina persistido al seleccionar la entidad») — lo que faltaba era medir por dónde pasa.
- **Arreglo:** persistir el monto a financiar en la solicitud al guardar el formulario, y que el
  marketplace caiga a ese valor y no al default del backend. Mientras tanto, el redirect del rebote no
  debería reenviar un `amount` que no calculó él.
- **Estado:** a medias, comprobado leyendo el código el 2026-12-21. ARREGLADO en `main` el rebote (`24ac47b2`, 2026-09-07): un
  formulario previo con `always_show` se sirve también pasado el gate, y guardarlo recalcula el monto. ABIERTO lo demás: el
  financiado no se persiste y, sin `?amount=`, el listado usa `user_requests.amount`, que es el valor del vehículo; y un
  formulario sin `always_show` sigue rebotando con la query vieja.

### F-186 · El gate manual de la entidad no tiene guarda de etapa: se vuelve a apretar con el atrás, y «Rechazado» niega una solicitud que ya siguió de largo

- **Síntoma:** una solicitud que el asesor ya aprobó en el gate («¿el cliente tiene oferta
  preaprobada?») aparece **Negada**, sin que nadie la negara desde el admin.
- **Causa raíz:** `entidad/simulador` y `entidad/resultado` **no miraban la etapa en su loader**. El
  resolver protege los formularios y el marketplace, pero estas dos pantallas se servían siempre, así
  que el botón «Rechazado» seguía vivo después de haber marcado «Aprobado». Y esa rama no era reversible:
  `closeRejectedRequest` cerraba la solicitud del lado nuestro y mandaba a `entidad/retorno`, que es
  terminal. (Hoy es `rejectAlternateFlowLender`: rechaza sólo a esa entidad, y la solicitud se niega si no queda otra.) El propio archivo lo dice — «RECHAZADO MATA LA SOLICITUD» — pero lo pensó como decisión
  única, no como algo que se puede volver a apretar.
- **Evidencia (local, 2026-09-07, `make harness-bcp-return`):** solicitud 466351 → «Aprobado» → BD en
  estado **9** «Formulario de perfil» y el funnel sigue a `formulario/post`. Se vuelve al gate y se
  aprieta «Rechazado» → `entidad/retorno?motivo=sin_campana` y BD en estado **6** «Negada».
- **⚠ Y hay una segunda mitad, que apunta al mismo hueco:** la marca de que el gate ya se pasó vive en
  la **cookie de sesión** (`alternate-flow-session-marker.server.ts`, que lo declara como limitación
  conocida). Medido: con una sesión nueva sobre la misma solicitud, `formulario/post` devuelve a
  `formulario/pre` — el asesor que cambia de equipo repite el tramo entero. Falla hacia el lado seguro;
  la versión duradera es una columna en la solicitud, que además cerraría lo de arriba.
- **Arreglo:** guarda de etapa en el loader de las dos pantallas, y que la decisión del gate se guarde
  donde sobreviva al dispositivo. Con la decisión persistida, volver al gate muestra lo que se decidió
  en vez de volver a preguntarlo.
- **Estado:** a medias, comprobado leyendo el código el 2026-12-21. ARREGLADO en `main` el atrás (`24ac47b2`, 2026-09-07, y
  `ab97bc0a`): `entidad/resultado` tiene la guarda en el loader y en el action; el simulador no la lleva a propósito, porque
  no escribe nada. ABIERTO: la aprobación vive sólo en la cookie, así que desde otro equipo se puede volver a decidir.

### F-187 · Un import estático deja `E2E_TARGET` en `dev`: el runner imprime «target local» y pega contra la BD COMPARTIDA

- **Síntoma:** `make harness-listing MERCHANT=<uno recién sembrado en local>` contesta **«no encontré
  una sucursal»**, aunque la fila existe y la misma consulta corrida a mano la devuelve. El encabezado
  dice `target local`, así que no se sospecha del ambiente. Con un comercio que existe en los dos lados
  (pullman) no falla: mide el ambiente equivocado **en silencio**.
- **Causa raíz:** el runner hace `process.env.E2E_TARGET ||= 'local'`, pero **arriba** tiene un
  `import` **estático** de `pkg/merchants.ts`, que importa `pkg/db.ts` → `pkg/env.ts`, y ahí `TARGET`
  se resuelve **una vez al evaluar el módulo**. Los imports estáticos de ES se evalúan **antes** de la
  primera sentencia del archivo, así que el módulo queda fijado en el default (`dev`) antes de que la
  asignación pueda correr. Los imports de `db`/`inject` de más abajo ya eran **dinámicos** —alguien
  conocía el patrón—; a éste le faltaba. Y el encabezado sigue diciendo la verdad de la intención, no
  la del código: *«E2E_TARGET default es dev → acá se fuerza local salvo override explícito»*.
- **Evidencia (2026-09-09):** con el orden del runner, `TARGET = dev` y el host
  `inertia-dev.…rds.amazonaws.com`; moviendo la asignación arriba del import, `TARGET = local` y
  `127.0.0.1`. Se ve también en la primera línea que imprime: antes del arreglo la API era
  `http://legacy-backend.inertia-develop`, después `http://localhost`.
- **⚠ Y no era sólo lectura.** `dev/listing.ts` registra un teléfono y hace `INSERT INTO user_requests`
  **sin** `assertWriteAllowed()` — la guarda se DEFINE en `harness/pkg/db.ts:213` y a `listing.ts`
  sólo le llega tres llamadas más adelante, a través de `pkg/inject.ts`. *(Acá decía «vive dentro de
  `pkg/inject.ts`», que se lee como si estuviera definida ahí; `inject.ts` es de los doce archivos que
  la LLAMAN.* ⚠ *Recomprobado el 2026-12-21: `dev/listing.ts` no la nombra, pero su INSERT va por
  `exec()`, que desde el 2026-09-15 (`e8d09d506`) la llama sola en toda sentencia que muta.)* O sea que la corrida alcanzaba a crear usuario y solicitud en la base compartida y recién
  después abortaba por la guarda, dejando huérfanos.
- **Alcance medido:** dos runners, `dev/listing.ts` y `dev/sweep.ts`. El barrido es
  `for f in dev/*.ts` comparando la línea del primer `import … from '../pkg/…'` contra la del
  `E2E_TARGET ||=`. ⚠ Y el `CLAUDE.md` de my-tools afirmaba «`dev/sweep.ts:35` ya lo fuerza» — es
  justamente la creencia que este defecto fabrica.
- **Arreglo:** el import pasa a **dinámico**, junto a los otros y después de la asignación. La lección
  generaliza más que el arreglo: **un `||=` de variable de entorno nunca gana a un import estático**;
  si un módulo lee el entorno al evaluarse, todo lo que lo alcance tiene que importarse dinámicamente.
- **Estado:** cerrado (2026-09-09). La guarda del `INSERT` de `listing.ts` también: vive en `exec()`. Desde el 2026-12-12
  el default de `E2E_TARGET` es `local`, no `dev`. ⚠ Contra la compartida sin permiso, el registro por API corre antes que
  la guarda, así que todavía puede dejar un usuario huérfano.

### F-188 · El payload builder de los documentos se elige por id de entidad QUEMADO: cualquier otra entidad revienta al firmar

- **Síntoma:** una entidad `rt=2` que reusa el catálogo de documentos del renting o del Rent to Own
  **lista bien, simula bien y muere al firmar** con `HTTP 500`. El runner lo reporta como «la
  generación de documentos devolvió HTTP 500»; el cuerpo real dice
  `Blade PDF generation failed: Undefined variable $nombre_cliente (View: …/lenders/motai/rto/contrato_rto_con_codeudor.blade.php)`.
- **Causa raíz:** `CatalogDocumentPayloadResolver::BUILDERS_BY_LENDER` era un **mapa por id de
  entidad** —`158 => MotaiRentingPayloadBuilder`, `193 => MotaiRentToOwnPayloadBuilder`—. Cualquier
  otro id caía a `OnboardingPayloadBuilder`, que produce `full_name`/`document_number` mientras esas
  plantillas piden `nombre_cliente`/`placa`. El builder es por **ENTIDAD** y la plantilla por
  **DOCUMENTO**, y aparearlos revienta en pleno render.
- **Evidencia (local, 2026-09-09, `make harness-case … CLOSE=1`):** una entidad nueva con el catálogo
  del RTO clonado → uReq 466419, listado `[210]`, **no cerró**, 500 en `GET
  /api/loans/requests/promissory-note/{ur}`. Y **el propio Rent to Own de Motai falla igual**:
  `CASOS='motai:173'` → uReq 466420, listado `[170, 169, 168, 6, 173, 8]`, mismo 500. O sea que no es
  del comercio nuevo: es del mapa.
- **Por qué el id no sirve como llave:** el Rent to Own es **193 en producción, 205 en qa y 173 en el
  dump local**. El commit `28b2d436` («point rent-to-own payload builder to the production lender id»)
  cambió 205 por 193 y con eso lo arregló en producción y lo rompió en los otros dos. Por eso
  `harness/suites/codeudor.json`, que declara que el 173 cierra en estado 11, **hoy falla**.
- **Lo dice el propio código.** El docblock del resolver documenta este modo de falla —es el que
  impedía firmar al 205— y deja el TODO: *«cambiar 158 y 205 por los ids de PRODUCCIÓN antes de
  desplegar… Mejor aún: resolver por `lenders.slug`, que sí es estable entre ambientes»*.
- **Arreglo:** el `slug` arregla los ambientes pero **no** al comercio nuevo, que tiene su propio slug.
  La llave que ya está en el dato y describe la forma del payload es **`lenders.product`**
  (`renting` / `rto`): con eso el builder se elige por producto y una entidad nueva del mismo producto
  funciona sin tocar código. Es el movimiento que el nodo `hardcodes-entidades` llama «convertir el
  `if` por identidad en config».
- **⚠ Y el arreglo del builder no alcanza para un comercio nuevo:** las plantillas que el catálogo
  nombra son de Motai (`…/lenders/motai/rto/…`), y un comercio distinto necesita las suyas, aprobadas
  por legal. El builder desbloquea la firma; la marca del contrato es otra entrega.
- **Estado:** arreglado en `main` desde `32e22122b` (2026-09-09): `CatalogDocumentPayloadResolver::builderFor` elige por
  `lenders.product` (`BUILDERS_BY_PRODUCT`), con excepciones por slug y por prefijo de plantilla, y ya no hay mapa por id.
  Lo que sigue vigente es la otra entrega: las plantillas de un comercio nuevo. Historia del arreglo: `Creditop-SAS/legacy-backend#1349`, la llave pasó a ser
  `lenders.product` (no el `slug` que proponía el TODO: un comercio nuevo tiene su propio slug y
  volvería a caer al genérico). Verificado corriéndolo: `codeudor.json` volvió a verde (2/2 en estado
  11) y una entidad nueva de otro comercio cierra en 11 con sus cinco documentos firmados. Se midió
  antes de cambiarlo que en **producción es equivalente** —las únicas con catálogo de firma son 155
  (`credit`), 158 (`renting`) y 193 (`rto`)— y que en **dev/qa repara**, porque ahí el RTO es el 205.
  Vuelto a comprobar leyendo el código el 2026-12-21.

### F-189 · La autogestión tiene flag y `legacy-application` lo ignora para rt=2: manda el WhatsApp igual, y su gemelo no

- **Síntoma:** un comercio configurado para **autogestión** —el cliente sigue solo, sin que nadie le
  mande nada— igual recibe el WhatsApp «Se ha enviado un mensaje de WhatsApp con un link para
  continuar el proceso». Se revisa la config, está bien, y no se entiende. Y peor: **el mismo comercio
  se porta distinto según qué monolito lo atienda**.
- **Causa raíz:** en `legacy-application` la condición es
  `if ($lenderByAllied->user_self_management && ($url != null && $url !== '') || $lender->response_type === 2)`.
  Por precedencia eso es `(A && B) || C`, así que **para toda entidad `rt=2` el `||` gana y el flag no
  se lee**. Adentro, si es rt=2 el `$url` se reescribe al handoff
  (`customer.continue-user-flow.index`) y se manda igual. La única salida es una lista quemada,
  `$excludedLenders = [6, 9]` (Addi), con el comentario `// TEMP`.
- **El gemelo NO lo tiene.** En `legacy-backend` (`Modules/Onboarding/App/Services/UserRequestService`)
  la misma condición es sólo `if ($lenderByAllied->user_self_management && ($url != null && $url !== ''))`
  — sin la rama de `response_type` y sin lista de excepciones. Hoy esa condición pide además que el flujo no siga en
  la misma pantalla: un rt=2 lleva la url de su propia `/confirmation`, y el mensaje sale sólo con el flag prendido y un
  asesor en el mostrador. Los dos monolitos contestan distinto a la misma pregunta.
- **El flag existe y es administrable.** Eran dos niveles; `allieds.self_managed` (apagaba el modal
  «Continua el proceso de solicitud con el asesor comercial») se eliminó con su columna el 2026-09-21 (`471874f2`). Queda
  `lenders_by_allieds.user_self_management` (esta entidad le manda el link al cliente), editable en la
  pantalla de entidades del comercio.
- **⚠ Y hay un TERCER mecanismo que no es config y conviene no confundir:** el middleware
  `RedirectIdValidationIfDesktop` (alias `onlyMobileValidation`) mira el **user-agent**; si es desktop
  genera un QR, manda el link y corta con **403 `continue-link-sent`**. Eso no es autogestión: es que
  la biometría necesita cámara. Es también por lo que el harness manda siempre UA de iPhone.
- **Arreglo:** un resolver hermano del que ya existe. `LenderTabBehaviorResolver::opensNewTab()` es
  puro y compartido entre el listado y la selección **justamente para que no divergan**, y
  `NequiPaymentService::isSelfManagement()` ya resuelve el par (`auth()->user()` + el flag de la entidad) en
  el backend «para que el front no lo infiera». El que contesta «¿se le manda el link o sigue
  solo?» ya existe en `legacy-backend` (`continuesInPlace()`, por el origen de la solicitud); falta en `legacy-application`: con él se borran el `|| response_type === 2` y la lista
  `[6, 9]`. Si hiciera falta una excepción por comercio, el patrón ya elegido en el repo es una clave
  en `settings` leída con caché (`corbeta_allieds`, `stratum_field_allieds`, `kyc_pipeline_allieds`).
- **Y lo que NO hace falta:** un `flow_id`. El catálogo de flujos sólo tiene `STANDARD` y
  `ALREADY_CONFIRMED_PRE_APPROVAL`, y de 360.717 solicitudes **360.710 tienen `flow_id = NULL`** — lo
  deja medido el docblock de `isSelfManagement()`.
- **Estado:** a medias, comprobado leyendo el código el 2026-12-21. ABIERTO en `legacy-application`: siguen el
  `|| response_type === 2` y la lista `[6, 9]`. En `legacy-backend` lo decide `continuesInPlace()` (2026-09-16).

### F-190 · El comercio se queda «pegado» al cambiarlo: su cookie de contexto viaja dentro del cache de sesión del harness

- **Síntoma:** cambiás de comercio en el panel del harness y **sigue apareciendo el anterior**, «por un
  buen rato». Reintentar no arregla: hay que insistir varias veces hasta que en algún momento agarra.
  Se lee como «algún caché», y por eso se buscaba en el front o en Laravel.
- **Causa raíz:** el layout del wizard escribe una cookie **`merchant_context`**
  (`{merchant_id, merchant_slug, merchant_name, allied_branch_hash}`, **24 h**) y esa cookie quedaba
  **dentro del `storageState`** que el harness persiste para no re-loguear. Cada corrida arrancaba
  restaurando el comercio de la corrida ANTERIOR — y como el cache se volvía a aplicar solo,
  reintentar no cambiaba nada; sólo «agarraba» cuando algo reescribía el archivo.
- **Evidencia (2026-09-09):** decodificando los caches, `.auth/cognito-state.qa.json` y
  `.staging.json` traían clavado `{"merchant_id":337,"merchant_slug":"comercio-pruebas-bcp",…}` con
  **23,7 h** por delante, y el de dev traía Alta Fleet.
- **⚠ Y los dos cachés que uno mira primero NO eran**, así que conviene descartarlos rápido: el del
  TEMA del comercio (logo/colores) es de **10 min** pero está keyeado por hash
  (`allied-theme:<hash>:<ureq>`), así que cambiar de comercio ya trae otra entrada; y el del perfil del
  asesor —el que decide la sucursal que el layout FUERZA— es de **60 s** y su propio comentario dice
  que es corto justamente «para que un cambio de sucursal se refleje rápido».
- **Arreglo:** sacar de la caché toda cookie que no sea sesión, en el mismo lugar donde ya se filtraban
  las `oauth2:*` (el state CSRF del handshake, que se acumulaba entre corridas por la misma razón —
  F-06/F-66). Y **sanear también al LEER**, no sólo al guardar: un cache envenenado no se cura solo, se
  restaura igual en cada corrida. Sacarla no pierde nada — el layout la reescribe en la primera
  navegación autenticada, y sin ella el contexto lo decide la URL y la sucursal del asesor.
- **La lección que generaliza:** en un `storageState` sólo va la SESIÓN. Cualquier cookie que guarde
  *en qué estás trabajando* —comercio, sucursal, paso— convierte el cache de login en un cache de
  estado, y el síntoma no se parece a un cache: se parece a que la app no te hace caso.
- **Estado:** cerrado (2026-09-09).

### F-191 · En autogestión el front manda al cliente a `/continue`, y esa ruta no existe bajo `/self-service`

- **Síntoma:** un comercio **autogestionado** (el cliente entra solo, sin asesor) elige su entidad y
  el flujo **se corta**. No es un mensaje raro ni un error de negocio: la pantalla siguiente es un
  **404**.
- **Causa raíz:** al terminar la selección, `available-lenders.tsx` redirige a `ROUTE_PATHS.continue`
  —el handoff, la pantalla que dice «continúa desde tu celular»—, y para renting/RTO lo hace **sin
  mirar ningún flag**: `if (isCalculatorProduct(lenderProduct)) return redirect(continue)`. Pero
  `continue` está declarada **sólo** en el árbol `merchant` de `routes.ts`, y en autogestión el
  cliente entra por el árbol público `/self-service`. La redirección apunta a una ruta que ahí no
  existe.
- **Evidencia (medida en local, comercio Alta Fleet):** caminando el wizard por HTTP con
  `make harness-walk-wizard CASES='alta:211' CLOSE=1`, el action del front responde
  `202 → /self-service/<hash>/<id>/continue`. Y las tres urls a mano:
  `/self-service/<hash>/<id>/continue` → **404**, `/merchant/<hash>/<id>/continue` → 302,
  `/self-service/<hash>/<id>/confirmation` → 200.
- **⚠ Y el mensaje también miente, que es lo que se ve primero:** el texto por defecto de esa
  pantalla es «Se ha enviado un mensaje de WhatsApp con un link para continuar el proceso», y en
  autogestión no se envía nada — el envío exige `lenders_by_allieds.user_self_management`. Eso hace
  que el defecto se lea como un problema de copy cuando en realidad la navegación está rota.
- **Arreglo:** el backend manda **`continueUrl`** en la respuesta de `update-user-request`, poblada
  sólo en autogestión y sólo para el flujo en plataforma (rt 2/3/4), y el front redirige ahí antes de
  llegar a la rama de renting/RTO. El criterio va a `LenderTabBehaviorResolver::continuesInPlace()`,
  junto al `opensNewTab()` que ya resolvía con el mismo trío. ⚠ La url la arma el back porque se
  construye con el id de solicitud que **persistió**, que no siempre es el de la ruta (el incidente de
  `docs/lenders/nequi/CONTRATOS.md` §1.7).
- **⚠ Y el CANAL es la mitad de la explicación, que es lo que más costó ver.** Hay tres contextos
  (`RouteContext`) y no son intercambiables: medido sin sesión, `/merchant/<hash>/solicitar` responde
  **302 a `/login`** —es el árbol del asesor, por definición— mientras `/self-service/<hash>/solicitar`
  y `/ecommerce/<hash>/solicitar` responden **200**. La autogestión entra por `/self-service`, donde
  nunca hay sesión, así que el criterio se cumple por el camino natural: **el asesor autenticado sigue
  mandando sobre la configuración del comercio** y no hace falta que el flag le gane a nada. Se evaluó
  invertir esa precedencia y se descartó por alcance (a un comercio vivo le cambiaba el 100% del
  volumen). ⚠ Probar esto por el árbol del asesor y concluir que «la autogestión no anda» es el error
  fácil: los dos árboles montan el MISMO módulo para `solicitar`, pero sólo uno es el de la
  autogestión.
- **⚠ Dos trampas del front al redirigir a una url que decide el back:** (1) `routeHelpers.redirect`
  **prefija el contexto de la ruta**, así que con un path absoluto produce
  `/self-service/<hash>/self-service/<hash>/<id>/confirmation` — hay que usar `redirectExternal`, que
  es un `redirect` pelado; y (2) `UrlGenerationService::buildUrl` devuelve una url **absoluta** (con
  `front_end_url` de settings), así que para continuar en el mismo browser conviene quedarse con el
  path y no sacar al cliente del origen donde vive su sesión.
- **⚠ No confundir con F-189**, que es el defecto espejo en `legacy-application`: ahí el problema es
  que **sí** manda el WhatsApp para todo rt=2 ignorando el flag. Los dos salen del mismo pedido
  —«que en autogestión no se le mande nada»— pero viven en repos distintos y se arreglan aparte.
- **Estado:** ARREGLADO en `main`, comprobado el 2026-12-21: `UserRequestService` puebla `continueUrl` con `continuesInPlace()`, y
  `continue` es una ruta compartida por los árboles del wizard (`frontend-monorepo#983` + `legacy-backend#1351`).

### F-192 · El botón de la fecha de pago no hace nada: el backend corta con 409 y el front se traga el error

**Síntoma:** el cliente elige la fecha de pago, aprieta «Continuar» y **no pasa nada**. Sin mensaje, sin
error en pantalla, sin nada en la consola. El caminador lo reporta como
`first-payment-date: el action no redirigió ni dio error · {}`.

**Son TRES cosas encadenadas, y conviene no confundirlas:**

1. **El backend sí contesta, y con un mensaje presentable.**
   `POST /api/loans/customer/requests/promissory-note/<ur>/confirm-payment-date` devuelve **409**
   con `"Tu solicitud requiere un codeudor aprobado antes de firmar los documentos."`
   (`CosignerRequirementService::assertApplicantMaySign`).

2. **El front lo TIRABA** (ya no: ver el Arreglo). El `catch` del action de `routes/first-payment-date.tsx` llamaba a
   `captureServerException` y **devolvía `undefined`** — sin `throw`, sin valor de error para la UI.
   React Router recibía «nada» y no navegaba ni pintaba nada. ⚠ Y en **local era completamente mudo**,
   porque `APP_ENV=local` apaga `getServerPostHog`: el error no quedaba ni en telemetría.

3. **Y el paso anterior no debió mandarlo ahí.** `resolvePostValidationStep` pregunta a
   `POST /api/loans/lender/available-quota/extended`, que para el mismo uReq contesta
   `type_policy_configured: false`, `"Aprobado: la entidad no define política para esta etapa; sin
   restricción adicional"` y **`next_step: first_payment_date`**. O sea que **dos endpoints del mismo
   backend contestan distinto sobre la misma solicitud**: uno rutea a un paso que el otro va a
   rechazar. La causa es un fallback que existe en un lado y no en el otro —
   `CosignerRequirementService::applicantPolicyType()` usa **type 2 si el lender lo tiene y type 1 si
   no**, y con type 1 encuentra la categoría con `requires_cosigner = 1`—, mientras el endpoint
   extendido concluye «sin política» y sigue de largo. El propio docblock del servicio dice que *la
   etapa que decide es la extendida*, así que el fallback contradice la regla que él mismo escribe.

**Evidencia (local, Alta Fleet, uReq 466464):** el GET de `select-payment-date` responde 200 con su
fecha; el POST de `confirm-payment-date` responde **409** con ese mensaje; y
`available-quota/extended` responde **200** con `next_step: first_payment_date`. Las tres a mano, con
UA de iPhone.

**Y el dato de configuración que lo dispara:** las **cuatro** categorías de AltaX tienen
`requires_cosigner = 1` —incluida «Premium»—, copiadas del molde de Motai RTO, que las tiene igual.
O sea que para este comercio TODO perfil exige codeudor.

**Arreglo, por dueño:**
- *front* — **HECHO** (`Creditop-SAS/frontend-monorepo#983`): el action devuelve el error en vez de
  `undefined`, rescata el `message` del cuerpo cuando lo hay, y la pantalla lo muestra con el banner
  que ya usaba `lender-otp-verification.tsx`. ⚠ Lo que lo hacía invisible no era el error sino el
  `catch` que no devolvía nada: sin valor, la UI no puede distinguir «salió bien» de «explotó».
  Verificado: el caminador pasó de «no redirigió ni dio error» a «respondió error: true», y en el
  navegador sale el texto exacto del backend.
- *backend*: que las dos puntas contesten lo mismo. El patrón de la casa para esto ya existe
  (`LenderTabBehaviorResolver`, compartido justamente para que el listado y la selección no
  divergieran).
- *config*: decidir si Alta exige codeudor en todos los perfiles o sólo en algunos.

**Estado:** a medias, comprobado leyendo el código el 2026-12-21: la mitad del front está arreglada en `main`; la del backend sigue
ABIERTA, y la de config es una decisión del comercio que no se ve en el código.

### F-193 · El caminado en verde no prueba la redirección: el harness NAVEGA al destino por su cuenta

**Síntoma:** el log de una corrida de autogestión dice
`autogestión: /self-service/<hash>/<ur>/confirmation` y el caso termina `1 passed`. Se lee como «el
front redirigió bien». **No lo prueba.**

**Causa:** `harness/dev/guided.spec.ts:1515` hace `customer.goto(`${selfServiceBase}/confirmation`)`
**siempre**, en los dos canales. Está ahí por el canal del asesor, donde la ventana B es otro
dispositivo y hay que llevarla al link a mano; pero en autogestión `customer === page`, o sea la misma
ventana que el front ya redirigió (o no). El `goto` tapa la diferencia: **un verde no distingue entre
«el front redirigió» y «el front no redirigió y el harness lo puso ahí»**. Es exactamente el error que
F-191 tuvo que destapar por otro camino (el 404 de `/continue`).

**Cómo se contesta de verdad, sin harness** — la redirección la deciden dos piezas y las dos se pueden
medir solas:

    # 1) el backend: qué URL manda (sin sesión de asesor = la condición de autogestión)
    curl -s -X POST http://localhost/api/onboarding/loan-application/update-user-request/<ur> \
      -H 'Content-Type: application/json' -H 'Accept: application/json' \
      -d '{"user_request_id":<ur>,"lender_id":<id>,"amount":2000000,"original_amount":2000000,"fee_number":52,"initial_fee":0}'
    # → data.continueUrl = http://localhost:5174/self-service/<hash>/<ur>/confirmation

    # 2) el front: la usa tal cual — `redirectExternal(continuationPath(continueUrl))`
    #    (available-lenders.tsx:852-853; el path sale de Onboarding/App/Services/UserRequestService.php:661-668)

Medido así el 2026-09-10 contra local: el destino es `/confirmation`, **no** `/continue`, y lo decide
el flujo. El uReq tiene que estar en estado 9 (en el marketplace, sin entidad elegida).

⚠ **Y hay una trampa encima, que a mí me hizo dar una vuelta:** cargar ese `/confirmation` en un
navegador de escritorio muestra la pantalla de **«Por motivos de seguridad debes continuar desde tu
celular»** con un QR, no la de cuotas. No es un bug: es `RedirectIdValidationIfDesktop`, que decide por
**user-agent**. Con user-agent móvil, la misma URL pinta «Continúa con tu solicitud» → la entidad → el
monto → «Confirmar», con el stepper en *1 Identidad · 2 Plazos · 3 Firmas*. Verificar esta pantalla
desde el escritorio y concluir que la redirección está mal es el modo de falla.

**Arreglo (pendiente, a propósito):** el `goto` tiene que ser condicional —`if (!autogestion)`, igual
que el bloque del handoff que está justo arriba— y el canal de autogestión debería **esperar** la URL
en vez de navegarla. No se aplicó porque Miguel pidió no tocar el harness hasta que los dos PRs
estuvieran en `main`; ya están, y al 2026-12-21 el `goto` sigue sin condición (sólo avisa en el log si el front quedó en `/continue`).

**Estado:** ABIERTO (el harness), MEDIDO (el flujo).

### F-194 · El despliegue del wizard se cae por un import sin usar, y las tres herramientas de siempre dicen que está bien

**Síntoma:** el build de Docker falla en `pnpm turbo run build --filter=loan-request-wizard` y la cola
del log es un array de ~90 rutas terminado en `... 75 more items`, que no dice nada. El PR tenía **448
pruebas en verde, `tsc` en su línea base y el hook de biome pasando**.

**El error real está ARRIBA de ese volcado** — buscalo, no leas la cola:

    ✗ Build failed in 351ms
    [commonjs--resolver] Server-only module referenced by client
        '~/utils/posthog.server' imported by route 'app/routes/request-canceled.tsx'
      But other route exports in 'app/routes/request-canceled.tsx' depend on '~/utils/posthog.server'.

**Causa raíz:** un `import { captureServerException }` de `~/utils/posthog.server` que quedó **sin
usar** al reemplazarlo por otro helper. React Router 7 sólo saca el código de servidor de los exports
`loader`, `action`, `middleware` y `headers`; una referencia al módulo que no puede atribuir a ninguno
de esos cuatro la considera alcanzable desde el cliente y corta el build. El mensaje habla de «otros
route exports» y manda a buscar un uso en el componente **que no existe**: lo que sobra es el import.

**Por qué no lo atrapó nada** (medido el 2026-09-10):

| herramienta | qué dijo |
|---|---|
| `vitest` | 448 en verde — **no compila** |
| `tsc` | 218 errores, **ninguno** en ese archivo: un import sin usar no es error de tipos |
| `biome` | **sí lo vio**, `lint/correctness/noUnusedImports` … como **`warning`**, así que no corta el hook ni el exit code |
| `pnpm turbo run build` | ✗ falla — **es la única vara** |

⚠ **La lección, y es del repo entero: un warning de import sin usar sobre un módulo `.server` es un
rompe-build, no una pelusa.** Cualquier PR que toque imports de `*.server.ts` se valida con el build,
no con las pruebas.

**Cómo encontrarlos todos de una** (no sólo el que el build alcanzó a nombrar — se detiene en el
primero):

    python3 - <<'PY'
    import re, pathlib
    for f in sorted(pathlib.Path("apps/loan-request-wizard/app").rglob("*.ts*")):
        s = f.read_text()
        m = re.search(r'import\s*\{([^}]*)\}\s*from\s*"~/utils/posthog\.server"', s)
        if not m: continue
        nombres = [n.strip() for n in m.group(1).split(",") if n.strip()]
        cuerpo = s[:m.start()] + s[m.end():]
        sin_usar = [n for n in nombres if not re.search(r'\b'+re.escape(n)+r'\b', cuerpo)]
        if sin_usar: print(f, "→ no usa:", ", ".join(sin_usar))
    PY

**Arreglo:** sacar el import sobrante. Dos archivos lo tenían — `routes/request-canceled.tsx` y
`routes/bancolombia/bnpl/processing.tsx` — y con eso el build cierra 2 de 2.

**Estado:** cerrado (el arreglo), ABIERTO como proceso: subir `noUnusedImports` a `error` en
`biome.json` convertiría este caso en un commit bloqueado en vez de un despliegue caído.

### F-195 · El arnés «se salta» personal-info, y la causa es que NO LIMPIA — el scrub no ve al usuario

**Síntoma:** una corrida del panel entra por el OTP y aparece directamente en `/lenders`. La pantalla
de datos personales —«Nombres», «Apellidos», documento, fecha de nacimiento— no se muestra nunca, y
se lee como «el arnés inyecta demasiado» o «esa pantalla no existe en este flujo».

**Causa raíz — DOS eslabones, y el primero engaña:**

1. **No es la inyección.** `dev/guided.spec.ts` ya pasa `skipIdentity: true` a `synthFill` en sus dos
   sitios (`dev/guided.spec.ts:1264`, `dev/guided.spec.ts:1352`), o sea que la corrida **no** escribe la identidad: sólo el buró.
2. **Es el SCRUB.** `pkg/advisor.ts` buscaba los usuarios a borrar con
   `WHERE cell_phone = ?` — **igualdad exacta**. Y el mismo teléfono vive en la base con formatos
   distintos según por dónde entró. Medido el 2026-09-10 en la compartida, para `3131010101`:

   | user | `cell_phone` | quién es |
   |---|---|---|
   | 1827430 | **`+13131010101`** | `SYNTH TEST USER`, doc `2900502072`, **creado en JUNIO** |
   | 1827431 | `+573131010101` | `TEMPORAL USER` |

   Con `cell_phone = '3131010101'` el scrub encontraba **cero**. El usuario de junio sobrevivía **con
   su identidad puesta** —arrastrada de la uReq 502072, del 3 de septiembre—, la solicitud nueva lo
   reusaba por teléfono, y el backend, que tiene una rama escrita justo para eso en
   `validateOtpCodeAndRedirectOrchestrator` («por donde entra quien vuelve con la información personal
   ya cargada»), lo pasaba de largo.

**O sea que el arnés dejó de aislar las corridas y nada lo avisó.** El síntoma no apunta al scrub en
ningún momento: apunta a la inyección, que es la parte que sí funcionaba.

**Arreglo:** el scrub compara por los **últimos 10 dígitos**, normalizando `+`, espacios y guiones a
los dos lados, y **reporta los formatos que encontró** — para que el próximo formato raro se vea en el
rastro y no se descubra depurando. Lo que NO se amplía es el guard `cognito_id IS NULL OR ''`: eso es
lo que mantiene el borrado del lado de los usuarios cliente y lejos de las cuentas de asesor.
Comprobado en lectura antes de aplicarlo: el SELECT nuevo alcanza **2** usuarios (los dos sintéticos),
el viejo **0**, y **ninguna** cuenta con `cognito_id` comparte ese número.

⚠ Y para un móvil colombiano los últimos 10 dígitos SON el número entero, así que pasar de «igual» a
«termina igual» no agrega candidatos reales: sólo alcanza las variantes con prefijo del mismo número.

**Y una limpieza más amplia, que salió de la misma conversación:** el scrub por teléfono deja limpia
ESA corrida, no la acumulación — local tenía **1.341** usuarios sintéticos con identidad, cada uno una
trampa latente para el día que un teléfono o un documento se repita. `dbops scrub-sinteticos` (SÓLO
local) los borra al arrancar cada corrida.

⚠ **Y acá el matiz que casi me hace borrar de más.** Los `TEMPORAL USER` (`document_number LIKE
'TEMP-%'`) son **16.248** en local, y la primera versión los dejó afuera enteros argumentando que no
llevan identidad. Era la pregunta equivocada. Cruzándolos contra los **68** teléfonos de
`settings.qa_otp_bypass_phones`: **13** están en un teléfono de prueba —del arnés, y se borran— y
**16.234** están en un teléfono cualquiera: son **personas que empezaron un registro y lo
abandonaron**. Borrar ésos no habría sido limpiar data de prueba sino destruir registros reales. El
cruce con la lista de bypass —la misma que el producto usa para saltarse el OTP— es lo único que
distingue una cosa de la otra.

⚠ **De dónde salió el `+1` no se pudo atribuir**, y el sospechoso obvio está descartado:
`normalizePhoneE164` (en `analytics-taxonomy.ts` del wizard, que en `main` de 2026-11 ya no la tiene) convertía 10
dígitos a **`+57`**, no a `+1`, y además alimenta la analítica, no `users.cell_phone`. El usuario es de
junio. Con el arreglo el formato deja de importar, que es mejor que perseguir un valor viejo.

**Estado:** arreglado (el scrub) · el origen del `+1`, ABIERTO y sin costo. Desde el 2026-10-13 el scrub por teléfono en
local ARCHIVA al cliente anterior en vez de borrarlo (`HARNESS_SCRUB=delete` lo borra); en la compartida lo sigue borrando.

### F-196 · El recorrido cerraba en verde en local con el payload que el banco rechaza: tres huecos de fidelidad, encadenados

**Síntoma:** `make harness-qr` cierra el canal QR en **estado 25 con código emitido**, en los dos
productos, mientras en producción las mismas solicitudes se **cancelan**. Ningún ambiente levantaba el
problema, así que el incidente del centinela `document_type = '-'` llegó a producción y estuvo ocho
días sangrando (~25 fichas nuevas por día con documento real y el centinela) sin que una corrida local
lo delatara.

**Causa raíz: TRES huecos distintos, uno arriba del otro, y los tres en el MISMO campo.** Cualquiera de
los tres, solo, alcanzaba para que el recorrido cerrara en verde — por eso arreglar uno no habría
bastado, y por eso conviene leerlos juntos:

| # | dónde | qué hacía | por qué tapaba |
|---|---|---|---|
| 1 | `harness/mock-bancolombia/server.mjs` | validaba headers y rangos, **no** el tipo de documento | el payload que el banco rechaza con `SA400` pasaba |
| 2 | `harness/dev/qr-corbeta.ts` | llamaba a `phone/register` **sin** `document_number` | el alta creaba la ficha con `TEMP-…`, que es el caso **sano**: la fila incoherente sólo nace cuando el alta recibe el número |
| 3 | `harness/pkg/inject.ts` (`synthFill`) | escribía `document_type` **justo después** del alta | la compuerta del lender veía un tipo válido donde en producción ve el centinela |

**Lo que el banco contesta de verdad**, medido en producción el 2026-09-09 (`logs.id = 12141701`,
uReq 552082):

    request   {"data":{"customer":{"identification":{"type":"-","number":"1014257745"}},…}}
    response  400 · {"code":"SA400","detail":"El valor del parámetro type no hace parte de los
                     valores válidos"}

**El hueco 3 es el que más enseña, porque no parece un hueco: parece una ayuda.** `synthFill` completa
los datos de la persona para que la corrida pueda avanzar, y al hacerlo **adelanta el reloj del flujo**.
En autogestión el cliente declara su teléfono y su número de documento en la primera pantalla y **nunca
su tipo**; la compuerta de preaprobación le habla a la entidad *antes* del formulario de datos
personales. Rellenar el tipo ahí no es sembrar un dato de prueba: es cambiar el ORDEN del flujo, y el
orden era justo lo que fallaba. La opción nueva `keepDocumentType` deja el tipo que escribió el alta.

⚠ **La lección general: un mock que es más laxo que el proveedor no es un mock incompleto, es un
oráculo invertido** — convierte «esto se rompe» en «esto anda». El propio `server.mjs` ya lo decía para
otro endpoint («se valida acá lo mismo que valida el banco… para que un sobre plano NO pase en local y
sí falle contra el banco»); el campo del tipo de documento se había quedado afuera de esa regla.

⚠ **Y el corolario que cuesta más aceptar: un relleno sintético que adelanta un paso del flujo puede
invalidar la prueba entera sin que nada se ponga rojo.** Antes de confiar en un recorrido verde, la
pregunta no es «¿pasó?» sino **«¿en qué orden pasó, y ese orden es el del cliente?»**.

**Arreglo, y cómo se midió** (con el arreglo del backend puesto y quitado, sobre el mismo runner):

    sin el arreglo   consumo   9 ok · 12 en rojo · estado 3 · sin código
                               `Error loan - validate` → 400 `SA400`, idéntico en forma al de producción
    con el arreglo   consumo  23 ok ·  0 en rojo · estado 25 + código
                     bnpl     22 ok ·  0 en rojo · estado 25 + código · `document_type="CC"`

El runner además **afirma** sobre la fila: documento real con el centinela es un muro con su
explicación, no una línea informativa. Eso es lo que convierte la corrida en una prueba.

⚠ **Y la guarda del mock rechaza SÓLO el centinela, no el campo ausente.** La lista blanca real del
banco no está documentada de nuestro lado, así que se rechaza únicamente lo que se MIDIÓ rechazado.
Rechazar además lo ausente rompía `npm run contrato:bancolombia` —que sondea los endpoints con un sobre
mínimo— y, peor, habría sido inventar una regla del proveedor: **un mock que rechaza lo que no midió
deja de ser un oráculo y pasa a ser una opinión**.

⚠ **BNPL sigue sin poder reproducirlo por su cuenta**, y no es del arnés: es
`application/app/Actions/Lenders/BancolombiaBnpl.php:707`, que manda
`app()->environment() === 'production' ? $user->document_type : 'CC'`. Fuera de producción **siempre**
viaja `CC`. En `legacy-backend`, que es el que recorre este runner, es más simple: `BancolombiaBnpl.php:843` manda `'CC'` fijo en
todos los ambientes, producción incluida. La guarda se puso igual en `validate-quota` para el día que ese ternario se quite; el camino
que sí reproduce es **Consumo**, cuyo builder (`app/Services/ApiBancolombiaLoanRequestBuilder.php`, op
`validate`) no tiene ternario y manda el tipo crudo en todos los ambientes. Que el payload de producción
difiera del de todos los demás ambientes merece su propia discusión.

**Estado:** arreglado (los tres huecos del arnés) · el ternario de `legacy-application` y el `'CC'` fijo de `legacy-backend`,
ABIERTOS (comprobado leyendo el código el 2026-12-21).

### F-197 · «La página expiró» al guardar en el admin local — TRES causas apiladas, cada una tapando la siguiente

**Síntoma:** en el admin de `legacy-application` en local, cualquier intento de guardar un comercio
—cambiar un texto, subir una imagen— contesta **«La página expiró, vuelve a intentarlo.»**. El
mensaje manda a mirar la sesión, que está perfecta.

⚠ **Y NO SE VE COMO UN 419.** El `VerifyCsrfToken` de ese repo está **sobreescrito**: atrapa el
`TokenMismatchException` y hace `redirect()->back()->with('status', …)`. Llega como un **302**, así
que el camino de éxito y el de falla se distinguen **sólo por el `Location`** — `/aliados/{id}` es
que guardó, `/aliados/{id}/puntosdeventa` (o de donde vengas) es que falló. Medir «302 = guardó»
es el primer error, y lo cometí.

**Las tres causas, en el orden en que aparecen al ir destapando:**

**1 · `SESSION_DOMAIN=.localhost` — Chromium DESCARTA las cookies.** Laravel las emite con
`domain=.localhost` y `.localhost` es **sufijo público**, así que un dominio con punto inicial no se
le puede asignar a `admin.localhost`. Sin la cookie `XSRF-TOKEN`, Axios no manda el
`X-XSRF-TOKEN` y el CSRF falla siempre. **Le pasa a todo formulario del admin en local, no a uno.**

⚠ `curl` SÍ acepta `domain=.localhost`, así que el endpoint probado con curl «funciona» y el
navegador no. Si reproducís con curl no vas a ver nada.

⚠ El arnés ya conocía la MITAD de esto —`dev/open-admin.ts` inyecta la cookie de sesión con `url`
y no con `domain`, y lo tiene comentado— pero la de CSRF **sólo puede venir del servidor**: no hay
inyección posible. Arreglo: `SESSION_DOMAIN=` vacío en el `.env` local. Costo declarado: la sesión
deja de compartirse entre subdominios (`admin.` / `aliados.` / `api.`).

**2 · Debajo había un 500 que nada mostraba: `Unknown column 'min_amount'`.** El formulario manda
`min_amount`/`max_amount` SIEMPRE, y esas columnas las crea una migración que vive en
**`legacy-backend`** y que en la base local nunca corrió. O sea: **un formulario de un monolito
depende de una migración del OTRO**, y en local eso se desincroniza sin avisar. Arreglo:

    ./vendor/bin/sail artisan migrate --path=database/migrations/<la migración>.php

**3 · Y un `v-file-input` vacío manda `[]`, no null** — ver **F-198**.

**La lección que generaliza, y es la cara:** cuando tres fallas se apilan, **la de afuera decide qué
mensaje ves**, y ese mensaje describe la de afuera. Arreglar sólo esa deja el síntoma igual y parece
que el arreglo no sirvió. El orden correcto es destapar de afuera hacia adentro y **volver a medir
después de cada capa** — acá hubo que hacerlo tres veces.

**Cómo diagnosticarlo sin adivinar** (fue lo único que funcionó): manejar el formulario con un
navegador real y registrar la petición, en vez de reproducir con `curl`:

    page.on('request',  r => r.method() === 'POST' && console.log(r.headers()['x-xsrf-token']))
    page.on('response', r => console.log(r.status(), r.headers()['location']))

Ahí se ve, en una corrida: si el token viaja, si la respuesta es 302/500, y a dónde redirige.

⚠ **Un rastro que ayuda poco:** `legacy-application` tiene `LOG_CHANNEL=stack` y en local
`storage/logs/` puede estar **vacío**. El cuerpo del 500 trae la excepción completa; pedirlo es más
rápido que buscar un log que no existe.

**Estado:** cerrado en la máquina de Miguel (las tres). Los `.env` son por máquina, así que en otra
puede volver a pasar. El `.env.example` de `legacy-application` en `main` trae `# SESSION_DOMAIN=` comentado
(leído el 2026-12-21): quien lo copie queda sin dominio y no cae en la causa 1, pero falta el porqué, que es lo
que frenaría a quien le ponga `.localhost`.

### F-198 · Un `v-file-input` vacío manda un ARRAY VACÍO, y `nullable` no lo salva

**Síntoma:** un formulario con un campo de archivo OPCIONAL no se puede guardar: contesta «tiene que
ser una imagen PNG o JPG» **aunque nadie haya tocado ese campo**. Para guardar hay que volver a
subir el archivo cada vez.

**Causa:** `v-file-input` con `v-model` inicializado en `[]` manda `[]`, no la ausencia del campo.
Laravel no considera nulo a `[]`, así que `nullable` no corta la cadena y la regla siguiente
—`image`, `mimes`, `file`— se ejecuta sobre un array y falla.

⚠ **Y por qué los campos viejos del mismo formulario no lo sufren, que es la parte que engaña:**
`image` y `banner_url` de `AlliedInfoEdit.vue` mandan `[]` igual, pero **no tienen NINGUNA regla** en
el `UpdateRequest`. No es que estén bien: es que nadie mira lo que llega. Copiar «como los de al
lado» reproduce el agujero en vez de evitarlo.

**Arreglo** — normalizar antes de validar, que deja los campos validables de verdad:

    protected function prepareForValidation(): void
    {
        foreach (['welcome_logo', 'welcome_background'] as $campo) {
            if ($this->has($campo) && ! $this->hasFile($campo)) {
                $this->merge([$campo => null]);
            }
        }
    }

**Y dos cosas más del mismo formulario, medidas el 2026-09-10:**

· **Un máximo mayor que el de PHP es un máximo que no existe.** Se declaró `max:4096` (4 MB) contra
  un `upload_max_filesize` de **2M**: el archivo no llega nunca a Laravel, así que la regla ni se
  evalúa. Los tres desenlaces por tamaño, medidos: **≤2 MB → guarda**; **3 MB** (pasa
  `upload_max_filesize`) → 422 con el texto por defecto «Subir X ha fallado.», que no dice nada;
  **10 MB** (pasa `post_max_size`, 8M) → **413**. Conviene declarar el tope por debajo de los dos
  límites de PHP, avisar el peso en el navegador ANTES de mandar, y escribir el mensaje de la regla
  `uploaded`, que es la que dispara de verdad.

· **Elegir un archivo no cambia nada en pantalla** si al lado se muestra la imagen ya guardada: se
  lee como «la subida no funcionó». Una previa local (`URL.createObjectURL`, revocada al cambiar y
  al desmontar) lo resuelve sin subir nada.

**Estado:** arreglado en `Creditop-SAS/legacy-application#131`.

### F-199 · Un id de entidad NO significa lo mismo en local y en la base compartida — y el flujo cambia de largo sin que nadie lo pida

**Síntoma:** el mismo comercio, sembrado con el mismo spec, se porta distinto en local y en
qa/dev/staging: en uno el cliente ve una pantalla más que en el otro, y la entidad clonada se cae al
firmar.

**Causa raíz — los ids son de cada base, no del dominio.** Medido el 2026-09-10:

| | local | base compartida (dev = qa = staging) |
|---|---|---|
| `lenders` 170 | «Motai RB» (rt=2, **rto**) | «My Tech YA» (rt=2, **credit**) |
| `lenders` 173 | «Rent to Own» | «Efectivo» (**rt=0**) |
| «Rent to Own» | es el **173** | es el **205** |

Un spec de siembra con `molde_operativo: 170` clona en la compartida la familia de producto
equivocada. El síntoma llega tarde y disfrazado: la entidad **lista bien, simula bien y revienta al
firmar** — es el mismo modo de falla de **F-188**, pero autoinfligido.

⚠ **Y hay un segundo efecto, más difícil de ver: el LARGO del flujo.** El sembrador clona
`lender_requirements` del molde, y ahí viene `dynamic_form_type_id`. En local el molde lo trae en
`NULL` y en la compartida en **7** (`motai-renting`), así que la entidad nueva heredó un formulario
dinámico entero que en local no existe — una pantalla de más que nadie declaró y que corta cualquier
caminado. Es la MISMA trampa que el sembrador ya documentaba para Ábaco: **heredar una decisión de
negocio por venir en la misma fila**.

⚠ Y la base local no siempre puede reproducirlo: su volcado no traía la fila `form_types` 7 —tiene
1-6, 8 y 9— así que el FK corta la siembra con un 1452. Por eso el Motai de local tiene el
formulario apagado y el de la compartida prendido: **es el volcado, no una decisión de nadie.**

**Arreglo:** resolver los moldes **por nombre** y no por id al pasar de ambiente, y **declarar en el
spec** todo lo que cambie el flujo (`form_dinamico`, como ya se hacía con `abaco`) en vez de
heredarlo. Cuando se hereda igual, avisarlo en el rastro de la siembra.

⚠ **Lo mismo vale para los HASHES de sucursal:** el mismo comercio tiene hash distinto en cada base,
así que el panel y `bin/advisor` lo resuelven por base: desde el 2026-10-21 en `harness/harness.json`
(`bases.local`, `bases.shared`, `bases.prod`), y antes con `por_target` en `.flows.json`. Dos trampas medidas
en el formato viejo: el hash de un target que no es local va en `por_target[TARGET]` y **no** en `branch_hash` —que
por convención es el de local, el fallback—, y la escritura del sembrador **reemplazaba la entrada
entera**, borrando el `por_target` que un humano hubiera puesto. O sea que re-sembrar local
desarmaba el panel para qa, en silencio.

**Estado:** cerrado en el sembrador (`harness/dev/mount-merchant.ts`) para el formulario heredado y para el
registro, que ahora se funde por base. Los moldes NO se resuelven por nombre: se siguen buscando por id, y el cruce
se evita con un spec por base (`alta.json` y `alta-compartida.json`). Comprobado leyendo el código el 2026-12-21.

### F-200 · El backend local está en OTRA rama, y el síntoma se lee como un defecto del producto

**Síntoma:** un flujo que funciona en qa falla en local con errores que parecen del producto. Dos
casos medidos el mismo día, los dos con la misma causa:

| lo que se veía | lo que era |
|---|---|
| la generación de documentos devuelve **HTTP 500** | el resolver de builders de esa rama mapea por **id quemado** y la entidad nueva no está en el mapa — el arreglo por producto vive en otra rama |
| el wizard muestra el monto y **no la pantalla de bienvenida** | esa rama no tiene el código que sirve `allieds.pages`, así que el tema llega con `pages: null` aunque el JSON esté en la base |

**Causa:** el contenedor de `legacy-backend` sirve **el working tree**, así que corre la rama en la
que esté parado el repo — que casi nunca es la rama de lo que estás probando. Miguel trabaja en
varias a la vez; el arnés y el wizard no lo saben y no tienen por qué.

⚠ **Y la base de datos NO cambia con la rama.** Ésa es la parte que confunde: el dato está puesto
—la columna existe, el JSON está escrito, el comercio lista— y el código que lo lee no está. Todo
apunta a «el dato está mal» cuando lo que falta es el código.

**El chequeo, antes de depurar cualquier cosa en local** (diez segundos, y ahorra horas):

    cd ~/Desktop/CREDITOP/github/legacy-backend && git log --oneline -1 && git branch --show-current
    git merge-base --is-ancestor <commit-de-tu-PR> HEAD && echo "SÍ tiene tu cambio" || echo "NO lo tiene"

**Y el corolario para no perder el tiempo al revés:** si tu rama no está en el local que corre, el
lugar honesto para verificarla es el ambiente donde SÍ está desplegada. Las dos fallas de arriba
funcionan en `qa`, donde el PR está mergeado — comprobado el mismo día contra el backend desplegado.

⚠ Este es el mismo error de medición que ya costó una vuelta en la otra dirección: screenshotear el
wizard estando el FRONT en otra rama y reportar que la pantalla no existía. La regla que cubre las
dos: **antes de reportar una ausencia, comprobá que el código que la produciría está corriendo.**

**Estado:** no tiene arreglo de código — es disciplina. Por eso está acá.

### F-201 · El motor HTTP del arnés dice «listó» donde un usuario real no puede pasar

**Síntoma:** el mismo comercio sale **verde por HTTP y rojo con navegador**. Por HTTP: «listó 5
entidades». Con navegador: *«solicitar: sin botón habilitado para avanzar»*, en la primera pantalla.

**Causa:** el motor HTTP **postea la acción del front directo**, así que se salta todo lo que el
cliente valida ANTES de habilitar el botón. En estos comercios lo que falta es elegir el **producto**:
la pantalla pide «Selecciona tu producto» y el botón queda `disabled` hasta que hay uno. El
autorrelleno no toca ese combo —no es un input de texto— y el motor HTTP ni se entera de que existe.

> **MEDICIÓN · 2026-09-11 · correlación perfecta en 6 comercios.** Los que tienen productos cargados
> se traban; los que no, caminan:
>
> | comercio | productos | HTTP | navegador |
> |---|---|---|---|
> | motai | 1 | ✓ «listó» | ✗ trabado |
> | dentix | 5 | ✓ «listó» | ✗ trabado |
> | sonria · gaes · celucambio · alta-fleet | 0 | ✓ | ✓ |
>
> Comprobado a mano: eligiendo el producto y poniendo un monto válido, el botón **se habilita**.

**Por qué importa más de lo que parece:** no es «al arnés le falta rellenar un campo». Es que el motor
rápido —el que uno usa por defecto— **certifica como sano un comercio por el que nadie puede pasar**.
Un verde que no significa lo que uno cree es peor que un rojo.

**Arreglo:** que el autorrelleno elija el producto (es un combo con buscador: `Buscar tu producto…` +
su trigger), y —más importante— que el motor HTTP **no declare «listó» sin haber comprobado que el
botón estaba habilitado**, o que diga explícitamente que no lo comprobó.

**Estado:** ABIERTO. El diagnóstico está medido; el arreglo no está hecho.

### F-202 · El front le pregunta al microservicio por entidades cuya clave no existe, y pinta un «Reintentar» que nunca puede funcionar

**Síntoma:** en el listado, una entidad muestra **«No pudimos consultar esta entidad»** con un botón
de **Reintentar**. Reintentar no cambiaba nada, nunca. *(El botón ya no sale en `main`, leído el 2026-12-21: el
front sólo lo ofrece si otro intento puede cambiar la respuesta, y un 400 no entra. El mensaje sigue.)*

**Causa:** la clave que viaja al servicio de pre-aprobados se **deriva del `slug` del lender**, con dos
excepciones escritas a mano:

    key: isCreditopXType(response_type) ? "creditop_x"
       : isWelliLender(id)              ? "welli"
       : lender.slug                     // ← todas las demás

…pero el microservicio valida contra un **registro CERRADO** —11 claves cuando se midió; el 2026-12-21 son 12, más
las que empiezan con `brilla-` y los alias `credifamilia-materiales` y `banco-finandina`—
(`LendingProductKey.Validate`, leído en el repo del servicio) y corta con **400** *antes* de mirar nada
más. Un slug que no está en esa lista no es «no encontrado»: es una petición inválida, y lo será
siempre.

> **MEDICIÓN · 2026-09-11 · contra PRODUCCIÓN (solo lectura).**
>
> | | |
> |---|---|
> | entidades activas con `response_type <> 0` | **140** |
> | …cuyo slug ES una clave válida | **7** |
> | …sin clave válida y **cableadas a una sucursal activa** (o sea, pueden listarse) | **98** |
>
> ⚠ **Y el matiz que cambia la lectura, medido después:** las 7 que funcionan son justo las que
> importan —Bancolombia BNPL (68), consumo (100), Credifamilia, Meddipay, Prami, Welli, BCP consumo—,
> porque **en producción alguien renombró sus slugs para que coincidan** (`bancolombia_bnpl`,
> `bancolombia_consumer_loan`). O sea: la derivación por slug **funciona por convención, no por
> diseño**, y nada impide que un rename la rompa en silencio.
>
> Y ya hay dos grietas visibles:
>
> 1. **Las variantes de Welli** (`welli-ts`, `welli-t0`, `welli-risk`) NO tienen slug válido: hoy las
>    salva el `isWelliLender(id)` quemado en el front. **Ese hardcode es portante** — sacarlo sin
>    reemplazo rompe tres entidades vivas.
> 2. **La cola larga** —Banco de Bogotá, Su+pay, Approbe, Compensar…— se consulta con su slug y recibe
>    400. En local se vio en vivo: `celucambio` pintó así a **Banco de Bogotá** y a **Su+pay**.
>
> ⚠ **El dump local NO tiene los slugs de producción** (allá 68 es `bancolombia-compra-y-paga-despues`),
> así que el síntoma se ve peor en local que en prod. No midas esto contra local.

⚠ **Y el gate no lo tapa:** `isPreApprovalBlocked` decide por las políticas de datacrédito
(`can_check_preapproval`), no por si la clave existe. Nada filtra por clave válida.

**Arreglo:** que la clave la **mande el backend** junto con la entidad, en vez de que el front la
adivine del slug. El backend ya sabe cuáles son consultables —manda `can_check_preapproval`—, así que
es el mismo viaje. Mientras tanto, una entidad sin clave válida no debería consultarse.

**Estado:** ABIERTO la clave derivada del `slug`. El «Reintentar» que no podía funcionar está ARREGLADO en `main`
(`canRetryInertResolution`), comprobado leyendo el código el 2026-12-21.

### F-203 · La tasa de la tarjeta es texto libre, y el cliente ve «0» donde va un interés

**Síntoma:** en el listado, una tarjeta muestra **`0`** en el lugar de la tasa. Otras muestran la misma
tasa escrita de maneras distintas, una debajo de la otra.

**Causa:** `additional_data.rate_text` es una **cadena escrita a mano** en el admin, no un número con
su período. Nadie puede ordenar por tasa, compararla, traducirla ni validarla — y nada impide guardar
un `0` o un `.`. La tarjeta esconde el vacío y el `.` exacto (`LenderCardShells.tsx`, leído el 2026-12-21); el `0` lo
pinta tal cual.

> **MEDICIÓN · 2026-09-11 · copia local, 162 entidades.**
>
> - `rate_text` con contenido: **159**.
> - **La misma tasa, ocho grafías**: `1.88% M.V` (70) · `1.88% M.V.` (19) · `1.88% Mes vencido` (4) ·
>   `1.88% MV` (4) · `1.88% N.M.` (3) · `1.89% M.V` (2) · `1.82` (2) · `1.88% quincena vencida` (2).
> - **Sin sentido para un cliente**: **18** entidades con `0`, `0%` o `.`.
> - Visto en pantalla: la tarjeta de **AltaX** muestra `0`; en una sola lista conviven
>   `1.88% N.M.V`, `1.88% M.V`, `1.88% Mes vencido` y `1.88% N.M.`

**Arreglo:** que la tasa viaje como **número + período** y que la tarjeta la formatee. El texto libre
puede quedar como override, no como fuente.

**Estado:** ABIERTO.

### F-204 · El proceso que lleva días corriendo tiene el entorno de cuando arrancó

**Síntoma:** algo que venía funcionando **se rompe al reiniciar el servicio**, sin que nadie haya
tocado su código. Acá: el wizard dejó de pasar el OTP y después ni siquiera registraba el teléfono.

**Causa:** el `.env.local` del wizard había sido **renombrado a `.env.local.asesor-bak`** semanas
antes. El proceso seguía vivo con esos valores **cargados en memoria**; el archivo ya no existía. Al
reiniciarlo tomó el `.env` de siempre —que apunta a **dev** y además termina en `/api`— y empezó a
pedir `POST /api/api/onboarding/phone/register`, con doble prefijo, contra el ambiente equivocado.

El síntoma engaña dos veces: primero parece del backend (que estaba sano: probado con `curl`, registra
el teléfono sin chistar), y después parece del cambio que uno acaba de hacer.

**El chequeo:** cuando algo se rompe justo al reiniciar, compará **el entorno del proceso** con los
archivos que hay hoy (`ps eww <pid>`), y buscá `.env*` renombrados.

⚠ **Y el corolario, que costó una afirmación falsa el mismo día:** dije que en local no había forma de
simular el servicio de pre-aprobados. Era mentira — **`harness/mock-preapprovals` existía, estaba
CORRIENDO en :8095**, y emitía el `transaction_data` de Welli, Meddipay, Prami y Credifamilia. Lo que
faltaba era una línea (`VITE_PREAPPROVALS_ENDPOINT`) apuntándole. Antes de decir «no se puede simular»,
mirá qué hay. *(Desde el 2026-12-17 ese mock no existe: en local contesta el `pre-approvals-service` real en :8086, que
le pregunta a Mimic. De los `harness/mock-*` quedan catorce: primero mirá Mimic, después la carpeta.)*

**Estado:** disciplina, sin arreglo de código.

### F-205 · Una constante de id en el front vale sólo en producción, y en los otros ambientes no falla: no hace nada

**Síntoma:** una regla de la tarjeta «no funciona» en dev o en qa, sin error, sin log y sin nada roto.
En producción sí funciona. Nadie la reporta porque no rompe: simplemente no ocurre.

**Causa:** la regla se escribió contra un **id de entidad**, y `lenders.id` es un AUTO_INCREMENT que
**no significa lo mismo en cada base**. El caso medido:

    // frontend-monorepo · lender.constants.ts
    export const HIDE_AVAILABLE_CREDIT_TAG_LENDER_IDS: readonly number[] = [160];

> **MEDICIÓN · 2026-09-11.** `160` es **SmartPay en producción**. En la base compartida de dev,
> SmartPay es **153** (y hay un duplicado, `152`, con el mismo slug). O sea que el tag de cupo se
> esconde en prod y **se muestra en dev y qa** — la pantalla que QA valida no es la que ve el cliente.

⚠ **Y el propio monolito ya lo sabía.** `Lender::isSmartpayChannel()` compara contra
`config('lenders.smartpay_lender_id')` y su comentario dice, textualmente, que el id varía por
ambiente *«(dev=153, prod=160), por eso se compara contra el valor configurado y no contra un
literal»*. La lección estaba escrita de un lado de la frontera y no cruzó al otro.

**La regla general:** un id de entidad **no es un identificador estable entre ambientes**; el `slug` sí
(los tres lo comparten). Cualquier cosa escrita contra un id hay que leerla dos veces: si vale en prod,
probablemente no vale donde QA la prueba.

**Arreglo:** que la decisión viaje en el payload como una capacidad de la entidad, no como una lista de
ids en el front. Hecho del lado del backend —`lenders.capabilities`, con backfill **por slug** justo
por esto—; falta que el front la consuma.

**Estado (2026-12-21):** A MEDIAS en `main`. El chip se puede apagar por entidad con `lenders.show_available_credit`, que viaja
en el payload, y por producto. Pero `HIDE_AVAILABLE_CREDIT_TAG_LENDER_IDS = [160]` sigue ahí y se mira primero
(`shouldShowAvailableCreditTag`): fuera de producción ese id es otra entidad.

### F-206 · El dump local no trae todos los índices de producción, así que medir rendimiento sobre él miente

**Síntoma:** se instrumenta una pantalla lenta en local, aparece una consulta que se lleva el 67 % del
tiempo con un escaneo completo de tabla, se propone el índice… y en el ambiente real ese índice **ya
existe**. El cuello de botella era del dump, no del producto.

**El caso medido, el 2026-09-11.** Perfilando el listado de entidades:

> La consulta más cara era `creditop_x_requests_history where user_id = ? and status = ?`, con
> `EXPLAIN` en `type: ALL` y **573 ms de 851 (67 %)**. La tabla tiene 215.197 filas en local y
> 1.200.263 en producción, así que el razonamiento «allá debe ser peor» parecía obvio.
>
> Leyendo `information_schema` de los ambientes reales:
>
> | | índice por `user_id` |
> |---|---|
> | producción | ✔ `idx_creditop_x_requests_history_user_id` |
> | dev compartida | ✔ uno compuesto que empieza por `user_id` |
> | **copia local** | **✗ ninguno** |
>
> Agregarlo habría creado un índice **redundante** en los dos ambientes que importan: costo en cada
> escritura, cero ganancia.

**Por qué pasa:** el dump con el que se siembra la base local **no arrastra todos los índices**. Las
tablas y los datos sí; parte de los índices, no. Y `EXPLAIN` no tiene forma de avisarte: te contesta
la verdad sobre la base que tenés adelante.

**El chequeo, antes de proponer cualquier índice** (una consulta, y es de solo lectura):

    make tablero-db TARGET=prod SQL="SELECT index_name, seq_in_index, column_name
      FROM information_schema.statistics WHERE table_schema='creditop'
      AND table_name='<tabla>' ORDER BY index_name, seq_in_index"

**Y la forma honesta de medir una mejora de índice:** poner la base local en el **mismo estado de
índices que el ambiente real**, medir ahí, y recién entonces agregar el que falta. En este caso eso
cambió el titular de «−67 %» a «−37 %» — que sigue siendo real, pero es otro número y otra decisión.

⚠ **La regla generaliza más allá de los índices:** una medición de RENDIMIENTO sobre la copia local
sólo vale si lo que se está midiendo existe igual en el ambiente real. Para conducta funcional el dump
alcanza; para tiempos, no.

**Estado:** disciplina, sin arreglo de código.

### F-207 · El listado tarda 32 segundos en dev, y 30 son el perfilamiento

**Síntoma:** «el listado de entidades es de las pantallas más lentas». En dev, una corrida del arnés
que debería tardar segundos tarda medio minuto, y no hay ningún error: contesta 200.

> **MEDICIÓN · 2026-09-11, contra el backend de dev, tres solicitudes distintas.**
>
> | llamada | qué hace | tiempo |
> |---|---|---|
> | `lenders-v2/{ureq}` | el listado COMPLETO | **31,6 · 31,8 · 31,9 · 32,0 s** |
> | `lenders-v2/{ureq}/recalculate` | el MISMO lender, misma base, **sin perfilamiento ni datacrédito** | **1,2 s** |
> | `onboarding/user/{id}` | una llamada trivial al mismo backend | **0,6 s** |
>
> O sea: **~30 de los 32 segundos están en la etapa de perfilamiento**, la que el recálculo se salta a
> propósito. No es la red (0,6 s), no es el resto del pipeline (1,2 s) y desde luego **no es el SQL**:
> instrumentado con el log de consultas, el listado entero hace 50 ms de base.

**De qué está hecha esa etapa.** `getProfilingData` hace TRES llamadas: perfilamiento demográfico,
modelo de matrices y perfilador ML. Y el ML tiene dos caminos con un timeout de **15 s cada uno** — el
perfilador nuevo (`services.new_profiler_ml.timeout`, default 15) y, si ese falla, el legacy de H2O
(`ProfilerMLController:97`, `->timeout(15)`). **15 + 15 = 30** encaja con el número medido.

⚠ **PERO LOS LOGS NO LO CONFIRMAN, y conviene decirlo antes de que alguien lo dé por cerrado.** El
propio perfilador escribe en Loki cuál camino tomó, y en el stack de dev:

| línea | en 6 h | en 24 h |
|---|---|---|
| `ProfilerML: perfilamiento resuelto` | **20** | — |
| `ProfilerML: perfilador nuevo no utilizable, cayendo al legacy` | **0** | 2 |

O sea que durante las mediciones **el perfilador primario resolvió bien y el fallback no se disparó**.
Si no hubo dos timeouts, los 30 s son otra cosa dentro de la misma etapa: el perfilador nuevo
respondiendo lento pero a tiempo, o el demográfico y las matrices, que no hacen HTTP pero sí llaman
procedimientos almacenados (`SP_Experian_Extract_Data` y compañía).

**Lo que falta para cerrarlo es la traza del servicio** (el token de Grafana tiene `traces:read`, pero
el trazador de la casa sólo consulta Loki). Con las duraciones por span, esto se contesta en un minuto.

⚠ **Medido en DEV, no en producción.** Allá el perfilador puede estar configurado y responder rápido.
Y no se comprueba llamando al endpoint de prod: el listado ESCRIBE (sella el estado CreditopX). Para
producción, el instrumento es la traza del servicio.

**Por qué importa más que cualquier optimización de consulta.** El mismo día se midió que falta un
índice y que arreglarlo baja el listado de ~300 ms a 189 ms. Eso es real, pero **son 110 ms sobre 32
segundos**: tres décimas de un uno por ciento. Antes de optimizar el pipeline, hay que saber por qué
se esperan 30 segundos a un servicio.

**Y explica algo que se lee mal todos los días:** las corridas del arnés contra dev «tardan mucho» y
uno culpa al arnés o a la red. No: es esta etapa.

⚠ **Y no generalices de una traza suelta.** Una traza de `CreditopDev` —el monolito viejo, que tiene
su propio listado— duró 2 s el mismo día. No es el mismo endpoint: compararlos lleva a concluir que
«a veces va rápido».

**2026-09-11 · lo que se descartó sondeando los servicios.** Desde la máquina los nombres del cluster
responden, así que las dos sospechas «el servicio no contesta» se pueden medir en vez de suponerse:

| servicio | sonda | resultado |
|---|---|---|
| `profiler-ml.inertia-develop:8000` | `GET /` | **200 en 0,18 s** |
| `h2o.inertia-develop:54321` | `GET /3/Cloud` | **13,9 s** la primera; **1,3–2,8 s** las cinco siguientes |

**El perfilador nuevo está vivo y es rápido** — la hipótesis de que su host no contestaba queda
descartada. **H2O sí está lento**, pero arranca en frío y se recupera; y sobre todo, H2O se usa
únicamente en `makePrediction()`, que es el camino **legacy**, el mismo que los logs dicen que no se
disparó. Las dos sospechas se caen, y con ellas la explicación «15 + 15 de timeout».

⚠ **Sonda con control, o no es sonda.** Un nombre inventado no resuelve y un puerto inventado da
cerrado: se comprobaron los dos casos antes de creerle a estas cifras. Y `nc -z` habría mentido —
`onboarding-forms-service` acepta TCP en dos puertos y sólo uno habla HTTP.

**Lo que queda como explicación más probable, y NO está medido:** que el perfilamiento se calculaba
**tres veces** por listado. Eso se encontró y se corrigió aparte (el PR del doble cálculo, mergeado el
2026-09-11), y ×3 sobre una etapa de ~10 s da los 30 medidos. **La forma de cerrarlo es volver a medir
el listado ahora que ese PR está desplegado**, no seguir sondeando servicios.



**¿Y valió la pena? · lo medido para contestarlo, 2026-09-12.**

Primero el control interno, que es lo que separa «bajó porque lo arreglé» de «bajó porque el ambiente
estaba menos cargado» —una duda legítima, porque **F-211** dice que todo tiempo medido ahí incluye la
cola—. Comercio 91, mismas solicitudes, medianas antes (n=5) y después (n=46):

| etapa | antes | después | |
|---|---|---|---|
| `universo` | 4 | 5 ms | +25% |
| `reglas_duras` | 65 | 108 ms | **+67%** |
| `perfilamiento` | 464 | 364 ms | −22% |
| **`orden_y_condiciones`** | **243** | **88 ms** | **−64%** ← la que se tocó |
| `cierre` | 12 | 12 ms | 0% |

**El ambiente no estaba más rápido: `reglas_duras` SUBIÓ un 67% y `cierre` no se movió.** La única
etapa que baja de verdad es la que se tocó. El listado entero: **795 → 625 ms (−21%)**.

Y en el comercio de 2 entidades, todo dentro de ±10% incluida la etapa tocada (−8%): con N=2 no hay
N+1 que desarmar.

**Cuánto de la realidad cae en cada caso** — producción, solicitudes de 90 días agrupadas por cuántas
entidades tiene cableadas el comercio:

| entidades del comercio | solicitudes | |
|---|---|---|
| 8 o más | 43.495 | **57%** |
| 5 a 7 | 14.166 | 19% |
| 4 | 744 | 1% |
| 3 | 1.503 | 2% |
| 2 | 14.744 | 19% |
| 1 | 1.284 | 2% |

**El 76% del tráfico sale de comercios con 5 o más entidades**, y el 57% de comercios con 8 o más —el
extremo donde el ahorro es mayor, porque crece con N—. Sólo el 21% (dos entidades o menos) no ve nada.

⚠ **Lo que NO está medido:** el tiempo de la etapa en qa para un comercio de 8+ entidades, que es
justo donde está la mayoría del tráfico. Lo medido ahí es el **conteo de consultas** (143 → 86 en un
comercio de 10, en local), que sí escala con N; que el tiempo escale igual es una inferencia razonable,
no un dato. Y nada de esto se midió en producción, que puede no estar saturada como qa.

**Estado:** ABIERTO. El diagnóstico está medido —30 de 32 s en el perfilamiento, reproducido seis
veces sobre dos solicitudes distintas—; **cuál de sus tres llamadas se los lleva, NO**.

---

**2026-09-11, 23:10Z · LA MEDICIÓN DESPUÉS DEL ARREGLO — y por qué este hallazgo cambia de forma.**

`#1379` (el perfilador se calcula una vez) mergeó a `qa` a las 22:37Z y su despliegue terminó a las
22:43Z. Medido 25 minutos después, **el listado ya no tarda 32 segundos en ningún lado**:

| backend | rama | `GET lenders-v2` (5 corridas, 2 solicitudes) |
|---|---|---|
| `legacy-backend-qa` | `qa` — **con** el arreglo | **0,95 · 0,98 · 1,02 · 1,44 · 1,58 s** |
| `legacy-backend` | `develop` — **sin** el arreglo | **1,55 · 1,55 · 1,64 · 1,72 · 2,35 s** |

⚠ **Y ahí está lo que obliga a reabrir el diagnóstico: dev bajó de 32 s a 1,7 s SIN el arreglo.** El
`develop` de esta medición es el mismo código que dio 32 s por la mañana. Así que el ×3 **no era la
causa de los 30 segundos**: era un multiplicador que sólo se nota cuando cada llamada cuesta caro.

**El reparto por etapa, ahora que se puede leer** (`listado.etapas_ms`, la instrumentación que entró
con `#1374`, sólo en `qa`). De 18 listados en media hora:

| etapa | rango |
|---|---|
| `universo` | 4–94 ms |
| `reglas_duras` | 62–324 ms |
| `perfilamiento` | **36–528 ms** |
| `orden_y_condiciones` | **83–1.032 ms** ← el más caro hoy |
| `cierre` | 11–346 ms |
| **total** | **302–1.886 ms** |

Y dentro del perfilamiento, para un listado de 7 entidades: demográfico **12 ms**, matrices **9 ms**,
machine learning **285 ms**, total **306 ms**. **Una sola pasada** — el ×3 está efectivamente
corregido, y `profiling_reviews` guarda una fila por solicitud, no tres.

**LO QUE INVALIDA LA EVIDENCIA DE ARRIBA.** La tabla de conteos de `ProfilerML:` que decía que el
fallback no se disparó **se midió sobre el servicio equivocado**. Verificado esta noche: el backend de
**develop** emite con `service_name="legacy-backend"` y el de **qa** con `service_name="CreditopDev"`
—los nombres están cambiados respecto de la intuición—, y además `develop` **no tiene esas líneas en
su código** (el log del perfilador entró por `qa`): 0 en 24 h contra 100 de `CreditopDev`. O sea que se
contó qa mientras se medía dev, y **no se sabe qué hizo el perfilador durante los 32 s**.

**Qué queda en pie y qué no:**

- ✔ **30 de los 32 s estaban en la etapa de perfilamiento.** Eso se midió con el propio endpoint
  (`recalculate`, que se la salta, contestaba en 1,2 s) y no depende de ningún log.
- ✔ **El ×3 existía y está arreglado**, y era una tercera parte del costo de esa etapa.
- ✘ **«El fallback no se disparó»** — medido en el ambiente equivocado. No dice nada de aquella tarde.
- ✘ **«Es el perfilador nuevo que no responde»** — descartado: contesta en 0,18 s y su etapa de ML
  midió 285 ms.
- ❓ **Qué hacía que una llamada costara ~10 s esa tarde y 285 ms esta noche.** Sin reproducirlo no se
  contesta, y ya no se reproduce sola. Lo que sí cambió: ahora **cada listado deja escrito su propio
  reparto**, así que el próximo episodio no hay que reconstruirlo — se lee.

**Estado: el síntoma NO se reproduce.** Cerrado como incidente, abierto como pregunta. El siguiente
objetivo de rendimiento ya no es el perfilamiento sino **`orden_y_condiciones`**, que es hoy la etapa
más cara.


---

**2026-09-12 · EL SIGUIENTE OBJETIVO, MEDIDO EN QA.** **ARREGLADO en `main`** (`1143f293`, del
2026-09-11), comprobado leyendo el código el 2026-12-21: `processLendersWithAdditionalInfo`
(`LenderRetrievalService`) trae de una vez lo de todas las entidades, antes del bucle. El 2026-09-18 había entrado
sólo una parte. Las cifras de abajo se midieron con el arreglo completo en qa; en `main` nadie las volvió a medir.

Con el perfilamiento en ~300 ms, la etapa más cara pasó a ser **`orden_y_condiciones`**. Adentro
había un N+1: `processLendersWithAdditionalInfo` gastaba **cuatro consultas por entidad** para llenar
tres campos, y dos ni siquiera eran suyas —`findOrFailByLenderAndAlly` recibe **enteros**, así que
resolvía la entidad y **la misma sucursal** con un `findOrFail` cada vez antes de mirar la credencial.

Contado en local con el registro general de MySQL (la receta y sus trampas: **F-210**):

| entidades del comercio | consultas antes | después |
|---|---|---|
| 7 | 124 | 86 |
| 10 | 101 | 54 |
| 10 | 98 | 46 |
| 12 | 114 | 45 |

**Y lo que eso vale en un ambiente real, medido en qa** con `listado.etapas_ms` sobre las MISMAS dos
solicitudes antes y después del despliegue:

| comercio | entidades | `orden_y_condiciones` antes (n=5) | después (n=38, calientes) |
|---|---|---|---|
| 91 | 5 | mediana **243** ms (146-309) | mediana **84** ms (64-257) |
| 158 | 2 | mediana **103** ms (95-135) | mediana **95** ms (53-141) |

Dicho sin suponer distribuciones: en el comercio de 5 entidades, **33 de las 38 corridas nuevas (87%)
son más rápidas que la MEJOR de las cinco viejas**. En el de 2 entidades, 45% — o sea, indistinguible,
que es exactamente lo que se espera al desarmar un N+1 cuando N vale 2.

⚠ **El reloj de punta a punta NO sirvió para verlo.** Se intentó primero comparando el tiempo total
del endpoint contra el backend de dev —que sigue con el código viejo y la misma base, o sea un
control perfecto— y el resultado fue ruido: el propio control se movió entre −0,12 s y −0,34 s entre
dos tandas separadas por una hora. Un cambio de ~150 ms no se ve contra 300 ms de jitter. **La etapa
aislada sí lo ve**, y esa es la diferencia entre tener instrumentación y no tenerla.

⚠ **Y el arranque en frío volvió a aparecer, del tamaño del problema original.** Las dos primeras
peticiones contra el pod recién desplegado tardaron **16,8 s y 11,7 s**, y el reparto dice que se
fueron al **perfilamiento** (`perfilamiento.ms` = 11.868). Es la misma forma que los 32 s de arriba.
No alcanza para cerrarlo —una sola observación—, pero es una pista concreta de dónde mirar.

*(Y horas después apareció una segunda, más simple y medida: **F-211** — estos backends atienden UNA
petición a la vez, así que ocho concurrentes ya hacen un listado de 10 s y la relación es lineal. Antes
de seguir con el pod frío, conviene descartar la cola.)*


### F-208 · Dos claves de configuración apuntan a PRODUCCIÓN por defecto, y el ambiente que olvide la variable escribe allá

**Síntoma:** ninguno. Ése es el problema. Un ambiente no productivo al que le falte una variable no
falla, no avisa y no se ve distinto: habla con el servicio de **producción** como si fuera el suyo.

**Causa raíz.** En `legacy-backend/config/services.php`, el segundo argumento de `env()` —el valor por
defecto— es una URL del cluster de producción:

```php
'pdf_mapper' => [
    'base_url' => env('PDF_MAPPER_BASE_URL', 'http://pdf-mapper-service.inertia-production:8080'),
],
'pdf_mapper_service' => [
    'host' => env('PDF_MAPPER_SERVICE_HOST', 'http://pdf-mapper-service.inertia-production:8080'),
],
```

Son las **dos únicas** claves de todo `config/` con un default productivo (verificado con
`grep -rn inertia-production config/` el 2026-09-11: el resto de apariciones son comentarios). Y
`pdf-mapper-service` **existe en los dos clusters**, así que no es que no hubiera a dónde apuntar.

**Por qué es caro.** `pdf-mapper-service` rellena plantillas PDF y su única fuente es **S3**: un ambiente
de prueba que caiga en el default lee —y escribe— el bucket de producción. El resto de los clientes del
repo eligieron el default contrario y lo dejaron escrito: `merchant_api` usa `env('MERCHANT_API_HOST', '')`
y su comentario explica el porqué, que es exactamente la regla que falta acá — «si queda vacío el cliente
apunta a una base vacía y las llamadas fallan como error de transporte, que los servicios llamadores
atrapan».

**Agrava:** de las **55** variables de host/URL que leía `config/services.php` el 2026-09-11, **45 no estaban en el
`.env.example` versionado** — entre ellas `PDF_MAPPER_BASE_URL`, `H2O_API_HOST`, `NEW_PROFILER_ML_HOST`,
`PRE_APPROVALS_BASE_URL`, `FORM_SERVICE_HOST` y `OTP_SERVICE_HOST`. La plantilla no le recuerda a nadie
que esa variable existe, así que «olvidarla» es el caso normal, no el raro. (Y `H2O_API_HOST` es la que,
si falta, tumba **todo** `/lenders` con un 500 — ver el nodo `profiling`.)

**Arreglo:** default vacío en las dos claves, como `merchant_api`. Y llevar las variables de host al
`.env.example`, aunque sea comentadas: una plantilla que omite 45 de 55 no es una plantilla.

**Estado:** ABIERTO, sin PR. Detectado leyendo configuración, **no** reproducido — nadie comprobó que
haya hoy un ambiente sin la variable.

### F-209 · Fuera de producción el monolito nuevo no tiene cola ni cron: lo encolado corre DENTRO del request, y lo agendado no corre nunca

**Síntoma:** «el job que encolé en qa nunca se ejecutó». O al revés, y más difícil de ver: «este endpoint
tarda de más en dev y en producción no».

**Causa raíz.** `legacy-backend-worker` y `legacy-backend-scheduler` existen **sólo en el cluster de
producción**. En `inertia-develop` no están declarados en el `terragrunt.hcl` (leído el 2026-12-21), así que no hay proceso que
consuma la cola ni que corra `schedule:run`. Verificado sin depender del documento de infra: ninguno de
los dos nombres resuelve en DNS, mientras que `legacy-application-worker.inertia-develop` —el worker del
monolito **viejo**, que sí está desplegado— resuelve sin problema. Es fácil ver ese y concluir que hay
worker.

**La consecuencia que se lee al revés.** El default de la cola en el repo es **`sync`**
(`config/queue.php:16` y el `.env.example` versionado). Con `sync`, Laravel **no encola**: ejecuta el job
en el mismo proceso, dentro del request. Así que en dev/qa/staging/lab lo despachado no se pierde —se
paga, en latencia, en la petición del usuario—. Un endpoint que en producción delega trabajo a la cola,
en esos ambientes lo hace él mismo mientras el cliente espera. **Comparar tiempos entre dev y producción
sin saber esto lleva a buscar el cuello de botella donde no está.**

⚠ **Lo que sigue sin comprobarse es el valor efectivo.** `QUEUE_CONNECTION` puede venir pisado por el
secreto del servicio en ECS, que no se lee desde el repositorio — el mismo hueco que ya tiene `APP_ENV`
en staging. Lo medido es: el default del repo es `sync` y **no hay worker desplegado**. Si el secreto
pusiera `sqs` o `redis`, el resultado es el otro: los jobs se encolan y **nadie los saca nunca**.
Cualquiera de los dos escenarios importa; no se puede suponer cuál.

**Y lo agendado no corre en ningún caso.** Sin scheduler, los comandos de `schedule()` no se disparan
fuera de producción — incluidos los crons de cartera. Probar un comando agendado ahí exige invocarlo a
mano.

**Estado:** topología CONFIRMADA (DNS). El comportamiento de la cola, **deducido del repo y no medido en
el servicio**.

### F-210 · Contar las consultas de UNA petición: el registro general de MySQL las esconde donde nadie mira

**Síntoma:** querés saber cuántas consultas hace un endpoint y el registro general de MySQL te
contesta **16** cuando son **124**. O peor: te contesta un número redondo y creíble, y encima de ese
número construís un diagnóstico.

**Causa raíz.** Laravel habla con MySQL por **sentencias preparadas**. En `mysql.general_log` eso NO
aparece como `command_type='Query'` —el filtro que uno escribe por reflejo— sino repartido en
`Prepare`, `Execute` y `Close stmt`. Filtrando por `Query` quedan sólo las sentencias **internas de
los procedimientos almacenados** (las que tienen `INTO` y `NAME_CONST`), que son reales pero son
otra cosa. La cuenta que importa es la de **`Execute`**.

**La receta, contra el MySQL local y nada más:**

```sh
docker exec legacy-backend-mysql-1 mysql -uroot -ppassword -e "
  SET GLOBAL log_output='TABLE'; SET GLOBAL general_log='ON'; TRUNCATE TABLE mysql.general_log;"
# …la petición que querés medir…
docker exec legacy-backend-mysql-1 mysql -uroot -ppassword -N -e "
  SELECT command_type, COUNT(*) FROM mysql.general_log GROUP BY command_type;"   # mirá Execute
docker exec legacy-backend-mysql-1 mysql -uroot -ppassword -e "SET GLOBAL general_log='OFF';"
```

Y para encontrar el N+1, agrupá el texto de las `Execute` normalizando literales (`'…'` y números a
`?`): lo que se repite N veces con N = cantidad de entidades es el bucle.

⚠ **Apagalo al terminar.** Queda encendido para toda la instancia y escribe una fila por sentencia.

✔ **Es el instrumento correcto para CONTAR, y el equivocado para CRONOMETRAR.** El conteo es
estructural —el mismo bucle da el mismo número en cualquier ambiente—, así que medirlo en local vale.
El tiempo no: con la base en la misma máquina, 38 viajes de red menos **no mueven el reloj**
(medido: 0,33–0,37 s antes y después de sacar 38 consultas). Quien concluya de ahí que «no sirvió»
está midiendo su propio localhost. Es el primo de **F-206**, al revés.

⚠ **Y el segundo modo de mentir, que no es de MySQL sino del shell: `for u in $IDS` NO parte por
espacios en zsh.** Un `IDS="a b c"` da UNA vuelta con las tres juntas, las URLs salen malformadas,
los archivos quedan **vacíos** — y el `md5` de dos archivos vacíos **es igual**, así que la
comparación imprime «respuesta IDÉNTICA» y el A/B entero pasa en verde sin haber corrido nunca. Va
array (`IDS=(a b c)`) y, sobre todo, **el comparador tiene que exigir que haya contenido**
(`[ -s archivo ] && …`): una prueba que no puede distinguir «igual» de «no corrió» no es una prueba.

⚠ **Y el tercero, que es el peor de los tres porque el resultado falso es PLAUSIBLE: comparar dos
versiones intercambiando el archivo PHP mide la versión equivocada.** El servidor local corre **varios
procesos worker, cada uno con su propio opcache**, y `opcache.validate_timestamps=On` con
`revalidate_freq=2` significa que cada worker mira la fecha del archivo **como mucho una vez cada dos
segundos**. Copiar el archivo y pedir enseguida sirve el bytecode viejo — y no en todas las peticiones,
sólo en las que caen en un worker que todavía no revalidó.

Medido el 2026-09-12 comparando un arreglo de N+1 sobre ocho comercios: con un calentamiento de tres
peticiones seguidas, **tres de los ocho dieron «+0 consultas»** y los otros cinco el ahorro real. Ese
cero no se lee como un error de método: se lee como «en estos comercios el arreglo no aplica», que es
una conclusión falsa y perfectamente creíble. Con `sleep 4` y catorce peticiones de calentamiento
—suficientes para tocar todos los workers después de la ventana de revalidación—, los ocho dieron el
mismo ahorro (−34% a −48%).

**La regla:** entre una versión y otra, **esperá más que `revalidate_freq` y pegale a todos los
workers antes de medir** — o reiniciá el proceso. Y desconfiá de un A/B donde algunos casos den
exactamente cero: el cero perfecto casi nunca es un resultado, es un instrumento que no cambió de
versión.

**Estado:** receta, no defecto. Lo que se midió con ella está en la tabla de
`processLendersWithAdditionalInfo` (ya en `main`, `1143f293`; está en **F-207**).

### F-211 · Los backends de dev y qa atienden UNA petición a la vez: cualquier medición de tiempo ahí mide la cola, no el código

**Síntoma:** «en dev/qa esto tarda muchísimo» — y al medirlo solo, tarda un segundo. O al revés: una
optimización real no se nota, o una pantalla sana tarda treinta segundos sin que nada falle.

**Causa raíz, medida el 2026-09-12** contra los dos servicios, con el MISMO endpoint trivial
(`/api/onboarding/user/{id}`, ~0,7 s cuando está solo):

| backend | sola | 8 a la vez (pared) | rendimiento | latencias |
|---|---|---|---|---|
| `legacy-backend` (develop) | 0,63 s | **6,30 s** | 1,3 req/s | 2,1 · 2,5 · 3,1 · 3,2 · 4,4 · 5,5 · 6,1 · 6,3 |
| `legacy-backend-qa` (qa) | 0,72 s | **6,81 s** | 1,2 req/s | 1,5 · 1,7 · 2,9 · 3,9 · 4,2 · 5,8 · 6,3 · 6,8 |

Una sola petición se sirve en 0,7 s → el techo teórico sería ~1,4 req/s. Con ocho en paralelo el
rendimiento medido es **1,2-1,3 req/s**. O sea: **la concurrencia efectiva es UNO.** No hay paralelismo
que ganar; lo único que cambia es cuánto esperás en la fila.

Y la curva del listado lo confirma, en qa, subiendo la concurrencia con las mismas 8 solicitudes:

| concurrencia | pared | latencia mediana | rendimiento |
|---|---|---|---|
| 1 | 1,40 s | 1,38 s | 0,72 listados/s |
| 2 | 2,40 s | 2,28 s | 0,83 |
| 4 | 4,83 s | 4,32 s | 0,83 |
| 6 | 8,74 s | 6,17 s | 0,69 |
| 8 | 9,95 s | 6,23 s | 0,80 |

**El rendimiento es PLANO y la latencia crece lineal.** Ocho listados en paralelo tardan lo mismo que
ocho en serie: 11 s.

**Y no es del listado, es del servidor.** El endpoint trivial se serializa igual. Por eso esto no se
arregla optimizando una consulta.

**Lo que cambia en cómo se lee TODO lo demás:**

- ⚠ **Un tiempo medido en dev/qa no es el tiempo del código, es el tiempo del código MÁS la fila.** Y
  la fila no la controlás: basta que otra persona esté probando, o que el propio wizard dispare sus
  llamadas en paralelo al abrir una pantalla.
- ⚠ **Explica el orden de magnitud de F-207 sin necesidad de nada exótico.** Con 8 en paralelo un
  listado tarda 10 s; la relación es lineal, así que ~24 concurrentes dan ~30 s. *(Que ESA tarde
  hubiera esa concurrencia no está probado — lo que está probado es que el mecanismo existe y da
  justo esa magnitud, cosa que no lograron ni la hipótesis del timeout ni la del servicio caído.)*
- ✔ **Y da vuelta el valor de bajar el trabajo por petición.** Bajo saturación, la latencia es
  `concurrencia × tiempo de servicio`: recortar un 30% del tiempo de servicio recorta un 30% de la
  latencia de TODOS los que están en la fila. Una optimización que en vacío «no se nota» es
  exactamente la que más rinde acá.
- ⚠ **Medir en paralelo para «ir más rápido» no sirve** — 8 corridas del arnés a la vez tardaron 22-32 s
  cada una contra los ~9,6 s de una sola, y el total fue el mismo que en serie. Sirve para probar
  concurrencia, no para ahorrar tiempo.


**⚠ Y LOCAL NO SIRVE PARA ESTUDIAR ESTO**, medido el mismo día con las mismas ocho solicitudes:

| | concurrencia 1 | concurrencia 8 |
|---|---|---|
| **local** (Docker, servidor embebido de PHP con varios workers) | 2,5 listados/s | **6,7 listados/s** |
| **qa** (`legacy-backend-qa`) | 0,7 listados/s | **0,8 listados/s** |

Local **escala** —casi ×3 al subir la concurrencia— y qa **no se mueve**. Son dos máquinas distintas
respondiendo la misma pregunta de dos maneras opuestas: cualquier conclusión sobre comportamiento bajo
carga sacada de local es, acá, exactamente al revés de lo que pasa en el ambiente compartido. Es el
mismo aviso de **F-206** en otra dimensión — allá eran los índices, acá es la concurrencia.

Y por eso el mismo arreglo del N+1 se ve o no se ve según dónde lo midas: en local, ocho listados en
paralelo pasaron de **1,24 s a 1,20 s** (−3%, seis repeticiones), porque sacar 45 consultas contra un
MySQL que vive en la misma máquina no cuesta casi nada; en qa la misma etapa bajó de 243 ms a 84 ms.

**Lo que NO se sabe:** por qué. Puede ser una sola tarea ECS con un solo worker de PHP-FPM, un límite
de CPU, o el pool de conexiones. Eso se contesta mirando la definición del servicio en la
infraestructura, no desde el repositorio.

**Estado:** ABIERTO. La conducta está MEDIDA; su causa, no.

### F-212 · Una entidad de RTO configurada como dice el comentario del código se queda con la tarjeta muda

**Síntoma:** configurás el `calculator` de una entidad de renting o rent-to-own, el listado la devuelve
con 200 y su tarjeta sale **sin fila de pago y sin selector de plan** — sólo el monto y el botón. Nada
falla, no hay error en ningún lado, y el config «está bien escrito».

**Causa raíz.** El backend acepta **dos** llaves para la matriz de la oferta y elige **la que esté
presente**, no la que corresponda al producto:

```php
private const MATRIX_KEYS = ['plans', 'terms'];
// …
foreach (self::MATRIX_KEYS as $key) {
    if (isset($config[$key]) && is_array($config[$key])) { return $key; }
}
```

El front, en cambio, lee **sólo una**:

```ts
export function hasCalculatorPlans(calculated?: { plans?: unknown } | null): boolean {
      return Array.isArray(calculated?.plans) && calculated.plans.length > 0;
}
```

Así que un config con `terms` produce `calculated.terms`, que **ninguna tarjeta mira**. Y la tarjeta no
se cae a la de crédito —`usesCalculatorOffer` la retiene por producto, que para eso está—: se queda en
la de calculadora **sin nada que dibujar**.

⚠ **Y lo que lo vuelve una trampa y no un descuido es el propio docblock**, que induce el error:

    @param string|null $matrixKey  'plans' (renting) | 'terms' (rto) | null (crédito)

Quien configure un RTO leyendo eso escribe `terms`, que es exactamente lo que el front no lee.

**Evidencia de que no es hipotético:** en la copia local hay una así — **Motai RB (170)**, `product =
rto`, con un `calculator` de `params` y `formulas` y **ninguna** de las dos matrices. Su tarjeta hoy es
una fila de «Monto total» y el botón.

**Arreglo, en orden de costo:** (1) que el front lea las dos llaves —una línea— o (2) que el backend
emita siempre `plans` y deje `terms` como alias de entrada. (3) Y en cualquier caso, corregir el
docblock: hoy describe una convención que el código no aplica y que rompe al que la sigue.

**Estado:** ABIERTO, sin PR. Encontrado leyendo las dos puntas mientras se medía la tarjeta de una
entidad nueva; la fila 170 confirma que el caso existe en datos.

### F-213 · La telemetría de «qué pasó al elegir entidad» la calcula un espejo, y el espejo ya divergió

**Síntoma.** En PostHog, el `next_step` del evento `lender_selection_result` dice que la solicitud
siguió por un camino, y en pantalla siguió por otro. Pasa siempre con las mismas entidades y no hay
error en ningún lado: el flujo funciona, lo que miente es el dato.

**Causa raíz.** La decisión de qué pasa después de elegir una entidad está escrita **dos veces**:

- el árbol real, en el `action` de `apps/loan-request-wizard/app/routes/lenders-marketplace/available-lenders.tsx`,
  que devuelve redirecciones y objetos;
- su espejo, `getLenderSelectionNextStep` en `available-lenders.helpers.ts`, que existe **sólo** para
  poner una etiqueta en el evento.

El espejo lo admite en su propio comentario: *«es duplicación conocida: un caso nuevo en el árbol real
tiene que agregarse acá también, o el flujo funciona pero la telemetría lo reporta como unhandled»*. Y
ya pasó: el árbol real evalúa **primera** la rama `path_id === 3` (gestión manual, `MANAGED_LENDER_PATH_ID`)
y el espejo **no la tiene**. Además el espejo se llama ANTES de esa rama, así que ni siquiera podría
verla.

**Evidencia.** Verificado contra el árbol real el 2026-09-13; en prod son **3 entidades activas** con
`path_id = 3` —Efectivo, Elite Vacances y Tarjeta—, medidas con `make trazador-sql TARGET=prod`. Las
tres se reportan con la etiqueta que les toque del resto del árbol (`modal`, `external-redirect`,
`unhandled`…), nunca con la verdadera.

⚠ **La trampa general, que es lo que hay que llevarse:** cuando la telemetría de una decisión la calcula
una función distinta de la que toma la decisión, el dato no envejece con un error — envejece en
silencio, y el tablero se sigue viendo sano. Antes de creerle a un `next_step`, `stage`, `status` o
`reason` de analytics, comprobá si lo emite **quien decidió** o **alguien que volvió a decidir**.

**Arreglo — EN `main`** (comprobado el 2026-12-21). La decisión se toma una vez y devuelve un
**valor**; la telemetría lee ese valor en vez de recalcularlo. `resolveAction` vive en
`modules/loan-request-wizard/lenders-marketplace/src/lib/domain/services/lender-action.service.ts` y el
`actionHandler` de `available-lenders.tsx` elige sus once ramas por `action.verb`, el mismo que viaja en
`next_step`.

⚠ **El espejo NO se borró, y la razón importa.** `getLenderSelectionNextStep` quedó como **referencia
congelada** de una prueba diferencial que compara las 768 combinaciones de las nueve señales del árbol.
Mientras esté ahí, cambiar `resolveAction` y mover una conducta sin querer se pone rojo. Borrarlo se
lleva esa red: es una decisión, no una limpieza.

**Y de paso salió una rama de menos.** Al leer los cuerpos para migrarlos, «modal con url para copiar» y
«modal de proceso» resultaron devolver el MISMO objeto, con un `url` contra `url || ""` de diferencia.
Eran un solo caso —un mensaje con url opcional—: once ramas quedaron en diez.


### F-214 · «No encontramos una opción para ti» con el comercio bien cableado: el flujo de cupo confirmado deja SOLO las entidades sin integración

**Síntoma.** El cliente llega a `/lenders` y ve la pantalla vacía («Por el momento no contamos con una
entidad financiera que se ajuste a tus necesidades»). El comercio tiene entidades activas, el monto
está en rango y el mismo comercio lista bien por otro camino.

**Causa raíz.** `LenderListingService::flowLenderResponseType` (legacy-backend, `Modules/Onboarding`; hasta el
2026-09-17 era `LenderListingController::filterLendersByResponseTypeForFlow`): si la solicitud tiene `flow_id = 2` —*already-confirmed-pre-approval*, el que se
enciende al contestar **«Sí»** en «Confirmación de cupo»— el listado se recorta a `response_type = 0` y
se descarta **toda** entidad integrada. Es intencional: la premisa declarada es que quien entra por ahí
ya tiene una preaprobación *de una entidad no integrada*. Si el comercio no tiene ninguna `rt=0`
cableada, el filtro deja cero y la pantalla queda sin salida — y el cliente no tiene cómo volver a
cambiar su respuesta.

**Evidencia.** Verificado el 2026-09-14 por los dos lados. En el código, el filtro y su propia
advertencia de deuda técnica (`! WARNING (technical debt 16-07-2026)`). Corriendo: la sucursal
`13874eb6` tiene 4 entidades —Sistecrédito, los dos Bancolombia (`rt=1`) y CrediPullman (`rt=2`)—, **cero
`rt=0`**; con `flow_id=2` el listado sale vacío y, con el mismo comercio y el mismo monto sin ese flujo,
`make harness-listing` devuelve las 4. En la base **local**, 26 de 40 sucursales con checkout ecommerce
están en esa situación (local no es prod: sirve para decir que no es un caso aislado, no como cifra).

⚠ **La trampa al depurarlo:** todo lo que uno mira primero está sano —la sucursal, las entidades, el
monto, las reglas— porque el recorte no es del cascade de visibilidad, sino uno aparte que sólo
depende de una respuesta del cliente. *(Desde `002d9117`, 2026-09-17, corre ANTES de las reglas y del perfilamiento; y si
deja cero, el log del listado dice «Ninguna entidad del punto de venta corresponde al flow de la solicitud».)* Antes de revisar la config de un comercio cuyo listado sale vacío,
mirá `user_requests.flow_id`: si dice 2, el cableado no tiene la culpa.

⚠⚠ **Y EL `response_type` NO ES EL MISMO EN TODOS LOS AMBIENTES, que es lo que vuelve a esto
irreproducible.** Medido el 2026-09-15 sobre la MISMA sucursal `13874eb6`: Sistecrédito (#9) es **`rt=0`
en el ambiente compartido y `rt=1` en local**. O sea que el mismo comercio, con la misma respuesta
«Sí», **lista una entidad en uno y sale vacío en el otro**. Quien reproduce en el ambiente equivocado
concluye que no pasa, y quien lo ve en local y va a buscarlo al compartido tampoco lo encuentra. Por eso
la cuenta de `rt=0` se le pregunta a la base **del target**, nunca de memoria.

**Arreglo — NO hay del lado del producto, y es una decisión, no un bug.** El filtro hace lo que dice. Lo
que queda abierto es la consecuencia: un comercio sin `rt=0` no debería ofrecer esa pregunta, o la
pantalla debería dejar volver atrás. La deuda anotada en el código es la del filtro; ésta no está anotada
en ningún lado. **Para probar el flujo completo en un comercio así: contestá «No».**

⚠⚠ **Y LA CORRIDA SE PUEDE RESCATAR: la firma del flujo se REHACE.** El backend acepta (re)asignar el
flujo mientras la solicitud esté en los estados «Validación OTP» o «Formulario de perfil» —que es justo
donde está cuando se descubre el problema—, y el catálogo de alias tiene el flujo estándar además del
firmado. Verificado el 2026-09-15 contra local: re-firmar como estándar devolvió el flujo 1 y el listado
que consume el front pasó de **0 a 4 entidades**, la de plataforma incluida. Antes de eso, este hallazgo
sólo servía para empezar de nuevo — contra un ambiente desplegado, minutos y un cliente sintético más en
la base compartida.

⚠ **El «Sí» que dispara esto es fácil de contestar por accidente, y conviene saber por qué.** La
pregunta que ve quien prueba es «¿el cliente tiene cupo disponible en \<cuatro entidades\>?», y con un
cliente sintético al que se le acaba de sembrar cupo, «Sí» es la respuesta natural. Pero ahí «Sí» no
significa «tiene cupo»: significa «ya tiene una pre-aprobación lista en otra parte, saltá el buró y
mostrale sólo las no integradas». Pasó tres corridas seguidas antes de que se entendiera.

**Del lado de la herramienta sí se arregló, y el motivo es que el aviso que había no alcanzaba.** El
rastro lo advertía **antes** de arrancar y en condicional («si contestás Sí…»), que es un aviso que se
lee y se sigue: pasó el 2026-09-15 en local, con la advertencia impresa en la cabecera, y la corrida
terminó en verde mientras la pantalla decía «No encontramos una opción para ti». Ahora el runner lo
vuelve a decir **en el momento en que ya sabe que el flujo quedó firmado** —antes de que se vea la
pantalla vacía, que es el único momento en que sirve— y lo deja como ALERTA para que aparezca en el
resumen y no sólo en el scroll. La regla de «qué cuenta como `rt=0` activa» quedó en UNA sola función
que usan el rastro y el runner: dos definiciones de esto derivarían, y una avisaría donde la otra calla.

### F-215 · Cualquier 404 del wizard deja una página que se ve bien y no responde: la hidratación muere antes de montar

**Síntoma.** Se entra a una URL que el wizard no conoce y aparece «Página no encontrada», bien pintada.
Pero es un cadáver: el cliente nunca hidrata, así que lo que la pantalla ofrezca —el botón «Volver a
intentar»— no hace nada. En consola queda un `pageerror: Cannot read properties of undefined (reading
'APP_ENV')` que no menciona ni el 404 ni la hidratación.

**Causa raíz.** Dos archivos que no concuerdan:

- `apps/loan-request-wizard/app/root.tsx` emitía `window.ENV = ${JSON.stringify(data?.ENV)}`. En un
  404 el loader del root no entrega datos, `JSON.stringify(undefined)` devuelve `undefined`, y el script
  inline queda literalmente `window.ENV = undefined`.
- `apps/loan-request-wizard/app/entry.client.tsx:14` lo lee como `window.ENV.APP_ENV === "local"`, **sin
  `?.` y en el tope del módulo** — así que lanza antes de que `HydratedRouter` llegue a montar.

**Evidencia.** Verificado contra las ramas el 2026-09-14 con `git show <rama>:<archivo>`: el acceso sin
guarda está en **`main`**, en **`origin/qa`** y en las ramas de trabajo; **no** en `origin/develop`. Y el
mismo valor se lee **a la defensiva** tres archivos más allá —`app/utils/analytics-taxonomy.ts:475`,
`globalThis.window.ENV?.APP_ENV`—, así que es una inconsistencia, no una decisión.

⚠ **Lo que engaña:** el 404 en sí es correcto (la ruta no existe en esa rama) y la pantalla se ve
completa, porque el HTML lo pintó el servidor. Nada sugiere que el problema sea de hidratación.

**Arreglo — en `main` desde `dc841834f` (2026-10-07).** Del lado que emite, no del que lee:
`apps/loan-request-wizard/app/root.tsx:71` escribe `window.ENV = ${JSON.stringify(data?.ENV ?? {})}`, así que en
el camino de error `window.ENV` es un objeto vacío y `entry.client.tsx:14` ya no lanza. El acceso sin `?.` sigue
ahí. **No se comprobó corriendo** que un 404 ahora hidrate y que «Volver a intentar» responda.

### F-216 · Una fila de configuración que NO existe da 500, el front lo traga cambiando de camino, y nadie se entera

**Síntoma.** En local, `GET api/v2/onboarding/kyc-flow/{hash}` devuelve **500 `OBV23003`** para
cualquier hash. Y sin embargo el wizard funciona: los flujos cierran, las pruebas pasan, y el error sólo
aparece en el log del dev server del front.

**Causa raíz.** Dos mitades. En el backend, `ResolveKycFlowService` lee la setting `kyc_pipeline_allieds`
con `SettingsService::get`, que **lanza** si la fila no está (`"The setting … was not found"`). El
docblock del servicio dice *«la lista está vacía por defecto, o sea que todos siguen en el flujo viejo
hasta que alguien sea agregado deliberadamente»* — pero **ausente no es vacía**: vacía responde 200,
ausente revienta. En el front, `otp-verification.tsx` usa ese endpoint para elegir entre sus dos
repositorios de OTP y, ante el fallo, **cae al v1 sin avisar**. El 500 nunca llega al usuario.

**Evidencia.** Medido el 2026-09-14: en **local** la tabla `settings` no tenía la fila (89 filas, ninguna
de kyc/pipeline) → 500 para los cuatro hashes probados. En **qa** y en **dev** la fila existe y responde
`200 OBV23001 · usesPipeline=false`; en **staging** la ruta ni siquiera está desplegada (404). La fila real
de dev, leída con `make trazador-sql TARGET=dev`: `code='setting' · key='kyc_pipeline_allieds' ·
value='{"allieds":[91]}' · serialized=4`.

⚠ **La trampa general:** un *fallback* silencioso ante un 5xx de configuración convierte un ambiente mal
sembrado en un ambiente que *parece* sano pero decide por otro camino. Acá importó: el camino al que se
cae —el v1— era justamente el que no anclaba la solicitud al pedido del comercio.

**Arreglo — HECHO en local:** `make harness-kyc-flow` siembra la fila vacía (todos por el legacy, que es
lo que qa contesta), idempotente y con comprobación contra el endpoint. **Lo que sigue abierto es el
fallback mudo del front**: no distingue «este comercio va por el legacy» de «no pude preguntarlo».


### F-217 · El harness se apoya en 21 `data-testid` y el wizard sólo publica 6: los specs por navegador mueren siempre en el mismo paso

**Síntoma.** Un spec de Playwright del wizard falla en el mismo paso desde hace meses, con
`expect(locator).toBeVisible() failed · waiting for getByTestId('…')` tras 15-20 s. Se lee como «esa
pantalla se rompió» o «cambió el front», y el paso anterior pasó sin problema.

**Causa raíz.** El testid no existe, y no es que lo hayan renombrado: **nunca estuvo en una rama
mergeada**. Vivía en los stashes `local-e2e: data-testid …` del monorepo, cuyo propio mensaje dice
**«NO commitear»**. Alguien corrió los specs con ese stash aplicado, funcionaron, y quedaron escritos
contra una pantalla que sólo existía en su working tree.

**Evidencia.** Medido el 2026-09-14 contra `origin/qa`, buscando el ATRIBUTO literal y **sin restringir
directorios**: de los **21** que el harness nombra, **existen 6** —`amount-input`, `amount-submit`,
`phone-input`, `phone-submit`, `otp-input`, `otp-submit`— y **faltan 15**. Los que faltan se reparten
entre tres helpers de `pkg/wizard-steps.ts`: `fillPersonalInfoIdentification`, `fillExpeditionDate` y
`fillEmploymentInfo`, que por eso fallan siempre y siempre en su primera línea.

⚠ **TRES formas de medir esto mal, y las tres dieron una conclusión falsa el mismo día:**
(1) `git grep -c` canalizado a `wc -l` cuenta ARCHIVOS, no coincidencias, y da «existe» para todo;
(2) buscar el nombre pelado encuentra imports y nombres de archivo (`personal-info-form` y
`employment-info-form` aparecen en un `index.ts` y parecen existir, pero no se renderizan);
(3) **restringir la búsqueda a `modules` y `apps` deja fuera `packages/`**, que es donde vive el
componente compartido del OTP — eso hizo dar por muerto a `fillOtpStep`, que funciona. La única forma
que no miente es pedir el atributo literal contra TODO el árbol:
`git grep 'data-testid="<id>"' origin/<rama>`. Y, mejor todavía, **mirar el DOM de la pantalla
corriendo**: fue lo que corrigió esta entrada.

**Arreglo — HECHO y verificado CORRIENDO.** Los helpers se reescribieron **por rol y texto**, leídos
del DOM real de cada pantalla y no inferidos del código, con el testid como preferencia cuando existe
(`.getByTestId(...).or(...)`, el patrón que ya usaba `fillAmountStep`). Se ejercitaron de punta a punta
contra el wizard local hasta `/lenders`, y el de datos laborales aparte porque ese flujo no pide su
pantalla. Un spec que se apoyaba entero en siete testids inexistentes se borró, con el porqué y
apuntando a su reemplazo; la medición quedó en la cabecera de `pkg/wizard-steps.ts`.

⚠ **Y una cuarta trampa, ésta de los locators y no de la medición:** los tres combobox del wizard
(día/mes/año de la expedición, situación laboral) **no tienen nombre accesible**. En el árbol de
Playwright salen como `- combobox: Día*` —sin comillas, y las comillas son lo que marca el nombre—, así
que `getByRole('combobox', { name: /día/i })` no encuentra nada y el spec vuelve a morir con
«element(s) not found» señalando a la pantalla. Se localizan por CONTENIDO:
`getByRole('combobox').filter({ hasText: /día/i })`.

**Mientras tanto, el camino que no depende de esto** es el recorrido por HTTP (`make harness-walk-wizard`):
postea los formularios que el front declara, llega hasta `/lenders` y, con `CERRAR=1`, hasta el cierre.

### F-218 · Una entidad rt=2 que no pasa las reglas duras DESAPARECE del listado; una rt=0 que tampoco pasa se muestra marcada — y eso se lee como que el canal esconde entidades

**Síntoma.** Un comercio tiene tres entidades habilitadas en su sucursal y el cliente ve **una**. La
pregunta que sale sola es «¿hay lógica que impida mostrar algunas entidades en ecommerce?». La entidad
que sí aparece refuerza la sospecha, porque es la única de un `response_type` distinto.

**Causa raíz — son dos cosas apiladas, y ninguna es el canal.**

1. **Las tres fueron RECHAZADAS por las reglas duras del grupo de la sucursal.** No es que dos se
   filtraran y una pasara: pasaron cero.
2. **El rechazo se trata distinto según el `response_type`.** En `LenderValidationService`, después de
   marcar a las rechazadas con «Probabilidad muy baja», hay un `unset` que **saca del arreglo a las
   `response_type == 2`** (y en `legacy-backend`, desde el 2026-10-14 (`e8c9f963`), también a las `== 3` sin un cupo
   rotativo ya aprobado; en `legacy-application` sigue siendo sólo la 2). El listado que se devuelve es `array_merge(aprobadas, rechazadas)`, así que
   una rt=0 rechazada VIAJA (marcada), y una rt=2 rechazada no existe. Con todas rechazadas, el cliente
   ve exactamente las rechazadas que no son rt=2.

⚠ **El canal NO filtra entidades, y conviene descartarlo temprano.** El flag `is_ecommerce` entra al
listado y se usa en dos lugares: elegir la sucursal (si hay asesor autenticado y NO es ecommerce, manda
la del asesor) y armar los pasos del wizard. **En `lenders-v2`, el listado del wizard, en ningún
punto toca el conjunto de entidades.** (La excepción es el listado v1, `LenderRetrievalService`: con `is_ecommerce` saca a
Sistecrédito si no trae preaprobado.)

**Evidencia — medido el 2026-09-15 contra `qa`, comercio Amoblando Pullman, sucursal 659.** Las tres
entidades declaradas, las tres habilitadas. Los registros del listado dicen el veredicto entidad por
entidad: las tres «rechazado». El snapshot de lo mostrado guardó UNA, y su propio registro la marca
«Probabilidad muy baja» — o sea que lo que se vio no era una entidad aprobada, era una rechazada
visible. El cliente de la corrida quedó con ocupación **«Desempleado»** e ingreso **0**, y los dos
grupos de reglas exigen ocupación ∈ {Empleado, Pensionado, Independiente}; las dos rt=2, además,
ingreso ≥ 1.000.000.

⚠ **Y POR QUÉ EL CLIENTE QUEDÓ ASÍ, que es la mitad accionable: la respuesta de la central PISA el
empleo.** El servicio de ingresos cierra su llamada persistiendo los datos laborales con lo que
devolvió el proveedor —`employed ? 'Empleado' : (self_employed ? 'Independiente' : 'Desempleado')` y
`approximate_real_salary`— y además reescribe el resumen del usuario. Corre **dentro del envío de
personal-info**, así que reemplaza ocupación, ingreso y continuidad sembrados antes. Medido por marca
de tiempo: la siembra escribió «Empleado · 2.500.000» a las 18:36:57 y a las 18:37:03 los campos
decían «Desempleado · 0», con el registro diciendo que la central había contestado 200. El campo que
sólo escribe la siembra —reportes negativos— quedó intacto, que es lo que descarta cualquier otra
explicación.

⚠ **En los ambientes que no son producción la central la atiende el lambda de mocks de la empresa, y
para una cédula que no se le dictó devuelve una persona sin empleo y sin ingreso.** O sea que sembrar
un cliente que pasa las reglas no alcanza: hay que dictarle la respuesta a esa cédula, o reponer los
campos después. La receta para dictarla está en la tarea de los mocks de centrales.

⚠ **Y el contador del registro miente en la dirección que oculta el problema:** la línea de cierre de
la validación dice «rechazadas: 1» habiendo rechazado tres, porque cuenta **después** del `unset`. Una
rt=2 excluida por reglas duras no deja rastro **ni en el listado ni en el conteo**: el único lugar donde
aparece es la línea por entidad, que es de nivel `info` y por eso se pudo leer.

**Cómo se diagnostica en tres minutos, sin leer código.** El listado emite una línea por entidad con
su veredicto. Con la solicitud a mano:

    bin/pg logs --target <target> --query '{service_name="CreditopDev"} |~ "entidad"' --start <desde> --end <hasta>

⚠ La forense por solicitud (`make harness-loki UREQ=…`) **no sirve para esto**: esas líneas no traen el
id de la solicitud como valor del `context`, así que contesta «cero anclas» — que se lee como «no hay
nada» cuando hay quince líneas. Ver el mismo modo de fallar en F-179.

**Qué implica, y para quién.** Para quien PRUEBA: tres entidades habilitadas no son tres entidades
listadas, y con un cliente que no pasa ninguna regla el listado corto no es un bug del canal. Para
PRODUCTO: la asimetría es una decisión de producto sin documentar — la rt=2 se esconde en vez de
mostrarse en gris—, y hoy no hay forma de saber, mirando el listado o los conteos, que una entidad
rt=2 estuvo y se cayó.

**Arreglado del lado de la herramienta** (el comportamiento del backend queda como está: la asimetría
del rt=2 es decisión de producto y la central escribe lo que le corresponde). Tres cosas:

- el rastro ya no anuncia las entidades de la sucursal como si fueran el listado — dice que es lo
  habilitado, que encima corren las reglas duras y que una rt=2 que no pasa desaparece;
- el rastro ya no promete un empleo que no sobrevive: dice que la central lo pisa al enviar
  personal-info y que en este ambiente contesta el lambda de mocks;
- el aviso en caliente trae además **el comando que rescata la corrida** (re-firmar el flujo), y lo
  imprime sin ejecutarlo: cambiar el flujo que el cliente eligió es decisión de quien prueba, y hacerlo
  solo dejaría la corrida afirmando que probó un escenario que no era;
- y el runner **repone ocupación e ingreso en cuanto la central contesta**, avisando qué encontró y qué
  repuso. Va enganchado a la RESPUESTA del envío de personal-info y no a la navegación al listado,
  porque el pedido de datos del listado se emite antes de que la navegación se vea: reponer ahí llegaría
  tarde para ese render.


### F-219 · El WhatsApp de autogestión manda un link a la pantalla en la que el comprador ya está — y mandarlo es lo que impide continuar ahí mismo

**Síntoma.** En un canal sin asesor (ecommerce o autogestión), el comprador elige la entidad y la pantalla
le dice que continúe desde su celular. Pero el que está frente a la pantalla **es** el comprador: no hay
de dónde pasarle nada, y el mensaje lo saca de un flujo que podía terminar ahí.

**Causa raíz — dos piezas que se pisan, y la segunda anula la primera.**

1. **Existe una rama pensada exactamente para esto**, y su comentario en el código lo dice: «el handoff
   existe para pasar el proceso del dispositivo del asesor al del cliente; en autogestión no hay de dónde
   pasarlo». Puebla una url de continuación y el front lleva al cliente derecho al flujo. Pide tres
   condiciones: que el flujo sea EN PLATAFORMA, que **no se le haya entregado nada ya**, y que un resolver
   diga que continúa en el lugar (sin asesor autenticado, y con el comercio autogestionado **o** la
   entidad marcada como autogestión del usuario).
2. **Y antes de eso corre el envío del WhatsApp**, que dispara cuando la entidad tiene la marca de
   autogestión **y hay una url que mandar**. Ahí está el choque: para una entidad EN PLATAFORMA esa url
   **es nuestra propia pantalla de confirmación**. Así que se le manda un mensaje con el link a la página
   que está mirando, se marca que ya se le entregó algo, y esa marca es justo la condición que la rama
   del punto 1 exige que NO esté.

O sea que **la misma marca habilita la continuación en el lugar y la impide**: habilita porque el resolver
la acepta, impide porque su efecto colateral es el mensaje.

**Evidencia — caminado el 2026-09-15 contra local, canal ecommerce, entidad en plataforma.** Tras elegir
la entidad, el front respondió con destino `…/continue?url=null` —la pantalla de entrega, **sin nada que
entregar**— en vez de la confirmación. Y la configuración medida del par decía que debía continuar en el
lugar: sin credencial (así que la url de continuación en plataforma sí se arma), sin asesor autenticado, y
con la marca de autogestión de la entidad en 1. La única condición que fallaba era «no se le entregó
nada», puesta por el propio envío.

⚠ **Y la url de continuación sólo se arma en UNA de las dos ramas.** La que la construye vive dentro del
caso «la entidad no tiene credencial»; en la rama de las que sí la tienen **no hay caso para el tipo en
plataforma**, así que ni se arma ni se marca el modo. Un par (comercio, entidad) con credencial nunca
puede continuar en el lugar, y eso no está declarado en ninguna parte.

**Por config sola NO alcanzaba.** La combinación que continúa en el lugar es *comercio autogestionado* +
*marca de autogestión de la entidad apagada*. Pero esa marca es del par (comercio, entidad), **no del
canal**: apagarla también le quita el WhatsApp al canal del asesor, donde es la forma de pasarle el
proceso al cliente. La configuración obligaba a elegir entre los dos canales.

**Arreglo — EN `main`** (`legacy-backend#1402`; comprobado el 2026-12-21). La decisión de si el
proceso sigue en esta pantalla se calcula **una vez y antes** de los avisos, y la comparten los tres
lugares que dependían de ella por separado: el envío del mensaje, el modal de «continuá con el asesor» y
la rama que puebla la url de continuación. Los dos avisos parten del supuesto de que el proceso pasa a
otra persona o a otro dispositivo; cuando el flujo sigue acá, ese supuesto es falso y no se anuncia.

⚠ **Se calcula con el resolver COMPLETO y no sólo con «no hay asesor».** Si el par no está marcado para
seguir en el lugar, el flujo no continúa acá y su aviso tiene que salir igual que siempre: silenciar el
mensaje sin poblar la url dejaría al cliente sin aviso **y** sin destino. Ése es el error que la primera
versión de este arreglo iba a cometer.

**Verificado corriendo los tres canales, antes y después:** el del asesor queda **idéntico** (el resolver
devuelve falso con asesor autenticado, y sus 14 pruebas siguen verdes), y los dos sin asesor pasan de la
pantalla de entrega a la de confirmación. El de la tienda **cierra entero en un solo recorrido**: doce
pantallas hasta «Autorizada».

⚠ **La guarda de regresión no es una prueba unitaria, es el arnés**, y conviene saberlo: el idiom del
repositorio para esta zona es un test que recorre el camino por HTTP sobre un esquema propio, y armarlo
para este endpoint —que toca muchas tablas— era desproporcionado para cuatro líneas. En cambio, al
caminar cualquiera de los dos canales el arnés avisa explícitamente si el front vuelve a aterrizar en la
pantalla de entrega sin nada que entregar.


### F-220 · Sin la variable del proveedor de identidad, la url a medias se reinterpreta como una ruta del flujo y deja una pantalla muerta

**Síntoma.** En la validación de identidad el flujo navega a una ruta que no existe —el nombre del paso
del proveedor colgado del prefijo del comercio— y la consola dice **«No routes matched location»**. La
página se ve bien y no responde: es la forma de F-215.

**Causa raíz — la url se degrada en tres capas y ninguna se queja.**

1. **El backend arma el destino concatenando el host del proveedor con el path del paso.** Sin la
   variable de entorno, ese host es `null` y la concatenación devuelve **sólo el path**. El endpoint
   responde 200 con un destino que no puede funcionar.
2. **El contrato del front la acepta**: el campo se valida como `z.string()`, no como url. Una cadena
   que no es una dirección pasa sin ruido.
3. **Y el helper de redirección la reinterpreta.** Si el valor NO es una url externa —lo decide
   construyendo un `URL`, que con un path suelto lanza— el helper deja de tratarlo como destino y lo
   trata como **un segmento de ruta del flujo actual**, así que lo cuelga del prefijo del comercio. El
   resultado es una ruta inventada que el router no matchea.

**Evidencia — medido el 2026-09-15 contra local.** La variable no está en el `.env` y el contenedor
resuelve la configuración del host del proveedor como `NULL`, comprobado dentro del contenedor. El
destino observado fue el path del proveedor colgado del prefijo del comercio, exactamente lo que produce
el paso 3.

⚠ **Y la variable NO está declarada en el `.env.example`** del repositorio: no hay `ADO_*` ninguna. O sea
que un entorno local recién armado nunca la tiene y este muro aparece la primera vez que alguien camina
la validación de identidad. Eso explica por qué el flujo «se sentía» roto sin que nada estuviera mal en
el código.

**Alcance — sólo local.** Medido en el canal de eventos del front: en 30 días, **cero** apariciones de la
ruta inventada o de «No routes matched» en los ambientes desplegados. Allá la variable está puesta. Pero
el modo de fallar sigue vivo: el día que un ambiente nuevo o una rotación la deje vacía, el síntoma es
una pantalla muerta, no un error.

**Cómo seguir hoy, sin arreglar nada:** la validación de identidad por foto no es automatizable con un
usuario sintético, así que el camino de prueba es saltarla como lo haría el admin —el runner del arnés lo
ofrece— o poner la variable en el `.env` local.

**Arreglo — NO hay, y lo que corresponde es que la url a medias no salga del backend.** Un endpoint que
no puede construir su destino tiene que decirlo, no responder 200 con la mitad. Las otras dos capas son
agravantes: validar el campo como url convertiría esto en un error temprano, y el helper reinterpretando
un path absoluto como segmento de ruta es una conversión silenciosa que conviene revisar aparte — hoy
cualquier destino que no sea una url externa termina colgado del prefijo del comercio. Y la variable
debería estar en el `.env.example`.

### F-221 · Una promesa RECHAZADA dentro del stream no muestra el error de SU tarjeta: rompe el listado entero

**Síntoma.** El listado de entidades contesta **«Unexpected Server Error»** y no llega nada — ni las
entidades que sí resolvieron. En el navegador, el mismo caso lista bien. La pantalla no nombra la
entidad culpable, así que parece una caída del servidor y no un problema de UNA tarjeta.

**Causa raíz — el loader transmite promesas, y una promesa rechazada no es un dato.** El loader de
`available-lenders.tsx:261` arma `preApprovals`, un diccionario **de promesas** (una por entidad), y lo
devuelve **sin esperarlas**: el streaming de React Router las va resolviendo en el cliente contra un
`<Await>`. El adapter de pre-aprobados convierte a estado terminal todo lo que **él** ve (`aborted`,
`http_4xx`, `polling_timeout`…), pero lo que se le escapa —el abort del `signal` fuera de su bucle, un
throw de la capa de red, un rechazo que ni siquiera es `Error`— **sale como rechazo**. Y un rechazo que
viaja en el stream no llega como el error de esa entidad: **tumba la serialización de todo el lote**.

⚠ **El `Promise.allSettled` que ya estaba NO cubre esto**, y por eso el bug sobrevivió a una guarda que
parecía justamente la guarda: `available-lenders.tsx:361` espera las promesas primarias con
`allSettled`, así que el `await` **del loader** nunca revienta. Pero el objeto promesa que se guardó en
`preApprovals` es **el mismo** que viaja al cliente, y ése sigue rechazando. Una guarda sobre el `await`
no es una guarda sobre el valor.

⚠ **Y una sola promesa puede tumbar varias tarjetas**: `available-lenders.tsx:349-355` **comparte** la
promesa de Welli entre las entidades que consultan por ella. Un rechazo ahí no es una tarjeta, son
todas las que apuntan a ese objeto.

**Evidencia — el 2×2 que lo prueba.** Medido el 2026-09-17 contra `qa`, **mismo caso** (comercio
Refurbi · entidad Welli, `response_type=1`) y **mismo canal** (autogestión):

| motor | resultado |
|---|---|
| **navegador** (el cliente real) | ✅ **listó** — el `<Await>` recibe el rechazo y lo pinta |
| **HTTP** | ❌ «Unexpected Server Error», el listado no llegó |

**Esa diferencia ES el bug.** Lo que un `<Await>` absorbe, cualquier otro consumidor del stream lo ve
como pantalla rota — y no hay ninguna razón para que el contrato dependa de quién lo consuma. Las
entidades **rt=1** (los agregadores: Welli, Su+pay) son las que lo disparan, porque son las únicas que
entran a la partición de pre-aprobados; las rt=0 ni llegan ahí, que es por qué el barrido de comercios
con entidades en plataforma nunca lo vio.

**Arreglo — una guarda de FRONTERA, no un `try/catch` más adentro** (EN `main`, PR #1027;
comprobado el 2026-12-21). `neverRejects()`, en `lenders-marketplace/src/lib/utils/never-rejects.ts`, envuelve **todo** lo
que entra a `preApprovals`: `promise.catch(toErrorState)`. La regla queda declarada en un solo lugar —
*nada que viaje en el stream puede rechazar*— en vez de repartida en cada sitio que produce una promesa.
Separa `aborted` de `rejected` a propósito: el primero es que alguien se fue y no hay nada roto, el
segundo es que algo falló y nadie lo convirtió en estado.

Vive en `lib/utils/` y no inline **para que se pueda probar**: ahí cae dentro del `include` de vitest
del wizard, y sus 5 casos incluyen los dos que revientan una guarda ingenua — el abort que llega como
`Error` y no como `DOMException`, y un `reject(undefined)` que devolvería el problema si la guarda
asumiera `Error`.

**La lección que generaliza:** en un loader que transmite en streaming, **el borde no es el `await`, es
el valor**. Cualquier promesa que se devuelva sin esperar es parte del contrato de la pantalla, y tiene
que ser tan total como un campo de un JSON.

### F-222 · Un `catch` que reemplaza el error por un aviso genérico no pierde información: mueve el síntoma a otra pantalla

**Síntoma.** Nueve casos del arnés, en cuatro canales distintos, mueren todos en la **misma pantalla**
—el OTP— con el mensaje genérico del front: «Ocurrió un error inesperado. Por favor, inténtalo de
nuevo». Se lee como una caída del proveedor de OTP, o del ambiente. Dos pantallas antes había salido un
aviso, `⚠ no se pudo ampliar qa_otp_bypass_phones`, que **no dice por qué** y que es fácil leer como
ruido porque la corrida siguió.

**Causa raíz — la guarda de escrituras rechazó, y el llamador se comió el motivo.** Registrar los
teléfonos de prueba es un `UPDATE` contra la base compartida, así que **F-53** lo bloquea si no está
`I_KNOW_THIS_TOUCHES_SHARED_DEV=1`. La guarda hizo su trabajo y tiró un error que decía exactamente qué
pasaba. El llamador lo envolvía en `await registrarBypass(tels).catch(() => null)` y traducía `null` a
un aviso fijo — o sea que **el diagnóstico existía y se descartó en la línea que lo recibió**.

Sin los teléfonos en la lista, el proveedor valida de verdad y devuelve `CODE_INVALID`; el front lo
muestra como su error genérico. **La causa y el síntoma quedan a dos pantallas y una capa de distancia**,
y en el medio no hay nada que los una.

**Evidencia.** Reproduciendo la misma llamada sin el `catch`:

```
✘ escritura a DB COMPARTIDA bloqueada (target qa, host inertia-dev…)
  la disparó: UPDATE settings
  Si de verdad querés escribir ahí, exportá I_KNOW_THIS_TOUCHES_SHARED_DEV=1 en la shell.
```

Cuatro corridas, nueve casos, **0 pasaron el OTP**. Con el permiso puesto, la misma tanda: la tienda
cerró **3/3** y autogestión **1/2**.

⚠ **Y la falla en grupo era la pista que más engañaba.** Que fallen los nueve, en canales distintos y
con comercios distintos, *parece* una caída del ambiente — es justo el patrón que hace descartar la causa
local. Pero fallaban todos por lo mismo: los cuatro procesos corrían en la misma shell, sin el permiso.

**Arreglo — dos cosas, y la segunda es la que generaliza.**

1. **Permisos angostos** (`NARROW_PERMISSIONS` en `pkg/db.ts`; antes `PERMISOS_ANGOSTOS`), concedidos **por la sentencia y no por
   una etiqueta**: el SQL tiene que matchear su patrón. El permiso general abría *cualquier* escritura
   durante toda la shell para meter dos teléfonos de mentira en una lista, o sea que la guarda empujaba
   hacia lo peligroso — el arnés no se podía correr sin abrirlo todo.
2. **Para las tablas de personas, el patrón NO alcanza, y ahí está lo que generaliza del arreglo.**
   `UPDATE users … WHERE id=?` tiene la misma forma para un cliente sintético que para alguien real, así
   que la siembra lleva además un **ámbito por usuario**: `synthFill` declara sobre quién va a sembrar en
   cuanto lo resuelve, y fuera de ese ámbito la misma sentencia se bloquea. Tres condiciones, y las tres
   hacen falta: la sentencia está en la lista, el usuario está en el ámbito, y ese id aparece entre los
   parámetros — sin la tercera se podría declarar un dueño y escribirle a otro. Acotar la FORMA de la
   escritura no sirve de nada si no se acotan las FILAS.
3. El aviso **nombra la causa**: el motivo del rechazo se devuelve en vez de descartarse.

⚠ **Lo que esto NO cubre, para no leer de más:** impide escribir fuera de esas sentencias y fuera de esos
usuarios; **no** impide que alguien abra el ámbito sobre una persona real a propósito. Eso deja de ser un
accidente y pasa a ser una decisión — que es justo la línea que el permiso general no sabía trazar,
porque concedía las dos cosas con el mismo gesto.

**La lección que generaliza:** un `catch` que sustituye el error por un texto fijo no es «manejo de
errores», es **borrar el diagnóstico y dejar que el síntoma aparezca más adelante**, donde ya no se
parece a su causa. Si un `catch` va a tragarse un error, que al menos imprima el mensaje: la diferencia
entre «no se pudo» y «no se pudo porque X» fueron cuatro corridas y una hipótesis equivocada sobre el
proveedor. Es el mismo modo de falla de **F-03** (el `.catch` vacío sobre el paso que da sentido a la
corrida) y el reverso de **F-221**: allá el error viajaba entero y rompía de más, acá se descartaba y
rompía de menos.

### F-223 · Una entidad habilitada en la SUCURSAL pero sin fila en el COMERCIO tumba el listado entero con 500

**Síntoma.** `GET /api/onboarding/loan-application/lenders-v2/<ureq>` devuelve **HTTP 500** y el cliente
ve «Error al obtener las opciones de financiamiento». No falla una tarjeta: **no llega ninguna**. Y le
pasa a unos comercios sí y a otros no, sin patrón visible desde el front.

⚠ **El backend NO deja rastro en Loki.** Medido el 2026-09-17 sobre la solicitud 502522: 111 líneas en 3
traces, **un solo error y es el `ONB002` inofensivo** («temporal user found», que es el camino normal).
Buscar la causa en los logs manda a concluir que no pasó nada. El mensaje real sólo aparece pegándole al
endpoint: `node dev/listing.ts --branch <hash> --v2`.

**Causa raíz — el listado sale de la SUCURSAL y el orden sale del COMERCIO, y nadie comprueba que
coincidan.** Así era `LenderProbabilitySortingService` de legacy-backend cuando se midió:

```php
$lender_sort = $lenders_sort_data->get($lender->id);
$lender->sort = $lender_sort->sort;          // ← $lender_sort puede ser null
```

`$lenders_sort_data` se arma con `LendersByAllied::where('allied_id', …)` — la tabla **por comercio**
(`lenders_by_allieds`). Pero las entidades que llegan acá salieron de la cascada de visibilidad, cuya
base es **`lenders_by_allied_branches`**, la tabla **por sucursal**. Una entidad habilitada en la
sucursal y sin fila en el comercio hace que `->get()` devuelva null, y la línea siguiente lo
desreferencia: `Attempt to read property "sort" on null`.

Es la misma frontera que el nodo de anatomía ya describe —comercio = la calculadora, sucursal = url,
orden y estado— pero acá el código **asume** que lo de la sucursal existe arriba, y eso no está
garantizado por ninguna restricción.

**Evidencia — medida contra la base compartida el 2026-09-17:**

| comercio (sucursal) | entidad | rt | ¿en la sucursal? | filas en el comercio |
|---|---|---|---|---|
| Refurbi (`c390eed9`) | Bancolombia (8) | 1 | sí | **1** |
| Refurbi | **Welli (23)** | 1 | sí | **0** ← |
| Refurbi | **Credifamilia (24)** | 4 | sí | **0** ← |
| Creditop (`96f5da12`) | Banco de Bogotá (5) · Bancolombia (8) · Compensar (47) | 1 | sí | 1 |
| Creditop | **Su+pay (11)** | 1 | sí | **0** ← |
| Creditop | **Wompi (52)** | 0 | sí | **0** ← |

Los dos casos que revientan piden justo una de las huérfanas. **El defecto es idéntico en `main` y en
`qa`**, así que no es un artefacto del ambiente de pruebas.

⚠ **Y explica por qué parece «del canal» o «de los agregadores».** Las entidades que quedaron huérfanas
acá son rt=1 y rt=0, así que el 500 aparece en los comercios que las ofrecen y no en los de rt=2 — que
cierran normalmente. Eso invita a buscar la causa en el tipo de respuesta, donde no está: lo que decide
es si la fila del comercio existe, no qué clase de entidad es.

⚠ **No confundir con F-221**, aunque el arnés reporte los dos como «la promesa fue rechazada». Ahí una
promesa **por entidad** rechazaba y rompía el stream; acá la llamada entera devuelve 500 y no llega a
haber promesas. El texto del runner nombra el desenlace, no la causa.

**Arreglo.** Dos niveles, y hacen falta los dos:

1. ✅ **El código no puede asumirlo** — `legacy-backend#1427`, EN `main` desde el 2026-09-24. `$lender_sort?->sort
   ?? SIN_ORDEN_DEFINIDO`: la entidad sin orden queda **última de su grupo**. Va al final y no al principio a
   propósito, porque el `usort` es ascendente y un `null` —que comparado con un entero se lee como
   menor— la pondría **primera**: la que nadie configuró pasaría al frente de las que el comercio sí
   ordenó. Medido: `PHP_INT_MAX` da `3,1,2` y `null` da `2,3,1`.

   ⚠ **Y deja rastro, que es la mitad que el `?->` no resuelve.** Ahora que no revienta, sin un aviso la
   falta de configuración quedaría **invisible**: la entidad saldría última y nadie sabría por qué. El
   aviso va por el tracer —para que traiga el `trace_id` y se junte con el resto del listado— y nombra
   comercio, entidad y motivo. Así es como un arreglo de robustez se convierte en un problema silencioso
   si se hace a medias.

   Comprobado de punta a punta en local con el mismo estado de datos que rompe en `qa` (Vtex con Welli y
   Credifamilia huérfanas): antes 500, ahora **`HTTP 200 · 2 entidades devueltas`**. Y 7 pruebas sin base.

2. ⏳ **La configuración tampoco debería permitirlo** — ABIERTO. Habilitar una entidad en una sucursal
   sin que exista su fila en el comercio deja al comercio en un estado que el producto no sabe servir.
   Eso se hace desde el admin y hoy nada lo impide. **Arreglar sólo los datos no alcanza**: limpiar los
   21 pares de producción deja el mismo 500 esperando al próximo que los cree.

### F-224 · El panel admin protege el MENÚ, no la RUTA: un comercio veía el score de Datacrédito de sus clientes

- **Síntoma:** un usuario con perfil **Superadmin comercio** (rol 6) abre *Perfilamiento Usuarios*,
  hace clic en el **ojo** de una fila y cae en una pantalla con el **score de Datacrédito** del cliente,
  Ágil Data, Mareigua, TusDatos, Sistecrédito, su capacidad de endeudamiento y su historial en **todos
  los comercios** por los que pasó. Se lee como «tiene un permiso de más», y por ahí no es: **no tiene
  ninguno de los dos permisos del módulo**.
- **Causa raíz:** la autorización del panel viejo vive en el **menú**, no en el servidor. El ítem
  «Validación de usuario» pide `view user validation module`, pero `routes/admin.php` declaraba la ruta
  **sin `can:`** y `ProfilingReviewController@userValidation` recibe un `Request` pelado, sin
  `authorize()`. Al módulo no se llega por el menú: el **ojo** del listado se renderiza con
  `v-if="context === 'admin'"` — **por dominio, no por permiso** — y Superadmin comercio (6) y Admin
  comercio (7) son gente del comercio que **entra por el panel `admin.`** (Fortify deja pasar a todos
  menos Cliente y Comercial).
- **El control que sí existía falla ABIERTO, y es del lado del cliente.** El Vue tiene un
  `showNotBelongsMessage` que oculta la pantalla si `user_profile_id !== 2 && is_same_allied === false`.
  Pero `is_same_allied` es *«¿este cliente tiene solicitudes en MI comercio?»*, y **todo lo que sale en
  su propio listado las tiene** → `true` → se muestra entero. Y aunque ocultara: es un **`v-if` de
  template**. El servidor mandaba el payload igual, con `$userData['datacredito']` = el reporte
  **descifrado completo**, que además esquiva el `$hidden` del modelo `RiskCentralUserData`. Ocultar en
  el navegador no saca el dato del JSON de Inertia.
- **Evidencia (2026-09-17, medida en prod):** el permiso `view user validation module` (id 55) **no lo
  tiene NINGÚN rol** — cero filas en `role_has_permissions`—, así que el ítem de menú era invisible para
  todos, **incluido el Administrador**, mientras la ruta quedaba abierta. `view risk centrals module`
  (31) lo tiene sólo Administrador. De las **130 declaraciones de ruta de `admin.php`, sólo 16 llevaban
  `can:`**. Usuarios activos que entran por `admin.`: **829, de los cuales 790 no son Administrador**
  (483 Superadmin comercio, 251 Admin comercio, más Entidad/Contabilidad/Mesa/etc.). Los 4.035
  Comercial **no** estaban expuestos: entran por `aliados.`, donde el mismo Vue recibe
  `context: 'customer'` y el ojo no se renderiza.
- **Y había un segundo agujero, peor, en el mismo módulo:** `ExperianRequest::authorize()` devolvía
  **`true` literal**, y `/centrales-de-riesgo/datacredito` **no lee caché**: llama a
  `Experian::creditScore()`, o sea dispara una consulta **nueva y facturable** al buró sobre cualquier
  cédula, imputada al comercio «Creditop». Los otros **nueve** Form Requests del módulo ya exigían
  `view risk centrals module`; ése era el único que no — o sea una **omisión aislada**, no un patrón.
- **Arreglo (2026-09-17):** `can:view user validation module` en la ruta; el `authorize()` de Experian
  alineado con sus nueve hermanos; el ojo **y su columna** condicionados al mismo permiso que exige la
  ruta (si no, el botón queda y termina en 403); y una migración que le da el permiso 55 al rol
  Administrador — **sin ella, cerrar la ruta dejaba el módulo cerrado también para quien debe entrar**.
  Más `Log::create` en los dos endpoints: no había ningún rastro de quién consultaba datos de buró.
- **La lección que generaliza:** en este panel, **un permiso en `navigation/vertical/*.js` no es un
  control de acceso** — es una decisión de qué dibujar. El servidor sólo lo exige si la ruta lleva
  `can:` o el Form Request tiene `authorize()`, y 114 de 130 rutas no tenían ninguno de los dos. Y el
  corolario que costó el hallazgo: **al menú se llega por el menú, pero a la ruta se llega por cualquier
  link** — acá, por un botón de otra pantalla que sólo miraba el dominio. Antes de dar por protegido un
  módulo del admin, buscá quién más apunta a su `route()`.
- **Y un permiso que no tiene nadie no es un permiso cerrado: es un permiso que no se está usando.** Que
  el 55 estuviera huérfano se leía como «módulo restringido» y era exactamente lo contrario — la señal
  de que **nadie lo estaba verificando**. Un `can:` que nadie satisface tampoco cierra: rompe. Los dos
  cambios van juntos o ninguno.
- **⚠ Y el arreglo rompió en dev, por algo que el arreglo no controla: el deploy NO corre las
  migraciones.** `main-dev.yaml` despliega sólo código —ni `migrate` ni `artisan` en ningún paso—, así
  que el `can:` llegó a dev **sin** la fila que reparte el permiso: un Administrador real
  (`user_profile_id` 2, con su fila en `model_has_roles` y `guard_name` `web` en los dos lados) quedó
  con 403. Medido el 2026-09-17: en dev faltan **4** migraciones del repo. Reproducido en local —
  revirtiendo la migración el rol 2 queda BLOQUEADO; volviéndola a correr, PUEDE.
  **La lección: un `can:` nuevo es un cambio de DATOS disfrazado de cambio de código.** Poner la
  cerradura sin repartir la llave no protege de más: deja afuera al dueño. Y si el pipeline no migra,
  el PR no es autosuficiente por más verde que esté. Antes de mergear un `can:` nuevo, preguntá **quién
  corre la migración en cada ambiente**.
- **⚠ Y un `INSERT` a mano no invalida la caché de permisos de Spatie** (24 h, `CACHE_DRIVER` por
  defecto `file` → una copia por contenedor, en tmpfs): sólo se invalida cuando el cambio pasa por
  Spatie (`forgetCachedPermissions()`). Si la fila está en la base y el usuario sigue con 403, es la
  caché — `php artisan permission:cache-reset` en el servicio, o reiniciarlo.
- **Estado:** ARREGLADO en `main` (`81e462b2`, 2026-09-24, el merge de `develop` que trajo `Creditop-SAS/legacy-application#170`),
  comprobado leyendo el código el 2026-12-21: la ruta lleva el `can:`, `ExperianRequest` exige el permiso, el ojo lo mira y,
  además, `RiskProfilePolicy` recorta a los clientes de los comercios propios. ⚠ El pipeline sigue sin correr migraciones: que
  la que le da el permiso al Administrador haya corrido en prod se mira en la base, no en el código. Al 2026-09-17 estaba sólo
  en `develop` y en prod el permiso no lo tenía nadie.

### F-225 · Corregir el vehículo pasado el gate cambia la pantalla pero NO la solicitud: el monto guardado queda en el viejo

**Síntoma.** En el flujo vehicular de BCP, con el gate ya pasado, se corrige el valor del vehículo. La
pantalla responde como debe —invalida la simulación vieja y vuelve al simulador con el monto nuevo— y
el recorrido sigue con esa cifra. **Pero la solicitud guardada conserva la anterior.** No hay error en
ningún lado: las dos pantallas siguientes muestran números coherentes entre sí y con lo que el cliente
acaba de escribir.

**Causa raíz — el monto nuevo viaja en la URL y no llega a la fila.** El `action` que guarda el vehículo
recalcula el financiado y redirige con él (`…/entidad/simulador?amount=63000`), pero no reescribe
`user_requests.amount` ni `original_amount`. A partir de ahí conviven dos cifras: la que la pantalla
arrastra por query string y la que la base tiene.

**Evidencia — medido contra `qa` el 2026-09-18**, corriendo `dev/bcp-return.ts`:

| | valor |
|---|---|
| vehículo original | 60.000 |
| vehículo corregido | **75.000** |
| monto financiado que el funnel arrastra | **63.000** |
| `user_requests.amount` | **60.000** ← |
| `user_requests.original_amount` | **60.000** ← |

El propio runner lo marca:

```
✓ vuelve al simulador: la simulación vieja quedó invalidada
✓ el monto que sigue es 63000 (esperado 63000)
✗ la BD dice amount 60000.0000 · original_amount 60000.0000 (esperado 63000 / 75000)
```

⚠ **Lo que hace caro a esto es que las dos mitades se ven bien por separado.** La pantalla hace lo
correcto (invalida y recotiza) y la base es consistente consigo misma; lo que no existe es el puente. Una
prueba que mire sólo el front lo da por bueno, y una que mire sólo la base no ve que hubo una corrección.

⚠ **Y hay un segundo desacuerdo en la misma corrida, sobre el mismo dato.** El marketplace cotiza sobre
`qsAmount > 0 ? qsAmount : requestedAmount`, y `requestedAmount` es el **valor del vehículo**, no el
financiado: con `?amount=48000` y sin query string, la pantalla informó **60.000** las dos veces, mientras
el backend devolvía `48000` en un caso y **180.000** en el otro. O sea que en este flujo el «monto»
significa tres cosas distintas según quién lo mire.

**Cómo se vuelve a comprobar:**

    make harness-bcp-return TARGET=qa MERCHANT='#a8221e67' TEL=321411214,321411217 \
        FRONT=https://originaciones-qa.dev.creditop.com

⚠ **Este flujo no se había corrido nunca desde que existe el runner**, y salió a la primera. Es la regla
de la casa otra vez: correr encuentra lo que leer no puede — ningún nodo del árbol describía esta
divergencia porque no hay una línea de código que la declare, es lo que FALTA.

**Arreglo:** no aplicado, y en el código es una decisión: el comentario de `placement-form.tsx` dice que `user_requests.amount`
no se toca porque la selección de entidad ya lo persiste con el monto de la query, y `updateUserRequest` (`legacy-backend`)
escribe `amount` y `original_amount` en ese momento (leído en `main` el 2026-12-21). O sea que la fila queda vieja **desde la
corrección hasta que se elige la entidad**, y para siempre si la solicitud se abandona ahí. Sigue abierto qué significa «monto»
en la pantalla del marketplace de este flujo.

### F-226 · Veinte casos «fallando» contra Bancolombia y ninguno era del contrato: el WAF nunca nos dejó llegar

- **Síntoma:** `make harness-sandbox` reporta **20 de 20 casos** apartados de lo medido. Se lee como una
  regresión del contrato del *In Store Billing Code* —el sobre, la firma, los 5 headers—, que es
  exactamente lo que ese script existe para vigilar.
- **Causa raíz:** el **503 no lo emite el gateway (APIC), sino Imperva/Incapsula**, el WAF que está
  delante. Nunca se llega a hablar con el banco. La huella está en las cabeceras de la respuesta:
  `x-iinfo`, `set-cookie: visid_incap_*` / `incap_ses_*`, y un cuerpo HTML con un iframe a
  `/_Incapsula_Resource` — no un JSON con `errors[0].code`.
- **Cómo se descarta en una línea, y por qué esa línea alcanza:** el caso E del script es
  `HEAD /health` **pelado**, sin sobre, sin JWT y sin certificado. Si *ese* también da 503, no hay
  ninguna hipótesis de contrato que lo explique: no mandamos nada que pudiera estar mal.

      curl -sI --max-time 30 'https://gw-sandbox-qa.apps.ambientesbc.com/public-partner/sb/v1/operations/product-specific/loans/consumer-loan/in-store-billing-code/code-management/health'

- **Evidencia (2026-09-17):** los 20 casos en 503, `retry-after: 5` y tres reintentos respetándolo con el
  mismo resultado. Comprobado **desde la terminal de la máquina, no sólo desde el sandbox del agente**:
  la IP de salida es `3.151.190.239` (rango de **AWS**, no una red de Creditop) y el WAF la reporta como
  `cip` en el incidente. La medición base del script es del **2026-08-04**, así que algo cambió entre
  medio.
- **NO es detección de bot, y no hay que perder tiempo ahí — medido.** El 503 llega con el iframe de
  desafío de Incapsula, que es el patrón clásico de «sos un robot», así que la hipótesis obvia es que
  `curl` y el `fetch` de Node no lo resuelven. **Es falsa.** Un Chromium de verdad, desde la misma IP:
  pidió el endpoint **cinco veces y las cinco dieron 503**, *incluso después* de haber cargado el
  recurso del desafío (`/_Incapsula_Resource` → **200**) y con sus cookies puestas. Un desafío que se
  resuelve deja pasar; éste no. Así que **disfrazar al cliente de navegador no sirve**: ni user-agent,
  ni cookies, ni Playwright.
- **Y tampoco es la ruta:** la **raíz pelada del host** (`GET /`) también da **503**. Lo que nos rechaza
  es el host entero, no el servicio del billing code — o sea que ninguna hipótesis sobre el sobre, los
  headers o la credencial puede explicarlo.
- **Lo que queda abierto es del otro lado, y no se puede cerrar desde acá:** si la IP de salida dejó de
  estar en la lista blanca de Bancolombia o si hay una regla del WAF más ancha. Es conversación con el
  banco (y con Dani), no depuración nuestra. El dato que hay que llevar es el `cip` que el propio WAF
  reporta: **`3.151.190.239`**, más el `incident_id` de cualquiera de los bloqueos.
- **Por qué importa más de lo que parece:** ese script es **el único oráculo del canal que puede
  contradecirnos**. Los otros tres —`qr-corbeta.ts`, `walk-qr.ts` y `npm run contrato:bancolombia`—
  son *nuestra* lectura del contrato, y por eso pueden coincidir en el mismo error: un mock no puede
  contradecir la documentación de la que nació. Ya pasó una vez (el sobre PLANO pasaba 8 tests con
  `Http::fake` en verde). Mientras el WAF esté así, **ese modo de falla vuelve a quedar sin vigilancia**.
- **Mitigación aplicada (no arreglo):** `channel/qr-bancolombia-gateway.spec.ts` toma las 20 respuestas
  que el banco YA dio —congeladas como `espera:` en el script del sandbox— y comprueba que
  `mock-bancolombia` las reproduce, incluida la verificación **real** de la firma RS256 contra el
  certificado que viaja en la petición. Eso conserva lo aprendido; **no** descubre nada nuevo. Cuando el
  WAF deje pasar, el sandbox sigue siendo el que hace la pregunta que ningún mock puede hacerse.
- **Y arregló un agujero que el WAF dejó ver:** `/health` no existía en el mock, caía en su catch-all
  —que contesta `200` a toda ruta no mapeada— y por lo tanto `BancolombiaBillingCode::health()` devolvía
  **`true` siempre** en local. Una sonda que sólo sabe contestar que sí es peor que no tenerla, y local
  es justo donde se la probaría.

### F-227 · «Vence hoy a las 8:30 p.m.» es una frase fija, y contradice al contador que tiene al lado

- **Síntoma:** en la última pantalla del canal QR —la del código que el cliente presenta en caja— el
  contador dice **«Tiempo restante: 22:47:15»** y justo debajo **«(Vence hoy a las 8:30 p.m.)»**. Con 22
  horas por delante no puede vencer hoy, y a las 21:00 esa hora **ya pasó**. Las dos frases están a tres
  renglones de distancia diciendo cosas incompatibles.
- **Causa raíz:** `CountdownDisplay.tsx:12` declara `expirationLabel` con un **valor por defecto
  quemado**, y `SuccessView.tsx:62` lo monta con `<CountdownDisplay {...remainingTime} />` — el spread
  lleva `hours`/`minutes`/`seconds` y **nunca pasa el label**. O sea que la frase no se calcula: es una
  constante que ve todo el mundo, tenga el plazo que tenga.
- **El contador, en cambio, está bien.** `calculateDeadlineTimestamp()` fija el plazo en **01:30 UTC**
  (= 20:30 de Bogotá, o sea las 8:30 p.m. que dice el texto) y lo corre al día siguiente si ya pasó. Usa
  `setUTCHours`/`getUTCHours`, que son absolutos, así que no depende del reloj del dispositivo. **El
  defecto es sólo la frase.**
- **Cuándo miente, exactamente:** en toda compra cerrada entre las **20:30 y las 23:59** de Bogotá, que
  es justo cuando el plazo se corre. Antes de las 20:30 la frase acierta por casualidad.
- **Y el daño va en la peor dirección.** A las 21:00 el cliente lee que su código «vence hoy a las 8:30
  p.m.» —media hora ANTES— y la conclusión razonable es que ya no sirve. En realidad le quedan ~23 horas.
  Está parado en la caja, con el producto en la mano, y el texto lo empuja a abandonar una compra válida.
- **Evidencia (2026-09-17):** caminado en local con `make harness-walk PRODUCT=consumo`, 10/10 pantallas
  hasta `purchase-code`. A las 21:43 de Bogotá la pantalla mostró `22:47:15` + «Vence hoy». Verificado
  contra `origin/main`: `calculateDeadlineTimestamp` y el default quemado están los dos ahí, o sea **vivo
  en producción**.
- **Alcance, medido en prod (180 días):** **14 de 507** códigos de compra (**2,8 %**) se emitieron en esa
  ventana. Poco en porcentaje, pero son personas concretas en una caja.
- **Por qué NINGÚN runner lo encontró antes:** `qr-corbeta.ts` cierra en estado 25 con código y es ciego
  a la pantalla; `contrato:bancolombia` valida los 16 esquemas zod y este texto no viaja en ninguna
  respuesta —lo escribe el front—; y el caminador reporta «10 pantallas, última `purchase-code`», que es
  verde. Es exactamente el eje de **F-88**: hay que MIRAR la pantalla.

⚠ **Y la trampa de medición que casi hace descartar el hallazgo, que vale por separado:**
`purchase_codes.created_at` se escribe en **hora de Bogotá**, mientras la sesión de MySQL reporta
**UTC** — `NOW()` y las filas van corridos 5 horas. Convertir con
`CONVERT_TZ(created_at,'+00:00','-05:00')` «para pasarlo a Bogotá» da **0 afectados** y una curva de
03:00 a 16:00. El cero es falso y la curva es el delator: implicaría **33 compras entre las 3 y las 5 de
la mañana en una caja de Alkosto**. La curva cruda va de **08:00 a 21:00 con pico a las 19:00** — una
jornada de tienda exacta. **Antes de convertir zonas en esta base, mirá si la curva cruda ya tiene forma
de negocio**: `config/app.php` toma la zona de `env('TZ', 'UTC')`, así que el valor efectivo lo pone el
contenedor y no se puede deducir del repositorio.
\n
### F-228 · Cinco `console.log` de depuración llevan dos meses en producción, y uno escribe el código del banco

- **Síntoma:** ninguno visible. No rompe el flujo, no ensucia la pantalla del cliente y nadie lo reporta.
  Se encuentra sólo leyendo el archivo — que es exactamente por qué sobrevivió dos meses.
- **Qué es:** cinco `console.log("[DEBUG-RF] …")` en el flujo de crédito de Consumo de Bancolombia, dos
  archivos: `routes/bancolombia/loan/loan-info-view.tsx` (cuatro) y el caso de uso
  `redirect-validate.uc.ts` (uno).
- **Dónde corren, que es lo que decide la gravedad:** dentro de `loaderHandler`, o sea el **loader** de
  React Router — **servidor, no navegador**. No van a la consola del cliente: van a los **logs de la
  aplicación**.
- **Qué escriben:** `authCode` —el `code` que el banco devuelve en el redirect, la credencial que el
  backend canjea con Bancolombia— y las respuestas COMPLETAS con `JSON.stringify` (`redirect-validate res`
  y `uc raw`), más el `body` y los `error_details` del error. En cada carga de `loan-info` de Consumo.
- **Causa raíz:** son depuración temporal que nunca se retiró. Y no pasó desapercibida por accidente: el
  linter **la habría frenado** —hay una regla `lint/suspicious/noConsole`— y se la silenció a mano con un
  `// biome-ignore lint/suspicious/noConsole: DEBUG-RF temporary` **encima de cada uno de los cinco**. La
  palabra «temporary» está escrita cinco veces en código que lleva dos meses en `main`.
- **Evidencia (2026-09-17):** `git log -S "DEBUG-RF"` contra `origin/main` da un solo commit,
  `a37aee25a` del **2026-07-15**, PR #702. O sea que no es depuración en curso de nadie: está olvidada.
- **Arreglo:** se quitan los cinco, y con ellos el `try/catch` que existía sólo para loguear y relanzar
  (su propio comentario decía «comportamiento idéntico»). El camino de error ya llamaba a
  `captureServerException` en la línea siguiente, así que no se pierde observabilidad — se pierde el
  volcado en claro.

⚠ **La lección que generaliza, y es la que importa:** un `biome-ignore` con la palabra «temporary» es una
**fecha de vencimiento que nadie va a mirar**. El linter era la única guarda que podía atrapar esto y se
apagó explícitamente; a partir de ahí sólo quedaba que alguien leyera el archivo. Antes de silenciar una
regla «por un rato», vale más dejar el ruido.

### F-229 · El caminador dejaba el mock sin cupo, y la corrida SIGUIENTE parecía un fallo del producto

- **Síntoma:** una corrida de BNPL que venía cerrando en 9 pantallas de golpe muere en **3**, en
  `no-preapproved`. Se lee como «la entidad se quedó sin cupo» o «se rompió la compuerta», y manda a
  depurar el producto.
- **Causa raíz:** `dev/walk-qr.ts` restauraba el escenario del mock con una lista **a mano**
  —`producto`, `errorCode`, `errorEn`— y esa lista se quedó vieja: **no incluía `hasQuota`**. Así que
  correr con `--escenario '{"hasQuota":false}'` dejaba la perilla puesta en el mock **después** de
  terminar, y la contaminaba a la siguiente. Nada lo avisa: el mock no distingue una perilla pedida de
  una heredada.
- **Lo irónico, y por eso vale anotarlo:** el comentario que había justo encima explicaba que restaurar
  sólo `producto` había causado este mismo problema con `errorCode`. Se arregló el caso conocido
  agregando dos claves a la lista, y la lista volvió a quedarse corta con la siguiente perilla.
- **Evidencia (2026-09-17):** tras una corrida con `hasQuota:false`, `GET :8104/` seguía devolviendo
  `hasQuota: False`; la corrida limpia siguiente cerró en `no-preapproved` a los 3 pasos.
- **Arreglo:** el caminador **fotografía el escenario entero antes de tocarlo** (`GET /` → `escenario`) y
  al terminar lo devuelve tal cual. Una perilla nueva queda cubierta sola. Comprobado corriendo: con la
  foto, `hasQuota` vuelve a `true` y la corrida siguiente cierra en 9.
- **El patrón, que ya nos pasó en otra forma:** estado compartido que sobrevive a la corrida que lo puso
  (ver **F-190**, la cookie de comercio dentro del `storageState`). **Restaurar por lista enumerada
  caduca; restaurar por instantánea, no.**
\n
### F-230 · Un host de proveedor sin configurar no falla: arma una URL relativa que aterriza en el wizard

- **Síntoma:** el caminador del wizard con motor de navegador muere en la validación de identidad con
  **«sin botón habilitado para avanzar · ningún botón de avance en la pantalla»**. Se lee como un
  selector mal escrito o una pantalla trabada, y manda a mirar el harness.
- **Lo que la consola sí decía:** `No routes matched location "/self-service/<hash>/validar-persona?…"`.
  O sea que el cliente está pidiéndole al **wizard** una ruta del **proveedor**.
- **Causa raíz:** `AdoController` arma el destino concatenando —
  `config('services.ado.host') . $mode->webPath() . '?' . http_build_query(...)` en `legacy-backend`, que es el que usa el
  wizard (`/validar-persona` o `/verificar-persona`), y lo mismo con `/validar-persona` fijo en `legacy-application`. Sin `ADO_HOST` en el
  `.env`, esa config es **null**, la concatenación empieza por `/validar-persona`, y eso es una **URL
  relativa perfectamente válida**: el helper de redirección del front la cuelga del prefijo del comercio (F-220) y
  queda dentro del wizard. No hay error en ningún lado — hay un 404 de router.
- **Por qué es la parte que importa:** un host nulo **no revienta**. Si `Http::post(null)` hubiera sido
  el caso, saldría un `TypeError` y se vería (es lo que pasó en **F-223** con `DECEVAL_SOAP_HOST`). Acá
  la concatenación produce algo que *parece* una URL, así que el fallo aparece dos saltos después y
  disfrazado de problema de pantalla. **La misma clase de bug, un grado más silencioso.**
- **Evidencia (2026-09-18, local):** cero variables `ADO_*` en el `.env` de `legacy-backend`; el
  recorrido con `MOTOR=navegador CERRAR=1` se detuvo en
  `/self-service/e9409aff/validar-persona?callback=…` y la consola registró el `No routes matched` ×2.
- **Alcance:** es configuración de **local** — no hay indicio de que falte en los ambientes desplegados,
  y no se comprobó. Lo que sí deja es que **el funnel no se puede cerrar en local por el camino de
  identidad con el motor de navegador**. El motor HTTP no lo ve porque sólo sigue las redirecciones que
  emite la app.
- **Cómo se reconoce en general:** ante un «No routes matched» de una ruta que suena a proveedor externo
  (`validar-persona`, `redirect`, `callback`), sospechá de un `*_HOST` vacío antes que del router. El
  delator es que la ruta viva bajo el origen del wizard en vez de bajo el dominio del proveedor.
\n
### F-231 · El harness generaba teléfonos que el front rechaza, y sólo en algunas corridas

- **Síntoma:** el canal de ASESOR muere en la **primera** pantalla. La pantalla dice «Ingresa un número
  de teléfono colombiano válido» sobre un número que se ve perfectamente colombiano —`3609420000`, diez
  dígitos, empieza en 3—. Y no pasa siempre: unas corridas sí y otras no.
- **Causa raíz:** `FORMA_DEL_CELULAR.COL` (hoy `PHONE_SHAPE.COL`) declaraba `prefijo: '3'`, o sea que fijaba **un solo dígito**.
  El resto lo rellena la base de la corrida, así que el SEGUNDO dígito era efectivamente arbitrario. El
  front valida con `COLOMBIAN_PHONE_REGEX = /^3[0-5][0-9]{8}$/`
  (`packages/shared/utils/src/phone/config.ts:37`): el segundo dígito **tiene que ser 0-5**. Con un 6, 7,
  8 o 9 el número es rechazado.
- **Por qué costó verlo:** el fallo es **intermitente por construcción** — depende de la base, que cambia
  entre corridas—, y el mensaje es del producto, así que se lee como una validación del front portándose
  mal. Es el peor modo: no se reproduce cuando lo vas a mirar.
- **Evidencia (2026-09-18, local):** con `3609420000` el recorrido de asesor murió en `solicitar` sin
  botón habilitado; con el prefijo corregido, el mismo caso llegó al listado en 115 s.
- **Arreglo:** `prefijo: '31'` — dos dígitos, válido por construcción y además un prefijo real (Claro).
- **Y la parte que evita que vuelva:** `phones.spec.ts` genera 100 casos y los valida contra la
  expresión, **y además compara su copia de la regla contra el archivo real del front**, avisando si
  derivan. El harness es otro repo y no puede importar de `@creditop/*`, así que la copia era inevitable;
  lo que no era inevitable es que envejeciera en silencio. ⚠ Si el front se vuelve MÁS estricto y nadie
  lo nota acá, las corridas vuelven a morir en la primera pantalla por una razón que no es del producto.
\n
### F-232 · «El simulador no se puede embeber» dejó de ser cierto, y el código sigue diciendo que sí

- **Síntoma:** el paso `entidad/simulador` del flujo vehicular de BCP se ve como una **caja vacía** con
  su botón debajo. La explicación está escrita en el propio `routes/entidad/simulador.tsx`: *«hoy el host
  responde `X-Frame-Options: SAMEORIGIN` … para que esto funcione BCP tiene que permitir nuestro origen
  (`frame-ancestors` en su CSP, sin XFO); no hay nada que podamos hacer del lado del front»*. Con eso
  escrito ahí, la conclusión natural es que la pantalla está en blanco en todos lados y que hay que
  esperar a BCP.
- **Lo medido (2026-09-18):** ese host **no manda `X-Frame-Options` en absoluto** —cero— y su CSP dice
  exactamente lo que el comentario pedía:

      content-security-policy: frame-ancestors 'self' https://originaciones.creditop.com
        https://originaciones-stg.dev.creditop.com https://originaciones-qa.dev.creditop.com …

  O sea que **BCP ya hizo el cambio**. El paso debería renderizar hoy en qa, staging y producción.
- **Qué queda sin resolver, y es otra cosa:** `localhost:5174` no está en esa lista y no va a estarlo,
  así que en LOCAL el iframe seguirá en blanco. Producción además está detrás del WAF de BCP (sólo IPs
  de Perú), que es un bloqueo distinto y sigue en pie.
- **Por qué importa más que un comentario viejo:** nadie lo comprobó porque el comentario cerraba la
  pregunta — decía «no hay nada que podamos hacer». Un comentario que explica un bloqueo **apaga la
  curiosidad**, y por eso envejece peor que el código: el código falla cuando queda viejo, el comentario
  simplemente sigue convenciendo. Se comprueba en una línea:

      curl -sI https://wapceu2pxtid01.azurewebsites.net/simulador | grep -i frame

- **Lo que se hizo:** `bin/mock-cuotealo` (:8110) sirve el simulador en local, se deja embeber y —lo que
  ningún ambiente da— **muestra los parámetros que recibió**. Cuando se escribió, el front armaba esa URL con marca, modelo,
  versión, seguro, comisión, valor y monto a financiar, y si algo faltaba devolvía la URL **pelada** y la
  pantalla degradaba sin decir nada (su propio código lo llamaba «fallo MUDO»). ⚠ Desde el 2026-11-18 (`1dd0c12f`) la arma
  `legacy-backend` (tabla `lender_simulators` y `CuotealoVehicularSimulatorPrefill`): si falta un dato abre sin precarga, pero
  deja un `warning` en el log. Su host por defecto es `www.cuotealocert.viabcp.com`, no el que se midió acá, así que las
  cabeceras de ese hay que volver a mirarlas; y para usar el mock se cambia la fila de esa tabla, no `VITE_BCP_SIMULATOR_URL`. Con el mock, «el prellenado
  anduvo» y «se cayó a la URL pelada» dejan de verse igual.
- **Lo que NO se tocó:** el comentario del front. Vive en `frontend-monorepo` y corregirlo es un cambio
  aparte — pero mientras siga ahí, va a seguir convenciendo a quien lo lea.
\n
### F-233 · El botón que «no funciona en móvil» era el overlay de una herramienta de dev — y el caminador mentía

- **Síntoma:** el paso `entidad/simulador` del vehicular de BCP no avanza. El caminador imprime
  `↳ click «Completar datos y continuar»` **cuatro veces** y se queda ahí hasta el tope de 480 s. Clickeado
  a mano en un navegador ancho, el mismo botón navega a la primera. La lectura obvia —y equivocada— es
  «el botón está roto en móvil».
- **Dos causas apiladas, y la primera es del harness:**

  **1 · El caminador decía haber clickeado sin clickear.** `clickAdvance` hacía
  `await c.click(...).catch(() => {})` y devolvía `{ ok: true, nombre }` **fijo**, así que un click caído
  por timeout se reportaba como éxito, con el nombre del botón puesto. Es **F-03** otra vez: el `.catch`
  vacío justo en el paso que le da sentido a la corrida. Mientras eso estuvo así, el síntoma visible era
  «la pantalla no avanza» — que manda a depurar el producto.

  **2 · Lo que de verdad bloqueaba:** `react-scan`. Con el click ya reportando su motivo, Playwright lo
  dijo entero:

      - element is visible, enabled and stable
      - scrolling into view if needed
      - <div id="react-scan-root"></div> intercepts pointer events

  `entry.client.tsx` inyecta `react-scan` bajo `import.meta.env.DEV`, sin bandera para apagarlo. Su root
  cubre el viewport y se come el click cuando la pantalla es angosta.
- **Evidencia (2026-09-18):** experimento controlado sobre la MISMA solicitud (466831) cambiando sólo el
  ancho — a ancho de escritorio el click navega a `entidad/resultado`; a **420×900** no pasa nada, sin
  ninguna excepción en consola. Reproducido en dos herramientas independientes (el caminador con
  Playwright y el navegador del panel).
- **Arreglo:** `blockDevTools()` aborta las peticiones a `react-scan`/`react-grab` en los dos
  caminadores. **No es hacerle trampa al test: es acercarlo a lo real** — en producción ese script no se
  carga, así que caminar con él era probar una pantalla que ningún cliente ve. Y `clickAdvance` pasa a
  devolver `ok: false` con el motivo, así que un click que falla ya no se disfraza de pantalla trabada.
- **Comprobado:** con las dos cosas, el recorrido pasa el simulador y llega a `entidad/resultado`.

⚠ **Lo que esto obliga a revisar hacia atrás:** cualquier «pantalla trabada» reportada antes del
2026-09-18 por un caminador con navegador es sospechosa. El overlay tapa según dónde caiga el botón, así
que el mismo flujo podía trabarse en una pantalla y no en otra, y el log afirmaba haber clickeado en las
dos. **No se sabe cuántos diagnósticos viejos eran esto.**

### F-234 · «Cero anclas» con los logs ahí mismo: el forense preguntaba en el ambiente equivocado

- **Síntoma:** `make harness-loki UREQ=466837` contesta **«cero anclas para uReq 466837 en la ventana
  pedida · 0 líneas contenían el texto»** y sugiere ampliar la ventana. Se lee como que la solicitud no
  dejó rastro — o sea que el backend no logueó, que es una conclusión cara y falsa.
- **Causa raíz:** ese target del Makefile era `node dev/loki-trace.ts $(UREQ)`, **sin `E2E_TARGET`**. El
  default del harness era **`dev`** (`pkg/db.ts`; desde el 2026-12-12 es `local`), así que el forense preguntaba al Loki **compartido** por
  una solicitud que vivía en **local**. Los otros runners de consola sí lo fijan
  (`harness-bcp-return` usa `E2E_TARGET=$(or $(TARGET),local)`); éste se quedó afuera.
- **Evidencia (2026-09-18):** el mismo uReq, el mismo script, lo único distinto el ambiente —

      make harness-loki UREQ=466837            → «cero anclas»
      E2E_TARGET=local node dev/loki-trace.ts 466837
                                               → 36 líneas en 3 traces · info 23 · debug 8 · warning 4 · error 1

- **⚠ Y el «cero» fue suerte.** Los ids de `user_requests` avanzan en el mismo rango en local y en dev
  —la base local es un dump de dev—, así que ese número **puede existir allá**. El día que exista, el
  forense no dice «cero»: te muestra **la corrida de otra persona**, con la misma cara de respuesta
  correcta. Es la misma trampa que `pkg/loki.ts:porQueNo` ya bloquea para el caso inverso (apuntar
  `local` al Loki de dev), y que el `CLAUDE.md` del harness describe para la BD.
- **Arreglo:** primero fue `E2E_TARGET=$(or $(TARGET),local)`, como el resto. Desde el 2026-10-13 (`2982a8d32`) no hay default:
  sin `TARGET=` el comando sale con error y lo pide. Una herramienta de diagnóstico que contesta sobre otro ambiente sin avisar
  es peor que una que no contesta.
- **La lección, que no es sobre Loki:** un default de entorno que sirve para la mayoría de los comandos
  —`dev`— es una trampa en los que **comparan contra algo que vos acabás de crear**. Ahí el default
  correcto es el ambiente donde lo creaste.

### F-235 · La clave de preaprobación es el SLUG del lender, y en el dump local dos de ellos derivaron

- **Síntoma:** ninguno visible. El marketplace lista normal y la entidad simplemente no queda
  preaprobada. El error vive **sólo** en el stdout del SSR:

      [PostHog log] error POST /v1/preapprovals/check returned 400
        body: {"error":"invalid lending product key","details":"lending product not found: bancolombia"}

  No está en el log de la corrida ni en la consola del navegador —es una llamada del SERVIDOR— así que
  hasta que el harness no mostró esa consola, no había forma de verlo.
- **Causa raíz:** el front arma `lending_product_key` con **el slug del lender**
  (`fetch-lender-preapproval.ts:217`, `key: … config.lender.slug`; sólo CreditopX y Welli están
  cableados aparte). Y los slugs **difieren entre la base local y producción**:

      lender 68   local `bancolombia-compra-y-paga-despues`   prod `bancolombia_bnpl`
      lender 100  local `bancolombia-credito-de-consumo`      prod `bancolombia_consumer_loan`

  El microservicio resuelve por su registro, no encuentra la clave y devuelve **400**. El adaptador lo
  registra y sigue: **no hay pantalla roja, no hay estado malo, no hay nada**.
- **Alcance, medido (2026-09-18):** en la base local esas dos entidades están habilitadas en **942 y 435
  sucursales**. Comparados los 13 lenders locales con rt∈{1,3,4} cuyo slug no está en el catálogo del
  mock, **sólo esos dos derivaron de verdad** — los otros once tienen el mismo slug en prod, así que la
  lista del mock es la que está corta para ellos, no la base.
- **⚠ Y NO ES LA PRIMERA VEZ: es la misma trampa, otra entidad.** El propio `mock-preapprovals/server.mjs`
  (borrado el 2026-12-17, lo reemplazó Mimic) documentaba el caso de BCP —`bcp-consumo`/`bcp-vehicular` con guion medio en local, guion BAJO en dev y
  prod— con esta frase: «el registro de la decisión no llegaba a ningún lado sin que nada se pusiera
  rojo». **Se arregló la instancia y no se barrió la clase.**
- **Dos derivas más del mismo dump, que aparecieron en el mismo barrido:**
  - **lender 8** (`bancolombia`) está en prod como **«Bancolombia (No activo)»** y en local sigue
    habilitado en **200 sucursales**. Su 400 es CORRECTO: el microservicio no lo conoce porque ya no es
    un producto. Lo que está mal es que local lo siga ofreciendo.
  - **lenders 5 (Banco de Bogotá) y 11 (Su+pay)** son **rt=1 en local y rt=0 en prod**. El
    `response_type` decide si pasan por preaprobación, así que local los enruta por un camino que en
    producción no recorren.
- **Cómo se detecta en general, sin depender del mock:** comparar el slug de local contra el de prod para
  los lenders con `rt≠0` habilitados en alguna sucursal. Es una consulta y no necesita el catálogo del
  microservicio, que también puede estar incompleto.
- **Corregido en el dump local el 2026-09-18, después de comprobar contra prod cuál era el valor bueno**
  —`SELECT id, name, slug FROM lenders WHERE slug LIKE '%bancolombia%'` en producción, sólo lectura—:

      UPDATE lenders SET slug='bancolombia_bnpl'          WHERE id=68  AND slug='bancolombia-compra-y-paga-despues';
      UPDATE lenders SET slug='bancolombia_consumer_loan' WHERE id=100 AND slug='bancolombia-credito-de-consumo';

  Verificado por los tres eslabones: la base, el payload que recibe el front
  (`lenders-v2` devuelve `slug: bancolombia_bnpl`) y el microservicio (`bancolombia_bnpl` → **200
  approved**; el slug viejo → **400**). *(Acá decía «lo que NO se hizo: cambiar los slugs en el dump
  local». Se hicieron, con el valor de prod y acotando el `UPDATE` por `id` **y** por el slug viejo para
  que no toque nada más.)* El canal QR de esas dos entidades nunca estuvo afectado: su preaprobación la
  resuelve el backend contra el banco (`PreApprovedLenderService`), no este microservicio — lo que estaba
  roto era el camino del **marketplace**.
- **Y sobre la entidad 8, medido en prod el 2026-09-18:** está habilitada en **2 sucursales de 1
  comercio** (contra 1.335 de la 68 y 807 de la 100). O sea que el 400 correcto de «Bancolombia (No
  activo)» sí llega a clientes reales, pero de un solo comercio. En local seguía habilitada en 200
  sucursales, que es lo desproporcionado.

### F-236 · Un documento de diez dígitos válido por LARGO y rechazado por RANGO: el arnés no podía pasar `personal-info` en Colombia

- **Síntoma:** el caminador muere en `personal-info` con

      NO cerró: personal-info: 5 intentos sin que la pantalla avance ·
      lo que dice: ¿Confirmas que eres CARLOS RUIZ el titular del documento 9553649100? | No corresponde

  y el screenshot muestra la pantalla **impecable**: fecha de expedición puesta, casilla de identidad
  marcada, «Continuar» habilitado. El texto citado manda derecho al gate de identidad y a los mocks de
  centrales —que es donde NO está el problema—. **No hay ningún mensaje de error a la vista.**
- **Causa raíz:** el número de documento superaba el techo del proveedor de KYC. Un `CC` colombiano
  numérico tiene que caer entre **10.000 y 3.000.000.000**, y lo valida `legacy-backend` en sus dos versiones del paso, con la misma
  regla (`legacy-application` no la tiene) —`Modules/Onboarding/App/Http/Requests/PersonalInfoRequest.php:125` y
  `Modules/OnboardingV2/App/Http/Requests/StorePersonalInfoRequest.php:176`, verificados contra `main`—.
  El arnés generaba `9553649100`: nueve mil quinientos millones.
- **Por qué salía así, que es lo que vale para la próxima:** `syntheticDocument` conocía **media regla**.
  Sabía el LARGO por país (10 en Colombia) y no el RANGO, y para variar el número entre corridas toma la
  **cola** de la base — que es justo lo que tira el prefijo que la hacía válida:

      BASE_DOC = 1_090_000_000 + …   (elegida a propósito dentro del rango)
      cola de 8 de 1095536491        →  95536491
      + índice del caso «00»         →  9553649100   ✗

  No era intermitente como F-231: la cola de ocho dígitos de **cualquier** `109…` empieza en 9, así que
  **ningún recorrido colombiano podía pasar esa pantalla** desde que el generador entró, ese mismo día.
- **Por qué costó verlo, y el dato que lo resuelve en un minuto:** el `action` contesta **HTTP 200**. En
  el protocolo `.data` de React Router una redirección es **202** con el destino en el cuerpo, así que
  **200 significa «me quedé acá y devuelvo errores»** — y el cuerpo los trae:

      [{"_1":2},"data",{…},"errors",{…},"document_number",[7],
       "El número de documento debe estar entre 10000 y 3000000000.","message"]

  Ante una pantalla que no avanza, mirar el código del POST al `.data` distingue en un vistazo «no se
  envió» de «se envió y lo rechazaron».
- **Desde el 2026-09-30 (`cf21cf2e`) el front avisa antes:** `document-number-rule.ts` valida el mismo rango en el primer paso
  («Rango de cédula inválido»), así que un número pasado del techo ya no llega a la fecha. Lo que sigue es cómo era entonces.
- **⚠ Y el front NO tiene la culpa, aunque lo parezca.** `init-loan-request.tsx:424-429` vuelve solo al paso
  de identificación cuando el error es de un campo de ese paso (`document_number` está en
  `identificationServerFields`) y pinta el mensaje bajo el campo. Lo que pasa es que el formulario tiene
  **dos sub-pasos bajo una misma URL**: el caminador volvía a llenar, avanzaba otra vez a la fecha y
  reposteaba —5 clicks, **2 POST**—, y tanto el último screenshot como el lector de mensajes de
  validación agarraban el sub-paso equivocado. Se llegó a redactar el hallazgo «el error no se muestra
  nunca» antes de leer ese archivo; era falso.
- **Arreglo:** `DOCUMENT_CEILING` (antes `TECHO_DEL_DOCUMENTO`) en `harness/pkg/documents.ts` —tabla aparte del largo, con una sola
  entrada, porque el backend condiciona la regla a `$type === 'CC'`— y el primer dígito forzado a `1`
  cuando el armado se pasa. `pkg/documents.spec.ts` fija el rango barriendo bases e índices.
  ⚠ **El spec que ya existía no lo habría atrapado:** medía sólo el largo, y su propio `BASE`
  (`1_095_449_405`) producía `9544940503` —tres veces por encima del techo— pasando en verde. Un test que
  cubre una de las dos reglas hace parecer cubierta la otra.
- **Evidencia (2026-09-18, local, Motai PRINCIPAL `#f0548728`):** con el arreglo, el recorrido de asesor
  con navegador pasa `personal-info` y llega al listado en **149,7 s**.

### F-237 · El filtro de ambiente apuntaba a un valor que no existe: contra `staging` y `qa` el forense leía CERO y le echaba la culpa a la otra rama

- **Síntoma:** contra `staging` (o `qa`), el forense de logs contesta que la solicitud existe pero no es
  de este ambiente, y manda a probar con otro target:

      ▸ el uReq 502463 SÍ tiene logs, pero no en el ambiente de este target.
      ▸ target 'staging' filtra E2E_LOKI_ENV=qa · encontrado: development (256 líneas)
      ▸ dev y staging comparten la BD, así que la solicitud existe en los dos pero la
      ▸ atendió otra rama de código.

  Se lee como un hecho sobre esa solicitud —«la atendió `legacy-backend-stg`»— y no lo es: **le pasa a
  todas**. Con la ventana por defecto (12 h) ni siquiera llega a decir eso: contesta «cero anclas», que
  es la forma en que este defecto se disfraza de solicitud vieja.
- **Causa raíz:** `environment` **no tiene el valor `qa`** en el stack de logs de desarrollo. Los que hay
  son `development`, `local` y `testing` — verificado en ventanas de 1 h, 24 h, 7 d y 30 d, siempre los
  mismos tres. Y los dos lados configuran justamente ése: `harness/.env.staging` y `harness/.env.qa`
  traen `E2E_LOKI_ENV=qa`, y `trazador/.env.staging` trae `LOKI_ENV=qa`. Un selector
  `{environment=~"qa"}` no falla: devuelve vacío. Y el vacío se lee como «el backend no logueó».
- **Evidencia (2026-09-18), con su control al lado — que es lo que vuelve creíble a un cero:**

      {environment="qa"}          sobre 720 h  →  nada
      {environment="development"} sobre  24 h  →  33.599 líneas
      service_name="legacy-backend-stg" sobre 168 h  →  no existe

  Y el desempate definitivo: pidiéndole a Loki los valores de la etiqueta, `qa` no aparece en ninguna
  ventana. El servicio de staging, o no empuja a Loki, o lo hace bajo `legacy-backend` con
  `environment=development` como el resto.
- **Por qué sobrevivió tanto, y es lo que generaliza:** las dos herramientas se creyeron su propia
  configuración. Nadie compara el filtro contra los valores REALES de la etiqueta, así que un filtro
  muerto se ve exactamente igual que una solicitud sin logs — y como el mensaje de fallback sugería otro
  target (`E2E_TARGET=dev`), que sí funciona, el atajo tapaba la causa cada vez. **Un filtro que no
  matchea nada es peor que ninguno: no falla, y su vacío miente.**
- **Arreglo:** las dos herramientas comprueban ahora el filtro contra los valores reales antes de
  concluir de una ausencia, caen a **no filtrar** y **lo dicen**:

      ⚠ E2E_LOKI_ENV=qa NO existe como valor de `environment` en esta ventana
        (los que hay: development · local · testing) — se consultó SIN filtrar.
        ⚠ Y mientras tanto estás viendo dev y qa MEZCLADOS: comparten stack y no hay etiqueta que los separe.

  El trazador ya lo tenía (`fetchLines` en `trazador/server/stages.go`, con `labelValues`); lo que
  faltaba era el harness, que ahora hace lo mismo en `harness/pkg/loki.ts`. ⚠ La consulta extra se paga
  **sólo cuando cambiaría la respuesta** —si el filtro dejó algo, no hay nada que desmentir—, así que no
  encarece las corridas sanas. Medido: la misma consulta que devolvía «cero anclas» ahora devuelve **256
  líneas** y el aviso.
- **La decisión que quedaba ya se tomó** (comprobado leyendo el código el 2026-12-21): `connectors/.env.qa` y
  `connectors/.env.staging` traen `LOKI_ENV=development|develop`, y lo que distingue a dev de qa es `service_name`
  (`legacy-backend` y `CreditopDev`, `connectors/logs/logs.go`). Lo que se discutía entonces: qué filtro corresponde a `staging`/`qa`.
  `development|develop` devuelve las líneas pero **mezcla dev y qa**, y no había ninguna etiqueta que
  las separe por ambiente (`deployment_environment` tiene `develop` y `development`, tampoco `qa`). Es elegir entre un
  cero mudo y un resultado ambiguo — y lo segundo, **dicho**, es mejor que lo primero en silencio. Por eso
  el aviso entra ya y el `.env` no se tocó.
- **Cómo se vuelve a comprobar:**

      bin/pg logs --target dev --query 'sum(count_over_time({environment="qa"} [720h]))'
      bin/pg logs --target dev --query 'sum(count_over_time({environment="development"} [24h]))'

### F-238 · Volver a una sucursal ya visitada NO reasigna al asesor: el panel muestra una y la corrida usa otra

- **Síntoma:** elegís la sucursal A, después la B, después volvés a A. El panel muestra A, la barra de
  estado dice A, el botón **Lanzar se habilita** con «permiso ya confirmado»… y el asesor sigue en B. La
  corrida entera —pantallas, solicitud, evidencia en `.runs/`— sale con el comercio equivocado, y no hay
  ningún error en ninguna parte.
- **Causa raíz:** `panel/server.ts`, `ensureAssign()`. El primer paso es un cache en memoria

      const key = `${target}|${hash}`;
      if (assignOk.has(key)) return { ok: true, already: true, detail: 'permiso ya confirmado' };

  y ese `Set` **acumula una entrada por cada sucursal visitada**. La suposición que lo hace incorrecto es
  silenciosa: un asesor está en **una sola** sucursal a la vez, así que «ya asigné a A» deja de ser cierto
  en cuanto se asigna a B — pero la entrada de A sigue en el `Set` y corta el chequeo antes del `whois`
  que lo habría descubierto.
- **Por qué costó verlo, y por qué importa más que antes:** el cache existe para no escribir en la base en
  cada click, así que en el camino feliz —elegir una sucursal y correr— es correcto. Sólo falla al
  **volver**, y eso era raro cuando cada sucursal era una tarjeta que había que dar de alta a mano. Con el
  árbol de comercios (comercio › sucursal › entidades) alternar sucursales es un click, así que el camino
  que lo dispara pasó de excepcional a normal. El bug es anterior al árbol; el árbol lo vuelve alcanzable.
- **Evidencia (2026-09-18, local, Motai):** con el panel abierto, PRINCIPAL (`f0548728`) → Boyacá
  (`5cb92b54`) → PRINCIPAL dejó al asesor en **867 / `5cb92b54`**, comprobado con
  `dbops whois`. Es la misma clase de error que la skill del panel ya marcaba para el buscador —«resolver
  una sucursal cualquiera ya causó que la card mostrara una y el flujo corriera contra otra»—, pero por
  otro camino.
- **Arreglo:** el cache guarda **a lo sumo una sucursal por target**. Antes de registrar una asignación se
  borran las otras entradas de ese mismo target, con lo que `assignOk.has(key)` vuelve a ser una respuesta
  confiable en vez de una memoria de todo lo visitado. Verificado alternando cuatro veces: las cuatro
  escribieron.
- **⚠ Pide reiniciar el panel.** `panel/index.html` se lee del disco en cada pedido, pero `server.ts` se
  carga una sola vez: un panel que ya estaba abierto sigue corriendo el código viejo.

### F-240 · Una ruta del recorrido apunta a un método que un refactor borró hace un año, y está ARMADA detrás de cuatro ids quemados

- **Síntoma:** en el código, ninguno. En producción, una sucursal del comercio propio con **2.735
  solicitudes en 90 días y 0 % de avance** — ver el ⚠⚠ de abajo, que es lo que hay que resolver.
  Como trampa de código está **armada y sin disparar**: el día que
  alguien saque uno de los tres ids de la excepción, o habilite las pantallas nuevas en otra sucursal
  del comercio propio, el cliente se lleva un 500 en mitad del recorrido y nada en el código avisa.
- **Causa raíz (verificada contra `main`):** la ruta `customer.lenders.tests.index` despacha a
  `ListLenderController@indexTests`
  (`application/routes/customer.php:176`), y **ese método no existe**: lo borró el refactor
  `6dfba931e` («ListLenderController refactor», 2025-08-05) y la ruta quedó en pie. `git grep
  indexTests origin/main` devuelve **una sola línea, la de la ruta**. El controlador extiende el
  `Controller` de Laravel, cuyo `__call` lanza `BadMethodCallException` → 500.
- **Quién la puede disparar:** cinco redirecciones vivas (recontadas en `main` el 2026-12-21), con **el mismo hardcode de cuatro ids**
  copiado y pegado —`allied 24` (Creditop, el comercio PROPIO de la empresa) y las sucursales
  `17` (Calle 127), `570` (Ecommerce) y `928` (Creditop-Bold):
  `application/app/Http/Controllers/Customer/GenericFormController.php:164` (al terminar el
  formulario de perfil) y `application/app/Http/Controllers/Customer/ListLenderController.php:72`
  (al pedir el listado). Las otras tres están en `PersonalInfoController.php` (`store` y `storeEmploymentInfo`) y en
  `ValidateOtpController.php` (después del OTP), que además exceptúa la sucursal `1440`. La condición es «comercio 24 **y** sucursal distinta de esas tres».
- **Evidencia (prod, 2026-09-21):** el comercio 24 tiene `new_screens = 1` y **17 sucursales, de las
  cuales 14 quedan fuera de la lista de excepción**. O sea que la guarda que evita el 500 no es una
  condición del código: es que esas 14 sucursales no lleguen a esas líneas.

      make trazador-sql TARGET=prod SQL="SELECT a.new_screens, COUNT(b.id) AS sucursales,
        SUM(b.id NOT IN (17,570,928)) AS fuera FROM allieds a LEFT JOIN allied_branches b
        ON b.allied_id=a.id WHERE a.id=24 GROUP BY a.new_screens"
      → new_screens 1 · sucursales 17 · fuera 14

- ⚠ **Y NO se está disparando — comprobado con su control, que es lo que hace que el cero valga.**
  En 24 h de producción, `legacy-application` emitió **6.923** líneas de error y **ninguna** menciona
  `indexTests`. Sin el control, ese cero se leería igual que «el selector está mal»:

      make trazador-acceso TARGET=prod SINCE=24h \
        QUERY='sum(count_over_time({service_name="legacy-application", level="error"} |= "indexTests" [24h]))'   → sin valor
      make trazador-acceso TARGET=prod SINCE=24h \
        QUERY='sum(count_over_time({service_name="legacy-application", level="error"} [24h]))'                   → 6923

- ⚠⚠ **PERO HAY UNA CORRELACIÓN QUE NO CIERRA, Y ES LO MÁS IMPORTANTE DE ESTA ENTRADA.** Las dos
  sucursales del comercio 24 con tráfico en 90 días se comportan **exactamente** como predice el
  defecto, y la diferencia es de las que no se ven dos veces:

      sucursal              ¿en la excepción?          solicitudes 90d   % que avanza del estado 9
      Calle 127 (17)        SÍ  → listado normal                    17          53 %
      Mobile App (1672)     NO  → la ruta rota                   2.735           0 %

  Cero de 2.735, contra 53 % en la que sí está exceptuada. Y el corte tiene fecha: en abril de 2026
  avanzaron **663 de 13.495** en esa misma sucursal; desde mayo, **ninguna**.

  **Y sin embargo los logs dicen que la ruta rota no se toca** (el cero de arriba, con su control de
  6.923 errores). Las dos cosas no pueden ser ciertas a la vez, así que **una de estas tres lo
  explica y NINGUNA está comprobada**: (a) el recorrido de la app móvil no pasa por esos
  controladores y el 0 % tiene otra causa; (b) la excepción se traga antes, en el
  `isset($request->preaproved)` que está una línea arriba del hardcode; o (c) el 500 ocurre y no se
  loguea con ese texto. **No lo cierres adivinando:** se contesta con una corrida real en esa
  sucursal, o con la traza de una de esas solicitudes.

      make trazador-sql TARGET=prod SQL="SELECT b.id, b.name, COUNT(ur.id) total,
        ROUND(100*SUM(ur.user_request_status_id<>9)/COUNT(ur.id)) pct_avanzan
        FROM allied_branches b JOIN user_requests ur ON ur.allied_branch_id=b.id
        AND ur.created_at>=NOW()-INTERVAL 90 DAY WHERE b.allied_id=24 GROUP BY b.id,b.name"

- **Arreglo:** borrar la ruta y las cinco redirecciones. La pantalla que servían («entidades de prueba
  configuradas para el punto de venta») no existe desde hace un año, así que no hay funcionalidad que
  preservar — hay una bifurcación muerta que sólo puede hacer daño. Si la pantalla se quiere de
  vuelta, vuelve con el método y con una **configuración** por sucursal, no con cuatro ids en un `if`.
- **Cómo apareció:** no la reportó nadie. Salió de cruzar los 411 lugares donde el código decide por
  identidad (`workers/cli.py quemado`) contra lo que canon declara (`cobertura`): estos cuatro ids
  estaban entre los **invisibles**, o sea que ningún tema del corpus los menciona y quien lea el
  contexto antes de una tarea no los va a ver.

### F-239 · Cinco peticiones por turno hacen 35.000 consultas repetidas contra `lender_transactions`, y el único síntoma es que tardan tres minutos

- **Síntoma:** ninguno accionable. No hay error, no hay alerta, no hay excepción: la petición
  responde, tarde. Estuvo invisible hasta que alguien instrumentó la base — y después siguió
  invisible una semana más, porque el instrumento estaba puesto y nadie lo había mirado.
- **Causa raíz (`hipótesis, sin confirmar`):** un N+1 clásico — un `LenderTransaction::find($id)`
  dentro de un bucle sobre una colección ya cargada. **Lo verificado es la forma de la consulta y su
  repetición, no el sitio del bucle:** el único `find` por id del repositorio está en
  `legacy-backend/Modules/Loans/App/Repositories/LenderTransactionRepository.php:13`, y sus dos
  consumidores —`OnboardingPayloadBuilder` y `LoanAuthorizationService`— no explican
  4.241 vueltas: en `main` ninguno de los dos llama a ese `findById` (comprobado el 2026-12-21), así que la consulta sale de otro lado. Falta identificar el endpoint, y **el resumen no lo dice** (ver abajo).
- **Por qué no se puede saber de qué endpoint salió:** el resumen se emite desde
  `app->terminating()`, o sea después de que el span cerró, así que sale **sin `trace_id`** — medido:
  ninguno de los 24.272 resúmenes de 6 h lo trae. Y el `trace_id` tampoco ayudaría por otro lado:
  hoy sólo el **0,13 %** de las líneas del monolito lo lleva, porque `otel` es un alias de middleware
  aplicado por diez grupos de rutas y no por el stack global (detalle en el nodo `architecture`).
- **Evidencia (2026-09-18, prod, Loki stack `creditop`, ventana de 6 h):** cinco peticiones con
  **20.507 a 35.455 consultas repetidas** de sólo **15 a 18 distintas**, entre **66 y 187 segundos**
  de tiempo de base, y siempre la misma dominante —`select * from lender_transactions where id = ?
  limit 1`— hasta **4.241 veces en una sola petición**. Se reproduce con:

      make trazador-acceso TARGET=prod SINCE=6h QUERY='{service_name="legacy-backend", environment="production"} |~ `Consultas de la petici` | json | context_consultas_repetidas > 5000 | line_format `{{.context_consultas_repetidas}} de {{.context_consultas_total}} · {{.context_consultas_ms}} ms · x{{.context_consultas_mas_repetida_veces}}: {{.context_consultas_mas_repetida}}`'

- **Arreglo:** sin hacer. El paso que desbloquea es **poder atribuir el resumen a su petición**: darle
  al resumen la ruta y el método (que el listener ya puede leer del `Request`), o emitirlo antes de
  que el span cierre. Con eso, el N+1 se arregla con un `with()` o un `whereIn` y se comprueba con
  la misma consulta de arriba.

### F-241 · Desde el 2026-09-23 la BD compartida de dev/qa guarda la hora en Bogotá, no en UTC, y la traza sale sin logs

- **Síntoma** (visto en el trazador, que se retiró el 2026-10-13)**:** `make trazador-ureq UREQ=<de hoy> TARGET=qa` (o `dev`) decía «ninguna línea nombra esta
  solicitud ni su usuario en la ventana», y Loki tiene cien líneas de esa solicitud. Con una de ayer,
  la misma herramienta trae seiscientas.
- **Causa raíz:** `created_at` y compañía se escriben ahora en hora de **Bogotá** (UTC−5) y el trazador
  los leía como UTC; hoy lo hace el conector: `mysqlSource.Zone()` (`connectors/sql/sources.go`) devuelve `time.UTC` por una medición del 2026-08-05 que en su
  momento era cierta. La ventana de búsqueda queda cinco horas antes que los logs. El cambio no está en
  el repo: `config/app.php` hace `'timezone' => env('TZ', 'UTC')` en `main`, `develop`, `qa` y
  `staging`, así que lo movió el entorno del despliegue (o la sesión de la base), no un commit.
- **Evidencia:** 2026-09-23, 91 solicitudes: `created_at` contra la primera línea de Loki que las nombra.
  Hasta la **502660** (22/9, 22:36 UTC) la diferencia es **0 h**; desde la **502661** (23/9, 13:48 UTC)
  es **5,0 h** en todas, las que abrió `CreditopDev` (qa) y las de `legacy-backend` (dev). La 502690:
  `created_at` 15:40:23, primera línea 20:40:23 UTC. Hay excepciones sueltas (502675, de dev, en 0 h a
  las 19:46 del 23/9) que no se explicaron.
- **Arreglo:** sin hacer. ⚠ No alcanza con cambiar la zona fija a Bogotá: las filas de antes del 23/9
  están en UTC y una misma solicitud puede tener transiciones de los dos lados del corte. Lo que sirve
  es que quien cruce la base con Loki **calibre la zona por solicitud** contra sus propias líneas de Loki (el ancla por
  `user_request_id` es exacta) o busque en una ventana que cubra las dos lecturas.
- **Estado:** vivo. Para re-medirlo: la hora de `user_requests.created_at` de una solicitud de hoy
  contra `{service_name=~".+"} | json | context_user_request_id="<id>"` con `direction=forward`.

### F-242 · El comando que siembra las credenciales del SOAP de consumo de Credifamilia escribe claves que ningún código en ejecución lee

- **Síntoma:** se rota o se siembra el certificado del consumo con `credifamilia-consumo:seed-credentials`
  (o siguiendo el README del lender) y la radicación sigue firmando con el certificado anterior.
- **Causa raíz:** el comando escribía `credifamilia_consumo_cert`, `credifamilia_consumo_key` y
  `credifamilia_consumo_cert_password` en `lender_allied_credentials.credential`, y el README las
  documenta. La radicación lee otras: `CredifamiliaConsumo.php:423-424,448` toma `credifamilia_cert`,
  `credifamilia_key` y `credifamilia_password`, las mismas del REST. Con `--copy-from-rest` el comando dejaba
  esas claves como estaban, así que la fila funcionaba mientras el REST tenga certificado, pero cambiar el
  del consumo no llega a ningún lado.
- **Evidencia:** `git grep` de `credifamilia_consumo_cert` en `origin/main` de `legacy-backend`: sólo el
  comando `SeedCredifamiliaConsumoCredentialCommand.php` y el README; ninguna lectura en `app/` ni `Modules/`.
  Las claves que sí se leen, verificadas por `main-verifier` contra `b801c145`.
- **Arreglo:** a medias. El comando se borró en `c6df269c` (2026-12-16). Falta que los README dejen de mandar a él y a
  las claves `_consumo_*`, o que la radicación las lea con caída a las del REST. Mientras tanto, para cambiar el certificado del consumo se cambian las
  `credifamilia_cert/key/password`, que también mueven el REST.
- **Estado:** a medias en `main`, comprobado leyendo el código el 2026-12-21: ya no hay comando que escriba esas claves,
  pero `docs/lenders/credifamilia/` las sigue documentando y nadie las lee. No se comprobó qué claves tiene cada fila en la BD de los ambientes.

### F-243 · El OTP de un comercio del pipeline de KYC no pasa con un teléfono del bypass de QA

- **Síntoma:** en qa, Mediarte (comercio 91) por el asesor: con un teléfono de `qa_otp_bypass_phones` y su código de
  bypass (los últimos 4), la pantalla del OTP dice «La validación del código falló. Por favor, verifica el código e
  inténtalo de nuevo.», una y otra vez. El mismo bypass, en Pullman, pasa.
- **Contexto, que es lo que hay que saber primero:** en la base compartida el OTP **no se bypassea: se publica en
  Slack**. El servicio de OTP genera el código, `messaging-service` lo recibe y, en modo QA, en vez de entregarlo al
  operador lo manda con las credenciales de prueba de Twilio y lo publica en **#qa-messages** (`C0BT3HERYGN`, bot
  `mensajeria-qa`), en un hilo por teléfono («Tu código de verificación es: NNNN»). El código queda en el servicio de OTP
  y se valida normal (`messaging-service`, `internal/core/usecases/messaging/qa_flow.go`, `deliverForQA`, en
  `c46bb12`; el canal es configuración: `qa.slack_channel_id`). El bypass por teléfono es el mecanismo VIEJO.
- **Causa raíz:** los dos lados del OTP no hacen lo mismo con el bypass.
  - **El envío** es el de siempre para los dos flujos (`POST /api/onboarding/phone/register` → `OtpController::sendOtpCode`
    → `Onboarding\OtpService::sendOtpCode`, `Modules/Onboarding/App/Services/OtpService.php:346`). Con el teléfono en la
    lista y el modo QA prendido, delega en `sendOtpCodeBypassed` (`:410-416`, `:1233`), que **no llama al proveedor**:
    sólo guarda la fila `Otp`.
  - **La validación** depende del comercio. Si está en `kyc_pipeline_allieds` (`ResolveKycFlowService.php:162`), el
    wizard valida por `POST /api/v2/onboarding/otp-auth/validate/{hash}` (`otp-verification.tsx:178-179` →
    `phone-otp.repository.ts:37`), que termina en `Modules/AuthV1/App/Services/ValidateOtpService.php`: carga la fila y le
    pregunta **siempre** al proveedor (`OtpClient::validateOtp`, `POST /api/otp/validate`), aceptando sólo un HTTP 200
    (`:202-223`). El bypass se sacó de ahí en `bda0c209` (2026-08-25) con el argumento de que en los ambientes de prueba
    el proveedor es la lambda de mocks, que acepta cualquier código (`:146-152`). Los demás comercios validan por el flujo
    viejo (`OtpService::validateOtpCode`, `:173-179`), que sí respeta el bypass.
  - En qa **el proveedor es el servicio de OTP real**, no la lambda: sin un `generate` previo contesta 401
    (`otp-service`, `validate_otp.go:46-57`, `http_handler.go:140-147`) y el backend lo lee como `CODE_INVALID`.
    La lambda contestaría 200 a todo (`risk-services-mockery-lambda`, `riskservices.json:817-823`).
- **Evidencia:** corrida del panel en qa el 2026-10-21, teléfono `3131010102` (en la lista) en Mediarte: el envío logueó
  «QA bypass active, delegating to sendOtpCodeBypassed» y la validación v2 «OTP invalid … CODE_INVALID» tres veces
  (otp 300467). En la misma ventana de dos horas, cuatro teléfonos que **no** están en la lista (`3109000001`,
  `3108000012`, `3108000013`, `3512220000`) validaron por la v2 sin problema: su envío sí pasó por el proveedor. Código
  verificado por `main-verifier` contra `legacy-backend@78b7a5cf`, `frontend-monorepo@3ef95498`, `otp-service@9f343a2`
  y `risk-services-mockery-lambda@5b0e706`; igual en las ramas `qa` y `develop`. `legacy-application` no participa.
- **Evidencia de #qa-messages:** los códigos que el bot publicó el 2026-10-21 entre las 8:30 y las 8:38 (`4031`,
  `9447`, `8632`, `8855`) son exactamente los que esos cuatro teléfonos validaron por la v2 en los logs de qa. Del
  `3131010102` no hay mensaje: su envío no llegó al servicio.
- **Arreglo:** en `main` desde `dbcf666b2` (2026-10-26, «validate QA-bypass OTPs against the stored code»). El envío
  marca la fila con `qa_bypass` (`Modules/Onboarding/App/Services/OtpService.php:805`) y la validación v2 compara
  contra el código guardado cuando la fila lo trae y el ambiente no es producción
  (`Modules/AuthV1/App/Services/ValidateOtpService.php:156-158`, `verifyBypassedOtpCode`), en vez de preguntarle al servicio. El docblock de
  `ValidateOtpService` ya describe ese camino. No se midió en qa si la rama desplegada lo tiene.
- **Para el harness:** en la compartida, con un teléfono FUERA de la lista, el código se lee del hilo de ese teléfono
  en #qa-messages; los dos del arnés están en la lista, así que con un comercio del pipeline no pasan. No se comprobaron
  los valores de `OTP_SERVICE_HOST` ni `QA_MODE_ENABLED` del backend de qa (son secretos): la conclusión sale de la
  corrida y de los mensajes de Slack.
- **Estado:** arreglado en `main` (`dbcf666b2`); falta comprobar en qa con un teléfono de la lista y Mediarte.

### F-244 · El pipeline de KYC termina en «No pudimos verificar tu información» si los datos personales se guardan antes de 30 s

- **Síntoma:** en qa, Mediarte (pipeline de KYC) por el asesor: después del OTP v2 y de los datos personales, la
  pantalla «Estamos verificando tu información…» gira dos minutos y termina en «No pudimos verificar tu información».
  La solicitud queda en estado 9 y el perfilamiento contesta `PENDING_USER_DATA`, `pending_form: personal`,
  `missing_fields: [expedition_date]`, `run_open: false`, aunque el backend YA guardó la fecha de expedición.
- **Causa raíz:** tres piezas que por separado tienen sentido.
  - La primera corrida arranca al salir del OTP, encuentra que falta un dato personal y **termina** (`return nil`) en
    vez de esperar el formulario (`customer-profiling-service`, `workflow.go:108`, en `develop@9a7949f` y
    `main@09c0703`).
  - Guardar los datos personales lleva a `kyc-processing?start=1`, que pide OTRA corrida. El servicio limita los
    arranques por solicitud: el primer tramo, de a uno cada 30 s (`start_pipeline.go:91`, `rate_limiter.go:21`). Si
    el guardado llega antes, contesta 429 («pipeline start rate limited») y no crea nada.
  - Con el 429 el wizard no reintenta: sondea la corrida vieja, que ya atendió, hasta agotar su ventana de 120 s y
    muestra el error (`kyc-processing.tsx:325` y `:453`, en `frontend-monorepo@f00f667b`, rama `qa`). «Intentar
    nuevamente» sí arranca una corrida nueva, porque para entonces ya pasaron los 30 s.
- **Quién lo ve:** cualquiera que llene los datos personales en menos de 30 s desde que salió del OTP. Una persona
  rara vez; un asesor que copia los datos, o el arnés, siempre.
- **Evidencia:** qa, 2026-10-21. Las solicitudes 503873, 503875 y 503878 tienen cada una su «pipeline start rate
  limited» con `retry_after` de 14, 7 y 3 s, entre 23 y 27 s después de «LegacyKycPipelineWorkflow started». En la
  503897, esperando 32 s antes de guardar, la segunda corrida arrancó sin 429.
- **De paso, del backend:** el guardado v2 de datos personales acepta **4 por cédula y por hora**
  (`StorePersonalInfoService.php:109`, `OBV21009`, «Límite de intentos alcanzado», `legacy-backend@b31c5c2a`, rama
  `qa`). Las correcciones de nombre cuentan: tres correcciones y un intento más agotan la cédula por una hora.
- **Arreglo:** sin hacer. O la corrida espera el formulario personal como ya espera el laboral (la misma señal
  `user-data` que usa la corrección de identidad), o el wizard, ante el 429 de un arranque, espera `retry_after` y
  arranca de nuevo.
- **Para el harness:** el panel espera los 30 s antes de guardar y, si igual aparece el error, reintenta una vez
  (`advanceAll`, `panel/server.ts`).
- **Estado:** vivo en `develop`, `main` y la rama `qa` del wizard.

### F-245 · Lo dictado a la lambda de centrales de qa lo ve UN contenedor, y la confirmación sale verde igual

- **Síntoma:** en qa, el panel dicta el caso a la lambda de mocks (`9b6r8ticg0…/development`) y lo confirma leyendo
  («Ágil Data ✓ CARLOS RAMIREZ»), pero la central que consulta el pipeline de KYC contesta la persona por defecto
  (`JUAN CARLOS PEREZ GOMEZ`, con un `numeroId` al azar) y la identidad no coincide («No pudimos confirmar tu
  identidad»).
- **Causa raíz:** el dictado es una variable global de Mockoon y vive en la memoria del contenedor que recibió el `POST`
  (`risk-services-mockery-lambda`, README, «Las variables viven en la memoria del contenedor del Lambda»). La
  confirmación lee en serie y cae siempre en ese mismo contenedor caliente; con más de un contenedor vivo, la consulta
  de `kyc-gateway` puede caer en otro.
- **Evidencia:** qa, 2026-10-21, cédula `1026013773`: diez lecturas seguidas devolvieron lo dictado (2261 bytes) y doce
  lecturas a la vez devolvieron lo dictado en 2, la respuesta por defecto en 9 (~4920 bytes) y un error en 1. En la
  solicitud 503897 el dictado se confirmó a las 16:50:58 UTC y `kyc-gateway` registró «AgilData request completed»
  con 4930 bytes a las 16:51:19: la respuesta por defecto, guardada en `risk_central_user_data` 844237.
- **Arreglo:** del lado de la lambda, que lo dictado no viva en un contenedor (un almacén compartido, o reglas por
  cédula en `riskservices.json`). Del lado del arnés no hay arreglo de raíz, pero sí una mitigación medida:
  `spreadDictation` (`harness/pkg/risk-lambda.ts`, la usa `dictateCompanyLambda`) dicta 12 veces a la vez y confirma
  con 12 lecturas a la vez, ignorando las que no contestan (con esa concurrencia el lambda devuelve algunos 500 de 36
  bytes) y repitiendo hasta que ninguna conteste otra cosa. Medido en qa el 2026-10-26, cédula `1031138508`: antes, 6
  lecturas a la vez daban 5 con lo dictado y 1 con la default (y la solicitud 504067 tomó la default); después, 30
  lecturas a la vez en tres tandas, las 30 con lo dictado. Un contenedor que el lambda levante después nace vacío.
- **Para el harness:** un «✓» confirmado de a una lectura dice que UN contenedor lo tiene; el de `spreadDictation`
  dice cuántas lecturas a la vez lo devolvieron (`11/11 lecturas`).
- **Estado:** en qa ya no pasa: desde el 2026-12-15 las centrales de qa y local las contesta Mimic, un solo proceso, y
  `dictateCompanyLambda` le dicta de a una escritura y una lectura (`MIMIC_SPREAD`, comprobado en `harness/pkg/risk-lambda.ts` el
  2026-12-21). dev y staging siguen en la lambda vieja, a la que no se le dicta. Vuelve a valer si se apunta
  `RISK_LAMBDA_URL` a una lambda de Mockoon.

### F-246 · En local y development, consultar o no Experian al guardar los datos laborales es una moneda al aire

- **Síntoma:** en un comercio sin CreditopX y sin disparador de Experian, dos corridas idénticas del mismo cliente
  dejan buró distinto: en una hay consulta de viabilidad a Experian y en la otra no, y la categoría o la oferta
  cambian sin que haya cambiado el caso.
- **Causa raíz (verificada en `main` 69920f58):** `OnboardingController::storeLaboralInfoOrchestrator`
  (legacy-backend `Modules/Onboarding/App/Http/Controllers/OnboardingController.php:411-414`) reemplaza
  `validatePreApproveLender` por `(bool) random_int(0, 1)` cuando `app()->environment('local', 'development')`, para no
  repetir en el monolito las consultas a las entidades que ya hace pre-approvals-service. Ese booleano decide más
  abajo, junto con `resolveForcedExperianProduct` (antes `alliedsLendersValidator`), si se llama a la viabilidad de Experian
  (`!hadPreApproveLender && !experianTriggered`). El mismo reemplazo está en el orquestador del OTP (`:1413-1415`)
  y en `CreditStudyService`, el estudio de crédito.
- **Evidencia:** sólo de código; no reproducido corriendo. Las suites del 2026-11-02 (Pullman, Motai, Corona, TRACK)
  no lo sufren porque esos comercios disparan Experian por su cuenta (`experian_triggered = true`).
- **Para el harness:** antes de concluir sobre buró o categoría en un comercio sin disparador, correr el caso más de
  una vez, o leer en Loki el `source: stub_random` del log `validatePreApproveLender resolved`. Qué ambiente usa
  `development` depende del `APP_ENV` efectivo, en disputa para los remotos (`harness/CLAUDE.md`).
- **Estado:** vivo, por diseño del código.

### F-247 · «Seleccionó entidad» con Nequi aunque el cliente pagó: nadie le pregunta a Nequi cuando se cierra la pantalla

- **Síntoma:** una solicitud de Nequi queda en «Seleccionó entidad», al asesor le sigue saliendo el botón Gestionar y
  no hay comprobante, pero el cliente dice que aprobó el cobro en su app. Visto en #tech-ops el 2026-11-24 (caso 248,
  DENTIX por e-commerce): Nequi había contestado SUCCESS al crear el cobro y lo dejó pendiente de que el cliente lo
  aprobara; la última consulta fue 5 minutos después y el plazo venció 40 minutos más tarde.
- **Causa raíz (verificada en `main` f197ad35 de legacy-backend y d6b4afe9 de frontend-monorepo):** Nequi no avisa;
  el estado sólo se pregunta desde la pantalla de cobro del asistente, cada 4 s mientras está abierta
  (`payment-status.tsx`, `NEQUI_POLL_INTERVAL_MS`). El barrido que lo haría después existe pero no está agendado
  (`app/Console/Commands/ReverseExpiredNequiIntentsCommand.php:45`). El mecanismo:
  [user-request-lifecycle](../user-request-lifecycle/rules.md#nequi-nadie-pregunta-el-estado-cuando-se-cierra-la-pantalla).
- **Cómo se resolvió el caso:** preguntarle a Nequi el estado real del cobro desde el servidor; si se pagó, dejar la
  solicitud al día y generar el comprobante; si no, que la asesora genere el cobro de nuevo. El equipo lo tenía
  identificado y pendiente de resolver de fondo.
- **Para soporte:** antes de pedirle al cliente que pague otra vez, consultar el estado del cobro: un segundo cobro
  sobre uno ya aprobado es plata doble.
- **Estado:** abierto; agendar `nequi:reverse-expired` es decisión de despliegue.

### F-248 · El voucher dice otro monto que el admin: se cambió el monto después de desembolsar

- **Síntoma:** en el admin la solicitud sale desembolsada por un monto y el voucher por otro (#tech-ops, casos 220 y
  257, noviembre de 2026; en el 257, DENTIX CreditopX).
- **Causa (dicha por el equipo en el hilo del caso 257, sin verificar en el código para CreditopX):** alguien cambió a
  mano el monto desembolsado después de que se firmaron los documentos, y el voucher se había generado con el
  anterior. Para las entidades de riel 0 y 1, el voucher del backoffice es un PDF que se genera una vez con
  `final_amount` y, si ya existe, no se vuelve a generar (`Modules/Backoffice/App/Services/ApplicationVoucherService.php:187-190`).
- **La regla de operación:** no se cambian valores después de desembolsar. Como los documentos ya están firmados,
  se cancela la solicitud y se origina otra por el valor nuevo.
- **Estado:** regla de operación; no hay arreglo de código pendiente.

### F-249 · Una migración sobre el historial de CreditopX encola la app: el ALTER espera el bloqueo y todo se pone detrás

- **Síntoma:** al correr una migración que toca `creditop_x_requests_history`, las consultas al historial dejan de
  contestar y se acumulan; nada falla, todo espera. Pasó el 2026-11-04 con la primera versión de
  `add_installment_freeze`, hasta que se canceló a mano.
- **Causa raíz (verificada en `main` cb3e2f54 de legacy-application):** el `ALTER TABLE` de `Schema::table` necesita
  el bloqueo de metadatos de la tabla; si una consulta larga la está leyendo, el ALTER espera, y MySQL pone detrás de él
  todas las consultas nuevas a esa tabla. La tabla pesa ~1,6 GB, así que un ALTER que la reconstruye además tarda.
- **El patrón que quedó** (`database/migrations/2026_11_05_090000_add_installment_freeze.php:68-94`, idéntica en
  legacy-backend): `ALGORITHM=INSTANT` en SQL crudo (sólo cambia la definición; si MySQL no puede, falla en vez de
  reconstruir) y `SET SESSION lock_wait_timeout = 5` (si alguien tiene la tabla, falla a los 5 s en vez de encolar),
  devuelto a su valor en un `finally`. Fuera de MySQL (los tests en sqlite) usa `Schema::table`.
- **Para una migración nueva sobre esa tabla:** copiar ese patrón, y correrla cuando no haya consultas largas y fuera
  de la causación de la noche (00:30 a 04:15). Si falla por el timeout, se vuelve a correr; no hay plan B en el código.
- **Estado:** regla de migraciones.

### F-250 · «Faltan las credenciales» de una entidad que antes funcionaba sin integración

- **Síntoma:** un comercio que usaba una entidad «como perfilador», sin integración, empieza a ver que la entidad no da
  cupo y que «faltan las credenciales, como si ya estuviera funcionando la integración». Caso 254 de #tech-ops
  (2026-11-25): Brilla en Sonría. En los logs, `credentials service returned non-200 status` de preapprovals-service
  (143 el 25/11 y 189 en medio día del 26/11, contra 0 a 22 por día antes).
- **Causa raíz (verificada en `main` b2684a2 de pre-approvals-service y da7f59d0 de legacy-backend):** al consultarse por
  pre-approvals, la entidad pasa primero por la etapa de credenciales, que las pide a legacy-backend. Sin credencial del
  comercio ni de la sucursal, legacy-backend contesta 404 `LCS004` «No existe la credencial configurada»
  (`Modules/Onboarding/App/Services/lenders/LenderCredentialService.php:112`), pre-approvals lo loguea
  (`internal/infra/services/credentials_service.go:265`) y la entidad termina en `missing_credentials` sin llamar a su
  API. Brilla se consulta así desde pre-approvals-service v0.1.23 (tag del 2026-11-23 19:46), y saca de la credencial
  la URL del distribuidor y el token: sin ella no hay cómo consultarla. El mecanismo:
  [pre-approvals-service](../pre-approvals-service/rules.md#sin-credencial-la-entidad-falla-antes-de-llamarla).
- **Cómo se resolvió el caso 254:** desde soporte se habilitó la gestión para Sonría («ya debería permitirles»); el
  hilo no dice si se cargó la credencial o se cambió cómo se ofrece la entidad. No verificado.
- **Para diagnosticar otro:** el `message` del 404 distingue «no hay credencial» de los otros cuatro casos (comercio o
  entidad que no existen, hash de otro comercio, comercio sin sucursales); una credencial apagada (`status = 0`) cuenta
  como que no existe.
- **Estado:** abierto, por comercio: cada comercio que ofrece la entidad necesita su credencial.

### F-251 · Un trigger de la base desaparece y nada falla: prod perdió la entidad que desembolsó el 2026-11-24

- **Síntoma:** desde el 2026-11-24 **todas** las solicitudes desembolsadas de prod tienen `user_requests.disbursed_lender`
  en NULL (1.837 sin las de prueba hasta el 2026-12-02; la última con valor, el 2026-11-23 20:23, hora de la base). El
  backoffice nuevo no las da por congeladas (`disbursementFrozen` pide `disbursed_at` y `disbursed_lender`). Y los
  cambios a `allieds`, `allied_flags`, `lenders`, `lenders_by_allieds` y `credit_line_by_lenders` ya no llegan a
  `comercios_audit` ni a `entidades_audit`: sus últimas filas son del 19 al 24/11 (desde el 2026-12-09 el
  toolkit llama a esas tablas `merchants_audit` y `lenders_audit`).
- **Causa raíz (verificada en la base, 2026-12-02):** en `information_schema.TRIGGERS` de prod faltan
  `user_requests_congela_desembolsada`, `allied_branches_congela_hash` y los diez triggers de auditoría de esas cinco
  tablas. Los triggers viven en `creditop-db-toolkit`, no en las migraciones: una migración los puede borrar y nadie los
  repone si no se corre el toolkit (el mecanismo: [database-triggers](../database-triggers/rules.md#por-que-viven-fuera-de-las-migraciones)).
  Los de `lenders_by_allieds` los explica la migración `2026_11_16_120000_the_guarantee_insurance_per_million_nobody_charges_is_dropped`
  (borra los que nombran la columna). **Quién quitó los demás:** en `main`, las propias
  migraciones (leído el 2026-12-21). `2026_09_28_100000_add_disbursed_lender_to_user_requests` borra
  `user_requests_congela_desembolsada`; `2026_09_29_100000` y `2026_09_29_110000` borran `allied_branches_congela_hash`;
  `2026_10_30_190000` y `2026_11_01_120000` borran todos los de `credit_line_by_lenders` y `lenders`. Desde `482c6ef5`
  (2026-11-17) las migraciones sólo borran y reponer es del toolkit. Falta comprobar que corrieron en prod el 24/11, y no se
  encontró qué borra los de `allieds` y `allied_flags`. El workflow DB Toolkit no tuvo ninguna
  corrida que escriba en prod (sólo `ping` el 25/11). En dev también faltan los dos triggers que congelan.
- **Qué queda roto mientras falte:** un cambio posterior de `lender_id` reescribe qué entidad desembolsó; el `hash` de
  una sucursal se puede cambiar aunque esté impreso en un QR; y esas cinco tablas cambian sin dejar rastro.
- **Para diagnosticar otro:** comparar `information_schema.TRIGGERS` de cada ambiente contra `reglas.json` y
  `modulos.json` del toolkit (`21_verificar_reglas.py` y `14_verificar_modulo.py` lo hacen), y mirar `CREATED` de los
  que quedan. Medir la columna que el trigger llena, por día, ubica el corte.
- **Estado:** abierto en prod. Reponerlos es el paso `reglas` / `instalar` del toolkit con aprobación; las
  `disbursed_lender` vacías desde el 24/11 necesitan un relleno aparte (la migración del 2026-09-28 tiene el criterio).

### F-252 · Un comercio nuevo no pide la información laboral, y la entidad CreditopX sale del listado sin decir por qué

- **Síntoma:** en un comercio recién creado en el backoffice, una entidad CreditopX (rt=2) que tiene la sucursal y las
  reglas bien puestas no aparece: el listado sale vacío y la solicitud queda en «Formulario de perfil» (9). En Loki se ve
  «Iniciando validación de reglas por entidad» con `lenders_count: 1` y nada más a nivel info. El formulario no le
  pidió al cliente ocupación, ingresos ni fecha de expedición. Medido en qa el 2026-12-09 con CeluTest (comercio 372,
  CREDIMOVIL): la solicitud 505611 quedó en 9, y la 505613, después de prender los dos flags, llegó a 11.
- **Causa raíz (verificada en `main` de legacy-backend):** los flags del comercio viven en `allied_flags` y la columna
  de `allieds` ya no está. `TieneFlagsDeComercio::valorDeFlag` (`app/Models/Concerns/TieneFlagsDeComercio.php:91-104`)
  devuelve `false` cuando no hay fila ni columna, así que el `?? true` de `OnboardingFieldsGate`
  (`app/Services/Onboarding/OnboardingFieldsGate.php:99`) nunca se aplica, y los comentarios que dicen «por defecto se
  pide» describen lo que había antes. El alta del backoffice no escribía esas filas (las escribe desde el 2026-12-17). Sin `collect_employment_info`, los
  campos de ocupación e ingresos quedan vacíos; las reglas duras de la entidad (`field_id` 29, 87, 160) comparan contra
  vacío y fallan; y `LenderValidationService::dropsWhenRulesFail` saca a las 2
  (`Modules/Onboarding/App/Services/lenders/LenderValidationService.php:494`), sin log a nivel info. Sin
  `collect_expedition_date` tampoco se consultan las centrales de identidad, no hay edad y las reglas de edad no aplican.
- **Cuánto pasa (prod, 2026-12-09):** 11 de los 18 comercios creados desde el 2026-11-17 no tienen fila para ninguno de
  los dos flags; los 397 anteriores sí. Ninguno de esos 11 tiene hoy una entidad CreditopX activa.
  ```sql prod
  SELECT COUNT(*) n, SUM(f.allied_id IS NULL) sin_fila FROM allieds a LEFT JOIN allied_flags f ON f.allied_id=a.id AND f.flag_key='collect_employment_info' WHERE a.created_at >= '2026-11-17'
  ```
- **⚠ El flag recién prendido no se ve enseguida (medido en local el 2026-12-09):** `OnboardingFieldsGate` lo guarda
  en caché 300 segundos (`CACHE_TTL_SECONDS`), así que tarda hasta cinco minutos. La solicitud
  468536 corrió en el mismo minuto del cambio y Loki todavía dijo «commerce does not collect employment info»; la
  siguiente ya vio el flag. Después de prenderlo, esperá esos cinco minutos antes de concluir que no alcanzó.
- **Arreglo:** prender «Pedir información laboral» y «Pedir fecha de expedición» en la pestaña Flags del comercio. De
  fondo, a medias en `main`: el alta los siembra desde `bc4c74b` de merchant-api (2026-12-17), comprobado leyendo el código
  el 2026-12-21. Los comercios creados antes sin fila siguen igual, porque la falta de fila todavía vale `false`.
- **Tema:** [backoffice-merchants](../backoffice-merchants/rules.md#el-alta-va-a-merchant-api) ·
  [lender-listing](../lender-listing/rules.md#las-reglas-duras-solo-sacan-del-listado-a-algunas-entidades).

### F-253 · El crédito de Creditop X de un comercio nuevo cae al firmar el pagaré: no hay credencial de Deceval

- **Síntoma:** en un comercio recién armado que ofrece Creditop X (37), la solicitud pasa el listado y el cupo y cae
  al generar el pagaré: «Error al generar pagaré Deceval» con `DecevalSoap::createGirador(): Argument #2 ($credential)
  must be of type App\Models\RiskCentralCredential, null given`. La salud del comercio no marca nada. Medido en local
  el 2026-12-09 con el comercio 550 armado por consola (solicitud 468537).
- **Causa raíz (verificada en `main` fd8fa24ed de legacy-backend):** el pagaré de Creditop X es de Deceval
  (`lenders.promissory_type_id` → `deceval`). `DecevalSoap` pide la credencial con
  `RiskCentralCredential::findForUserRequest` (`Modules/Loans/App/Actions/DecevalSoap.php:55`), que busca primero una
  de la ENTIDAD y después una del comercio o de la sucursal (`app/Models/RiskCentralCredential.php:83-109`); si no hay
  ninguna devuelve `null`, y `createGirador` (`DecevalSoap.php:279`) exige una. legacy-application hace lo mismo
  (`app/Actions/DecevalSoap.php:56`). La 37 no tiene credencial propia: en dev sólo la ofrece el comercio «Creditop»
  (24), que sí la tiene.
  ```sql dev
  SELECT la.allied_id, COUNT(c.id) deceval FROM lenders_by_allieds la LEFT JOIN risk_central_credentials c ON c.risk_central_id = 7 AND c.credentialable_type = 'App\\Models\\Allied' AND c.credentialable_id = la.allied_id WHERE la.lender_id = 37 AND la.status = 1 GROUP BY la.allied_id
  ```
- **Por qué nadie lo ve venir:** ninguna de las reglas de la salud mira el pagaré, y el backoffice nuevo sólo LEE las
  credenciales de las centrales (`GET /integrations/risk-centrals` en `Modules/Backoffice/routes/backoffice.php`); el
  único lugar para cargarlas era el admin viejo de legacy-application (`routes/admin.php:183`, el recurso
  `centrales-de-riesgo/credenciales`).
- **Qué hacer:** un comercio CreditopX va con su PROPIA entidad CreditopX, que firma un pagaré propio
  (`promissory_types.ownership`), como los comercios reales (Cellshopping X, Supermercar X…). Con esa, el mismo comercio
  550 llegó a 11 (solicitud 468542). Si de verdad tiene que ser la 37, hace falta la credencial de Deceval del comercio.
  En local la credencial de Deceval tiene además su propia trampa: **F-163**.
- **Tema:** [backoffice-merchants](../backoffice-merchants/rules.md#el-alta-va-a-merchant-api).

### F-254 · En local la salud del comercio dice «0/0, completa» de cualquier comercio

- **Síntoma:** el backoffice corriendo en local contra la base de Docker no señala nada en ningún comercio, ni en uno
  vacío: «0/0» y la ficha como completa.
- **Causa raíz (verificada en `main` fd8fa24ed de legacy-backend):** la salud evalúa las reglas activas de
  `merchant_health_rules`, en el orden de `sort` (`Modules/Backoffice/App/Services/MerchantHealthService.php:371-378`).
  La migración que crea la tabla no le carga filas, y ninguna otra migración las cargaba; las siembra un comando aparte,
  `merchants:seed-health-rules`, que hay que correr. Desde el 2026-12-17 la migración
  `the_merchant_health_rules_arrive_with_the_deploy` siembra UNA (`datacredito_sin_configurar`): con ella la salud ya no dice
  «0/0», pero sigue sin mirar lo demás. Las reglas viven en cada base (26 en dev y 27 en prod el 2026-12-09). Una base local armada de un dump viejo, o migrada después,
  queda con la tabla vacía, y sin reglas no hay nada que falle.
  ```sql prod
  SELECT COUNT(*) n FROM merchant_health_rules
  ```
- **Arreglo (sólo local):** `artisan merchants:seed-health-rules apply` en legacy-backend, que agrega las que faltan sin pisar
  las que están (leído en el código el 2026-12-21, sin correrlo). O copiar las filas de dev a la base local. Son texto con tildes: al cargarlas, el cliente de
  MySQL va con `--default-character-set=utf8mb4`, o quedan con los acentos rotos.
- **Tema:** [backoffice-merchants](../backoffice-merchants/rules.md).

### F-255 · Bancolombia Consumo se queda «procesando»: el segundo desembolso de la base choca con el primero

- **Síntoma:** en un ambiente que no es producción, un Consumo de Bancolombia vuelve de la firma en el banco y el front
  queda en «Estamos procesando la solicitud» para siempre; la solicitud sigue en 9. La primera vez en esa base cerró
  en 25 sin problema. El POST de la originación (`/api/onboarding/bancolombia-consumer-loan/origination/{id}`) contesta
  `LOAN999`, y la causa está en el log: `Duplicate entry` sobre `lender_transactions_lender_id_order_id_unique`.
- **Causa raíz (verificada en `main` bdc5767b de legacy-backend y 6cc6a932 de legacy-application):** fuera de
  producción, `ApiBancolombiaLoanRequestBuilder::build` toma el `trackingId` del escenario que elige por la cédula
  (`app/Services/ApiBancolombiaLoanRequestBuilder.php:21-23` y `:184-197`; en legacy-application, `:18-20`): `3mlGuokji` en `with_quota`, vacío en
  `default` (`config/api_bancolombia_loan_requests.php:240` y `:270`). Después del desembolso,
  `BancolombiaConsumerLoan` guarda la transacción con ese `trackingId` como `order_id`
  (`app/Actions/Lenders/BancolombiaConsumerLoan.php:625-629`; en legacy-application, `:599`), y
  `lender_transactions` es única por `(lender_id, order_id)`. Todas las originaciones de Consumo de un mismo escenario en esa
  base comparten el `order_id`: la segunda choca. El banco ya contestó, así que no hay error de su lado que buscar.
- **Cómo se llegó:** medido el 2026-12-15 en local contra el banco simulado. Dos recorridos por la pantalla (468759 y
  468760) quedaron en 9; repetir el POST de la originación dio `LOAN999`, y en la tabla había una fila de la entidad 100
  con `order_id` vacío de una corrida anterior. Al borrarla, el tercer recorrido (468761) cerró en 25. dev, qa y staging
  comparten una base: ahí ya hay una fila con `3mlGuokji`, así que el escenario `with_quota` no puede volver a cerrar.
- **Arreglo:** en local, borrar la fila de prueba de la entidad 100 con ese `order_id` antes de repetir. En la base
  compartida es una escritura a pedir. El de fondo es del código: que fuera de producción el `trackingId` lleve algo
  único (como el sufijo al azar de producción).
- **Tema:** [lender-integrations#bancolombia-fuera-de-produccion-cedula-y-seguimiento-fijos](../lender-integrations/rules.md).

### F-256 · Meddipay aprobó y Creditop sigue en «Seleccionó entidad»: el aviso trae una orden que el registro ya pisó

- **Síntoma:** Meddipay confirma que el crédito se aprobó y se desembolsó, pero en Creditop la solicitud sigue en 3
  «Seleccionó entidad» y el comercio no recibió aviso. Visto en #tech-ops el 2026-12-16 (caso 356, Pullman por
  e-commerce, solicitud 662918). Se parece a «el cliente no terminó en Meddipay», y no es eso: Meddipay avisó y
  Creditop no encontró la solicitud.
- **Causa raíz (verificada en `main` 6420f6f8 de legacy-backend y e82925c3 de legacy-application):** cada vez que el
  cliente vuelve al listado, Meddipay entrega una orden nueva. La solicitud guarda una sola fila en
  `lender_transactions` por entidad (`app/Actions/Lenders/Meddipay.php:65`), y el registro la pisa con la orden
  entrante (`app/Actions/Lenders/Meddipay.php:85`, que llama a
  `app/Actions/Lenders/Concerns/SyncsLenderOrderId.php:47`). Si el cliente ya había abierto el proceso de Meddipay con
  la orden anterior y lo termina ahí, el aviso llega con esa orden. El webhook buscaba la fila sólo por `order_id`
  (`app/Http/Controllers/Api/MeddipayController.php:51` en legacy-application), no la encuentra, deja
  `Error Webhook Meddipay` en `logs` (`app/Http/Controllers/Api/MeddipayController.php:179`) y contesta error. Meddipay reintenta seis veces y se rinde. Es el mismo
  vínculo único por `order_id` de F-111 (Prami), que usa el mismo trait (`app/Actions/Lenders/Prami.php:366`).
- **De dónde viene:** antes el registro conservaba la primera orden y descartaba la nueva, y fallaba al revés. CORE-553
  (commit `4dbe098b`) pasó a guardar siempre la última; llegó a producción en v0.6.6, el 2026-10-06. En `logs` no hay
  ningún `Error Webhook Meddipay` entre el 2026-08-22 y el 2026-10-06. Desde el 2026-10-06 hasta el 2026-12-15 hay 17
  órdenes aprobadas perdidas, y las 17 son una orden registrada y después pisada por otra de la misma solicitud.
- **Cómo se llegó:** en el caso 356, el registro de las 8:21 guardó `3D368051…`. A las 11:10 el cliente volvió al
  listado y el registro la cambió por `6652AED7…`. A las 11:15 Meddipay avisó `Aprobado` con `3D368051…`, y se
  repitió a las 11:37, 12:00, 12:25, 12:53 y 13:26, con error en las seis.
- **Cómo se encuentra:** las filas de `logs` con `description='Error Webhook Meddipay'` traen en `request` el
  `order_id`, el estado y la cédula. Esa orden aparece en el registro de alguna solicitud
  (`method='App\Actions\Lenders\Meddipay::register'`) y ya no está en `lender_transactions`.
- **Lo que quedó medido el 2026-12-17 (prod, sólo lectura):** de las 17, 13 ya estaban en 11 «Autorizada» por otro
  camino, todas de punto de venta (no se miró quién las pasó). Tres siguen en 3 con el crédito aprobado en Meddipay:
  662918 (e-commerce Pullman), 631017 (Floridablanca) y 601698 (Almacén Med 5). En una más (662148, e-commerce
  Pullman), el cliente sacó a la hora otro crédito en tienda por el mismo monto (662283): puede tener dos créditos en
  Meddipay por una compra.
- **¿Le pasa a otra entidad? (medido el 2026-12-17, prod, sólo lectura):** el reemplazo de la orden sólo lo hacen
  Meddipay y Prami, que son los dos únicos que usan el trait. Las demás que buscan su aviso por orden (Approbe, Banco de
  Bogotá, Sistecrédito…) crean una fila nueva en cada registro, así que la orden vieja se sigue encontrando. Welli crea
  fila sólo si su id es nuevo: si ya existe una con ese `order_id`, la actualiza sin cambiarle el `user_request_id`
  (`app/Actions/Lenders/Welli.php:195-219` en legacy-application e82925c3, igual en legacy-backend), así que la fila queda
  en la solicitud anterior. Que Welli repita el id para la misma cédula lo dijo Joel el 2026-12-17: no se ve en el código.
  Prami perdió 401 avisos desde el 2026-10-06, pero todos son `Rechazado` o `No_Completado`: ninguna aprobación. Welli
  falla mucho más (unas 360.000 filas desde octubre, de 568 créditos), pero por otra cosa: 183 de esos créditos avisaron
  antes de que el registro los guardara y después se encontraron (181 terminaron en 11). Los otros 385 (323 dicen
  `desembolsado`) no aparecen en ninguna solicitud de Creditop, y desde la base no se puede saber si son de Creditop: el
  aviso de Welli no trae la cédula. No es esta trampa: es F-257.
- **Arreglo (Meddipay):** si el webhook no encuentra la orden en `lender_transactions`, `findTransactionByReplacedOrder`
  la busca en el historial de registros (`user_request_additional_information`, `type_data` `MEDDIPAY_…`), sólo entre
  las solicitudes del cliente cuya cédula trae el aviso, y deja en la fila la orden que de verdad se completó. No lo
  aplica si la solicitud ya tiene un resultado (`REPLACED_ORDER_APPLICABLE_STATUSES`). Sin cédula en el aviso, o con
  una orden de otro cliente, sigue contestando error.
- **Estado:** ARREGLADO en `main` de legacy-application (PR #451, `3dec64ae`, 2026-12-17) y en producción con v1.2.36,
  comprobado leyendo el código el 2026-12-21. No se miró si los casos anteriores se corrigieron: el arreglo aplica a
  los avisos nuevos.

### F-257 · Welli desembolsa un crédito que el cliente nunca eligió en Creditop: la solicitud queda en «Formulario de perfil»

- **Síntoma:** Welli dice que desembolsó, pero en Creditop la solicitud del cliente sigue en 9 «Formulario de perfil»,
  sin entidad y sin fila de Welli en `lender_transactions`. En `logs`, el webhook de Welli deja
  `Error en el webhook de Welli actualizando la transacción` con `No query results for model
  [App\Models\LenderTransaction]` y Welli lo reintenta cientos de veces (unas 360.000 filas entre el 2026-10-06 y el
  2026-12-17).
- **Causa raíz (verificada en `main` 16096d6 de pre-approvals-service y e82925c3 de legacy-application):** al armar
  el listado, pre-approvals-service le pide a Welli `run_risk`, que **crea** la solicitud en Welli
  (`internal/infra/lending_products/welli/client.go:83-86`); guarda su id como `lender_session_id` en la tabla de
  DynamoDB `preapprovals-<ambiente>`, no en la base de Creditop. La fila de `lender_transactions` sólo nace cuando el
  cliente elige Welli y corre el registro. El webhook busca sólo en `lender_transactions` por ese id
  (`app/Http/Controllers/Api/WelliController.php:53` en legacy-application). Si el cliente termina la solicitud en
  Welli sin haberla elegido en Creditop, el aviso no encuentra nada. Cómo llega el cliente a Welli sin pasar por el
  registro no está verificado. Es el mismo vínculo único por orden de F-256 y F-111, con otra entrada.
- **Cómo se llegó (prod, sólo lectura, 2026-12-17):** de 568 créditos de Welli con avisos fallidos desde el
  2026-10-06, 183 terminaron encontrándose (avisaron antes de que el registro guardara la fila; 181 quedaron en 11).
  Los otros 385 nunca aparecen en `lender_transactions`, y 323 de ellos dicen `desembolsado`. La tabla
  `preapprovals-prod` sólo conserva filas desde el 2026-11-24: de los 90 de esos 385 que avisaron desde esa fecha, 63
  los había creado el listado de Creditop. Sumando todo lo que la tabla todavía tenía, son 66 créditos de 66 clientes,
  46 de ellos desembolsados. De esos 46, la solicitud de Creditop quedó en 9 sin entidad en 36. En 5 quedó en 3, con
  Welli TS elegida y sin registro. En 1 quedó en 30 y en 1 en 11, con otra entidad. En 3, otra solicitud de la
  misma sucursal quedó autorizada con Welli por un id distinto: Welli puede tener dos solicitudes de ese cliente.
  Casi todos son de DENTIX (21) y Odontofamily (18).
- **Cómo se encuentra:** el `application_id` de las filas de error del webhook (en `logs.request`) se busca como
  `lender_session_id` en `preapprovals-prod`; esa fila trae `applicant_id` (el `users.id`), `merchant_id` y
  `allied_branch_hash`. La tabla no tiene índice por ese campo: hay que recorrerla (unos 2,7 GB, sólo lectura).
- **Arreglo:** el de fondo es del código: que el webhook de Welli, si no encuentra la fila, busque el id en lo que
  guardó pre-approvals y cree o ate la transacción a la solicitud del cliente. Antes hay que saber por qué camino el
  cliente terminó en Welli sin elegirla.
- **Estado:** abierto. Sin conversar con el equipo todavía.
