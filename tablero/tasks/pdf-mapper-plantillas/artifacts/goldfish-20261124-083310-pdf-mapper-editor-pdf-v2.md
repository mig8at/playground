# Goldfish · pdf-mapper-editor · pdf-v2 (antes del PR)

- Commit validado: `c5c3c979b4` contra `origin/main`
- Corrida: 2026-11-24T08:33:10-05:00 → 2026-11-24T08:35:47-05:00 · costo equivalente: US$2.63

**15 hallazgos**: 7 confirmados · 0 plausibles · 6 descartados · 0 sin veredicto

## Impacto: MEDIO

Sin modelo: sale del diff, de la historia de la base y de lo que my-tools ya sabe. 42 archivos, +3270 −3336.

- es grande: 42 archivos, +3270 −3336

**Los archivos que más pesan** (dependen de ellos · commits y arreglos en 90 días):

- `src/store/useEditorStore.ts` · 24 commits, 1 arreglos

«Lo nombran» cuenta archivos de la base, sin pruebas ni migraciones, que mencionan el nombre de la clase o lo importan: una aproximación.

---

## CONFIRMADO · alta — Si falla la relectura del catálogo, guardar lo pisa con sólo los ids nuevos

`src/store/studio.ts:102` · goldfish · propuesta vs cambio

La propuesta dice que los ids nuevos «sólo se agregan» al catálogo. Pero `api.getCatalog()` devuelve `null` ante cualquier problema: un timeout de 20 s, un 500 o la VPN que se cae justo en ese momento. En ese caso `saveDocument` usa `{ fields: [] }` (salvo que el catálogo fuera el de por defecto) y hace `PUT /api/fields` con nada más que los ids nuevos. Así se reemplaza el catálogo entero del ambiente, que puede ser develop o producción, y quedan sin definición los campos que usan los documentos existentes. Esto contradice lo que afirma la propuesta y no se puede deshacer desde el Studio, porque ya no hay edición del catálogo.

> Veredicto: Es cierto. `api.getCatalog()` devuelve `null` ante cualquier error, porque `json()` traga el fallo (src/services/api.ts:13-20,25). Con `catalogIsDefault=false`, studio.ts:102 arma `fresh = { fields: [] }` y studio.ts:104-105 hace un PUT con sólo los ids nuevos, lo que reemplaza el catálogo entero del ambiente. Hay una variante: si `loadCatalog` falló al abrir (studio.ts:68-74), `catalogIsDefault` queda en true y studio.ts:102 escribe los DEFAULT_CATALOG_FIELDS encima del catálogo real. En main no pasaba: `saveCatalogToCloud` (useEditorStore.ts:595-618 en origin/main) subía el catálogo completo que ya estaba en memoria. Antes del PR, si la relectura da `null`, hay que abortar y no escribir el catálogo, y no guardar ids sobre un catálogo «por defecto» que no se pudo leer.

## CONFIRMADO · alta — Guardar sobreescribe sin aviso un documento que ya existe, también de la v1

`src/pages/AssistantPage.vue:149` · goldfish · propuesta vs cambio

La propuesta asegura que «los documentos de la v1 no se tocan». Sin embargo, `save()` toma el nombre (sugerido a partir del nombre del archivo) y sube la plantilla y el mapper sin mirar si ese `projectId/docId` ya existe en `store.documents`. El diálogo de confirmación fuera de local dice «Se va a guardar», no que se va a reemplazar algo. Si alguien carga otra vez la referencia de un documento hecho a mano, ese documento queda pisado.

> Veredicto: Es cierto. `save()` arma el id con el nombre sugerido (AssistantPage.vue:146,150) y llama a `saveDocument` sin mirar `store.documents`. studio.ts:98-99 sube la plantilla y el mapper encima de lo que haya, y la confirmación (studio.ts:91-92) dice «Se va a guardar», no «se reemplaza». Con el contexto pesa más: en prod, legacy-backend le pide a pdf-mapper-service el documento por proyecto (slug de la entidad) y por tipo de generador (`pagare`, `payment-schedule`…), según knowledge/signing-document-generation/rules.md:15-17,38-40. Por eso una referencia que se llame «pagare.pdf» pisaría el pagaré con el que firman los clientes, y el juego SigningV1 no tiene respaldo. Antes del PR: avisar o negar si `projectId/docId` ya existe.

## CONFIRMADO · media — Se quita la edición del catálogo y la propuesta no lo dice

`src/components/CatalogPanel.vue:2` · goldfish · propuesta vs cambio

El diff borra `CatalogModal.vue` y lo reemplaza por `CatalogPanel.vue`, que es de sólo lectura («No se edita aquí»). En «Se quita», la propuesta enumera el editor manual, importar/Sincronizar y las copias locales, pero no menciona que ya no se puede crear, editar ni borrar un campo del catálogo desde el Studio. Tampoco dice cómo se corrige un id nuevo mal puesto por el asistente, que queda en el catálogo para siempre.

> Veredicto: Es una falta de la descripción, de gravedad baja. En main el catálogo ya era sólo de agregar, sin editar ni borrar (`addCatalogField`, useEditorStore.ts:619-625 en origin/main), así que no se pierde la edición. Lo que cambia es que agregar a mano desaparece: CatalogPanel.vue es de sólo lectura y los ids nuevos sólo entran por el asistente. Alcanza con una línea en «Se quita».

## CONFIRMADO · media — La skill sigue mandando a «Importar documento» y a la herramienta Tabla, que este mismo PR elimina

`skills/pdf-template/scripts/build_template.py:5` · goldfish · propuesta vs cambio

`build_template.py` (docstring: «Los dos se suben juntos con «Importar documento» en el editor») y `SKILL.md` («los dos archivos… que el editor importa»; tablas «se agrega después en el editor (herramienta Tabla)») son archivos nuevos de este PR. Los dos describen flujos que el mismo PR quita. Quien siga la skill va a buscar botones que no existen. La sección «Después» de SKILL.md sí está actualizada, así que el archivo se contradice a sí mismo.

> Veredicto: Es cierto. skills/pdf-template/scripts/build_template.py:5 manda a «Importar documento», SKILL.md:9 dice «que el editor importa» y SKILL.md:110-111 manda a la «herramienta Tabla». Las dos cosas las quita este PR, y SKILL.md:115-117 dice lo contrario. Hay que alinear los tres textos.

## CONFIRMADO · media — La rama arrastra 5 commits de la v1 que no están en main ni en ningún PR

elephant · contexto

`git log origin/main..pdf-v2` trae, además de los 5 commits de la v2, ad488a7 (workbench de paneles), 1ea5b07 (importar un documento y la skill), 82ff5e2 (skill: `{{id|full|9}}` para los montos en letras), 6dc7ee9 (VITE_PDF_MAPPER_TARGET=local y el corte a los 20 s) y 11bc29b (Subir PDF espera). Son mejoras de la v1, del trabajo de los T&C de Finandina (commit 74bce1ed del tablero), y `git branch -a --contains` sólo las encuentra en pdf-v2. Hay dos problemas. (1) La propuesta dice «si no sirve, la v1 sigue igual», pero si la v2 no se mergea esas mejoras nunca llegan a main; y si se mergea, entran mezcladas: importar entra y se borra en el mismo PR. (2) El PR junta trabajo de dos tareas (pdf-mapper-plantillas y finandina-originacion) sin decirlo. Hay que decidir antes de publicar: o un PR aparte de la v1 con esos 5 commits (y la v2 encima de él), o decirlo en la descripción.

> Veredicto: `git log --format='%h %ad %s' origin/main..pdf-v2` da 10 commits; `git branch -a --contains ad488a7` y `--contains 1ea5b07` dan sólo pdf-v2; `gh pr list` no muestra ningún PR de esas ramas.

## CONFIRMADO · media — En prod, pisar o borrar un documento rompe la firma real, y no hay respaldo en SigningV1

`src/pages/AssistantPage.vue:150` · elephant · contexto

Esto agrava el 2 y explica por qué importa. legacy-backend genera los PDF de firma pidiendo a pdf-mapper-service `proyecto = lenders.pdf_mapper_project_slug` y `documento = tipo del generador` (`pagare`, `payment-schedule`…). En SigningV1 y en el juego de Credifamilia no hay respaldo a Blade: si el documento cambia o falta, la firma falla o sale con otro diseño. Un nombre sugerido desde el archivo que coincida con un tipo pisaría lo que firman los clientes. La propuesta debería decir que en producción no se guarda sobre un nombre que ya existe, o hacerlo cumplir.

> Veredicto: knowledge/signing-document-generation/rules.md:15-17 (proyecto y documento), :28-31 (SigningV1 y Credifamilia sin respaldo) y :38-40 (el tipo da el nombre en pdf-mapper).

## CONFIRMADO · baja — Textos que quedaron del diseño intermedio: «sincronices» y «documentos locales»

`src/components/EnvStatus.vue:44` · goldfish · propuesta vs cambio

La confirmación para pasar a producción dice «Lo que guardes, sincronices o borres», pero Sincronizar ya no existe. El comentario de `setEnv` habla de «los documentos locales» de cada ambiente, que tampoco existen ya. Además, el commit 149234e dice que «cada ambiente guarda sus borradores aparte», lo contrario del estado final. Esto confunde al que lea la historia o la interfaz.

> Veredicto: Es cierto y la gravedad es baja. EnvStatus.vue:44 dice «sincronices», que ya no existe, y env.ts:43 habla de «los documentos locales», que tampoco. Son dos textos para corregir. Que el mensaje del commit 149234e describa el estado intermedio queda fuera de alcance: es historia de la rama.

## FUERA DE ALCANCE · media — Guardado sin atomicidad: puede quedar la plantilla nueva con el mapper viejo

`src/store/studio.ts:98` · goldfish · propuesta vs cambio

`saveDocument` sube la plantilla, después el mapper y por último el catálogo, uno tras otro. Si falla el segundo paso (por el timeout de 20 s, que es justo el caso de la VPN que menciona la propuesta), el servicio queda con la plantilla nueva y el mapper anterior, o sin mapper. Para un documento existente eso significa estampar mal. El aviso de error sólo dice qué paso falló, no que el documento quedó a medias. La propuesta presenta el guardado como una unidad («plantilla, mapper y los ids nuevos»).

> Veredicto: Ya estaba así en main: el guardado subía la plantilla y después el mapper, uno tras otro y sin vuelta atrás (useEditorStore.ts:882-897 en origin/main), y el servicio no tiene una operación atómica. Si se arregla el 2 (no pisar un documento que existe), el peor caso queda en un documento nuevo a medias, que se borra.

## FUERA DE ALCANCE · baja — Supuestos de despliegue no escritos: CORS y acceso desde el navegador a cada ambiente

`src/services/env.ts:20` · goldfish · propuesta vs cambio

Todo se hace por `fetch` directo desde el navegador a `http://pdf-mapper-service.inertia-<env>:8080`, incluido el `PUT /api/fields` y los DELETE con `X-Delete-Key`. La propuesta sólo menciona la VPN. Para que funcione, cada servicio tiene que aceptar CORS desde el origen del Studio para esos métodos y cabeceras, y en producción tiene que exponer `PUT /api/fields`. Todo eso se probó sólo contra el servicio local.

> Veredicto: Ya estaba así en main: el navegador llamaba directo a los mismos hosts, con el PUT de /api/fields a dev y prod (useEditorStore.ts:603-604) y los DELETE con X-Delete-Key (api.ts:108-120 en origin/main). El PR no agrega ningún método ni cabecera nueva contra esos servicios.

## DESCARTADO · alta — Un fallo al releer el catálogo puede borrar el catálogo del ambiente

`files/src/store/studio.ts:102` · goldfish · riesgos

Antes de escribir los ids nuevos, `saveDocument` relee el catálogo con `api.getCatalog()`. Pero `json()` (api.ts:13-20) responde `null` ante cualquier error: un timeout, un 500 o la VPN que se cae justo en ese momento. En ese caso `fresh` pasa a ser `{ fields: [] }` o el catálogo por defecto, y se hace un PUT /api/fields con eso más los ids nuevos. El PUT reemplaza el catálogo entero, así que en develop o producción se perderían todos los ids reales. Esto va contra la promesa de que en el catálogo «sólo se agregan». Pasa lo mismo si `loadCatalog` falló al abrir: queda `catalogIsDefault=true` y al guardar se escriben los valores por defecto encima del catálogo real. Además el PUT no lleva ningún control de concurrencia (versión o `updatedAt`), así que dos guardados al mismo tiempo se pisan igual.

> Veredicto: Duplicado del 1. La variante del catálogo por defecto y la de concurrencia quedaron dentro del 1; la de concurrencia, sin versión, ya existía en main.

## DESCARTADO · alta — Guardar con un nombre que ya existe pisa el documento sin avisar

`files/src/pages/AssistantPage.vue:150` · goldfish · riesgos

`save()` arma el id a partir del nombre que sugiere el archivo y llama a `saveDocument` sin revisar si ese id ya está en `store.documents` del proyecto. Si la referencia se llama igual que un documento que ya existe, se sobrescriben su plantilla y su mapper. Eso incluye los documentos de la v1, que el PR dice que «no se tocan». La confirmación sólo nombra el ambiente y no dice que el documento ya existe; en local ni siquiera se pide confirmación. En producción esto reemplaza un documento que se está usando para firmar.

> Veredicto: Duplicado del 2.

## DESCARTADO · media — El intent pide Word y la conversación con Claude; la propuesta los deja fuera sin vincularlo al objetivo

`intent.md:3` · goldfish · propuesta vs cambio

`intent.md` pide cargar la referencia «PDF o Word» y revisar «pidiéndole cambios a Claude». Ninguna de las dos cosas está: Word se detiene en la preparación y la caja de cada página no está conectada. La propuesta lo menciona en «Lo que no entra», pero no aclara que la v2 cumple el objetivo sólo en parte. Tampoco dice qué hace hoy quien necesita corregir un campo mal detectado, que es justamente para lo que estaba la conversación, ahora que se quitó la edición manual. La única salida es la skill, por fuera del Studio.

> Veredicto: La propuesta lo dice en «Lo que no entra» (Word y la caja sin Claude) y pide «No mergear todavía». La tarea los lleva como pendientes abiertos (task.md, «Pendientes»: conversión de Word, conectar la caja con Claude). Es una v2 para validar, no la entrega del objetivo completo.

## DESCARTADO · media — Si el guardado falla a mitad de camino, queda un documento a medias

`files/src/store/studio.ts:98` · goldfish · riesgos

La plantilla, el mapper y el catálogo se suben uno detrás del otro, sin vuelta atrás. Si la plantilla se sube y el mapper falla, el ambiente queda con un documento sin mapper, o con la plantilla nueva y el mapper viejo si ya existía. Si fallan los ids del catálogo, queda un mapper que usa ids que el catálogo no tiene. En los dos casos el usuario sólo ve un toast de error, aunque el servicio ya cambió.

> Veredicto: Duplicado del 3.

## DESCARTADO · baja — Borrar ahora afecta a un solo ambiente: cambio de comportamiento no contado

`src/store/studio.ts:117` · goldfish · propuesta vs cambio

Antes, borrar un proyecto o documento lo hacía en develop y en producción a la vez. Ahora `deleteDocument` y `deleteProject` borran sólo en el ambiente elegido. La propuesta habla de lectura, escritura y Sincronizar, pero no del borrado. Si dos ambientes que antes se mantenían iguales empiezan a divergir, nadie va a esperar que haya que borrar dos veces.

> Veredicto: La propuesta lo cubre: «Todo se lee y se escribe sólo ahí» y «Sincronizar (que escribía en develop y producción a la vez)» se quita. Borrar es una escritura. Es cierto que en main se borraba en los dos ambientes (useEditorStore.ts:1377,1412 en origin/main), pero el cambio está contado.

## DESCARTADO · baja — Si no hay ambiente elegido, el Studio arranca en develop

`files/src/services/env.ts:41` · goldfish · riesgos

Cuando no hay nada en localStorage ni `VITE_PDF_MAPPER_TARGET`, `currentEnv` arranca en develop. Antes los builds tenían una configuración propia; ahora un build que no define `VITE_PDF_MAPPER_TARGET` lee y escribe en develop sin que nadie lo haya elegido. Además, la elección queda guardada en el navegador: quien pasó a producción una vez sigue en producción en cada sesión nueva, y sólo le queda el aviso de la confirmación al guardar.

> Veredicto: En main el valor por defecto también era develop (`PRIMARY = 'develop'`, api.ts:9 en origin/main), y además escribía en dev y en prod. En la v2, cada guardado fuera de local pide confirmación nombrando el ambiente, marcada como peligrosa en producción (studio.ts:90-96), y lo mismo pasar a producción (EnvStatus.vue:44).

---

## La descripción que se revisó

### v2 — documentos automáticos desde la referencia de la entidad

> **No mergear todavía.** Es la versión 2 del Studio, para validarla con el equipo. Si sirve, se pasa a `main`; si no,
> la v1 sigue igual.

### Qué cambia

Hoy armar un documento de firma es ubicar a mano cada campo sobre el PDF. En la v2 eso desaparece: se carga la
referencia que mandó la entidad y el Studio arma solo la plantilla y el mapper.

1. **Nuevo documento** (en un proyecto): se carga la referencia en PDF.
2. **Preparación**, que corre sola:
   - valida el PDF;
   - encuentra los campos;
   - arma la plantilla: el PDF original con los marcadores tapados, para que el diseño quede idéntico;
   - arma el mapper con la geometría que usa el servicio para escribir.
3. **Revisión página por página**, en tres vistas:
   - *Datos demo*: cómo quedaría lleno, con aviso de lo que no cabe en su espacio;
   - *Campos*: cada uno con su id;
   - *Plantilla*: vacía.

   A la derecha están los campos de la página y los ids que el catálogo no tiene. Abajo hay una caja para pedir
   cambios sobre esa página (todavía sin conectar).
4. **Guardar**: plantilla, mapper y los ids nuevos en el catálogo (sólo se agregan), en el ambiente elegido.

Lo que reconoce en la referencia:

| En la referencia | Qué campo sale |
|---|---|
| `[Marcador]` | texto |
| un blanco `____` | texto, nombrado por el rótulo que tiene al lado (también en columnas y en fechas partidas en dos renglones) |
| `[ ] Opción` / `( ) Opción` | casilla, agrupada por pregunta |
| una fila modelo `[Tabla.Columna]` | tabla, con las filas contadas en la cuadrícula |
| `[Firma…]` / `[Huella]` | zona de firma, que no es un dato |

El espacio de cada dato llega hasta lo próximo a su derecha (otro texto, la raya de un recuadro o el margen).

**Un documento guardado** se abre en sólo lectura, con «Generar con datos demo» (el PDF lleno por el servicio) y la
descarga de la plantilla y el mapper.

**Ambiente, uno a la vez.** Ahora cada ambiente tiene su VPN, así que se elige en la barra de abajo: Local, Develop o
Producción. Cada uno muestra su color, si contesta y qué VPN le falta. Todo se lee y se escribe sólo ahí. Pasar a
producción pide confirmación, y guardar fuera de local también.

**Se quita** el editor manual:
- ubicar campos, guías, tablas a mano y deshacer;
- importar y «Sincronizar» (que escribía en develop y producción a la vez);
- las copias locales en el navegador: el servicio es la única fuente de verdad.

### Para ubicar campos con Claude

`skills/pdf-template/` trae dos herramientas en las coordenadas del mapper:
- `layout.py` da el plano de una página: renglones, rayas y lugares donde va un dato, con la geometría lista.
- `grid.py` dibuja la página con una cuadrícula numerada y el mapper encima.

### Cómo se probó

Contra un `pdf-mapper-service` local, con el catálogo de develop copiado. Se usaron tres referencias de prueba armadas a
propósito (entidad ficticia: un formulario por recuadros, un plan de pagos y un pagaré) y los T&C reales de una
entidad. Las tres de prueba se guardaron y se generaron con el servicio:

| Documento | Detectado | Generado con datos de ejemplo |
|---|---|---|
| Formulario de vinculación (2 páginas) | 34 de texto, 9 grupos de casillas, 2 zonas de firma | cada dato en su recuadro, la X dentro de cada casilla, el id nuevo agregado al catálogo |
| Plan de pagos | 9 de texto y la tabla `payment_plan` (8 columnas del catálogo y 1 nueva, 12 filas) | la tabla con sus 12 filas |
| Pagaré | 24 blancos nombrados por su rótulo, 1 casilla | los 25 blancos llenos, también los de las dos firmas |
| T&C reales (4 páginas) | 19 campos, los mismos del mapa hecho a mano | — (no se guardó) |

`npm run build` pasa.

### Lo que no entra

- Word: no hay conversión a PDF todavía (la preparación lo dice y se detiene).
- La caja de cada página no habla con Claude todavía.
- Una raya de firma dibujada como línea, no con `____`, no se reconoce como zona de firma.
- Un marcador que en la referencia ya se sale de su recuadro deja un espacio donde el dato no cabe: se avisa en la
  revisión, no se corrige solo.

### Ojo al validar

- Los documentos de la v1 no se tocan: se ven en sólo lectura. Lo que alguien tenga guardado sólo en su navegador (sin
  sincronizar) no aparece en la v2.
- Guardar escribe en el servicio del ambiente elegido: para probar, Local o Develop.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
