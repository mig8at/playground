---
id: 141
title: "Pantalla de notificaciones"
stage: evaluation
created: "2026-11-25T19:04:00-05:00"
knowledge: []
jira: []
jira_title: ""
---

## Pendientes

- [ ] Elegir entre la opción 1 (4 paneles, 256×32) la opción 2 (8 paneles, 256×64) y la opción 3 (12 paneles, 384×64); termina cuando la elegida quede en «Cómo se ataca» y las descartadas en «Lo que se evaluó y NO se eligió».
  Depende de: Miguel — si caben imágenes y el presupuesto.
- [ ] Medir la pared y fijar altura y punto de anclaje; termina cuando haya ancho útil, altura y toma de corriente medidos en sitio. La pared mide unos 2,4–2,5 m de alto, lo normal de una casa (Miguel, 2026-11-26; el pedido decía 2 m): el tablero va arriba, con el borde inferior hacia 1,9–2,0 m.
- [x] ~~Cotizar en pesos el hardware de la opción 3 (12 paneles con Raspberry Pi 4)~~. Hecho el 2026-11-30: `artifacts/cotizacion-hardware.html`, ≈ $2,0 M con 2 paneles de repuesto (≈ $2,2 M con 10 % de imprevistos); $1,55 M visto en tiendas, el resto estimado. Publicada para compartir: https://claude.ai/artifact/26dyoSUsdVPruvm48kF695 (privada hasta que se comparta). Fervicom (Bogotá) sólo tiene P4 de 80×40: no sirve.
- [ ] Comprar el hardware de la cotización; termina cuando todo esté en la oficina y un panel prenda con la Pi. Antes de pagar los paneles, confirmar con el vendedor tamaño, escaneo 1/16, HUB75, mismo lote, chip y si el precio es por el par.
  Depende de: Miguel — la aprobación del gasto.
- [ ] Probar los 8 paneles encadenados en un solo ESP32-S3; termina cuando 256×64 se vea sin parpadeo con el color planeado, o se pase a Raspberry Pi. Si se elige la opción 3, se arranca directo con la Raspberry Pi.
- [ ] Probar la voz en el mismo ESP32-S3 que maneja los paneles (amplificador I2S MAX98357A y parlante de 3 W); termina cuando un MP3 bajado por WiFi suene sin que los paneles parpadeen, o se pase el audio a una segunda placa.
- [ ] Definir el contrato JSON de los cinco tipos (texto, imagen, contador, sonido, voz); termina cuando el controlador rechace cualquier otro tipo y un mensaje mal formado no lo cuelgue.
- [ ] Armar el servidor que junta los datos y empuja al tablero; termina cuando las cifras de negocio salgan agregadas de la base de producción (sólo lectura) y se refresquen solas.
- [ ] Prioridad de alertas críticas sobre la rotación; termina cuando una caída simulada interrumpa el ciclo, suene y vuelva a la rotación al resolverse.
- [ ] Evaluar emitir desde legacy-backend un evento por cada solicitud creada y por cada cambio de estado, para las solicitudes en vivo (un sapito por solicitud); termina cuando se elija el canal (SSE, WebSocket o una tabla de eventos que el servidor lee) y haya un prototipo que mueva un sapito con un evento real en local.
  Depende de: Miguel — si se hace en legacy-backend y con qué canal.
- [ ] Revisar que nada de lo que se muestra identifique a un cliente; termina cuando cada fuente esté listada con su agregación y no haya nombres, cédulas ni montos individuales.

## Objetivo

Que en la oficina de desarrollo haya un tablero LED horizontal, en la parte alta de la pared (unos 4 m × 2,5 m)
sobre el área de los 4 desarrolladores, que muestre texto, números e imágenes que le manda una API propia y
haga un «pip» corto ante eventos. Muestra cifras de negocio y de desarrollo, y cultura cuando no hay nada más.
Todo lo de clientes, siempre agregado (Ley 1581 de 2012).

## Dónde se toca

No toca los repos de producto. Es un servicio nuevo más el firmware del controlador:

- **Hardware**: paneles LED RGB HUB75 P4 de 64×32 px (25,6 × 12,8 cm cada uno).
  - Opción 1: una fila de 4 → 1,02 m × 13 cm, 256×32 px. Una línea de texto y contadores.
  - Opción 2 (recomendada si caben imágenes): 2 filas de 4 → 1,02 m × 26 cm, 256×64 px. Texto más grande, íconos y pixel art.
  - Opción 3: 2 filas de 6 → 1,54 m × 26 cm, 384×64 px. Lo mismo que la 2 con más aire a los lados, para una pared de 4 m; doce paneles se manejan con una Raspberry Pi (≈ US$405 en total contra ≈ US$250 de la 2).
  - Controlador: ESP32 con WiFi y adaptador HUB75 (`ESP32-HUB75-MatrixPanel-DMA`); alternativa, Raspberry Pi con `rpi-rgb-led-matrix`.
  - Fuente de 5 V: 20 A para 4 paneles, 40 A para 8. Amplificador I2S MAX98357A y parlante de 3 W 4 Ω para voz y sonidos, cables HUB75, cables de poder, soportes.
  - Altura de 2,2 a 2,5 m, brillo medio.
- **Servidor**: junta los datos y le manda JSON al controlador por WiFi. Ajusta las imágenes al tamaño exacto del panel antes de mandarlas.
- **Fuentes de datos**: la base de producción (sólo lectura, agregados), los despliegues de GitHub, el avance de los proyectos (un porcentaje que carga el equipo), el monitoreo de la API, y un calendario de cumpleaños y aniversarios.

## Cómo se ataca

1. **Banco de prueba**: un panel, el controlador y la fuente; un patrón de prueba y un texto fijo.
2. **Contrato**: el JSON de los cinco tipos (`text`, `image`, `counter`, `sound`, `voice`), con prioridad y duración; el controlador rechaza lo demás.
3. **Servidor mínimo**: rotación en ciclo con hora y clima como relleno, y una alerta crítica que interrumpe.
4. **Voz**: el texto a voz pasa en el servidor: arma la frase con cifras agregadas, la convierte en MP3 y se lo manda al tablero, que sólo lo reproduce por el amplificador I2S y el parlante; sólo en eventos.
5. **Contenido de desarrollo**: caídas o errores de la API, uptime y el avance de los proyectos en curso (integraciones como Finandina, VTEX o Shopify, en porcentaje). Sin PRs: al equipo no le dicen nada en la pared.
6. **Canales**: la primera venta por e-commerce, las descargas de la app y la primera compra desde la app.
7. **Contenido de negocio**: descargas de la app, solicitudes, créditos aprobados y desembolsados, las ventas de hoy contra ayer a la misma hora (cantidad y monto), monto del mes con barra hacia la meta, crecimiento por mes y por año, el top de comercios y el de entidades por ventas del año; un comercio o una entidad en el tiempo (sus ventas mes a mes desde su primer mes, el cambio de cada año contra el mismo tramo del anterior, su mejor mes y, si bajó, cuánto), que va rotando entre los que más venden; la carrera del año, con las ventas acumuladas semana a semana y los rebases entre comercios; qué comercios suben y cuáles bajan en el trimestre (desembolsos del Q en curso contra el mismo tramo del anterior), en un tablero de aeropuerto, y a cuánto cerraría el mes a este ritmo (con las reglas del semáforo de forecast: la meta es de monto, ≥ 95 % en ritmo, ≥ 75 % en riesgo); las solicitudes en vivo, como un estanque con cuatro hojas (entran, perfil, entidad, venta): cada solicitud es un sapito que salta de hoja en hoja con cada evento de estado y, donde se queda, se cae y se estampa; las cifras base, con el historial de estados y no con el estado actual; un récord dispara un sonido especial; los mensajes de celebración cierran con el eslogan «¡Vámola!»; los «primeros»: un comercio que sale a producción (cuando se activa su integración) y la primera venta de un comercio o de una entidad: su primera solicitud que llega al estado 11, con su `disbursed_at` (en 60 días, las 10.619 solicitudes en estado 11 tenían `disbursed_at`); sin comercios ni entidades de prueba. Las primeras solicitudes no se anuncian: lo que importa es la venta.
   **Atención** (lo que no va bien, al lado de lo bueno): comercios activos sin solicitudes en el mes y los que dejaron de usar Creditop (con solicitudes el mes anterior), entidades activas asignadas a comercios con casi nada de uso en 30 días, y entidades con muchas solicitudes que casi no se vuelven venta (contra el promedio), los créditos aprobados por la entidad que no se desembolsaron (estado 20, con su monto: lo que quedó sobre la mesa) y los comercios que vienen frenando (ventas de la última semana contra su promedio de las 4 anteriores, sólo con 8 o más por semana), que avisan antes de llegar a «sin uso». Sin comercios ni entidades de prueba; los comercios, en cifras y no por nombre.
8. **Cultura**: cumpleaños, aniversarios, bienvenidas y la mascota en pixel art.
9. **Montaje** en la pared, con los paneles definitivos.

El prototipo visual de las tres opciones y la arquitectura: `artifacts/notification-display.html`.

**El período de cada mensaje** (se eligió el que hace estable y comparable la cifra). Regla: el tablero se mira de día, en horario de trabajo, así que todo lo que se muestra tiene que valer durante todo el día.

| período | mensajes | por qué |
|---|---|---|
| hoy, contra ayer a la misma hora | resumen del día, ventas de hoy | a las 10 a. m. no se compara con el día entero de ayer, sino con ayer a las 10 a. m. |
| período cerrado (ayer, semana o mes pasado) | récord | un récord del día se completa de noche y nadie lo ve; uno cerrado vale todo el día siguiente |
| en vivo | solicitudes en vivo (sapitos) | cada evento; la conversión de base, con 30 días |
| mes calendario | desembolsos y meta, proyección del cierre, ingresos, meta cumplida, hito del mes | las metas de forecast son mensuales |
| últimos 30 días | comercios sin uso, entidades sin uso, solicitudes sin venta, aprobadas sin desembolsar, uptime | una ventana móvil no engaña al principio del mes; para la conversión, mejor con margen (solicitudes de hace 15 a 45 días) |
| última semana contra las 4 anteriores | comercios que vienen frenando | una semana sola alcanza para ver el frenazo; el promedio de cuatro quita el ruido de un día malo |
| trimestre (Q) | suben y bajan | un mes suelto es muy ruidoso para comparar comercios |
| año en curso | top de comercios, top de entidades, carrera del año | lo acumulado se lee mejor en el año |
| toda la historia | crecimiento por mes, un comercio o una entidad en el tiempo | la forma del negocio desde el primer desembolso |

## Lo que se evaluó y NO se eligió

Un aparato de escritorio sólo para avisos (Ulanzi TC001: 32×8 LED, WiFi y buzzer, US$45,99). Se descartó porque lo que se quiere es el tablero de paneles HUB75 P4 en la pared; la elección entre las opciones 1, 2 y 3 sigue abierta.

## Lo que NO entra

- Datos individuales de clientes: nombres, cédulas, montos de una solicitud. Sólo agregados.
- Interacción desde el tablero (no es táctil ni tiene botones).
- Mostrarlo fuera de la oficina de desarrollo o en otras sedes.
- Escribir en ninguna base: el servidor sólo lee.

## Cómo se comprueba — y el MATERIAL para volver a hacerlo

Todavía no hay receta: se escribe cuando exista el banco de prueba (paso 1).

## Referencias

- Prototipo: `artifacts/notification-display.html`, publicado (privado) en https://claude.ai/artifact/17GA5vj5FABNGhmkZN7SSk.
- `ESP32-HUB75-MatrixPanel-DMA`: https://github.com/mrcodetastic/ESP32-HUB75-MatrixPanel-DMA
- `rpi-rgb-led-matrix`: https://github.com/hzeller/rpi-rgb-led-matrix

<!-- ─────────────────────────────────────────────────────────────────────────────────────────────
     DE ACÁ PARA ABAJO ES LO ÚNICO QUE SALE A JIRA.
     ───────────────────────────────────────────────────────────────────────────────────────────── -->


## Tarea (publicable)

## En una línea
Un tablero LED en la oficina de desarrollo que muestra, en vivo, cómo va Creditop y cómo va el equipo.

## Por qué
Hoy las cifras del negocio y el estado de los despliegues están repartidos en varias herramientas que hay que ir a mirar. Tenerlos a la vista, en la pared, hace que el equipo se entere de un récord o de una caída en el momento en que pasa.

## Qué cambia
- Un tablero LED horizontal de interior, en la parte alta de la pared sobre el área de desarrollo, de 1,02 m o 1,54 m de ancho y 13 o 26 cm de alto, según la opción.
- Muestra texto, números con barra hacia la meta, íconos y pixel art, hace un sonido corto ante eventos y dice en voz los importantes (un récord, una alerta, un cumpleaños).
- **Negocio**: descargas de la app, solicitudes, créditos aprobados y desembolsados, monto del mes contra la meta y récords con sonido especial.
- **Desarrollo**: despliegues exitosos o fallidos, caídas o errores de la API, disponibilidad y el avance de los proyectos en curso.
- **Canales**: la primera venta por e-commerce, las descargas de la app y la primera compra desde la app.
- **Cultura**: cumpleaños, aniversarios, bienvenidas, una mascota en pixel art, y hora o clima cuando no hay nada más.
- Las alertas críticas interrumpen lo que se está mostrando; el resto rota en ciclo.

## Alcance
- Sólo cifras agregadas: nunca nombres, cédulas ni montos individuales de clientes (Ley 1581 de 2012).
- Sólo lectura de los datos; el tablero no cambia nada en la plataforma.
- Sólo la oficina de desarrollo.

## Dónde probar
En la oficina de desarrollo, con el tablero montado y conectado a la red WiFi de la oficina.

## Cómo validar
1. Encender el tablero: muestra la hora y el clima.
2. Mandar un mensaje de texto, uno de contador con meta, una imagen, un sonido y uno de voz: cada uno se ve, suena o se oye como se definió.
3. Mandar un tipo de mensaje que no existe: se rechaza y el tablero sigue funcionando.
4. Simular una caída de la API: la alerta interrumpe la rotación, suena, y la rotación vuelve al resolverse.
5. Revisar cada cifra de negocio contra su reporte: coincide y ninguna identifica a un cliente.

## Criterios de aceptación
- El tablero está montado a 2,2–2,5 m, con brillo medio, y se lee desde los puestos de los 4 desarrolladores.
- Muestra los cinco tipos de mensaje (texto, contador, imagen, sonido y voz) y rechaza cualquier otro.
- La voz sólo dice cifras agregadas y sólo habla en eventos, no en cada vuelta de la rotación.
- Las alertas críticas interrumpen la rotación; el resto rota en ciclo.
- Las cifras de negocio se actualizan solas y coinciden con los reportes.
- Ninguna pantalla muestra datos individuales de clientes.

## Dependencias / contraparte
- Compra del hardware (paneles, controlador, fuente, amplificador, parlante, cables y soportes).
- Un servicio de texto a voz en el servidor, para convertir las frases en MP3.
- Un punto de corriente y WiFi en la pared elegida.
