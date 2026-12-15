---
name: goldfish
description: El paso previo a publicar un PR en un repo real (legacy-backend, frontend-monorepo, legacy-application…): pasar la rama por Goldfish (Elephant-Goldfish) con `make goldfish-check`. Usala cuando la rama esté lista y antes de `gh pr create` o de pedirle a Miguel que lo abra; también cuando Miguel diga «pasalo por goldfish», «validalo antes de publicar» o pegue un PR de otro para revisar (`make goldfish-run PR=<url>`).
---

# goldfish · el paso previo a publicar

Quien escribió el cambio (vos, la sesión: sos el **elephant**) no lo valida solo. Goldfish lo pone delante de dos
revisores en frío que sólo ven la descripción, el diff y lo que pide la tarea, y después un elephant con el contexto
de my-tools le da veredicto a cada hallazgo contra el código. El método y sus trampas: `goldfish/CLAUDE.md`.

## El flujo

1. **Escribí la descripción del PR que vas a abrir** en un Markdown (en el scratchpad): la primera línea es el
   título; después, qué cambia y por qué, qué se tocó (rutas del repo) y cómo se comprobó (qué se midió y qué dio).
   Con las reglas de siempre: **sin nombrar herramientas internas** (harness, tablero, my-tools, playground, `make`…).
2. **Corré el chequeo** sobre la rama (la que tenga el clon si no decís otra), contra la base donde va el PR. **Decí
   siempre `BASE=`**: el valor por defecto es `main`, y los PRs no van a main. legacy-backend y frontend-monorepo →
   `qa` (`lab` si es del backoffice); legacy-application y los microservicios, que no tienen qa → `develop`:

       make goldfish-check REPO=legacy-backend GIT_BRANCH=feat/x DESC=<ruta al md> BASE=qa
       make goldfish-check REPO=frontend-monorepo GIT_BRANCH=fix/x DESC=<md> BASE=qa PROVE=1
       make goldfish-check REPO=merchant-gateways GIT_BRANCH=feat/y DESC=<md> BASE=develop

   Si por stderr sale `goldfish: ⚠ …` (la rama es una base, o la rama salió de otra base que la que pusiste), frená
   y corregí `GIT_BRANCH=` o `BASE=` antes de gastar los agentes: el diff que van a leer no es el tuyo.

   ¿Ya se validó esta rama? `make goldfish-runs REPO=… GIT_BRANCH=…` lista las validaciones hechas con sus veredictos, y
   `make goldfish-runs ID=<id>` muestra el informe de una (sin la app).

   Antes, si querés saber en segundos cuánto pesa la rama (sin agentes ni costo):
   `make goldfish-impact REPO=legacy-backend GIT_BRANCH=… BASE=qa`. Mide contra el `origin/<base>` que ya tiene el
   clon (no trae nada): la cabecera dice de qué commit y de qué día es. Es el mismo mapa de impacto que arma el
   chequeo: las trampas y las secciones de knowledge que tocan los archivos, cuántos archivos dependen de cada uno, sus
   arreglos en 90 días, migraciones y rutas, y qué vigilar después del despliegue.

   `PROVE=1` además lo comprueba corriendo con el harness en LOCAL: el clon se pone en ese commit (si ya está ahí no
   se mueve) y vuelve solo a su rama. Usalo cuando el cambio se pueda ejercitar en local; tarda más y gasta más.
   Corre unos minutos (3 agentes con `claude -p`, ~US$1–4 equivalentes del asiento): lanzalo en segundo plano.
3. **Leé el resumen** (stdout) y decidí con criterio, **sin ser estricto**. Arriba va el **impacto** (alto · medio ·
   bajo, con sus razones): no frena nada, dice dónde mirar con más cuidado y qué hacer después de mergear (releer
   knowledge, aplicar migraciones a mano, `bin/sentinel deploy`). El nivel está calibrado contra los arreglos que
   recibieron los PRs ya mergeados: «alto» (dos de: un archivo con 5+ arreglos recientes, uno del que dependen 15+,
   un cambio de 20+ archivos) es ~1 de cada 6 PRs y acierta bastante más que el promedio; tomalo en serio. Lo marcado
   «(no cambia el nivel)» es información, no riesgo.
   - «Para atender antes de publicar»: lo confirmado de ESTE cambio. Arreglalo, o corregí la descripción si el
     problema es que dice algo que el diff no hace.
   - «Para mirar»: depende de algo que no se ve leyendo. Decíselo a Miguel en una línea; no frena el PR.
   - «Fuera de alcance»: puede ser cierto, pero no es de esta tarea. **No lo arregles**: a lo sumo, una línea en el
     cierre por si vale una tarea aparte.
   - Si el resumen dice «Nada para atender», se puede publicar.
   - Cada hallazgo trae sus citas. **«⚠ la cita del revisor no está en el código»** quiere decir que el goldfish citó
     una línea que no existe donde dice: no le creas sin mirar. El elephant ya lo tuvo en cuenta al darle veredicto.
4. Si corregiste algo, no hace falta repetir el chequeo por un detalle. Si el cambio fue grande, commitealo y corré la
   **segunda vuelta**: el mismo comando con `RECHECK=1`. Revisa sólo los commits nuevos desde la validación anterior de
   la rama, más barato, y lista qué de lo que quedó abierto se atendió («Atendidos desde la vuelta anterior»).
5. **Publicar sigue siendo decisión de Miguel**: en los repos reales no se abre PR ni se pushea sin su permiso.

## Lo que no hace

- No comenta en GitHub, no aprueba, no pushea ni abre el PR.
- No reemplaza las pruebas de la tarea ni el criterio de Miguel: es una segunda mirada, en frío.
- El informe completo queda en `goldfish/.runs/<id>/report.md` y, si la rama es de una tarea, en sus `artifacts/`
  con un bloque en su pila.
