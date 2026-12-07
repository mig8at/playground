// Mide la doble altura de los dúplex (fracción del área de arriba y contacto con fachada).
// Falla (exit 1) si algún dúplex queda bajo MIN_FRAC o sin dar a fachada teniendo fachada.
import {generateBlueprint} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/blueprint.js';
import {pendienteEn} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/techos.js';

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
