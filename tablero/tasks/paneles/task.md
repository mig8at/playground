---
id: 142
title: "Paneles: la pantalla de notificaciones en un televisor"
nivel: playground
stage: work
created: "2026-11-26T16:26:27-05:00"
knowledge: [business-overview, creditopx-portfolio-servicing, vouchers]
jira: []
jira_title: ""
---

## Pendientes

- [ ] Prototipo visual para el televisor, en local; termina cuando la página se vea a pantalla completa en un TV de 55" 4K con sus escenas rotando, con cifras de ejemplo.
- [ ] Decidir si la versión LED va del tamaño del TV: 6×6 paneles P4 (36, 153,6 × 76,8 cm, 384×192 LEDs, ≈ US$1.050–1.100 sin envío ni importación) o 5×5 (25, 128 × 64 cm, pide rediseñar las escenas) contra la opción 3 de la #141 (12 paneles, 384×64); termina cuando la empresa elija uno.
  Depende de: Dani y la empresa — el costo.
- [ ] Elegir el televisor y dónde va; termina cuando haya modelo, tamaño, distancia a los puestos y toma de corriente medidos en sitio.
- [ ] Decidir dónde vive la página: una herramienta del playground compartido (`tools/<nombre>`), con su `/health` y `/api/yo`; termina cuando infra (Dani) responda sobre la VPN (propuesta «Playground sin VPN») y se elija entre abrirlo con Google o dejarlo detrás de la VPN. La pared LED pregunta lo mismo: su servidor iría al playground y la Pi de la oficina, que no tiene VPN, lo leería por HTTPS con un token de servicio (tarea #143).
  Depende de: Dani — https://claude.ai/artifact/XiWppeBt9pKMG37tiyBRyA
- [ ] Cifras reales: cada escena con su consulta agregada de producción (sólo lectura); termina cuando ninguna diga «de ejemplo» o quede marcada así a propósito.
- [ ] Cómo entra el televisor: una cuenta de pantalla de sólo lectura en vez de la de una persona; termina cuando el TV abra la página solo al prender.

## Objetivo

Antes de comprar los paneles LED (#141, «Pantalla de notificaciones»), aterrizar la idea como página web en un
televisor de la oficina, con la estética de LED en pixel art para que el paso a los paneles sea directo. Lo pidió
Dani: primero la página. Muestra cifras de negocio, de cartera y de desarrollo, y cultura; lo de clientes, siempre
agregado (Ley 1581 de 2012).

## Dónde se toca

- Por ahora, el prototipo es el artifact **Notificaciones** (https://claude.ai/artifact/3RNviiHScaT3ez4mSEw8qB):
  las escenas en paneles LED y en TV (Moderno y Demo, el papel en capas). Se trabaja sobre el artifact; para
  cambiarlo desde otra sesión, se lee con la herramienta de artifacts y se republica en esa misma URL.
- Después, una herramienta del playground compartido (`Creditop-SAS/playground`, `tools/<nombre>`), detrás del
  login de Google del playground.
- El tablero LED de referencia y sus escenas: el artifact de la #141
  (https://claude.ai/artifact/17GA5vj5FABNGhmkZN7SSk).
