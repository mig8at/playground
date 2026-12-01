# marketplace — Vitrina, el prototipo del marketplace por cupo

**Para qué existe:** probar una idea de Miguel (2026-12-01) antes de pasarla a algo real. El cliente escribe nombre,
apellidos, cédula, fecha de expedición, correo y celular, autoriza la consulta y ve **sólo los productos de los
comercios que le alcanzan**. Nadie escribe un monto: el cupo sale de evaluar el tramo común de una solicitud (OTP →
autorización → centrales → listado → preaprobación por entidad; `knowledge/origination-paths` §«Quién decide en el
tramo común»). **No está validado con producto.**

`make marketplace` (UI :5268 · API :5269) o la app **Vitrina** de Cockpit (ícono de tienda; el id sigue siendo
`marketplace`, como la carpeta). El catálogo real se trae con `make marketplace-scrape`.

## Los dos modos (decisión de Miguel, 2026-12-01)

El selector «Datos» arriba del formulario; queda recordado en el navegador (`marketplace.mode`).

| modo | comercios y productos | cupo |
|---|---|---|
| **De ejemplo** (por defecto, el mock) | los tres comercios inventados de `catalog.json` con sus productos de ejemplo | el motor simulado: no toca ninguna base |
| **Reales** | sólo los comercios con su catálogo traído de la tienda (`productsFile`), con su nombre real; hoy Amoblando Pullman | el motor de conectores: prod por Redash, sólo lectura (abajo) |

En el menú (⋯) del editor: el perfil de prueba en «De ejemplo» y el ambiente (prod o qa) en «Reales».

## Cómo está armada la pantalla

Las regiones de `tools/ui`, estilo «Paneles»:

- **Sidebar**: el formulario del cliente y, debajo, los comercios con cuántos productos le encajan (`14 / 22`).
- **Editor**: la grilla de productos que encajan, del más barato al más caro. La subbanda dice hasta cuánto le prestan
  y cuántas entidades aprobaron. El menú (⋯) muestra también los que no alcanzan y elige el **perfil de prueba**.
- **Sidebar secundario**: el cupo por comercio y entidad (aprobada, rechazada con el porqué, sin evaluar o «decide en su flujo»)
  y, al elegir un producto, la entidad que lo financia y las cuotas estimadas por plazo.
- **Consola**: los pasos de la evaluación, los motores disponibles y la actividad del servidor.

**Cuándo encaja un producto:** si alguna entidad de SU comercio le aprueba al menos el precio. Entre las que lo
cubren se muestra la de menor tasa. Las entidades de riel 0 y 1 no dan cupo antes de elegirlas (deciden en su propio
flujo), así que no cuentan para encajar: es la misma limitación que tendría el producto real.

## Los dos motores

Cada modo usa el suyo.

**Conectores (por defecto): lo real, de prod y sólo lectura** (`server/connectors.go`, por `connectors/sql`, o sea
Redash; también `qa`). Decisión de Miguel (2026-12-01): «lee de prod los comercios y la base con Redash, es lo real».

- **Los comercios y sus entidades son reales**: cada comercio del catálogo lleva `alliedId` (Motai 158, Refurbi 81,
  Amoblando Pullman 94, elegidos por tener entidad de riel 2 y volumen) y el motor lee sus entidades activas
  (`lenders_by_allieds` + `lenders`) con su línea (`credit_line_by_lenders`: tasa mensual en %, plazos, mínimo y
  máximo). La pantalla muestra el nombre real.
- **El cupo es el que el motor real ya calculó**: la última fila de `users_category_log` de la persona con cada
  entidad. legacy-backend guarda en `category_rules_acceptance.available_amount` el resultado de
  `calculateAvailableAmount` (capacidad, cupo del perfil en el mes, `max_amount` y máximo de la línea, llevados a monto
  con la cuota inicial), y perfil 0 cuando ninguno la aceptó: `Modules/Loans/App/Services/LenderUserCategoryService.php`
  líneas ~307 y ~2000, leído en main `276e343a` el 2026-12-01. Se topa además con el máximo de la línea.
- **Decisiones**: aprobada (con su cupo y la fecha del perfilamiento) · rechazada (ningún perfil la aceptó, cupo 0, o
  bajo el mínimo de la línea) · **sin evaluar** (el motor nunca la evaluó con esa entidad) · decide en su flujo (riel
  0 y 1, que no dan cupo antes de elegirlas).
- **Es una aproximación, no una evaluación nueva.** No descuenta lo colocado desde ese perfilamiento, no corre las
  compuertas previas de `available-quota` (crédito activo, tope del mes por cliente, política dura) ni el recorte final
  de `max_requestable` (tramos de `creditop_x_conditions_by_amount_by_lender`). Para afirmar que da lo mismo que la
  preaprobación hay que compararlo caso por caso.
- **Una cédula sin historia no tiene cupo que leer**: el paso «Cliente en prod» lo dice. Para el producto real, eso
  significa que el marketplace tiene que consultar centrales de verdad (el tramo común), no sólo leer.
- Medido el 2026-12-01 con una cédula de `PROD_ALLOWED_DOCS`: 23 entidades en los 3 comercios, Motai X aprobada con
  $20.000.000, CrediPullman rechazada por perfiles, Refurbicredit sin evaluar; 6 de 22 productos encajan. ~4,6 s por
  evaluación (cuatro consultas a Redash).

**Simulado** (`server/engine.go`): el puntaje (380–860) y el ingreso (1,3–7,5 millones) salen de un hash de la cédula y
las políticas son las inventadas de `catalog.json` (`lenders`); los perfiles de prueba los fijan (Bueno 780, Medio 610,
Rechazado 430). Sirve para mostrar la idea sin tocar ninguna base.

## El catálogo real: `make marketplace-scrape`

`marketplace/scrape` recorre el sitemap de la tienda y lee de cada página los datos estructurados que publica para los
buscadores (JSON-LD de schema.org): un `Product` suelto, o un `ProductGroup` (el mismo mueble en varios colores o
tamaños) que queda como UN producto con el precio de su variante más barata, cuántas variantes tiene, la imagen y el
precio tachado. Respeta el robots.txt (en Pullman sólo prohíbe `/search`), pide de a una página con 0,7 s de pausa y
se identifica como prototipo; una página sin producto (categorías, políticas) se salta. Deja
`marketplace/data/pullman.json` (en git: es chico y es lo que muestra el modo «Reales»), y Vitrina muestra sólo lo
disponible, con la foto de la tienda y «Ver en la tienda».

- La URL de la tienda es la `app_ecommerce_url` del comercio en prod (`allieds.id = 94` → `https://www.pullman.com.co`);
  la plataforma es propia (ulcommerce), sin API pública de catálogo.
- ⚠ **Pullman es un comercio aliado y esto es un prototipo interno.** Para algo real, el catálogo se le pide al
  comercio (un feed, o la API de VTEX o Shopify en los que la tienen), no se raspa: no se revisaron los términos de uso
  del sitio.
- Sumar otra tienda: su `productsFile` y `realName` en `catalog.json` y su línea en el `make`; si no publica JSON-LD,
  hay que leer su HTML, que es más frágil.

## Lo que es de prueba

- **Los productos del modo «De ejemplo»** (`catalog.json`): nombres genéricos y precios en pesos.
- **Las cuotas**: una anualidad con la tasa de la línea (o la de prueba), sin seguros, FGA ni cuota inicial.
- El OTP no se pide.

**No se guarda nada de la persona**: ni en la URL, ni en el navegador, ni en disco. El log del servidor sólo lleva los
últimos cuatro dígitos de la cédula. Cada consulta a prod queda auditada en Redash a nombre del token.

## Lo que sigue (no está hecho)

1. **¿Bajo qué sucursal se evalúa?** Hoy las entidades se leen a nivel comercio (`lenders_by_allieds`), no de la
   sucursal (`lenders_by_allied_branches`), y el cupo es por entidad. Un marketplace real tiene que decidir si evalúa
   bajo una sucursal «marketplace» o por comercio. Es decisión de producto.
2. **Cédulas nuevas**: consultar centrales y correr el motor de verdad (la preaprobación), no leer historia.
3. **Más comercios con catálogo real**: Motai y Refurbi todavía no lo tienen (en el modo «Reales» no aparecen). Para
   algo real, un feed del comercio o la API de VTEX o Shopify (Creditop ya integra con las dos), no scraping.
4. **Reinstalar Cockpit** (`make cockpit`) para que aparezca la app: el registro ya está en `main.rs`.
