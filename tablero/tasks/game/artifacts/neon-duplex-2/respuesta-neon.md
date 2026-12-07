### 1. Diagnóstico: por qué pasa cada cosa (archivo y función)

#### A. Por qué en el corte del piso de la mansarda se ven muros oscuros derechos y buhardillas sueltas
Hay tres piezas que se combinan mal:

1. **No existe pared interior inclinada en los bordes con pendiente (`src/lib/duplex3d.js` → `duplexDeLote`, líneas 30–36):**
   En cada borde de la unidad (`bordesDe(u.rooms)`), si `enBorde(h, fija, a0, a1)` (es decir, `pendienteEn(B.mansarda, ...)` es `true`), `duplexDeLote` **no dibuja ninguna malla** (sólo agrega colisión `wallAny` a `DUPLEX3D.enrase = 0.6` m). Confía en que las piezas exteriores de `town3d.js` (`Roof_SlateCornice_Center`, `Roof_SlateCornice_Corner`, `BUHARDILLA_MODERNA`) hagan de pared interior. En cambio, en los lados sin pendiente (medianeras contra vecinos iguales o más altos), `town3d.js` (línea 370) pone `fs.plain` y `duplexDeLote` pone `muro(...)` derecho.
2. **El plano de recorte corta la cáscara exterior de pizarra (`src/views/demo/estudio.js` → `aplicarCapas`, y `src/lib/town3d.js` líneas 370–386):**
   `aplicarCapas` aplica un `THREE.Plane(new THREE.Vector3(0, -1, 0), raise + corte.value*3 + CORTE.alto)` que rebana la cubierta `Roof_4x4` y la parte superior de la mansarda. Lo que queda visible en el perímetro son las piezas exteriores del kit (`MI_Roof_Slate`), que son cáscaras de pizarra oscura modeladas mirando hacia afuera:
   - *(No tenemos el GLB ni el material de `MI_Roof_Slate` en los fragmentos enviados; el script `repro-2` lo mide directo).* Si `MI_Roof_Slate` es `FrontSide`, desde adentro sus caras desaparecen por *backface culling* y ves a través de ellas (el fondo oscuro `#393b40` del estudio o las fachadas/medianeras traseras); si es `DoubleSide` o tiene respaldo oscuro en la pieza del kit, ves la cara trasera oscura sin revestimiento interior.
   - Además, `estudio.js` fija `pisosEst.value = X.plan.lots[lote]?.floors || 0` (no suma la mansarda como piso extra en ese contador, aunque en `duplex3d.js` sus mallas tienen `f = L.floors`).
3. **La buhardilla moderna queda desconectada de la pendiente (`src/lib/downtown3d.js` → `buhardillaModerna`, líneas 229–237):**
   - `metal` se arma con 7 `BoxGeometry` (sólidos cerrados cuyas caras internas sí apuntan hacia adentro) y se recorta con `cortarPorPendiente(metal)`, que conserva sólo el lado exterior de la pendiente (`da >= 0` en el recorte Sutherland–Hodgman de la línea 218), **borrando toda continuación hacia el interior** y sin crear derrames/jambas que sellen la unión con la pendiente.
   - El alféizar inferior (`B(-.62,.62,.08,.16,-.35,.08)`) sólo entra hasta `z = -0.35`, mientras costados y techo van hasta `z = -0.95`.
   - `vidrio` (`B(-.5,.5,.16,2.47,-.045,-.03)`) queda casi a ras del borde exterior (`z ≈ 0`).
   - `kit.pieces[BUHARDILLA_MODERNA]` toma **sólo** `slate = de('MI_Roof_Slate')` de `Roof_SlateCornice_Window_1` (descartando cualquier otra parte de `base.parts`, como cornisa o respaldo, que sí tiene `Roof_SlateCornice_Center` al lado) y hereda el hueco de la buhardilla clásica (con frontón), que no coincide con la caja rectangular de `1.24 × 2.53 m`.
   - Por dentro, al no haber forro inclinado ni jambas interiores, las cajas sólidas de `metal` y `vidrio` flotan visualmente desprendidas de la pizarra.

#### B. Qué regla de `vacioYBarandas` deja el vacío chico (~10 % en un penthouse)
En `src/engine/duplex.js` → `vacioYBarandas` (líneas 146–164) y `escaleraCon`:

1. **`const mejor = buscar(true) || buscar(false)` (cortocircuito fatal):**
   `buscar(true)` exige que el rectángulo del vacío **contenga toda la escalera privada** (`huecos.every(...)`), pero **al mismo tiempo prohíbe incluir `llegCel`** (la casilla inmediata al final de la escalera) y prohíbe cruzar `top.core` (en `penthouse`, el núcleo del edificio no está en `qs`, así que `abajo(x,y)` es `undefined` y actúa como obstáculo).
   Además, `escaleraCon` (línea 51) ordena candidatos por `orilla` primero y **`a.fachada - b.fachada`** (es decir, prefiere poner la escalera **lejos de la fachada**, contra medianera o pasillo/núcleo).
   Resultado: `buscar(true)` casi siempre encuentra un rectángulo pequeño arrinconado junto a la escalera (p. ej. 3×4 = 12 m², donde 4 m² ya eran la propia escalera: ~8–12 % de un penthouse), **y al no devolver `null`, jamás se evalúa `buscar(false)`** ni un vacío grande sobre la sala junto a los ventanales.
2. **Ninguna preferencia por fachada ni tamaño mínimo proporcional:**
   `DUPLEX.vacio` sólo tiene `{lado: 3, piso: 6, max: .45}` (sin `min`, sin puntuar contacto con fachada). Además, `buscar(false)` prohíbe `pegado(x,y)` (el vacío ni siquiera puede tocar el costado de la escalera si no la encierra entera).
3. **Filtro de buhardillas con margen `±0.05` (`vacioYBarandas` línea 156):**
   `wx > U.x + x0 - .05 && wx < U.x + x1 + .05` en lotes de 1 sola casilla de fachada (6 m, única buhardilla centrada en `wx = 3.0`) bloquea tanto la mitad `0..3` como la `3..6` porque `±0.05` atrapa `3.0` en ambos lados.

#### C. Por qué el panel de la inmobiliaria muestra tabiques que no están en la ciudad y otro segundo piso
En `src/views/demo/inmobiliaria.js`:
- `modeloDepto(p, nivel)` (líneas 3–19) no usa el 3D de la ciudad: reconstruye las paredes desde `X.paredes` (el modelo de pintura, `MIRA_.deDepto` —archivo no incluido en el contexto—), que conserva trazos/dinteles o subdivisiones entre zonas del plano abierto que en `town3d.js` no se ven; además dibuja una escalera de cajas simples en vez de `OBJETOS.escalera_flotante`.
- `segundoPiso(p)` (líneas 31–54) fabrica a mano un segundo piso distinto al de la ciudad: barandas de vidrio (en la ciudad son `OBJETOS.baranda_entrepiso`), buhardillas como un muro plano vertical en `d = 0` de `0.9..2.1 m` **sin costados triangulares ni techo que las una a la pendiente** (en línea 46 hace `muro(a, a1, 0, .9)` y `muro(a, a1, 2.1, H)` en `f` y deja un hueco abierto de 1 m hasta `d = R` en los costados).

#### D. Dónde quedan retazos/columnas dentro de departamentos en el 3D de la ciudad
En `src/engine/duplex.js` → `abrirAbajo` (líneas 109–127) frente a `src/lib/town3d.js` (línea 395):
- `contornoDe(L)` (línea 183) devuelve `true` en **todo** el perímetro de `L.parts` (tanto fachada al aire como **medianera contra vecino**).
- `abrirAbajo` recorta cada vano `wide` por `DUPLEX.cara.fachada = 0.25` donde `enContorno(x, z)` es `true`, y descarta vanos si `q - p < pasoMin`.
- En `town3d.js` línea 395, `trim()` recorta los tabiques interiores sólo en `FACE = WALL_T - 0.01` (`0.19 m`) y **sólo donde `facadeAt` es `true`** (`lotAtCell < 0`, nunca en medianeras):
  1. **En medianeras:** `trim` no recorta nada, pero `abrirAbajo` recortó `0.25 m` → queda una **mocheta/columna saliente de 25 cm** de alto completo en cada ex-división que toca medianera.
  2. **En fachadas:** `0.25 - 0.19 = 0.06 m` → queda una **astilla de 5–6 cm** pegada a la fachada.
  3. **Tramos cortos entre zonas abiertas:** si `q - p < 0.20` tras restar `0.25 + 0.07` (o `0.25 + 0.25`), el vano se descarta y **queda un tabique entero** dentro del departamento.
- *(La única columna intencional en `town3d.js` línea 402 es el pilar de `21 × 21 cm` en el rincón interior de lotes en L, que sella la junta de las dos fachadas; no es división interna. Nota: el código que dibuja tabiques desde `lv.doors` en `town3d.js` y `unidades.js` no está en los fragmentos enviados, por lo que `repro-3` mide exactamente los restos producidos por `abrirAbajo`).*

---

### 2. Propuesta para cada pedido

#### (a) Doble altura grande, junto a la fachada y con entrepiso en balcón de una pieza
En `src/engine/duplex.js`:
- Actualizar `DUPLEX.vacio` a `{lado: 3, piso: 6, min: .25, max: .55}` (hasta 55 % de vacío para que arriba sea realmente un balcón/mezzanine mirando a la sala, apuntando a ≥ 25 % mínimo).
- Pasar `esFachada` (`fachadaDe(bp, L)`, ya disponible en `duplexDe`) a `vacioYBarandas`.
- Eliminar el cortocircuito `buscar(true) || buscar(false)` y la prohibición `(!conEscalera && pegado(x,y))` (tanto `barandas` en `duplex.js` como el `canto` en `duplex3d.js` ya operan sobre la unión `esc ∪ vacios`, así que un vacío adyacente a la escalera no pone baranda ni viga entre ellos).
- Evaluar todos los candidatos (`conEscalera` true y false) con un puntaje único que premie:
  1. **Área grande** (y bonificación fuerte por alcanzar `>= V.min * areaA`).
  2. **Contacto con fachada** (`enFachada > 0`, en metros de frente sobre los ventanales).
  3. A tamaño comparable, incluir la escalera (`conEscalera`) y caer sobre `sala`.
- Corregir el margen del filtro de buhardillas: usar el tramo `[w.x0, w.x1]` / `[w.y0, w.y1]` con tolerancia estricta (`-0.01`) en vez de `±0.05` sobre el centro, para no bloquear mitades de fachada de 6 m.

#### (b) Mansarda por dentro con pendiente y buhardillas unidas (ciudad y estudio)
La forma más limpia —y con impacto inmediato en **ciudad, estudio e inmobiliaria** sin cambiar la firma de `box(...)` en `town3d.js`— es resolverlo en las propias piezas del kit en `src/lib/downtown3d.js`:
1. **`Roof_SlateCornice_Center` y `Roof_SlateCornice_Corner`:** añadirles una parte interior (`MI_InteriorWall` / `#ece6da`, `FrontSide` mirando hacia adentro) paralela a la pendiente y desplazada `4 cm` hacia el interior (`z = -y * R/H - 0.04`). En `Roof_SlateCornice_Corner`, los dos faldones interiores cortados en limatesa a 45°.
2. **`buhardillaModerna(kit)`:**
   - Conservar las demás partes de `base.parts` que no sean la carpintería/vidrio de la ventana clásica (en vez de descartar todo salvo `MI_Roof_Slate`).
   - Llevar el alféizar de `metal` hasta `z = -0.95` igual que techo y costados para que `cortarPorPendiente(metal)` selle la base contra la teja.
   - Añadir la parte interior clara (`#ece6da`) con el hueco exacto de la ventana (`x ∈ [-0.56, 0.56], y ∈ [0.16, 2.55]`) **más las 4 caras de derrame/túnel interior** (2 cachetes triangulares laterales, dintel superior y antepecho inferior) que conectan el plano inclinado interior con el marco del vidrio (`z = -0.07`).
3. **En `estudio.js`:** contar la mansarda en `pisosEst.value` cuando el edificio tiene `L.duplex` (`floors + (L.duplex ? 1 : 0)`), para poder elegir explícitamente el corte del segundo piso del dúplex.

*(Nota honesta: el sitio exacto dentro de `downtown3d.js` donde se llama `buhardillaModerna(kit)` y la definición de `cortarPorPendiente` están fuera del fragmento enviado; en el diff añadimos `forroMansarda(kit)` junto a `buhardillaModerna` y asumimos —como muestra `buhardillaModerna` con `z ∈ [-0.95, 0.06]`— que en el espacio local de esas piezas `+z` mira hacia afuera y `-z` hacia adentro. `repro-2` lo comprueba directamente sobre los GLB reales).*

#### (c) Panel de la inmobiliaria con el 3D real de la ciudad recortado al departamento
En `src/views/demo/inmobiliaria.js`, reemplazar `modeloDepto` y eliminar `segundoPiso`:
- Construir el lote aislado exactamente igual que `estudio.js` → `mundoDeLote`: `buildWorld(X.city, {plan: PM, vacio, solo: new Set([p.lote]), downtown: X.downtown, nature: X.nature, furniture: null, arboles: false, mobiliario: false})` (usando `PM = X.plan.entero || X.plan` por si el plano activo es cascarón) + `w.armarInterior(p.lote, {pisos})` con `pisos = nivel === 1 ? new Set([p.piso, p.piso + 1]) : new Set([p.piso])`.
- Filtrar lo ajeno al lote (igual que `mundoDeLote`: fuera `suelo*` y lo que no interseca la caja del lote).
- **Recortar al volumen exacto del departamento con 6 `THREE.Plane` en `material.clippingPlanes`** (clonando los materiales de las mallas del grupo para no mutar materiales compartidos del kit `downtown`, y liberándolos en `dispose`):
  - En planta: bounding box de los cuartos del depto (`qs` + `u.rooms` si es dúplex), con margen `+0.26 m` en bordes de fachada (conserva ventanales y mansarda) y `+0.08 m` en bordes interiores (conserva la pared propia sin meter el vecino).
  - En altura: `yMin = raise + p.piso*3 - 0.12`, `yMax = raise + (p.piso + (DX && nivel === 1 ? 1 : 0))*3 + 2.70` (destapa la losa de arriba en nivel 0, y destapa `Roof_4x4` dejando ver pendiente, buhardillas, barandas y doble altura en nivel 1).
- *(Nota: el `WebGLRenderer` del visor de la inmobiliaria —fuera del fragmento enviado— debe tener `renderer.localClippingEnabled = true`. Si un departamento en L comparte piso con otro vecino en el recoveco de su bounding box, una mejora posterior es ocultar las cajas de `interior` que no pertenezcan a `qs` antes del recorte).*

#### (d) Eliminar mochetas y retazos dentro de departamentos en el 3D
En `src/engine/duplex.js`:
- Ajustar `DUPLEX.cara.fachada` de `0.25` a `0.19` (igual a `FACE = WALL_T - 0.01` en `town3d.js`).
- En `abrirAbajo`, recibir/usar `enFachada` (contorno al aire libre) en vez de todo `enContorno`:
  - Contra **fachada al aire**: `DUPLEX.cara.fachada` (`0.19`).
  - Contra **medianera** (otro lote al lado): `0` (o `DUPLEX.cara.tabique` sólo si `muroEn`, nunca `0.25`).
  - En departamentos abiertos (`pasoMin <= DUPLEX.pasoLibre`), si un tramo entre dos cuartos abiertos de la misma unidad queda más corto que `pasoMin` tras el recorte, **no descartarlo**: abrir el vano completo `[c.p0, c.q0]` para que jamás quede un tabique interno suelto.

---

### 3. Scripts de reproducción (ejecutar desde `game/` con `node repro-N.mjs`)

#### `repro-1-doble-altura.mjs` (mide fracción de doble altura y contacto con fachada)
```js
// Mide la doble altura de los dúplex (fracción del área de arriba y contacto con fachada).
// Falla (exit 1) si algún dúplex queda bajo MIN_FRAC o sin dar a fachada teniendo fachada.
import {generateBlueprint} from './src/engine/blueprint.js';
import {pendienteEn} from './src/engine/techos.js';

const SEEDS = [1, 2, 3, 4, 5], TEAM = 3, MIN_FRAC = 0.25;
const bajos = [], sinFachada = [];
let total = 0, fracs = [];

const tocaFachada = (L, v) => {
 if (!L.mansarda) return false;
 for (let x = v.x + .5; x < v.x + v.w; x++) if (pendienteEn(L.mansarda, x, v.y) || pendienteEn(L.mansarda, x, v.y + v.h)) return true;
 for (let z = v.y + .5; z < v.y + v.h; z++) if (pendienteEn(L.mansarda, v.x, z) || pendienteEn(L.mansarda, v.x + v.w, z)) return true;
 return false;
};

for (const seed of SEEDS) {
 const bp = generateBlueprint({seed, team: TEAM});
 for (const L of bp.lots) {
  if (!L.duplex) continue;
  for (const u of L.duplex.unidades) {
   total++;
   const areaArriba = u.rooms.reduce((t, q) => t + q.w * q.h, 0);
   const areaVacio = (u.vacios || []).reduce((t, v) => t + v.w * v.h, 0);
   const frac = areaArriba ? areaVacio / areaArriba : 0;
   fracs.push(frac);
   const enFach = (u.vacios || []).some(v => tocaFachada(L, v));
   const tieneFach = u.rooms.some(q => tocaFachada(L, q));
   const caso = {seed, lote: L.id, u: u.n, penthouse: !!L.duplex.penthouse, areaArriba, areaVacio, frac: +(frac * 100).toFixed(1), enFach, conEsc: !!u.vacios?.[0]?.conEscalera};
   if (frac < MIN_FRAC - 1e-6) bajos.push(caso);
   if (tieneFach && areaVacio > 0 && !enFach) sinFachada.push(caso);
  }
 }
}
fracs.sort((a, b) => a - b);
const med = fracs[Math.floor(fracs.length / 2)] || 0;
console.log(`dúplex: ${total} · fracción vacío min=${((fracs[0]||0)*100).toFixed(1)}% mediana=${(med*100).toFixed(1)}% max=${((fracs.at(-1)||0)*100).toFixed(1)}%`);
console.log(`bajo ${MIN_FRAC*100}%: ${bajos.length} · sin tocar fachada: ${sinFachada.length}`);
for (const c of bajos.slice(0, 6)) console.log('  chico:', JSON.stringify(c));
for (const c of sinFachada.slice(0, 4)) console.log('  sin fachada:', JSON.stringify(c));
if (bajos.length || sinFachada.length) process.exit(1);
```

#### `repro-2-mansarda-buhardillas.mjs` (comprueba falta de cara interior en mansarda y unión de `BUHARDILLA_MODERNA`)
```js
// Comprueba en el 3D real si las piezas de mansarda tienen revestimiento interior inclinado
// (normales mirando hacia -z) y si BUHARDILLA_MODERNA tiene forro/derrame interior unido a la pendiente.
// Falla (exit 1) si faltan caras interiores o si duplexDeLote deja la pendiente sin cara interior.
await import('./harness/pruebas/sin-pantalla.mjs');
await import('./harness/pruebas/node-model-env.mjs');
const THREE = await import('three');
const {loadDowntown, BUHARDILLA_MODERNA} = await import('./src/lib/downtown3d.js');
const {generateBlueprint} = await import('./src/engine/blueprint.js');
const {duplexDeLote} = await import('./src/lib/duplex3d.js');
const {bordesDe} = await import('./src/engine/duplex.js');
const {pendienteEn} = await import('./src/engine/techos.js');

const fallas = [];
const kit = await loadDowntown();
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();

function contarCarasInteriores(piece, soloClaras = false) {
 let tris = 0, haciaAdentro = 0;
 for (const p of piece?.parts || []) {
  if (!p?.geo) continue;
  const esClara = p.mat === 'MI_InteriorWall' || (p.color && p.color.r > .8 && p.color.g > .8 && p.color.b > .75);
  if (soloClaras && !esClara) continue;
  const pos = p.geo.getAttribute('position'), idx = p.geo.getIndex();
  const count = idx ? idx.count : pos.count;
  for (let i = 0; i < count; i += 3) {
   const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
   a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
   n.crossVectors(b.sub(a), c.sub(a)).normalize();
   tris++;
   if (n.z < -0.2 || n.x < -0.2) haciaAdentro++;
  }
 }
 return {tris, haciaAdentro};
}

for (const nombre of ['Roof_SlateCornice_Center', 'Roof_SlateCornice_Corner', BUHARDILLA_MODERNA]) {
 const pz = kit.pieces[nombre];
 if (!pz) { fallas.push(`falta pieza ${nombre}`); continue; }
 const todas = contarCarasInteriores(pz, false);
 const claras = contarCarasInteriores(pz, true);
 console.log(`${nombre}: parts=[${pz.parts.map(p => p.mat).join(',')}] · tris=${todas.tris} · clarasAdentro=${claras.haciaAdentro}`);
 if (claras.haciaAdentro === 0) fallas.push(`${nombre} no tiene revestimiento interior inclinado (claras mirando adentro = 0)`);
}

// También verificar en BUHARDILLA_MODERNA que el alféizar metálico llegue hasta la pendiente (z <= -0.85) y tenga derrame
const buh = kit.pieces[BUHARDILLA_MODERNA];
const base = kit.pieces['Roof_SlateCornice_Window_1'];
if (buh && base) {
 const extraBase = base.parts.filter(p => p.mat !== 'MI_Roof_Slate' && p.mat !== 'MI_Glass');
 const tieneInterior = buh.parts.some(p => p.mat === 'MI_InteriorWall');
 if (!tieneInterior) fallas.push(`${BUHARDILLA_MODERNA} sin jamba/revestimiento interior (MI_InteriorWall)`);
 console.log(`Roof_SlateCornice_Window_1 parts=[${base.parts.map(p => p.mat).join(',')}] (extra no-slate: ${extraBase.length})`);
}

// Verificar que duplexDeLote tampoco genera geometría en bordes con pendiente
const bp = generateBlueprint({seed: 1, team: 3});
const L = bp.lots.find(l => l.duplex);
if (L) {
 const cajas = [];
 duplexDeLote(L, {h: L.floors * 3, floors: L.floors}, {box: (...args) => cajas.push(args), wallAny: () => {}});
 const bordesPend = bordesDe(L.duplex.unidades[0].rooms).filter(b => pendienteEn(L.mansarda, b.h ? (b.a0 + b.a1) / 2 : b.fija, b.h ? b.fija : (b.a0 + b.a1) / 2));
 console.log(`lote ${L.id}: bordes con pendiente=${bordesPend.length}, cajas duplex3d=${cajas.length} (ninguna sobre pendiente si el forro no está en el kit)`);
}

for (const f of fallas) console.log('FALLA:', f);
if (fallas.length) process.exit(1);
```

#### `repro-3-retazos-interiores.mjs` (detecta mochetas de 25 cm en medianeras, astillas en fachada y tabiques sueltos dentro de deptos)
```js
// Detecta restos de pared/mochetas que abrirAbajo deja dentro de departamentos abiertos:
//  - resto > 0.01 m contra medianera (donde town3d trim NO recorta, dejando pilastra de 25 cm);
//  - resto > 0.20 m contra fachada (sobresale de FACE = WALL_T - 0.01 = 0.19 m);
//  - segmento compartido entre cuartos abiertos del mismo depto sin vano wide.
import {generateBlueprint} from './src/engine/blueprint.js';
import {CELL} from './src/engine/veredas.js';

const SEEDS = [1, 2, 3], TEAM = 3;
const fallas = {medianera: [], fachada: [], sinVano: []};

for (const seed of SEEDS) {
 const bp = generateBlueprint({seed, team: TEAM});
 const own = new Map();
 bp.lots.forEach((L, i) => {
  for (const p of L.parts || [])
   for (let y = p.y / CELL; y < (p.y + p.h) / CELL; y++)
    for (let x = p.x / CELL; x < (p.x + p.w) / CELL; x++) own.set(`${x},${y}`, i);
 });
 const enOtroLote = (L, x, z) => {
  const i = own.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
  return i != null && bp.lots[i].id !== L.id;
 };
 const tocaMedianera = (L, x, z) => [[.1,0],[-.1,0],[0,.1],[0,-.1]].some(([dx,dz]) => enOtroLote(L, x + dx, z + dz));
 const tocaAire = (L, x, z) => [[.1,0],[-.1,0],[0,.1],[0,-.1]].some(([dx,dz]) => own.get(`${Math.floor((x+dx)/CELL)},${Math.floor((z+dz)/CELL)}`) == null);

 for (const L of bp.lots) for (let f = 0; f < (L.levels || []).length; f++) {
  const lv = L.levels[f];
  for (const u of lv.units || []) {
   const ab = lv.rooms.filter(q => q.unit === u.n && q.type !== 'bano');
   for (let i = 0; i < ab.length; i++) for (let j = i + 1; j < ab.length; j++) {
    const a = ab[i], b = ab[j];
    for (const [h, fa, fb, a0, a1, b0, b1] of [
     [true, a.y + a.h, b.y, a.x, a.x + a.w, b.x, b.x + b.w],
     [true, b.y + b.h, a.y, a.x, a.x + a.w, b.x, b.x + b.w],
     [false, a.x + a.w, b.x, a.y, a.y + a.h, b.y, b.y + b.h],
     [false, b.x + b.w, a.x, a.y, a.y + a.h, b.y, b.y + b.h]
    ]) {
     if (Math.abs(fa - fb) > .05) continue;
     const p0 = Math.max(a0, b0), q0 = Math.min(a1, b1);
     if (q0 - p0 <= .05) continue;
     const ws = (lv.doors || []).filter(d => d.wide && (h
      ? Math.abs(d.y0 - fa) < .05 && Math.abs(d.y1 - fa) < .05 && Math.min(Math.max(d.x0, d.x1), q0) - Math.max(Math.min(d.x0, d.x1), p0) > .01
      : Math.abs(d.x0 - fa) < .05 && Math.abs(d.x1 - fa) < .05 && Math.min(Math.max(d.y0, d.y1), q0) - Math.max(Math.min(d.y0, d.y1), p0) > .01));
     if (!ws.length) { fallas.sinVano.push({seed, lote: L.id, f, u: u.n, len: +(q0 - p0).toFixed(2)}); continue; }
     const lo = Math.min(...ws.map(d => h ? Math.min(d.x0, d.x1) : Math.min(d.y0, d.y1)));
     const hi = Math.max(...ws.map(d => h ? Math.max(d.x0, d.x1) : Math.max(d.y0, d.y1)));
     for (const [t, resto] of [[p0, lo - p0], [q0, q0 - hi]]) {
      if (resto <= .01) continue;
      const [x, z] = h ? [t, fa] : [fa, t];
      if (tocaMedianera(L, x, z) && resto > .08) fallas.medianera.push({seed, lote: L.id, f, u: u.n, resto: +resto.toFixed(2)});
      else if (tocaAire(L, x, z) && resto > .20) fallas.fachada.push({seed, lote: L.id, f, u: u.n, resto: +resto.toFixed(2)});
     }
    }
   }
  }
 }
}
console.log(`retazos en medianera (>8cm): ${fallas.medianera.length} · en fachada (>20cm): ${fallas.fachada.length} · tabiques sin vano: ${fallas.sinVano.length}`);
for (const [k, v] of Object.entries(fallas)) if (v.length) console.log(`  ej ${k}:`, JSON.stringify(v.slice(0, 3)));
if (fallas.medianera.length || fallas.fachada.length || fallas.sinVano.length) process.exit(1);
```

#### `repro-4-panel-inmobiliaria.mjs` (verifica que el panel aún reconstruye a mano y que `buildWorld` aislado funciona)
```js
// Comprueba: (1) si inmobiliaria.js sigue reconstruyendo a mano con X.paredes / segundoPiso
// en vez de usar buildWorld; (2) que buildWorld(solo) + armarInterior construye el dúplex real en aislado.
import fs from 'node:fs';
await import('./harness/pruebas/sin-pantalla.mjs');
await import('./harness/pruebas/node-model-env.mjs');
const {generateBlueprint} = await import('./src/engine/blueprint.js');
const {buildWorld} = await import('./src/lib/world3d.js');
const {loadDowntown} = await import('./src/lib/downtown3d.js');
const {CELL} = await import('./src/engine/veredas.js');

const src = fs.readFileSync('./src/views/demo/inmobiliaria.js', 'utf8');
const fallas = [];
if (/function\s+segundoPiso\b/.test(src)) fallas.push('inmobiliaria.js todavía tiene segundoPiso() reconstruido con cajas');
if (/modeloDepto[\s\S]{0,600}X\.paredes/.test(src)) fallas.push('modeloDepto() todavía dibuja X.paredes en vez de buildWorld');

// Comprobar que el reemplazo (buildWorld con solo + armarInterior) arma un dúplex real sin error
const bp = generateBlueprint({seed: 1, team: 3});
const L = bp.lots.find(l => l.duplex);
const vacio = new Uint8Array(bp.map.W * bp.map.H).fill(1);
for (const p of L.parts) for (let y = p.y / CELL; y < (p.y + p.h) / CELL; y++) for (let x = p.x / CELL; x < (p.x + p.w) / CELL; x++) vacio[y * bp.map.W + x] = 0;
const downtown = await loadDowntown();
const w = buildWorld(bp.map, {plan: bp, vacio, solo: new Set([L.id]), downtown, nature: null, furniture: null, arboles: false, mobiliario: false});
const int = w.armarInterior?.(L.id, {pisos: new Set([L.floors - 1, L.floors])});
let mallas = 0;
w.group.traverse(o => { if (o.isMesh || o.isInstancedMesh || o.isBatchedMesh) mallas++; });
int?.group?.traverse(o => { if (o.isMesh || o.isInstancedMesh || o.isBatchedMesh) mallas++; });
console.log(`lote dúplex ${L.id} aislado con buildWorld: ${mallas} mallas (interior=${!!int})`);
int?.dispose?.(); w.dispose?.();
if (!int || !mallas) fallas.push('buildWorld aislado no armó el interior del dúplex');

for (const f of fallas) console.log('FALLA:', f);
if (fallas.length) process.exit(1);
```

---

### 4. Cambios (diffs unificados) y resultado esperado de los scripts

#### Diff 1: `src/engine/duplex.js` (doble altura grande junto a fachada + eliminar mochetas de 25 cm)
```diff
--- a/src/engine/duplex.js
+++ b/src/engine/duplex.js
@@ -20,7 +20,7 @@
 // su gusto»): un departamento no lleva baño (ni sus paredes ni sus aparatos) ni mesón. En true vuelve lo de antes: un baño —el más
 // grande, cerrado— y una cocina —la más grande con mesón—.
 export const VIVIENDA={bano:false,cocina:false};
-export const DUPLEX={aire:2.1,cabeza:2,escalera:{ancho:1,largo:4,peldanos:15},corta:{ancho:1,largo:3,peldanos:12},cerrados:['bano'],cara:{fachada:.25,tabique:.07},pasoMin:1.3,/* (pasoLibre: en el apartamento entregado y en la planta libre no hay puertas que pasar, sólo muro que sobra: se abre todo lo que comparten dos zonas desde 20 cm —Miguel, 2026-12-01: «no le veo sentido a esas divisiones»—; con pasoMin quedaban retazos de 1 m) */pasoLibre:.2,penthouse:{max:450},isla:{paso:1.1,libre:1,largo:2.4,hondo:.9},ventana:'ventanal',/* (2026-11-24, Miguel: «las ventanas a lo alto no son muy realistas: normalmente el piso hace que las ventanas estén más alejadas del piso» —el vidrio entero iba de 6 cm a 2,7 m y quedaba pegado a la vidriera de abajo—: el ventanal, con antepecho de 0,9 m) */arranque:1,vacio:{lado:3,piso:6,max:.45},otros:['dormitorio','hall'],paso:1,cuartos:['sala_cocina','sala','estudio','comedor']};
+export const DUPLEX={aire:2.1,cabeza:2,escalera:{ancho:1,largo:4,peldanos:15},corta:{ancho:1,largo:3,peldanos:12},cerrados:['bano'],cara:{fachada:.19,tabique:.07},pasoMin:1.3,/* (pasoLibre: en el apartamento entregado y en la planta libre no hay puertas que pasar, sólo muro que sobra: se abre todo lo que comparten dos zonas desde 20 cm —Miguel, 2026-12-01: «no le veo sentido a esas divisiones»—; con pasoMin quedaban retazos de 1 m) */pasoLibre:.2,penthouse:{max:450},isla:{paso:1.1,libre:1,largo:2.4,hondo:.9},ventana:'ventanal',/* (2026-11-24, Miguel: «las ventanas a lo alto no son muy realistas: normalmente el piso hace que las ventanas estén más alejadas del piso» —el vidrio entero iba de 6 cm a 2,7 m y quedaba pegado a la vidriera de abajo—: el ventanal, con antepecho de 0,9 m) */arranque:1,vacio:{lado:3,piso:6,min:.25,max:.55},otros:['dormitorio','hall'],paso:1,cuartos:['sala_cocina','sala','estudio','comedor']};
 const pisa=(a,b,t=.01)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>t&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>t;
 const dentro=(a,b,t=.01)=>a.x>=b.x-t&&a.y>=b.y-t&&a.x+a.w<=b.x+b.w+t&&a.y+a.h<=b.y+b.h+t;
 
@@ -117,11 +117,12 @@
   return false;};
- const cara=(c,t)=>{const [x,z]=c.h?[t,c.at]:[c.at,t];if(enContorno(x,z))return DUPLEX.cara.fachada;return muroEn(c.h,c.at,t)?DUPLEX.cara.tabique:0;};
+ // (enContorno sólo aplica donde hay fachada al aire; contra medianera town3d no hace trim y .25 dejaba mochetas de 25 cm)
+ const cara=(c,t)=>{const [x,z]=c.h?[t,c.at]:[c.at,t];if(enContorno(x,z))return DUPLEX.cara.fachada;return muroEn(c.h,c.at,t)?DUPLEX.cara.tabique:0;};
  const armar=()=>{
   const base=crudos.map(c=>({...c,p0:c.p,q0:c.q}));
   vigentes=base;
-  for(let vuelta=0;vuelta<8;vuelta++){const nuevos=[];for(const c of base){const p=c.p0+cara(c,c.p0),q=c.q0-cara(c,c.q0);if(q-p>=pasoMin-1e-6)nuevos.push({...c,p,q});}
+  for(let vuelta=0;vuelta<8;vuelta++){const nuevos=[];for(const c of base){const p=c.p0+cara(c,c.p0),q=c.q0-cara(c,c.q0);if(q-p>=pasoMin-1e-6)nuevos.push({...c,p,q});else if(pasoMin<=DUPLEX.pasoLibre)nuevos.push({...c,p:c.p0,q:c.q0});}
    const igual=nuevos.length===vigentes.length&&nuevos.every((c,i)=>c===vigentes[i]||Math.abs(c.p-vigentes[i].p)<1e-6&&Math.abs(c.q-vigentes[i].q)<1e-6&&c.p0===vigentes[i].p0);vigentes=nuevos;if(igual)break;}
   lv.doors=[...doors,...vigentes.map(c=>c.h?{x0:c.p,y0:c.at,x1:c.q,y1:c.at,a:c.a,b:c.b,wide:true,hoja:false,abierta:true}:{x0:c.at,y0:c.p,x1:c.at,y1:c.q,a:c.a,b:c.b,wide:true,hoja:false,abierta:true})];};
  armar();
@@ -137,7 +138,7 @@
 // están en metros enteros). La baranda va en cada borde entre el piso de arriba y un hueco —el vacío o la escalera—, menos
 // la llegada; contra un muro —el borde del departamento, un cuarto de arriba— no hace falta.
-function vacioYBarandas(lv,qs,U,esc,arriba){const V=DUPLEX.vacio,W=Math.round(U.w),H=Math.round(U.h),k=(x,y)=>y*W+x,cel=new Array(W*H).fill('piso');
+function vacioYBarandas(lv,qs,U,esc,arriba,esFachada=()=>false){const V=DUPLEX.vacio,W=Math.round(U.w),H=Math.round(U.h),k=(x,y)=>y*W+x,cel=new Array(W*H).fill('piso');
  const en=(r,x,y)=>x+.5>r.x&&x+.5<r.x+r.w&&y+.5>r.y&&y+.5<r.y+r.h,X=x=>Math.round(x-U.x),Y=y=>Math.round(y-U.y);
  const As=arriba.rooms.filter(q=>q.abierto),areaA=As.reduce((t,q)=>t+q.w*q.h,0),abajo=(x,y)=>qs.find(q=>en(q,U.x+x,U.y+y));
  // (lo que no es entrepiso —un cuarto cerrado de arriba, o afuera del edificio en L— es 'cuarto': ni piso ni vacío)
@@ -151,23 +152,32 @@
  // arriba»: primero se busca el vacío que CONTIENE la escalera —sube por la doble altura y llega al borde del entrepiso,
  // como en la foto que mandó—; si no hay, uno aparte, con al menos una casilla de piso entre los dos)
  const huecos=[];for(let i=0;i<cel.length;i++)if(cel[i]==='hueco')huecos.push(i);
  const sala=[...qs].filter(q=>q.abierto).sort((a,b)=>b.w*b.h-a.w*a.h)[0];
- const buscar=conEscalera=>{let mejor=null;
+ // (metros del perímetro del candidato que miran a fachada —donde abajo están los ventanales—)
+ const frenteDe=(x0,y0,x1,y1)=>{let m=0;
+  for(let x=x0;x<x1;x++){if(esFachada(U.x+x+.5,U.y+y0))m++;if(esFachada(U.x+x+.5,U.y+y1))m++;}
+  for(let y=y0;y<y1;y++){if(esFachada(U.x+x0,U.y+y+.5))m++;if(esFachada(U.x+x1,U.y+y+.5))m++;}
+  return m;};
+ // (evalúa con y sin escalera dentro, permitiendo vacío adyacente a la escalera: un vacío chico con escalera ya no bloquea uno grande sobre la sala junto a la fachada)
+ const buscar=conEscalera=>{let mejor=null;
   for(let y0=0;y0<H;y0++)for(let x0=0;x0<W;x0++)for(let y1=y0+V.lado;y1<=H;y1++)for(let x1=x0+V.lado;x1<=W;x1++){
    if(conEscalera&&!huecos.every(i=>{const x=i%W,y=(i-x)/W;return x>=x0&&x<x1&&y>=y0&&y<y1;}))continue;
-   const pegado=(x,y)=>[[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>{const nx=x+dx,ny=y+dy;return nx>=0&&ny>=0&&nx<W&&ny<H&&cel[k(nx,ny)]==='hueco';});
    let ok=true;for(let y=y0;y<y1&&ok;y++)for(let x=x0;x<x1&&ok;x++){const t=cel[k(x,y)],q=abajo(x,y);
-    if(t==='hueco'&&conEscalera)continue;if(t!=='piso'||!q||!q.abierto||(x===llegCel[0]&&y===llegCel[1])||(!conEscalera&&pegado(x,y)))ok=false;}if(!ok)continue;
-   const area=(x1-x0)*(y1-y0);if(area>V.max*areaA+1e-6||(mejor&&area<mejor.area))continue;
+    if(t==='hueco'&&conEscalera)continue;if(t!=='piso'||!q||!q.abierto||(x===llegCel[0]&&y===llegCel[1]))ok=false;}if(!ok)continue;
+   const area=(x1-x0)*(y1-y0);if(area>V.max*areaA+1e-6)continue;
    // (2026-12-06, lo encontró Neon: sobre el vacío se quitan las buhardillas —duplexDe—; si se las comía todas, el entrepiso quedaba ciego:
    // un dúplex con su única fachada bajo la doble altura. El vacío deja al menos una)
-   if(arriba.windows.length&&arriba.windows.every(w=>{const wx=(w.x0+w.x1)/2,wz=(w.y0+w.y1)/2;return wx>U.x+x0-.05&&wx<U.x+x1+.05&&wz>U.y+y0-.05&&wz<U.y+y1+.05;}))continue;
+   if(arriba.windows.length&&arriba.windows.every(w=>{const wx=(w.x0+w.x1)/2,wz=(w.y0+w.y1)/2;return wx>U.x+x0+.01&&wx<U.x+x1-.01&&wz>U.y+y0-.05&&wz<U.y+y1+.05||wz>U.y+y0+.01&&wz<U.y+y1-.01&&wx>U.x+x0-.05&&wx<U.x+x1+.05;}))continue;
    const c=cel.slice();for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(c[k(x,y)]==='piso')c[k(x,y)]='vacio';if(!deUnaPieza(c))continue;
    // (de dos iguales, el que más cae sobre la sala —el cuarto abierto más grande de abajo—)
    const sobreSala=sala?Math.max(0,Math.min(x1,X(sala.x+sala.w))-Math.max(x0,X(sala.x)))*Math.max(0,Math.min(y1,Y(sala.y+sala.h))-Math.max(y0,Y(sala.y))):0;
-   if(!mejor||area>mejor.area||sobreSala>mejor.sobreSala)mejor={x0,y0,x1,y1,area,sobreSala,c,conEscalera};}
+   const frente=frenteDe(x0,y0,x1,y1),cumpleMin=area>=V.min*areaA-1e-6;
+   const score=(cumpleMin?1e3:0)+area*(1+(frente>0?.35:0)+(conEscalera?.15:0))+sobreSala*.2+Math.min(frente,6)*.5;
+   if(!mejor||score>mejor.score)mejor={x0,y0,x1,y1,area,sobreSala,frente,score,c,conEscalera};}
   return mejor;};
- const mejor=buscar(true)||buscar(false);
+ const a=buscar(true),b=buscar(false),mejor=!a?b:!b?a:a.score>=b.score?a:b;
  if(mejor)for(let i=0;i<cel.length;i++)cel[i]=mejor.c[i];
  const vacios=mejor?[{x:U.x+mejor.x0,y:U.y+mejor.y0,w:mejor.x1-mejor.x0,h:mejor.y1-mejor.y0,...(mejor.conEscalera?{conEscalera:true}:{})}]:[];
@@ -183,9 +193,12 @@
   for(const [u,v] of ts)out.push({h,fija,a0:u,a1:v,sg});}
  return out;}
 // ¿(x, z) está sobre el contorno del edificio? (a 5 cm, hacia algún lado, ya se sale de sus partes)
-function contornoDe(L){const ps=L.parts||[],adentro=(x,z)=>ps.some(p=>x>=p.x&&x<=p.x+p.w&&z>=p.y&&z<=p.y+p.h);
- // (también en diagonal: la esquina de adentro de una L tiene afuera sólo en diagonal)
- return (x,z)=>adentro(x,z)&&[[.05,0],[-.05,0],[0,.05],[0,-.05],[.05,.05],[.05,-.05],[-.05,.05],[-.05,-.05]].some(([dx,dz])=>!adentro(x+dx,z+dz));}
+// (fachadaContornoDe: sólo contorno que da al aire libre —sin otro lote al lado—; en medianera no se recorta .19)
+function contornoDe(L,bp=null){const ps=L.parts||[],adentro=(x,z)=>ps.some(p=>x>=p.x&&x<=p.x+p.w&&z>=p.y&&z<=p.y+p.h);
+ const de=bp?loteEn(bp):null,W=bp?.map?.W||0,H=bp?.map?.H||0;
+ const aire=(x,z)=>{if(!de)return !adentro(x,z);const cx=Math.floor(x/CELL),cy=Math.floor(z/CELL);return !(cx>=0&&cy>=0&&cx<W&&cy<H&&de(cx,cy)>=0);};
+ return (x,z)=>adentro(x,z)&&[[.05,0],[-.05,0],[0,.05],[0,-.05],[.05,.05],[.05,-.05],[-.05,.05],[-.05,-.05]].some(([dx,dz])=>!adentro(x+dx,z+dz)&&aire(x+dx,z+dz));}
 // ¿el módulo de 2 m con centro c (a lo largo de la fachada) es el del medio de su casilla de CELL m?
 const medioDeCasilla=c=>Math.round((c-(Math.floor(c/CELL)+.5)*CELL)/2)===0;
 // (bordeEn: el borde de pendiente de la mansarda que pasa por (x, z) —techos.js; su n mira hacia adentro del techo—)
@@ -261,7 +274,7 @@
   // (y sin baño ni cocina, sus aparatos y su mesón no quedan en ninguna zona: también los que el plano puso fuera de la cocina)
   for(const q of qs){if(!VIVIENDA.bano)sacar(q,new Set(['inodoro','lavamanos','ducha','tina']));if(!VIVIENDA.cocina)sacar(q,new Set(['meson','estufa','nevera']));}
-  abrirAbajo(lv,qs,contornoDe(L),{retipar:false,pasoMin:DUPLEX.pasoLibre});deptos++;}
+  abrirAbajo(lv,qs,contornoDe(L,bp),{retipar:false,pasoMin:DUPLEX.pasoLibre});deptos++;}
  return {deptos,banos,cocinas};}
 
 // LA PLANTA LIBRE (2026-12-01, Miguel: «sí, todos vacíos»): lo que no es un apartamento —las oficinas, el hotel, el colegio, el hospital, la
@@ -272,7 +285,7 @@
 export const LIBRE={on:true,quedan:['local']};
 export function plantaLibre(bp){let pisos=0,cuartos=0;if(!LIBRE.on)return {pisos,cuartos};
  for(const L of bp.lots)for(const lv of L.levels||[]){const qs=lv.rooms.filter(q=>q.unit==null&&!LIBRE.quedan.includes(q.type));if(!qs.length)continue;const ids=new Set(qs.map(q=>q.id));for(const q of qs)q.libre=true;
-  abrirAbajo(lv,qs,contornoDe(L),{retipar:false,cerrados:[],pasoMin:DUPLEX.pasoLibre});for(const d of lv.doors||[])if(!d.street&&(ids.has(d.a)||ids.has(d.b))){d.hoja=false;d.abierta=true;}
+  abrirAbajo(lv,qs,contornoDe(L,bp),{retipar:false,cerrados:[],pasoMin:DUPLEX.pasoLibre});for(const d of lv.doors||[])if(!d.street&&(ids.has(d.a)||ids.has(d.b))){d.hoja=false;d.abierta=true;}
   // (sin astillas: un vano entre dos cuartos libres que quedó a 7 cm de la punta de lo que comparten —el resto que se deja contra un tabique que
@@ -295,12 +308,12 @@
   // (cada departamento del piso, su dúplex si cabe la escalera)
   const armar=()=>{const unidades=[];let sin=0;
    for(const u of top.units){const qs=top.rooms.filter(q=>q.unit===u.n),U={x:u.x,y:u.y,w:u.w,h:u.h};if(!qs.length)continue;
-    const ab=abrirAbajo(top,qs,contornoDe(L),{pasoMin:DUPLEX.pasoLibre}),esc=escaleraDe(L,top,qs);
+    const ab=abrirAbajo(top,qs,contornoDe(L,bp),{pasoMin:DUPLEX.pasoLibre}),esc=escaleraDe(L,top,qs);
     if(!esc){ab.deshacer();sin++;continue;}
-    const arriba=arribaDe(L,U,esc,u.n,esquinaDe(bp,L),u.partes||[U],fachadaDe(bp,L));
+    const esFach=fachadaDe(bp,L),arriba=arribaDe(L,U,esc,u.n,esquinaDe(bp,L),u.partes||[U],esFach);
     // (la escalera llega a lo abierto: su hueco, adentro de uno de sus cuartos)
     if(!arriba.rooms.some(q=>dentro(esc,q))){ab.deshacer();sin++;continue;}
     const isla=islaDe(top,qs,esc);if(isla)arriba.isla=isla;
-    const vb=vacioYBarandas(top,qs,U,esc,arriba);arriba.area-=vb.vacios.reduce((t,v)=>t+v.w*v.h,0);
+    const vb=vacioYBarandas(top,qs,U,esc,arriba,esFach);arriba.area-=vb.vacios.reduce((t,v)=>t+v.w*v.h,0);
     // (sobre el vacío de la doble altura no hay buhardilla: no hay piso desde donde asomarse, y desde abajo se veía por dentro)
```

#### Diff 2: `src/lib/downtown3d.js` (cara interior inclinada de la mansarda + buhardilla unida por derrame interior)
*(Nota: `forroMansarda(kit)` se invoca al final de `buhardillaModerna(kit)` para no tocar sitios fuera del fragmento enviado).*
```diff
--- a/src/lib/downtown3d.js
+++ b/src/lib/downtown3d.js
@@ -228,12 +228,39 @@
 export const LEJOS={get lejos(){return umbralDetalle(1);},get cerca(){return umbralDetalle(1)*NIEBLA_DETALLE.vuelve;}};
+function quadGeo(ps){const o=[];for(const q of ps)o.push(...q[0],...q[1],...q[2],...q[0],...q[2],...q[3]);const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(o,3));g.computeVertexNormals();return g;}
+function forroMansarda(kit){
+ // (cara interior clara de la pendiente —z = -y/3 - 0.04, normal hacia adentro (-z)— en las piezas de mansarda, para que desde adentro y en cortes no se vea la pizarra trasera ni desaparezca)
+ const Z=y=>-y/3-.04,col=new THREE.Color('#ece6da'),parte=geo=>({mat:'MI_InteriorWall',geo,color:col});
+ const cen=kit.pieces['Roof_SlateCornice_Center'];
+ if(cen&&!cen.parts.some(p=>p.mat==='MI_InteriorWall'))cen.parts=[...cen.parts,parte(quadGeo([[[-1,0,Z(0)],[1,0,Z(0)],[1,3,Z(3)],[-1,3,Z(3)]]]))];
+ const esq=kit.pieces['Roof_SlateCornice_Corner'];
+ // (esquina de 2×2 m: dos faldones interiores cortados en limatesa a 45°; la pieza cae hacia -x, -z)
+ if(esq&&!esq.parts.some(p=>p.mat==='MI_InteriorWall'))esq.parts=[...esq.parts,parte(quadGeo([
+  [[-1,0,Z(0)],[1,0,Z(0)],[0,3,Z(3)],[-1,3,Z(3)]],
+  [[1,0,Z(0)],[1,0,-2],[0,3,-2],[0,3,Z(3)]]
+ ]))];}
 function buhardillaModerna(kit){if(kit.pieces[BUHARDILLA_MODERNA]||!kit.pieces['Roof_SlateCornice_Window_1'])return;const base=kit.pieces['Roof_SlateCornice_Window_1'];
+ forroMansarda(kit);
  const B=(x0,x1,y0,y1,z0,z1)=>{const g=new THREE.BoxGeometry(x1-x0,y1-y0,z1-z0);g.translate((x0+x1)/2,(y0+y1)/2,(z0+z1)/2);return g;};
- const metal=mergeGeometries([B(-.62,.62,2.55,2.61,-.95,.06),B(-.62,-.56,.1,2.55,-.95,.06),B(.56,.62,.1,2.55,-.95,.06),B(-.62,.62,.08,.16,-.35,.08),B(-.56,.56,2.47,2.55,-.07,0),B(-.56,-.5,.16,2.47,-.07,0),B(.5,.56,.16,2.47,-.07,0)].map(g=>g.toNonIndexed()),false);
+ const metal=mergeGeometries([B(-.62,.62,2.55,2.61,-.95,.06),B(-.62,-.56,.1,2.55,-.95,.06),B(.56,.62,.1,2.55,-.95,.06),B(-.62,.62,.08,.16,-.95,.08),B(-.56,.56,2.47,2.55,-.07,0),B(-.56,-.5,.16,2.47,-.07,0),B(.5,.56,.16,2.47,-.07,0)].map(g=>g.toNonIndexed()),false);
  const vidrio=B(-.5,.5,.16,2.47,-.045,-.03);
- const de=m=>base.parts.find(p=>p.mat===m),slate=de('MI_Roof_Slate'),gl=de('MI_Glass'),mt=de('MI_Trim_MetalConcrete')||de('MI_Trim');
- kit.pieces[BUHARDILLA_MODERNA]={...base,parts:[slate,{...(mt||{}),mat:'MI_Trim_MetalConcrete',geo:cortarPorPendiente(metal),color:mt?.color||new THREE.Color('#3a3d40')},{...(gl||{}),mat:'MI_Glass',geo:vidrio}].filter(p=>p&&p.geo)};}
+ // (forro interior inclinado alrededor del vano + derrames/jambas que unen la pendiente interior con el marco del vidrio en z=-0.07)
+ const Z=y=>-y/3-.04,zM=-.07,yA=.16,yB=2.55,xA=-.56,xB=.56;
+ const interior=quadGeo([
+  [[-1,0,Z(0)],[xA,0,Z(0)],[xA,3,Z(3)],[-1,3,Z(3)]],
+  [[xB,0,Z(0)],[1,0,Z(0)],[1,3,Z(3)],[xB,3,Z(3)]],
+  [[xA,0,Z(0)],[xB,0,Z(0)],[xB,yA,Z(yA)],[xA,yA,Z(yA)]],
+  [[xA,yB,Z(yB)],[xB,yB,Z(yB)],[xB,3,Z(3)],[xA,3,Z(3)]],
+  [[xA,yA,zM],[xA,yA,Z(yA)],[xA,yB,Z(yB)],[xA,yB,zM]],
+  [[xB,yA,Z(yA)],[xB,yA,zM],[xB,yB,zM],[xB,yB,Z(yB)]],
+  [[xA,yB,zM],[xA,yB,Z(yB)],[xB,yB,Z(yB)],[xB,yB,zM]],
+  [[xA,yA,Z(yA)],[xA,yA,zM],[xB,yA,zM],[xB,yA,Z(yA)]]
+ ]);
+ const de=m=>base.parts.find(p=>p.mat===m),slate=base.parts.filter(p=>p.mat==='MI_Roof_Slate'||/Cornice|Trim/.test(p.mat||'')),gl=de('MI_Glass'),mt=de('MI_Trim_MetalConcrete')||de('MI_Trim');
+ kit.pieces[BUHARDILLA_MODERNA]={...base,parts:[...slate,{mat:'MI_InteriorWall',geo:interior,color:new THREE.Color('#ece6da')},{...(mt||{}),mat:'MI_Trim_MetalConcrete',geo:cortarPorPendiente(metal),color:mt?.color||new THREE.Color('#3a3d40')},{...(gl||{}),mat:'MI_Glass',geo:vidrio}].filter(p=>p&&p.geo)};}
```
*(Verificar con `repro-2` el signo del devanado de `quadGeo` sobre el GLB real de `Roof_SlateCornice_Corner` —el eje de giro de la pieza de esquina— para asegurar que sus normales apunten hacia adentro y no hacia afuera).*

#### Diff 3: `src/views/demo/estudio.js` (permitir cortar también el piso de la mansarda)
```diff
--- a/src/views/demo/estudio.js
+++ b/src/views/demo/estudio.js
@@ -30,7 +30,7 @@
  X.scene.remove(X.world.group);X.scene.add(g);
  estudio={group:g,contenido,aisla,escondidos,lote,fondo:X.scene.background,niebla:[X.scene.fog.near,X.scene.fog.far]};filtrarEstudio();
- Object.assign(capas,{fachada:true,losas:true,escaleras:true,interior:false});corte.value=null;pisosEst.value=typeof lote==='number'?X.plan.lots[lote]?.floors||0:0;
+ Object.assign(capas,{fachada:true,losas:true,escaleras:true,interior:false});corte.value=null;const L0=typeof lote==='number'?X.plan.lots[lote]:null;pisosEst.value=L0?(L0.floors||0)+(L0.duplex?1:0):0;
  X.scene.background=new THREE.Color('#393b40');X.scene.fog.near=900;X.scene.fog.far=1000;return aisla;}
```

#### Diff 4: `src/views/demo/inmobiliaria.js` (panel con el 3D real de `buildWorld` recortado al departamento)
*(Requiere tener importados `buildWorld` de `'../../lib/world3d.js'` y `CELL` de `'../../engine/veredas.js'` en el encabezado del archivo, y `localClippingEnabled = true` en el renderer del panel).*
```diff
--- a/src/views/demo/inmobiliaria.js
+++ b/src/views/demo/inmobiliaria.js
@@ -1,22 +1,48 @@
  const g=new THREE.Group();cont.group.position.set(-(x0+x1)/2,-y0,-(z0+z1)/2);g.add(cont.group);return {group:g,radio:Math.hypot(x1-x0,z1-z0)/2,alto:y1-y0,dispose(){cont.dispose?.();}};}
-// EL APARTAMENTO SOLO, EN 3D: sus paredes de adentro (las del plano de la pintura —X.paredes—, con sus huecos de puertas y ventanas) y el piso de
-// sus cuartos, centrado en el origen con el piso en y=0. → {group, radio, alto, dispose} o null
-function modeloDepto(p,nivel=0){const D={lote:p.lote,nivel:p.piso,unidad:p.unidad},ws=(X.paredes||[]).filter(X.MIRA_.deDepto(D)),qs=X.MIRA_.cuartosDe(D);if(!ws.length&&!qs.length)return null;
- const g=new THREE.Group(),up=new THREE.Vector3(0,1,0),mp=new THREE.MeshStandardMaterial({color:'#ece7dd',roughness:.9,side:THREE.DoubleSide}),mf=new THREE.MeshStandardMaterial({color:'#c9a77c',roughness:.85});
- for(const w of ws){const ry=Math.atan2(w.n[0],w.n[1]),t=new THREE.Vector3(Math.cos(ry),0,-Math.sin(ry)),n=new THREE.Vector3(w.n[0],0,w.n[1]),A=w.ancho/2,sh=new THREE.Shape();
-  sh.moveTo(-A,0);sh.lineTo(A,0);sh.lineTo(A,w.alto);sh.lineTo(-A,w.alto);sh.closePath();
-  for(const h of w.huecos||[]){const q=new THREE.Path();q.moveTo(h.u0-A,h.y0);q.lineTo(h.u0-A,h.y1);q.lineTo(h.u1-A,h.y1);q.lineTo(h.u1-A,h.y0);q.closePath();sh.holes.push(q);}
-  const m=new THREE.Mesh(new THREE.ShapeGeometry(sh),mp);m.matrixAutoUpdate=false;m.matrix.makeBasis(t,up,n).setPosition(w.c.x+n.x*(w.sale||0),w.y0,w.c.z+n.z*(w.sale||0));m.castShadow=m.receiveShadow=true;g.add(m);}
- const y0=ws.length?Math.min(...ws.map(w=>w.y0)):0;for(const q of qs){const b=new THREE.Mesh(new THREE.BoxGeometry(q.w,.1,q.h),mf);b.position.set(q.x+q.w/2,y0-.05,q.y+q.h/2);b.receiveShadow=true;g.add(b);}
- // (el dúplex: su escalera, que sube al segundo piso —peldaños flotantes, del pie a la llegada—)
- let arriba=null;const DX=duplexDe(p);if(DX){const E=DX.u.escalera,n=E.peldanos||15,ax=E.eje==='x',sg=Math.sign(ax?E.llegada[0]-E.pie[0]:E.llegada[1]-E.pie[1])||1,l=ax?E.w:E.h,t=l/n,o0=ax?(sg>0?E.x:E.x+E.w):(sg>0?E.y:E.y+E.h),sube=NIVEL_DX.alto/n;
-  // (el segundo piso, encima y pegado —2026-12-06, Miguel: «cuando muestre el segundo, el de abajo quede pegado para que al girar se entienda
-  // que son uno»—: a la altura de un piso sobre el de abajo, donde llega la escalera)
-  if(nivel===1){const A=segundoPiso(p);if(A){A.group.position.y=y0+NIVEL_DX.alto;g.add(A.group);arriba=A;}}
-  for(let k=0;k<n;k++){const a=o0+sg*(k+.5)*t,b=new THREE.Mesh(ax?new THREE.BoxGeometry(t*1.05,.07,E.h):new THREE.BoxGeometry(E.w,.07,t*1.05),mf);b.position.set(ax?a:E.x+E.w/2,y0+(k+1)*sube-.035,ax?E.y+E.h/2:a);b.castShadow=true;g.add(b);}}
- g.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(g),c=box.getCenter(new THREE.Vector3()),z=box.getSize(new THREE.Vector3());g.position.set(-c.x,-box.min.y,-c.z);
- return {group:g,radio:Math.hypot(z.x,z.z)/2,alto:z.y,dispose(){g.traverse(o=>o.geometry?.dispose());mp.dispose();mf.dispose();arriba?.dispose();}};}
+// EL APARTAMENTO EN 3D, CON EL MISMO 3D DE LA CIUDAD (buildWorld + armarInterior, como estudio.js mundoDeLote), recortado por 6 planos al volumen del departamento y destapado arriba. → {group, radio, alto, dispose} o null
+function modeloDepto(p,nivel=0){
+ const PM=X.plan.entero||X.plan,L=PM.lots.find(l=>l.id===p.lote),lv=L?.levels?.[p.piso];if(!L?.parts?.length||!lv)return null;
+ const qs=lv.rooms.filter(q=>q.unit===p.unidad),DX=duplexDe(p),rs=[...qs,...(DX&&nivel===1?DX.u.rooms:[])];if(!rs.length)return null;
+ const vacio=new Uint8Array(X.city.W*X.city.H).fill(1);
+ for(const pt of L.parts)for(let y=pt.y/CELL;y<(pt.y+pt.h)/CELL;y++)for(let x=pt.x/CELL;x<(pt.x+pt.w)/CELL;x++)vacio[y*X.city.W+x]=0;
+ const w=buildWorld(X.city,{plan:PM,vacio,solo:new Set([p.lote]),downtown:X.downtown,nature:X.nature,furniture:null,arboles:false,mobiliario:false});
+ const pisos=new Set(DX&&nivel===1?[p.piso,p.piso+1]:[p.piso]),interior=w.armarInterior?.(p.lote,{pisos});
+ if(interior)w.group.add(interior.group);
+ // (fuera lo ajeno al lote: suelo e instancias fuera de su caja, como mundoDeLote)
+ const xsL=L.parts.flatMap(q=>[q.x,q.x+q.w]),zsL=L.parts.flatMap(q=>[q.y,q.y+q.h]),m=3;
+ const cajaL=new THREE.Box3(new THREE.Vector3(Math.min(...xsL)-m,-50,Math.min(...zsL)-m),new THREE.Vector3(Math.max(...xsL)+m,500,Math.max(...zsL)+m));
+ const bb=new THREE.Box3(),m4=new THREE.Matrix4(),cero=new THREE.Matrix4().makeScale(0,0,0),pt3=new THREE.Vector3();w.group.updateMatrixWorld(true);
+ w.group.traverse(o=>{if(!(o.isMesh||o.isInstancedMesh||o.isBatchedMesh||o.isLine||o.isPoints))return;
+  if(/^suelo/.test(o.name||'')){o.visible=false;return;}
+  if(o.isInstancedMesh){let n=0;for(let k=0;k<o.count;k++){o.getMatrixAt(k,m4);pt3.setFromMatrixPosition(m4).applyMatrix4(o.matrixWorld);if(!cajaL.containsPoint(pt3)){o.setMatrixAt(k,cero);n++;}}if(n)o.instanceMatrix.needsUpdate=true;return;}
+  if(o.isBatchedMesh)return;bb.setFromObject(o);if(!bb.isEmpty()&&!bb.intersectsBox(cajaL))o.visible=false;});
+ // (caja del departamento + planos de recorte locales; en fachada se deja +.26 m para ventanales/mansarda)
+ const x0=Math.min(...rs.map(q=>q.x)),x1=Math.max(...rs.map(q=>q.x+q.w)),z0=Math.min(...rs.map(q=>q.y)),z1=Math.max(...rs.map(q=>q.y+q.h));
+ const raise=w.lots.get(p.lote)?.raise||0,y0=raise+p.piso*3-.12,y1=raise+(p.piso+(DX&&nivel===1?1:0))*3+2.70;
+ const pad=v=>v?.26:.08,lx0=Math.min(...xsL),lx1=Math.max(...xsL),lz0=Math.min(...zsL),lz1=Math.max(...zsL);
+ const bx0=x0-pad(Math.abs(x0-lx0)<.05),bx1=x1+pad(Math.abs(x1-lx1)<.05),bz0=z0-pad(Math.abs(z0-lz0)<.05),bz1=z1+pad(Math.abs(z1-lz1)<.05);
+ const cx=(bx0+bx1)/2,cz=(bz0+bz1)/2,g=new THREE.Group();
+ w.group.position.set(-cx,-y0,-cz);g.add(w.group);
+ const planos=[
+  new THREE.Plane(new THREE.Vector3(1,0,0),-(bx0-cx)),new THREE.Plane(new THREE.Vector3(-1,0,0),bx1-cx),
+  new THREE.Plane(new THREE.Vector3(0,0,1),-(bz0-cz)),new THREE.Plane(new THREE.Vector3(0,0,-1),bz1-cz),
+  new THREE.Plane(new THREE.Vector3(0,1,0),0),new THREE.Plane(new THREE.Vector3(0,-1,0),y1-y0)];
+ const clonados=[];
+ const clonar=mat=>{const c=mat.clone();c.clippingPlanes=planos;clonados.push(c);return c;};
+ g.traverse(o=>{if(!o.material)return;o.material=Array.isArray(o.material)?o.material.map(clonar):clonar(o.material);});
+ return {group:g,radio:Math.hypot(bx1-bx0,bz1-bz0)/2,alto:y1-y0,dispose(){interior?.dispose?.();w.dispose?.();clonados.forEach(c=>c.dispose());}};}
 // LOS PISOS EN EL PANEL (2026-12-06, Miguel: «cuando esté uno viendo el apartamento dúplex o la casa de las montañas, unas flechas arriba y
 // abajo para ver el primer y segundo piso»): el dúplex, su planta de abajo, o la de arriba encima de ella (modeloDepto con nivel 1, segundoPiso); la casa del monte, cada
 // piso destapado —como el piso N del juego: lib/capas3d.js planoSoloPiso— o entera, por fuera. nivelesDe → los nombres, de abajo hacia arriba
@@ -27,29 +53,6 @@
 // la casa hasta el piso nivel+1 y sin techo (nivel null o el último: entera)
 function soloPiso(it,nivel){const s=it.spec,H=s.hogar,p=H?.floors||s.pisos||1;if(nivel==null||nivel>=p)return it;const n=nivel+1;
  return {...it,spec:{...s,pisos:n,sinTecho:true,...(H?{hogar:{...H,floors:n,levels:H.levels.slice(0,n)}}:{})}};}
-// EL SEGUNDO PISO DEL DÚPLEX (va encima del primero: modeloDepto con nivel 1): el entrepiso (sin el vacío de la doble altura ni el hueco de la escalera), sus barandas, y en cada borde la
-// pendiente de la mansarda —de 0 en el borde a su alto, MANSARDA.retiro adentro: engine/techos.js— con sus buhardillas, o un muro derecho
-// donde no hay pendiente (contra un vecino alto). Sin techo, visto desde arriba, como el de abajo. Con su piso en y=0 (las x, z del plano).
-function segundoPiso(p){ ... }
 async function comprar(){
```
*(En el diff real, eliminar el cuerpo completo de `function segundoPiso(p){...}` líneas 31–54).*

#### Diff 5: `harness/pruebas/validar-duplex.mjs` (permitir vacío adyacente a escalera sin contenerla entera)
```diff
--- a/harness/pruebas/validar-duplex.mjs
+++ b/harness/pruebas/validar-duplex.mjs
@@ -54,7 +54,6 @@
     // (la escalera sube por la doble altura y llega al borde del entrepiso: el vacío la contiene; si el vacío va aparte, no la toca)
     for(const v of u.vacios||[]){const contiene=E.x>=v.x-.01&&E.y>=v.y-.01&&E.x+E.w<=v.x+v.w+.01&&E.y+E.h<=v.y+v.h+.01;if(v.conEscalera&&!contiene)falla('el vacío dice que contiene la escalera y no la contiene',ej({n:u.n}));if(contiene)med.escaleraEnVacio++;}
-    for(const v of (u.vacios||[]).filter(v=>!v.conEscalera))if(Math.min(v.x+v.w,E.x+E.w)-Math.max(v.x,E.x)>-.01&&Math.min(v.y+v.h,E.y+E.h)-Math.max(v.y,E.y)>-.01&&!(Math.min(v.x+v.w,E.x+E.w)-Math.max(v.x,E.x)<.01&&Math.min(v.y+v.h,E.y+E.h)-Math.max(v.y,E.y)<.01))falla('el vacío de la doble altura pegado al hueco de la escalera',ej({n:u.n}));
     for(const v of u.vacios||[])for(let z=v.y;z<v.y+v.h;z++)for(let x=v.x;x<v.x+v.w;x++){const q=qsA.find(r=>x+.5>r.x&&x+.5<r.x+r.w&&z+.5>r.y&&z+.5<r.y+r.h);if(!q?.abierto){falla('el vacío de la doble altura sobre un cuarto cerrado de abajo',ej({n:u.n,abajo:q?.type}));break;}}
```

---

#### Qué deben dar los scripts después de aplicar los cambios
- `node repro-1-doble-altura.mjs` → `bajo 25%: 0 · sin tocar fachada: 0`, mediana de fracción en torno a 35–50 %, **exit 0**. *(Si algún lote muy angosto de 6 m con una sola fachada queda impedido de tocar fachada por la regla de no dejar 0 buhardillas, aparecerá aislado en la salida para decidir si en esos casos la luz entra por los ventanales de doble altura).*
- `node repro-2-mansarda-buhardillas.mjs` → `clarasAdentro > 0` en `Roof_SlateCornice_Center`, `Roof_SlateCornice_Corner` y `BUHARDILLA_MODERNA`, con `MI_InteriorWall` presente en las tres piezas, **exit 0**.
- `node repro-3-retazos-interiores.mjs` → `retazos en medianera (>8cm): 0 · en fachada (>20cm): 0 · tabiques sin vano: 0`, **exit 0**.
- `node repro-4-panel-inmobiliaria.mjs` → sin `segundoPiso()` ni `X.paredes` en `modeloDepto`, y el lote dúplex armado con `buildWorld` + `armarInterior`, **exit 0**.
- `node harness/pruebas/validar-duplex.mjs` → `fallas: 0`, **exit 0**.