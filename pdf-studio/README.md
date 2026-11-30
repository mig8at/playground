# PDF Mapper Studio

> Vive en Cockpit desde el 2026-11-30 (`make pdf-studio`, :5260). Antes era la app de escritorio de la rama `pdf-v2` de
> `Creditop-SAS/pdf-mapper-editor`, una propuesta de Miguel que no se mergeó: el equipo sigue con la versión de `main`.

Arma los documentos de firma que genera `pdf-mapper-service`: **la plantilla PDF y su mapper**
(dónde va cada dato del catálogo). No se ubica nada a mano: se carga la referencia que mandó la entidad y el estudio
encuentra los campos, tapa los marcadores, arma el mapper y lo guarda en el servicio.

## Cómo se usa

1. **Proyectos → un proyecto → «Nuevo documento».** Se carga la referencia: PDF o Word (el Word se convierte con
   LibreOffice de la Mac, por el servidor del estudio).
2. **Preparación**, que corre sola: valida el PDF, encuentra los campos, arma la plantilla (el original con los
   marcadores tapados, para que el diseño quede idéntico) y el mapper con los ids del catálogo.
3. **Revisión, página por página**: la hoja con los campos encima, en tres vistas — *Datos demo* (como quedaría llena,
   con aviso de lo que no cabe), *Campos* (cada uno con su id) y *Plantilla* (vacía). A la derecha, los campos de la
   página y los ids que no están en el catálogo. Nada se corrige a mano: lo corrige Claude desde la terminal y abajo
   se ve lo que va haciendo (ver «Claude en el estudio»).
4. **Guardar**: plantilla, mapper y los ids nuevos en el catálogo, en el servicio del ambiente elegido.

Un documento guardado se abre igual, en sólo lectura, con los datos demo encima.

### Ejemplos para el equipo

Abajo a la derecha de cada proyecto, **«Ejemplos»** baja sus documentos llenos con los datos demo del catálogo, en un
.zip con un PDF por documento (sin plantilla ni mapper): para compartirlos con el equipo y que digan si están bien. Los
genera el servicio del ambiente con el mismo código que llena los de los clientes, así que se ven como los vería un
cliente, incluido un dato que no cabe. Desde Claude: `bin/studio examples --project P [--out F.zip]`.

### Exportar e importar: pasar documentos de un ambiente a otro

Para llevar documentos a mano (de local a develop, de develop a producción): se **exporta** en el ambiente de origen y
se **importa** en el de destino, cambiando el ambiente en la barra de abajo entre una cosa y la otra.

- **Exportar**: en la lista de proyectos, cada tarjeta exporta su proyecto entero; dentro de un proyecto, cada tarjeta
  (y la vista del documento) exporta ese documento. Sale un .zip con lo mismo que guarda el
  servicio en su bucket —`<proyecto>/<documento>.pdf` (la plantilla) y `<proyecto>/<documento>.json` (el mapper)— y
  `fields.json`, las entradas del catálogo de los ids que usan. Se elige dónde guardarlo (el diálogo de macOS).
- **Importar**: «Importar proyecto» en la lista de proyectos (cada documento va a su proyecto: el de la carpeta del
  .zip) e «Importar documento» dentro de un proyecto (entra a ése). No hace falta un archivo con los nombres: la
  carpeta es el proyecto y el archivo, el documento. Los ids que el catálogo del destino no tiene se agregan desde `fields.json`. Tiene las mismas confirmaciones
  que guardar: reemplazar un documento que ya existe, guardar fuera de local, y en producción escribir su nombre.
  También acepta un .zip de un solo documento con `template.pdf` y `mapper.json` sueltos (toma el nombre del .zip).
- Desde Claude, lo mismo: `bin/studio export --project P [--doc D] --out F.zip` y `bin/studio import F.zip [--project P]`.

### Qué reconoce en la referencia

| En la referencia | Campo |
| :--- | :--- |
| `[Marcador]` | texto; el id sale de un diccionario de nombres comunes (`[NumeroDocumento]` → `document_number`) |
| `____` con un rótulo al lado | texto; el id sale del rótulo («Yo, ____» → `full_name»), también partido en renglones y en columnas |
| `[ ] Opción` / `( ) Opción` | casilla; las del mismo renglón son una pregunta con varias opciones |
| `[Tabla.Columna]` en una fila | tabla; las filas se cuentan en las rayas de la cuadrícula |
| `[Firma…]`, una raya sola con «Firma» | la llave de firma, `otp_signature` (ver «Los campos») |
| `[Huella]` | no es un dato |

El espacio de cada dato es **todo el ancho libre**: desde el borde de su celda (o donde empieza el marcador) hasta lo
próximo que hay a su derecha —otra letra, la raya de un recuadro o el margen—, menos 3 pt de aire. Ése es su máximo:
nada lo pasa, ni un cambio de Claude (`move` y `add-text` se niegan; `fit` estira hasta ahí). Si el dato demo no entra
ni en el máximo, la revisión lo marca «no cabe»: ahí hay que cambiar el documento, no la caja.
El código: [`src/auto/`](src/auto) (`detect.ts` encuentra, `template.ts` tapa, `mapper.ts` traduce a la geometría del
servicio).

## El catálogo

Una página propia («Catálogo», arriba en las listas): a la izquierda los grupos —todos, por tipo, en uso o sin usar, y
por familia de id (`pep_…`, `signature_…`)—, al centro la lista con buscador y cuántos documentos usan cada id, y a la
derecha el detalle del elegido: nombre, tipo, valor demo, opciones o tabla, y **en qué documentos se usa** (leído de
los mappers del ambiente), con enlace a cada uno. No se edita a mano.

- **Exportar catálogo**: el del ambiente, tal como lo guarda el servicio, en un .json.
- **Importar catálogo**: un .json exportado (o el `fields.json` de un .zip de documentos). Sólo **agrega** los ids que
  faltan, siempre con confirmación: uno que ya existe no se cambia ni se borra aunque traiga otros datos (lo usan
  documentos), y se avisa cuáles difieren.
- Desde Claude: `bin/studio catalog export [--out F.json]` y `bin/studio catalog import F.json`.

## Los campos: qué id va dónde

Los ids son los del catálogo del servicio (`GET /api/fields`), que es lo que el backend sabe llenar. Lo que sigue está
verificado en `legacy-backend` y `legacy-application` (`main`, 2026-11-24) y en los mappers de develop.

### La firma es digital: una llave, no el nombre

Donde un documento dice **Firma**, va la **llave de firma**: un hash que prueba con qué OTP firmó el cliente y que se
puede validar contra los demás documentos de la misma firma. El nombre de la persona va en su propio campo
(`full_name`). Hay tres llaves, según por dónde se genera el documento:

| id | qué es | quién lo llena | quién lo usa |
| :--- | :--- | :--- | :--- |
| `otp_signature` | SHA-256 del OTP | el flujo de firma del **catálogo por entidad** (`DocumentSigningService::generateCatalogDocuments`, SigningV1), en el contexto de la plantilla; vacío en la vista previa | **las plantillas nuevas** (Alta, CrediAsyco; los documentos de Finandina van por este flujo): el armador de Alta lo pide así para el editor |
| `signature` | SHA-256 del OTP | los servicios de siempre: pagaré, garantía, acuerdo de bloqueo | las plantillas de Credifamilia y Alta en develop; las vistas Blade («Llave firma:», «Firma digital:») |
| `acceptance_hash` | `base64("<id de la aceptación>::<id del OTP>")` | la aceptación de términos (`LegalService`) | los T&C de Credifamilia, Motai y OnVacation en develop |

El estudio pone `otp_signature` en la raya de la firma y en los marcadores `[Firma…]`; `[Huella]` no es un dato. Si un
documento va por otro flujo, el id se cambia en la revisión.

### Fecha y lugar de la firma

`signature_day`, `signature_month`, `signature_year`, `signature_city` (y `signature_date` entera). El estudio los
reconoce en «a los ____ días del mes de ____ de ____» y en «se firma en la ciudad de ____».

### Lo demás

- **Personas:** `full_name`, `first_name`, `middle_name`, `last_name`, `second_last_name`, `document_type`,
  `document_number`; codeudor con el prefijo `codebtor_`.
- **El crédito:** `credit_amount`, `fee_number` (plazo), `fee_value` (cuota), `nominal_monthly_rate` (N.M.V.),
  `interest_rate` (la efectiva anual: en `main` es la TEA, aunque el catálogo la rotule «Tasa de interés»),
  `fianza_amount_iva`, `insurance_quota`. `payment_plan_term` NO es el plazo: es la fila del plan de pagos.
- **Casillas:** un id por pregunta y una opción por casilla (`gender` = `female`/`male`/`other`, `pep_*` = `yes`/`no`).
- **Tabla del plan de pagos:** `payment_plan`, una celda por fila y columna.
- **Ids nuevos:** un dato que el catálogo no tiene se agrega al guardar: el id en inglés y `snake_case`, con un nombre
  y un demo en español ([`src/auto/names.ts`](src/auto/names.ts)). El nombre sale del id conocido, de la pregunta del
  documento (un `[SI/NO]` toma la que tiene antes), de las palabras del marcador, o del id traducido en orden
  español («Ciudad de fiador», «Ingresos mensuales»). El demo se parece al dato de verdad (una fecha, un monto, un
  nombre), porque con él se mide si cabe. El backend tiene que aprender a llenarlo. Los montos en letras (`*_letters`) todavía no los llena nadie.

## Tema

Claro u oscuro, con el botón del pie (a la derecha), como en las herramientas locales: los colores son el tema por
defecto de ellas (Darkmatter), sin las paletas alternativas, copiado en [`src/assets/theme.css`](src/assets/theme.css).
La primera vez sigue al sistema; al elegir, queda guardado en el equipo (`ui.theme`). Los nombres que usa el estudio
(`--bg`, `--text`, `--brand`…) salen del tema en `styles.css`, así que un color nuevo se escribe con ellos y cambia solo.

## Ambiente

Uno a la vez, elegido en la **barra de abajo**: **Local** (`localhost:8080`), **Develop** o **Producción**, cada uno con
su VPN. Todo se lee y se escribe sólo ahí; pasar a producción pide confirmación. El servicio es la única fuente de
verdad: el navegador no guarda copias (sólo recuerda qué ambiente elegiste, el tema y el alto de la consola de Claude). Sin elección, manda
`VITE_PDF_MAPPER_TARGET` de `.env.local` (`local`) y si no, develop.

Para trabajar en local: `pdf-mapper-service` corriendo (`go run ./cmd/http-server`, con ministack en `:4566`) y
`.env.local` con `VITE_PDF_MAPPER_TARGET=local`.

## En Cockpit: la interfaz y su servidor

`make pdf-studio` levanta las dos piezas (Cockpit lo hace solo al abrir la app):

- **La interfaz** (Vue, vite en `:5260`). Le habla al `pdf-mapper-service` de cada ambiente por el proxy de vite
  (`/svc/local`, `/svc/develop`, `/svc/production`, en [`vite.config.ts`](vite.config.ts)): mismo origen, así no hay
  CORS y Cockpit no bloquea el HTTP sin TLS hacia los de la VPN.
- **El servidor de la Mac** (Rust, [`server/`](server/src/main.rs), `:5261`, detrás de `/api`). Hace lo que una página
  no puede: **convertir un Word a PDF con el LibreOffice instalado** ([`server/src/convert.rs`](server/src/convert.rs)),
  sin depender de que el servidor del ambiente lo tenga (acepta los cambios con control de cambios sin aceptar, avisa
  cuántos, y reemplaza Segoe UI por Selawik); **guardar un archivo** donde elija Miguel, con el diálogo de macOS; y el
  **puente con Claude** (`bin/studio`). Los pedidos de la interfaz se niegan si vienen de otra página.

Sin el servidor (sólo `npx vite`), el estudio hace lo que puede una página: convierte en el servicio y descarga.

Lo que necesita la Mac:

```bash
brew install --cask libreoffice font-selawik
```

Las pruebas de la conversión: `cargo test --release` en `server/` (la real se salta si no hay LibreOffice).

## Claude en el estudio: `bin/studio`

Claude trabaja en la misma ventana que mira Miguel, desde la terminal. El servidor del estudio abre el puente sólo en
`127.0.0.1:5261`, con un token que escribe al arrancar en `pdf-studio/.run/remote.json`. `bin/studio` (en la raíz de
my-tools) lo lee, y si el estudio no está abierto lo abre en Cockpit (`bin/cockpit open pdf-studio`). Los comandos los
atiende una sola ventana: la última que se conectó.

Cada comando se hace en la interfaz, a la vista: la hoja va a la página, el campo tocado titila y queda elegido, y la
consola **Claude** (abajo de la hoja) cuenta qué dijo, qué hizo y cómo terminó cada cosa. Es una región como en el
estilo Workbench: se agranda o achica arrastrando el hueco de arriba (o con las flechas, con la manija enfocada), se
cierra arrastrándola por debajo del mínimo, con su ✕, con Enter en la manija o con el botón «Claude» del pie (que
cuenta lo que llegó mientras estaba cerrada), y se maximiza un rato con su botón (Escape la restaura; no se guarda).
Su alto se recuerda en el equipo. Las manijas son una copia de las de la base de my-tools, en
[`src/services/resize.ts`](src/services/resize.ts). `bin/studio watch` muestra lo
mismo en la terminal por SSE (`GET /events`), junto con lo que toca Miguel (la página a la que pasa, el campo que
elige): así Claude sabe qué está mirando.

```bash
bin/studio open ~/Downloads/terminos.docx --project finandina   # carga, convierte, prepara y espera la revisión
bin/studio say "Reviso la página 1: el plazo tiene 15 pt"       # lo que va a hacer, en el panel
bin/studio fields --page 1                                     # refs (p1#4), ids, x / línea base / ancho / tamaño en pt
bin/studio lines --page 1                                      # el texto en renglones, con su geometría
bin/studio shot --page 1                                       # PNG con cuadrícula en pt y los campos encima, para leerlo
bin/studio move p1#4 --w 20        # también --x --baseline --size --dx --dy
bin/studio set-id p1#4 fee_number
bin/studio add-text signature_city --page 3 --x 120 --baseline 610 --w 90
bin/studio remove p2#3
bin/studio fit                     # cada dato hasta su máximo; dice cuáles no caben ni así
bin/studio export --project finandina --out finandina.zip   # el proyecto entero, para llevarlo a otro ambiente
bin/studio import finandina.zip                              # en el ambiente de la barra de abajo; confirma Miguel
bin/studio next && bin/studio save --name terminos-y-condiciones
bin/studio screen                                              # qué se ve escrito: ¿hay un diálogo esperando a Miguel?
```

- **Coordenadas:** pt de la hoja, origen arriba a la izquierda, y la y de un texto es su **línea base** (igual en
  `fields`, `lines`, `move` y `add-text`). El estudio las traduce a la geometría del mapper.
- **Qué se cambia:** sólo lo que está en la revisión del asistente. Un documento guardado se mira (`fields`, `shot`)
  pero no se toca: se vuelve a armar con `open`. `next` y `save` rearman la plantilla y el mapper con los cambios.
- **Guardar** usa las mismas confirmaciones que el botón: reemplazar un documento, o guardar fuera de local, pide el
  sí de Miguel en la ventana (`save` espera hasta 5 minutos; `screen` muestra el diálogo).
- El puente: [`server/src/main.rs`](server/src/main.rs) (HTTP + SSE, también hacia la ventana) y
  [`src/services/remote.ts`](src/services/remote.ts) (quién atiende cada comando). Una página registra los suyos con
  `registerRemote`; `bin/studio help` lista los que hay en la página abierta.

## Para Claude: `skills/pdf-template/`

La skill con las herramientas para trabajar posiciones sin adivinar, en las mismas coordenadas que el mapper:
`layout.py` (el plano de una página: renglones, rayas y candidatos con su geometría lista) y `grid.py` (la página con
una cuadrícula numerada y el mapper dibujado encima). También arma documentos desde un texto, sin PDF de referencia.

## Desarrollo

```bash
npm install
npm run dev       # la interfaz (:5260) y el servidor (:5261); es lo que corre `make pdf-studio`
npm run build     # vue-tsc + build
```

> **pdf.js** va con la app (`pdfjs-dist` 3.4.120, puesto en `window.pdfjsLib` en [`src/main.ts`](src/main.ts)), así el estudio
> abre documentos sin internet. La plantilla se arma con **pdf-lib**.

```
src/
├── pages/        HomePage · ProjectPage · AssistantPage (crear) · DocumentPage (ver)
├── components/   DocReview (la revisión y la consola de Claude) · EnvStatus (la barra de abajo) · ThemeToggle · …
├── auto/         detect.ts · template.ts · mapper.ts · demo.ts · workflow.ts
├── store/        studio.ts
└── services/     api.ts · env.ts · types.ts · catalogDefaults.ts · desktop.ts · remote.ts (el puente) · theme.ts · resize.ts
server/           el servidor de la Mac (Rust): convert.rs (Word → PDF) · main.rs (guardar, el puente)
../bin/studio     el CLI de Claude, en la raíz de my-tools
```
