// Comprueba: (1) si inmobiliaria.js sigue reconstruyendo a mano con X.paredes / segundoPiso
// en vez de usar buildWorld; (2) que buildWorld(solo) + armarInterior construye el dúplex real en aislado.
import fs from 'node:fs';
await import('/home/miguel/Workspace/Miguel/playground/game/harness/pruebas/sin-pantalla.mjs');
await import('/home/miguel/Workspace/Miguel/playground/game/harness/pruebas/node-model-env.mjs');
const {generateBlueprint} = await import('/home/miguel/Workspace/Miguel/playground/game/src/engine/blueprint.js');
const {buildWorld} = await import('/home/miguel/Workspace/Miguel/playground/game/src/lib/world3d.js');
const {loadDowntown} = await import('/home/miguel/Workspace/Miguel/playground/game/src/lib/downtown3d.js');
const {CELL} = await import('/home/miguel/Workspace/Miguel/playground/game/src/engine/veredas.js');

const src = fs.readFileSync('/home/miguel/Workspace/Miguel/playground/game/src/views/demo/inmobiliaria.js', 'utf8');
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
