---
name: pdf-template
description: Arma la plantilla y el mapper de un documento de firma para el PDF Mapper a partir de la referencia de una entidad (términos y condiciones, formularios, pagarés, planes de pago), y ubica o revisa campos sobre un PDF con coordenadas exactas (layout.py da el plano de la página; grid.py la dibuja con cuadrícula y el mapper encima). Usala cuando pidan crear, convertir o corregir un documento del PDF Mapper, ubicar dónde va un dato en un PDF, o revisar un mapper.
---

# Plantilla para el PDF Mapper

Convierte un documento de referencia (texto, Word o PDF de la entidad) en los dos archivos que guarda pdf-mapper-service
y que el editor importa:

- `<nombre>.pdf`: el documento con espacios en blanco (una línea fina) donde van los datos y cuadros donde van las casillas;
- `<nombre>.json`: el mapper, con cada espacio atado a un campo del catálogo (`id`) y su posición;
- `<nombre>.report.md`: qué campos se usaron y cuáles **no están en el catálogo**.

En el editor no se ubica nada a mano: el asistente («Nuevo documento») encuentra los campos de una referencia PDF y
arma plantilla y mapper solo; esta skill es lo que usa Claude para lo que el asistente no resuelve, para corregir un
mapper y para documentos sin PDF de referencia.

**Con el estudio de Cockpit abierto (o por abrir), corregí en el estudio, no en archivos:** `bin/studio` (en la raíz
de my-tools) maneja la revisión en vivo —`open`, `fields`, `lines`, `shot`, `move`, `set-id`, `add-text`, `remove`,
`save`— y Miguel ve cada cambio mientras lo hacés. Contale lo que vas a hacer con `bin/studio say`. Ahí las posiciones
van en pt con la línea base, no en fracciones: ver «Claude en el estudio» en `pdf-studio/README.md`. Las herramientas de
abajo siguen sirviendo para un PDF suelto, fuera del estudio.

Para usarla: en Claude (la app), subí esta carpeta como skill (comprimida en .zip); en Claude Code, copiala a
`.claude/skills/pdf-template/` del repo o de tu usuario.

## El plano: dónde está cada cosa en la página

Dos herramientas para trabajar con posiciones sin adivinar. Las dos usan las **coordenadas del mapper**: fracciones de la
hoja de 0 a 1, origen **arriba a la izquierda**.

- **`scripts/layout.py <pdf> [--page N] [--text]`** — el plano de la página: cada renglón con su texto y su línea base,
  las rayas (recuadros, cuadrículas, líneas de firma) y los **candidatos**: `[Marcador]`, blancos `____` con su rótulo
  de al lado, casillas `[ ]` / `( )`, filas modelo `[Tabla.Columna]` y zonas `[Firma…]`. Cada candidato trae la
  geometría lista para el mapper (`x`, `y`, `w`, `fontSize` del texto, o el centro de la casilla), con el ancho medido
  hasta el próximo texto o raya. **No elige el id del catálogo: eso lo decidís vos** leyendo el rótulo y el renglón.
- **`scripts/grid.py <pdf> --page N --out p.png [--mapper m.json] [--values v.json]`** — la página como imagen con una
  cuadrícula numerada (cada 0.05, marcada cada 0.1), para leer coordenadas a ojo. Con `--mapper` dibuja cada campo
  donde lo escribiría el servicio, con su id; con `--values`, el valor en negrita, y un borde naranja si no cabe.

Necesitan `pdfplumber` y `pillow` (`pip install pdfplumber pillow`) y `pdftoppm` (poppler).

**La geometría del servicio** (`internal/infra/pdfgen/generator.go`), para escribir o corregir un mapper a mano:
texto `x` = borde izquierdo − 7/1.5 pt, `y` = línea base, `w` = ancho, `fontSize` = pt × 1.5; casilla: `x`, `y` =
centro de la X; tabla: una celda `{row, col, x, y, w, fontSize}` por fila y columna, con la misma geometría del texto.

### Con una referencia PDF

1. `layout.py referencia.pdf --text` para ver los candidatos; `grid.py` de cada página para ver el diseño.
2. Para cada candidato, el id del catálogo (ver abajo cómo conseguirlo) o uno nuevo en inglés, `snake_case`, que lo
   diga sin abreviar. Un blanco toma su id del rótulo de al lado («Yo, ____» → `full_name`).
3. Escribí el mapper con las geometrías de `layout.py` (formato del servicio: `{"config":…, "1": {"fields": […]}}`).
4. `grid.py plantilla.pdf --mapper doc.json --values valores.json` de cada página y miralo: cada valor sobre su espacio,
   sin bordes naranjas. Lo que no cabe se arregla en la plantilla (más espacio, línea entera), no achicando la letra
   hasta que no se lea.
5. Si tenés el servicio a mano, generalo de verdad: `POST /api/projects/<p>/documents/<d>/generate` con los valores.

### Con un Word de referencia

El estudio convierte el Word con LibreOffice en el servicio (`POST /api/convert`): acepta los cambios con control de
cambios que tenga sin aceptar (y lo avisa) y reemplaza las fuentes de Windows por su equivalente libre (Segoe UI →
Selawik). La ventaja del Word es que se puede **dar a cada dato el espacio que necesita** antes de convertir, porque Word
reacomoda el texto y el PDF no:

    python scripts/docx_prepare.py referencia.docx preparada.docx [--size Marcador=N|line]

Cada `[Marcador]` pasa a ser una raya del largo de su dato (una tasa ~7 caracteres, un monto ~14, un nombre ~38; un
monto en letras, su propio renglón con la raya entera), sin negrilla: la raya ya dice que ahí va un dato. El marcador
queda escondido delante de su raya (blanco, de 1 pt) y el estudio le pone su id a esa raya. El texto legal no cambia;
cambian el largo de las rayas y dónde corta el renglón. La preparada se carga en el estudio.

## Sin PDF de referencia: el texto marcado

1. **Conseguí el catálogo de campos.** Es la lista de ids que el sistema sabe llenar. En orden de preferencia:
   - la URL del servicio, si hay red interna: `http://pdf-mapper-service.inertia-develop:8080/api/fields`;
   - el JSON que te pasen (el editor lo muestra en «Catálogo»).
   Sin catálogo no hay forma de saber qué ids existen: pedilo antes de seguir.
2. **Escribí el texto marcado** (`<nombre>.txt`) a partir de la referencia, con las reglas de abajo.
3. **Armá los archivos:**

       python scripts/build_template.py <nombre>.txt --catalog <catálogo> --out <nombre> [--page letter|a4] [--font-size 10]

   Necesita `reportlab` (`pip install reportlab` si falta). Sale con 1 si hay ids fuera del catálogo.
4. **Mirá el PDF** (convertilo a imagen y revisalo) y **leé el informe**.
5. **Entregá los tres archivos** y decí, en corto: cuántos campos, cuáles quedaron fuera del catálogo y qué decisiones tomaste
   (ver «Lo que no se puede» abajo).

## El texto marcado

    # Título del documento
    ## 1. Título de sección
    Un párrafo con {{full_name}} y {{document_number|35}}.     ← línea en blanco separa párrafos
    - Un ítem de lista
    ¿Es PEP? {{pep_public_power=yes}} Sí  {{pep_public_power=no}} No
    **negrita** dentro de un párrafo
    ---                                                       ← salto de página

- `{{id}}`: un campo de texto del catálogo. `{{id|N}}` fija el ancho del espacio en **milímetros** (por defecto, 50);
  `{{id|full}}` le da la línea entera (arranca en una línea nueva), y un tercer valor fija su letra en puntos:
  `{{id|full|9}}`.
- `{{id=opcion}}`: una opción de un campo de **casillas** (tipo `checkbox` en el catálogo). La opción tiene que ser una de
  las `options` de ese campo. Todas las opciones de un mismo id en una página forman un solo campo.

## Reglas

- **El texto legal no se toca.** Se transcribe palabra por palabra, con su numeración y su puntuación, aunque tenga
  errores (si ves uno, como un numeral repetido, mencionalo en la entrega, no lo corrijas). Lo único que cambia son los
  datos del cliente o del crédito, que pasan a ser campos.
- **Sólo ids del catálogo.** Buscá el campo por su `label` y su `id`. Si el dato no existe en el catálogo, usá un id
  nuevo, claro y en inglés con guiones bajos (`credit_amount_letters`), y queda en el informe como pendiente: alguien
  tiene que agregarlo al catálogo y al armador de datos del backend. **No reutilices un id que signifique otra cosa**
  para que «pase».
- **Marcadores de la referencia** (`[Primernombre]`, `[$MontoAvalLetras]`, `____`): cada uno es un campo. Si el mismo
  dato aparece varias veces, va el mismo id en cada lugar.
- **El ancho del espacio** tiene que alcanzar para el dato más largo razonable, en una línea (el servicio no parte el
  texto): nombre completo ~70 mm, dirección ~80, número de documento ~35, montos ~30, fechas ~25, porcentajes ~15,
  día ~12. **Un monto en letras va con `|full|9`**: «SETENTA Y OCHO MILLONES SETECIENTOS SETENTA Y SIETE MIL
  SETECIENTOS SETENTA Y SIETE» mide 172 mm a 10 pt, la línea entera de una carta con márgenes de 22 mm (medido con la
  plantilla de T&C de Finandina, estampada con el código del servicio).
- **Casillas:** usalas sólo con campos `checkbox` del catálogo y sus opciones exactas (`yes`/`no`, no `si`).

## Lo que no se puede, y qué hacer

El documento final es fijo: el servicio estampa los datos encima, no reacomoda el texto.

- **Partes condicionales** («en caso de responder Sí, indique la entidad y las fechas»): se dejan **siempre impresas**,
  con sus espacios; quedan vacías cuando no aplica. Si la entidad exige que un bloque entero no aparezca, se hacen
  **dos documentos** (por ejemplo, `vinculacion` y `vinculacion-pep`) y se dice cuál se usa en cada caso.
- **Tablas de largo variable** (el plan de cuotas): no las arma este script. Desde una referencia PDF, la fila modelo
  `[Tabla.Columna]` y su cuadrícula sí (ver «El plano»); si no, avisá en la entrega que la tabla falta.
- **Firmas manuscritas, huellas, logos:** quedan como texto o un espacio; el logo de la entidad se pone después en el PDF
  si hace falta.

## Después

El editor no edita a mano: un documento nuevo se arma con el asistente desde la referencia, y uno que
armaste acá se sube al servicio del ambiente (`POST …/template` y `POST …/mapper`) y se revisa en el editor, que lo
muestra con datos demo; para pasarlo a otro ambiente se exporta como .zip y se importa allá.
