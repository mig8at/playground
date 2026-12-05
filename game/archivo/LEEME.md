# archivo/ · lo que mycity ya no usa

El 2026-12-05 Miguel pidió: «mete todo lo que no vamos a usar en una carpeta y luego hacemos un push; luego, en otro paso, borramos
todo lo que no usamos y nos quedamos sólo con lo que hemos estado acotando: menos código, más fácil de mantener y mejorar, sin tanto
ruido». Esto es la primera mitad. Cada archivo está con la ruta que tenía en `game/` (`archivo/src/lib/traffic3d.js` era
`src/lib/traffic3d.js`), así los imports entre ellos siguen apuntando bien. **Nada de aquí se carga en el juego ni corre en las pruebas.**

`before/` es otra cosa: el juego de policías y ladrones, archivado el 2026-11-22.

## Qué hay y por qué salió

Sigue la decisión del 2026-12-03: el primer producto es la ciudad pintada, el jugador es un cubo, los carros sólo en el concesionario, y lo
viejo (la gente simulada, el tráfico, la ropa) se quita o se aísla.

| tema | archivos |
|---|---|
| tráfico de la calle | `src/lib/traffic3d.js`, `src/lib/cabina3d.js`, `src/engine/trafico.js`, `transito.js`, `carriles3d.js`, `lineas.js`, `monte.js`, `peatones.js`, `src/views/TraficoView.vue` (/trafico) |
| subirse al bus y al techo de un vehículo | `src/views/demo/bus.js`, `src/views/demo/encima.js` |
| gente simulada | `src/lib/citizens3d.js` (la gente de la calle y de la isla), `src/lib/indoor3d.js` (la gente de adentro), `src/lib/mundo/peatones.js` (la grilla por donde caminaban) |
| personajes y ropa | `src/lib/characters3d.js`, `src/lib/personajes3d.js`, `src/lib/ropa.js`, `src/engine/vestuario.js`, `src/components/MunecoVista.vue`, las cuatro vistas `/prototipo-*` |
| sus pruebas | `harness/pruebas/validar-{trafico,transito,transito3d,peatones,doblar,lineas,monte,flota,cabina,abordo,encima,gente-oculta,personajes}.mjs` |

Antes de mover se midió que nada de esto corre dentro de `generateBlueprint` ni gasta su azar: la huella del plano (lotes, pisos,
cuartos, puertas, ventanas, apartamentos) de las ciudades 1 a 3 sale idéntica antes y después.

## Lo que quedó cortado en lo vivo (para el paso de borrar)

Para que este paso fuera sólo mover, en lo que sigue vivo quedaron restos que ya no hacen nada; se borran en el paso siguiente:

- `crowd`, `traffic`, `folk` e `indoor` quedan en `null` (`views/demo/carga.js`) y todavía los nombran, con `?.`: `views/demo/oculto.js`,
  `mira.js` (el rayo a los vehículos de la calle), `luz.js`, `taller.js` (la rama del bus), los getters de `DemoView.vue` y `__demo`, y los
  ganchos de la isla para la gente (`island.portal/jardin/visita/sueloCasa/bloqueo/spot` en `carga.js`).
- `lib/autos3d.js` todavía arma el taxi, la patrulla y el bus (con `engine/cabina.js` para el bus por dentro); los salones sólo muestran
  los carros del catálogo. Al borrarlos, `cabina.js` también puede salir.
- `characters`, `carModels` y `GENTE_DETALLE` en `DemoView.vue`; `vivienda3d.visita` y `sitting3d` (eran para la gente).
- `validar-taller.mjs` prueba el bus sólo si hay uno en la calle (ya no hay): falta reescribir esa parte para pintar tu propio carro.
- El ascensor (`ASCENSOR.on` apagado): sus ramas en `blueprint.js`, `plano/plantas.js`, `town3d.js`, `mundo/edificios.js` y otros.
- Los edificios públicos: recetas y ramas que el generador ya no usa (`plano/catalogo.js`, `plantas.js`, `muebles.js`, `medidas.js`,
  `drawPlan.js`, `town3d.js`, `objetos3d.js`).
- Sueltos desde antes: `src/engine/aterrizaje.js` y `volumenes.js` (sólo los importan `validar-ubicacion` y `validar-ciudad`) y
  `cuartos-minimos.json`.

## Lo que no se tocó: decide Miguel

- Los animales (`lib/animals3d.js`): se cargan al abrir la ciudad, unos 40 MB.
- Sentarse, acostarse y abrir ventanas (`lib/acciones3d.js`): funciona con el cubo; abrir una ventana cambia lo que se ve por los portales.
- Los paraderos de bus del plano (`engine/equipamiento.js`): quitarlos corre la ciudad (hidrantes, canecas, aparecer).
- La mesa de los autos (`/autos`): herramienta para los modelos del concesionario; también muestra taxi, patrulla y bus.
