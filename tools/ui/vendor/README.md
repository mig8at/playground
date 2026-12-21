# tools/ui/vendor — las librerías de los HTML

Las librerías que puede enlazar un HTML de los artifacts (decisión de Miguel, 2026-12-21). Viven en el repo, sin CDN:
andan sin red, no se rompen si un CDN cambia (los diagramas de Shopify y VTEX nunca se dibujaron porque su script daba
404) y no le avisan a nadie de afuera qué se está abriendo. El tablero las sirve en `http://localhost:8787/ui/vendor/`
(sólo `.js`, `.css` y `.png`; `tablero/server/cmd/web/main.go`), y `../charts.js` las pinta con el tema.

| librería | versión | archivo | para qué |
|---|---|---|---|
| Apache ECharts | 6.1.0 | `echarts.min.js` (1,1 MB) | gráficas: barras, líneas, tortas, embudos, sankey, medidores, mapas de calor |
| Mermaid | 13.0.0 | `mermaid.min.js` (2,7 MB) | diagramas escritos como texto: secuencias, flujos, estados |
| D3 | 7.9.2 | `d3.min.js` (0,3 MB) | lo que ninguna gráfica hecha trae |
| Leaflet | 1.9.4 | `leaflet/leaflet.js`, `leaflet.css` e `images/` | mapas; las teselas vienen de OpenStreetMap y piden internet |

Cada una con su licencia al lado (`LICENSE.<nombre>`: ECharts Apache-2.0, Mermaid MIT, D3 ISC, Leaflet BSD-2).

**Cada HTML enlaza sólo la que usa**, y `charts.js` después: Mermaid sola pesa 2,7 MB, y cargarla en todos haría
tardar a los que no tienen un diagrama. Cómo se usan: `tools/ui/CLAUDE.md` §«Las librerías».

**No se suma otra que haga lo mismo** (Chart.js o ApexCharts además de ECharts): dos librerías de gráficas terminan en
dos estilos. Tampoco un template de admin entero (AdminLTE y parecidos): trae su CSS y pelea con el tema.

## Actualizar una

Se bajan del registro de npm con su nombre y versión exactos, y se copia el archivo armado de `dist/`:

```sh
cd "$(mktemp -d)" && npm pack echarts@<versión> && tar -xzf echarts-<versión>.tgz
cp package/dist/echarts.min.js ~/Desktop/CREDITOP/my-tools/tools/ui/vendor/
```

Después: la versión en esta tabla y en las dos muestras (`tablero/tasks/tablero/artifacts/libreria-*.html`), y
`node tools/ui/deck-fit.mjs` sobre las presentaciones que la usan. Se sirve con `cache-control: max-age=86400`:
un HTML abierto puede seguir con la vieja hasta un día, o hasta recargar sin caché.
