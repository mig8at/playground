// Detecta restos de pared/mochetas que abrirAbajo deja dentro de departamentos abiertos:
//  - resto > 0.01 m contra medianera (donde town3d trim NO recorta, dejando pilastra de 25 cm);
//  - resto > 0.20 m contra fachada (sobresale de FACE = WALL_T - 0.01 = 0.19 m);
//  - segmento compartido entre cuartos abiertos del mismo depto sin vano wide.
import {generateBlueprint} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/blueprint.js';
import {CELL} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/veredas.js';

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
