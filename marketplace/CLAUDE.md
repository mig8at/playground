# marketplace — el prototipo del marketplace por cupo

**Para qué existe:** probar una idea de Miguel (2026-12-01) antes de pasarla a algo real. El cliente escribe nombre,
apellidos, cédula, fecha de expedición, correo y celular, autoriza la consulta y ve **sólo los productos de los
comercios que le alcanzan**. Nadie escribe un monto: el cupo sale de evaluar el tramo común de una solicitud (OTP →
autorización → centrales → listado → preaprobación por entidad; `knowledge/origination-paths` §«Quién decide en el
tramo común»). **No está validado con producto.**

`make marketplace` (UI :5268 · API :5269). Todavía no está en Cockpit.

## Cómo está armada la pantalla

Las regiones de `tools/ui`, estilo «Paneles»:

- **Sidebar**: el formulario del cliente y, debajo, los comercios con cuántos productos le encajan (`14 / 22`).
- **Editor**: la grilla de productos que encajan, del más barato al más caro. La subbanda dice hasta cuánto le prestan
  y cuántas entidades aprobaron. El menú (⋯) muestra también los que no alcanzan y elige el **perfil de prueba**.
- **Sidebar secundario**: el cupo por comercio y entidad (aprobada, rechazada con el porqué, o «decide en su flujo»)
  y, al elegir un producto, la entidad que lo financia y las cuotas estimadas por plazo.
- **Consola**: los pasos de la evaluación, los motores disponibles y la actividad del servidor.

**Cuándo encaja un producto:** si alguna entidad de SU comercio le aprueba al menos el precio. Entre las que lo
cubren se muestra la de menor tasa. Las entidades de riel 0 y 1 no dan cupo antes de elegirlas (deciden en su propio
flujo), así que no cuentan para encajar: es la misma limitación que tendría el producto real.

## Lo que es de prueba

- **El catálogo** (`catalog.json`): tres comercios inventados, marcados «(demo)», con productos y precios en pesos.
  Sus entidades imitan los rieles (2 CreditopX, 4 integrada, 1 externa) con políticas inventadas.
- **El motor simulado** (`server/engine.go`): el puntaje (380–860) y el ingreso (1,3–7,5 millones) salen de un hash de
  la cédula, así que la misma cédula da siempre lo mismo; los perfiles de prueba los fijan (Bueno 780, Medio 610,
  Rechazado 430). El cupo de una entidad aprobada es `ingreso × múltiplo × (0,6 a 1 según el puntaje)`, con el tope de
  la entidad y redondeado a 100.000. El OTP y la consulta a centrales son sólo un paso dibujado: no se consulta nada.
- **Las cuotas** son una anualidad con la tasa de prueba, sin seguros ni cuota inicial.

**No se guarda nada de la persona**: ni en la URL, ni en el navegador, ni en disco. El log del servidor sólo lleva los
últimos cuatro dígitos de la cédula.

## Lo que sigue (no está hecho)

1. **El cupo de verdad, con el harness en local.** La API ya declara el motor `harness` (`GET /api/engines` dice si la
   base local contesta en 127.0.0.1:3306), pero no está conectado. La idea: por cada comercio, correr
   `make harness-case TARGET=local CASES='<comercio>@doc=<cédula>,name=…,surname=…' PRE=1 JSON=1` y leer el listado,
   la preaprobación y el cupo del objeto `harness.case/v1`. Al escribir esto (2026-12-01) la base local estaba
   apagada (sólo corría el contenedor de Laravel), así que no se midió la forma de esa salida.
2. **¿Bajo qué sucursal se evalúa?** Hoy todo depende de la sucursal (entidades, Experian, reglas copiadas) y un
   marketplace mezcla comercios: o una sucursal «marketplace» con todas las entidades, o una evaluación por comercio.
   Es decisión de producto.
3. **El catálogo real**: de los comercios aliados por la API de VTEX o Shopify (Creditop ya integra con las dos),
   no por scraping.
4. **Cockpit**: sumarla a `APPS` (`cockpit/CLAUDE.md` §«Agregar una app») cuando deje de ser prototipo.
