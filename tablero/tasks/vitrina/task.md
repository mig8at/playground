---
id: 146
title: "Vitrina: el marketplace por cupo, la originación al revés"
clase: proyecto
nivel: miguel
stage: work
created: "2026-12-01T17:30:00-05:00"
knowledge: [origination-paths#quien-decide-en-el-tramo-comun-datos-listado-y-preaprobacion, lender-profile-rules, creditopx-quota#el-cupo-del-log-es-lo-que-le-queda-al-perfil]
jira: []
jira_title: ""
---

## Pendientes

- [x] ~~El prototipo con el estilo de las herramientas, en Cockpit con ícono de tienda~~ — 2026-12-01: `make marketplace`, app «Vitrina».
- [x] ~~La simulación invertida: centrales, perfil y tope por entidad, y cada producto de cada comercio con sus formas de pagar~~ — 2026-12-01.
- [x] ~~Abrir precargado y evaluado en el modo de ejemplo~~ — 2026-12-01: Miguel Ángel Ochoa Torres, cédula ficticia.
- [x] ~~Dejar los datos reales (catálogo de Pullman y cupo de prod) detrás de un switch~~ — 2026-12-01: «Mostrar datos reales».
- [ ] Validar la idea con producto: quién paga por el cliente que llega así y bajo qué sucursal se evalúa. Se sabe que terminó cuando hay una respuesta escrita de producto. Depende de: producto — la decisión de negocio.
- [ ] Preguntarle a legal por la publicidad de crédito: mostrar tasas y cuotas de varias entidades a un consumidor. Depende de: legal — su concepto.
- [ ] Pedirles el catálogo a 3 o 4 comercios aliados (un feed o lectura de su VTEX o Shopify), con una cláusula que autorice usarlo. Depende de: comercial — la conversación con los comercios.
- [ ] Cargar los perfiles reales de las entidades (`lender_users_categories` y sus reglas) en vez de inventarlos, si se quiere que los topes se parezcan a los de prod. Se sabe que terminó cuando el motor simulado lee los perfiles de una base y los topes de un caso coinciden con su `users_category_log`.

## Objetivo

Probar la idea de Miguel antes de pasarla a algo real: la persona escribe sus datos (nombre, apellidos, cédula, fecha de
expedición, correo y celular), se la perfila, cada entidad le pone un tope, y después se recorren todos los comercios:
cada producto muestra con qué entidades de su comercio se puede pagar y la cuota con cada una. Nadie escribe un monto.
Hoy es al revés: se parte del comercio y del monto, y después se ve qué entidades aprueban.

## Dónde se toca

`marketplace/` en my-tools (servidor en Go, interfaz en Vue, el catálogo y el scraper). Cómo funciona y qué es real o
inventado: `marketplace/CLAUDE.md`. El registro en Cockpit: `cockpit/src-tauri/src/main.rs` (id `marketplace`).

## Cómo se ataca

Por ahora todo simulado (decisión de Miguel, 2026-12-01), imitando la lógica real: centrales → ingreso → por entidad,
política dura y el primer perfil que se cumple → tope desde la capacidad de pago → los comercios al final. Los
comercios, qué entidad tiene cada uno y las líneas (tasa, plazos, mínimo y máximo) son de prod; los perfiles y los
productos, inventados.

## Lo que se evaluó y NO se eligió

- **Sacar el cupo corriendo el harness en local**: ejecutar el motor real pide sembrar un cliente y una solicitud
  (escribir) y la base local; demasiado para un prototipo. Se usaron los conectores.
- **El cupo leído de prod como modo principal**: es una aproximación (el último perfilamiento guardado) y una cédula sin
  historia no tiene nada que leer. Quedó detrás del switch; el modo principal es el simulado.
- **Raspar los catálogos de los comercios para el producto real**: tiene riesgos de derecho de autor, bases de datos,
  términos de uso y competencia desleal. Para algo real, el catálogo se le pide al comercio.
- **Un monto que escribe el cliente**: es justo lo que la idea quiere evitar.

## Lo que NO entra

Publicar Vitrina fuera de la Mac de Miguel, conectar el motor real de preaprobación y cualquier escritura en una base.

## Cómo se comprueba

- `make marketplace` y abrir :5268 (o la app Vitrina en Cockpit): abre con la persona de ejemplo evaluada.
- `go test ./marketplace/...`: el perfil que gana, la política dura antes que los perfiles, cada entidad evaluada una vez.
- El catálogo real: `make marketplace-scrape` (unos 5 minutos) y «Mostrar datos reales» en el menú.

## Referencias

- `marketplace/CLAUDE.md` · [el perfilamiento](knowledge:lender-profile-rules) · [quién decide en el tramo común](knowledge:origination-paths#quien-decide-en-el-tramo-comun-datos-listado-y-preaprobacion)
