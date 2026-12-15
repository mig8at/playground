# marketplace — Vitrina, el prototipo del marketplace por cupo

**Para qué existe:** probar una idea de Miguel (2026-12-01) antes de pasarla a algo real: **la originación al revés**.
Hoy una solicitud arranca por el comercio y el monto, y después dice qué entidades lo aprueban. En Vitrina la persona
escribe nombre, apellidos, cédula, fecha de expedición, correo y celular; se la perfila; cada entidad le pone un tope;
y recién después se recorren **todos** los comercios: cada producto muestra con qué entidades de SU comercio se puede
pagar y cuánto quedaría la cuota con cada una. Nadie escribe un monto. **No está validado con producto.**

`make marketplace` (UI :5268 · API :5269) o la app **Vitrina** de Cockpit (ícono de tienda; el id sigue siendo
`marketplace`, como la carpeta).

## El motor simulado: el orden invertido (`server/engine.go`)

Decisión de Miguel (2026-12-01): «por ahora sólo simulado», imitando la lógica de crédito real
(`knowledge/lender-profile-rules`, `knowledge/origination-paths`).

1. **Centrales simuladas**: Experian (puntaje, negativos en 12 meses, consultas en 6, meses en el sector y lo que ya
   paga por mes), Ágil Data (ingreso formal, ocupación, continuidad en escalones de 12/6/3/0 meses y edad, que sale de
   la fecha de expedición) y TusDatos (identidad y listas). Salen de un hash de la cédula —la misma cédula da siempre
   lo mismo— o de un perfil de prueba del menú: Bueno, Medio, Independiente sin aportes, Con negativos.
2. **El ingreso** con que se evalúa es el formal de Ágil Data o, si da 0, el declarado (como `MonthlyIncomeResolver`).
3. **Cada entidad se evalúa UNA vez**, aunque esté en varios comercios: primero su política dura (edad, listas,
   negativos, antigüedad en el sector); después sus perfiles en orden, y **gana el primero que la persona cumple**.
4. **Del perfil al tope**: capacidad = ingreso − el % que el perfil reserva (`lifePct`, como `life_percentage`) − lo
   que ya paga; el tope es N veces la capacidad si el perfil declara multiplicador o, si no, el capital que esa cuota
   paga a la tasa de la línea y el plazo máximo (anualidad). Se topa con el máximo del perfil y el de la línea, se
   redondea a 10.000, y bajo el mínimo de la línea no hay cupo.
5. **Los comercios, al final**: un producto se puede pagar con una entidad de su comercio si el tope de esa entidad
   llega al precio y el precio llega al mínimo de su línea. Las demás quedan en «No le alcanzan», con el porqué.

**Qué es real y qué inventado** (`catalog.json`): los cuatro comercios, **qué entidades tiene cada uno** (una parte de
las de prod, `lenders_by_allieds`) y las **líneas** de cada entidad (tasa mensual, plazos, mínimo y máximo,
`credit_line_by_lenders`) son de prod, medidos el 2026-12-01. Los **perfiles y la política dura** de cada entidad y los
**productos** son inventados. En la realidad las entidades de riel 0 deciden en su propia página y las de riel 1 por
su API; acá se simulan igual, para ver la idea completa.

| comercio | `alliedId` | entidades |
|---|---|---|
| Motai (motos) | 158 | Motai X, Addi, Sistecrédito, Prami, Banco de Bogotá |
| Amoblando Pullman (hogar) | 94 | CrediPullman, Addi, Sistecrédito, Meddipay, Prami, Bancolombia consumo |
| Sonría (salud oral) | 26 | Credifamilia, Welli, Meddipay, Addi, Davivienda |
| Celucambio (celulares) | 196 | Celupresto, Crediteame CC, Su+pay, Sistecrédito, Banco de Bogotá |

Medido el 2026-12-01 con el perfil Medio (con el catálogo de 26 productos de entonces; con los 50 de hoy, el 2026-12-12, las entidades dan lo mismo): 10 de 14 entidades le dan cupo (hasta $10.230.000 con Motai X) y 11 de 26
productos se pueden pagar; un celular de $480.000 sólo con Su+pay (Celupresto financia desde $550.000).

## Cómo está armada la pantalla

Las regiones de `tools/ui`, estilo «Paneles»:

- **Sidebar**: el formulario y, debajo, los comercios con cuántos productos se pueden pagar (`4 / 7`). **En el modo de
  ejemplo abre precargado y evaluado** con una persona de ejemplo (Miguel Ángel Ochoa Torres, cédula ficticia 1000000006,
  con el perfil «Según la cédula», no el Medio de arriba: 10 de 14 entidades le dan cupo, hasta $15.000.000; medido el
  2026-12-12 con `simulate` sobre `catalog.json`, 50 productos), para verla en Cockpit sin escribir nada; el ícono de persona la vuelve a
  cargar y la goma borra. En el modo de datos reales arranca vacío: esa cédula se consultaría en prod.
- **Editor, con pestañas**: «Productos» es el catálogo **como Netflix** (pedido de Miguel, 2026-12-01): una estantería por
  categoría —la del comercio (Motos, Hogar, Salud oral, Celulares) o, en un catálogo traído de la tienda, la sección de
  su URL o, si no la tiene (Pullman), el tipo deducido del nombre: colchones y camas, salas, comedores, almohadas, lencería—, en el orden de los comercios, con dos filas que se desplazan hacia los lados (las flechas o el trackpad);
  cada tarjeta dice su comercio, su precio y «N formas de pagar · desde $X/mes» con las entidades. **Un clic en un producto lo abre en su propia pestaña**
  (`#/product/<id>` en la URL; se cierra con su ✕): a la izquierda la ficha (foto, nombre, comercio, precio, descripción
  y «Ver en la tienda» si es real) y al costado el **checkout**: elegir la entidad entre las que le alcanzan (cada una
  con su cupo, su tasa y «desde $X/mes»), el número de cuotas, y ver la cuota, el total y los intereses; «Pagar con …»
  es simulado (un aviso dice qué seguiría). Debajo, las entidades del comercio que no le alcanzan, con el porqué. Bajo
  760 px de ancho del editor el checkout baja debajo de la ficha. Las pestañas quedan abiertas al volver a evaluar. El
  menú (⋯): ver los que no alcanzan, el perfil de prueba y «Mostrar datos reales».
- **Sidebar secundario**: el **perfil** (lo que dijeron las centrales y el tope de cada entidad, que se abre para ver el
  perfil que ganó, la capacidad y cada regla evaluada).
- **Consola**: los pasos de la evaluación, los motores y la actividad del servidor.

**No se guarda nada de la persona**: ni en la URL, ni en el navegador, ni en disco. El log del servidor sólo lleva los
últimos cuatro dígitos de la cédula.

## Los datos reales, escondidos (`Mostrar datos reales` en el menú)

Apagado por defecto. Prendido, aparece el selector «Datos» con un segundo modo, **Reales**, que no usa el motor
simulado:

- **El catálogo de Amoblando Pullman traído de su tienda** (`make marketplace-scrape`): `marketplace/scrape` recorre el
  sitemap de pullman.com.co (la `app_ecommerce_url` del comercio en prod) y lee los datos estructurados que cada página
  publica para los buscadores (JSON-LD de schema.org: `Product`, o `ProductGroup` con variantes, que queda como UN
  producto con el precio de la más barata, su descripción y cuántas variantes tiene). Respeta el robots.txt, pide de a una página con pausa. Deja
  `marketplace/data/pullman.json` (246 productos el 2026-12-01). ⚠ Pullman es aliado y esto es interno; para algo real,
  el catálogo se le pide al comercio. No se revisaron los términos de uso del sitio.
- **El cupo de prod** (`server/connectors.go`, por `connectors/sql`, Redash, sólo lectura): las entidades activas del
  comercio y, por entidad, la última fila de `users_category_log` de la persona: legacy-backend guarda en
  `category_rules_acceptance.available_amount` el resultado de `calculateAvailableAmount`
  (`Modules/Loans/App/Services/LenderUserCategoryService.php`, ~307 y ~2000, main `276e343a`). Es una aproximación: el
  cupo del último perfilamiento, sin descontar lo colocado después ni correr las compuertas de `available-quota`; una
  cédula sin historia no tiene cupo que leer.

## Lo que sigue (no está hecho)

1. **Validar la idea con producto**: quién paga por el cliente que llega así, y bajo qué sucursal se evalúa (hoy todo
   depende de la sucursal: entidades, Experian, reglas).
2. **Perfiles más fieles**: cargar los de las entidades reales (`lender_users_categories` y sus reglas) en vez de
   inventarlos, si se quiere que los topes se parezcan a los de prod.
3. **Catálogos reales de los otros comercios**, con un feed del comercio o la API de VTEX o Shopify.
