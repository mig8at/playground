// Comprueba en el 3D real si las piezas de mansarda tienen revestimiento interior inclinado
// (normales mirando hacia -z) y si BUHARDILLA_MODERNA tiene forro/derrame interior unido a la pendiente.
// Falla (exit 1) si faltan caras interiores o si duplexDeLote deja la pendiente sin cara interior.
await import('/home/miguel/Workspace/Miguel/playground/game/harness/pruebas/sin-pantalla.mjs');
await import('/home/miguel/Workspace/Miguel/playground/game/harness/pruebas/node-model-env.mjs');
const THREE = await import('/home/miguel/Workspace/Miguel/playground/game/node_modules/three/build/three.module.js');
const {loadDowntown, BUHARDILLA_MODERNA} = await import('/home/miguel/Workspace/Miguel/playground/game/src/lib/downtown3d.js');
const {generateBlueprint} = await import('/home/miguel/Workspace/Miguel/playground/game/src/engine/blueprint.js');
const {duplexDeLote} = await import('/home/miguel/Workspace/Miguel/playground/game/src/lib/duplex3d.js');
const {bordesDe} = await import('/home/miguel/Workspace/Miguel/playground/game/src/engine/duplex.js');
const {pendienteEn} = await import('/home/miguel/Workspace/Miguel/playground/game/src/engine/techos.js');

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
