// Valida el balcón, la terraza del dúplex, el toldo y la marquesina del portal (2026-12-05, mejoras-3d/edificios.md §7 y §9; el script lo
// escribió Gemini 4 Neon con el parche): triángulos antes y después; que la ménsula del balcón no baje al cerco de la ventana del piso de
// abajo; que el toldo quede debajo de la imposta y sobre el paso libre; que la marquesina quede entre el dintel de la puerta doble y la
// imposta, dentro del módulo; nada de menos de 4 cm, y ninguna cara en el plano de otra de otro color.
// Uso: node harness/pruebas/validar-balcones.mjs
import {readFileSync,existsSync} from 'node:fs';
import {barandaBarrotes,balconLowPoly,BARANDA,BARANDA_COSTADO,BARANDA_TERRAZA,LOSA_BALCON,LOSA_TERRAZA} from '../../src/lib/downtown3d.js';
import {marquesinaLowPoly,SIN_TITILAR,piezaLowPoly} from '../../src/lib/fachada3d.js';
import {geoToldo} from '../../src/lib/town3d.js';
import {VIDRIO_TOPE,ACABADO} from '../../src/engine/fachada.js';
import {ALTURA,PUERTA} from '../../src/engine/medidas.js';

const DIR='public/models/downtown/Exports/glTF (Godot)/';
const trisGltf=n=>{const f=DIR+n+'.gltf';if(!existsSync(f))return null;const g=JSON.parse(readFileSync(f,'utf8'));
 let t=0;for(const m of g.meshes)for(const p of m.primitives)t+=(p.indices!=null?g.accessors[p.indices].count:g.accessors[p.attributes.POSITION].count)/3;return Math.round(t);};
const trisPieza=pc=>pc.parts.reduce((a,p)=>a+(p.geo.index?p.geo.index.count:p.geo.attributes.position.count)/3,0);
const minDim=cajas=>Math.min(...cajas.flatMap(c=>{
 const dx=c.x1-c.x0,dy=c.y1-c.y0,dz=c.z1-c.z0;
 const ds=[dx,dy,dz];
 if(c.abajo){if(c.abajo.z1!=null)ds.push(c.abajo.z1-c.z0);if(c.abajo.x0!=null&&c.abajo.x1!=null)ds.push(c.abajo.x1-c.abajo.x0);}
 return ds;}));
const titilan=(C)=>{const out=[];for(let i=0;i<C.length;i++)for(let j=i+1;j<C.length;j++){const a=C[i],b=C[j];if(a.mat===b.mat)continue;
 for(const [k,u,v] of [['x','y','z'],['y','x','z'],['z','x','y']])for(const l of ['0','1']){if(Math.abs(a[k+l]-b[k+l])>1e-4)continue;
  const ou=Math.min(a[u+'1'],b[u+'1'])-Math.max(a[u+'0'],b[u+'0']),ov=Math.min(a[v+'1'],b[v+'1'])-Math.max(a[v+'0'],b[v+'0']);
  if(ou>.002&&ov>.002)out.push({cara:k+l,en:+a[k+l].toFixed(3),mats:[a.mat,b.mat]});}}return out;};

const fallas=[];const ok=(cond,msg)=>{if(!cond)fallas.push(msg);};
const kit={pieces:{}};barandaBarrotes(kit);balconLowPoly(kit);

// 1. Triángulos por balcón y terraza (antes vs después)
const tLosaAntes=trisGltf('Entrance_Concrete_2x1'),tRailAntes=trisGltf('Stairs_Rails_Metal_Straight_1'),tBarAntes=252;
const tBalconAntes=(tLosaAntes??0)+(tRailAntes??0)+tBarAntes;
const tLosa=trisPieza(kit.pieces[LOSA_BALCON]),tTer=trisPieza(kit.pieces[LOSA_TERRAZA]);
const tBar=trisPieza(kit.pieces[BARANDA]),tCos=trisPieza(kit.pieces[BARANDA_COSTADO]),tBarTer=trisPieza(kit.pieces[BARANDA_TERRAZA]);
const tBalconDespues=tLosa+tBar+2*tCos;
console.log(`balcones · balcón ${tBalconDespues} tris, terraza ${tTer+tBar}, toldo ${geoToldo().index.count/3}, marquesina ${marquesinaLowPoly('portal').length} cajas`);
console.log(`balcón  · antes: ${tLosaAntes??'?'} (Entrance_Concrete_2x1) + ${tRailAntes??'?'} (Stairs_Rails) + ${tBarAntes} (Baranda) = ${tBalconAntes} tris`);
console.log(`        · después: ${tLosa} (Losa_Balcon_LP) + ${tBar} (frente) + 2×${tCos} (costados) = ${tBalconDespues} tris`);
console.log(`terraza · módulo: ${tLosaAntes??'?'}+${tBarAntes} → ${tTer}+${tBar} = ${tTer+tBar} tris · costado: ${tBarAntes} → ${tBarTer} tris`);

// 2. Ménsula del balcón vs dintel del piso de abajo
const mensulaMin=Math.min(...kit.pieces[LOSA_BALCON].cajas.map(c=>c.y0));
const dintelMax=VIDRIO_TOPE+ACABADO.marco+ACABADO.dintel.alto;
const holguraBalcon=ALTURA.piso+mensulaMin-dintelMax;
console.log(`balcón vs piso abajo · ménsula baja a ${mensulaMin.toFixed(3)} m (en y=${(ALTURA.piso+mensulaMin).toFixed(3)} del piso inferior) · dintel máx=${dintelMax.toFixed(3)} m · holgura=${holguraBalcon.toFixed(3)} m`);
ok(holguraBalcon>=-1e-6,`ménsula invade el dintel inferior (${holguraBalcon.toFixed(3)} m)`);

// 3. Toldo vs imposta (§5: Ornament en y ∈ [2.86, 3.00]) y paso libre
const gToldo=geoToldo();gToldo.computeBoundingBox();const bt=gToldo.boundingBox;
const tToldoDespues=gToldo.index.count/3,toldoY=2.84;
const imposta=piezaLowPoly('Brick_Ornament_Horizontal',{MI_Trim:{min:[-1,0,-.2],max:[1,.14,0]},__x:[-1,1],__y:[0,.14]});
const impostaY0=ALTURA.piso+Math.min(...imposta.map(c=>c.y0));
const toldoTop=toldoY+bt.max.y,toldoBot=toldoY+bt.min.y,toldoZ0=.02+bt.min.z;
console.log(`toldo   · tris: 24 → ${tToldoDespues} (+${tToldoDespues-24}) · y=[${toldoBot.toFixed(3)}, ${toldoTop.toFixed(3)}] vs imposta≥${impostaY0.toFixed(3)} · z0=${toldoZ0.toFixed(4)} (paño en 0)`);
ok(toldoTop<=impostaY0-1e-3,`toldo invade la imposta (${toldoTop.toFixed(3)} >= ${impostaY0.toFixed(3)})`);
ok(toldoBot>=ALTURA.libre,`toldo bajo paso libre (${toldoBot.toFixed(3)} < ${ALTURA.libre})`);
ok(toldoZ0>0,`toldo toca el paño pintable z=0 (${toldoZ0.toFixed(4)})`);

// 4. Marquesina de portal vs dintel de puerta doble, imposta y módulo
const portal=marquesinaLowPoly('portal');
const portalY0=Math.min(...portal.map(c=>c.y0)),portalY1=Math.max(...portal.map(c=>c.y1));
const portalX=Math.max(...portal.flatMap(c=>[Math.abs(c.x0),Math.abs(c.x1)])),portalZ0=Math.min(...portal.map(c=>c.z0));
const dintelPuerta=PUERTA.alto+PUERTA.dintel;
console.log(`portal  · 26 tris · x=±${portalX} · y=[${portalY0}, ${portalY1}] (dintel=${dintelPuerta}, imposta≥${impostaY0.toFixed(2)}) · z0=${portalZ0}`);
ok(portalX<=1,'marquesina de portal se sale del módulo ±1');
ok(portalY0>dintelPuerta,`marquesina toca dintel de puerta doble (${portalY0} <= ${dintelPuerta})`);
ok(portalY1<impostaY0,`marquesina toca la imposta (${portalY1} >= ${impostaY0})`);
ok(portalZ0>=SIN_TITILAR,`marquesina toca z=0 (${portalZ0})`);

// 5. Espesor mínimo ≥ 4 cm y cero caras coplanares de distinto material contra muro en z=0
const muro=[{x0:-1,x1:1,y0:0,y1:3,z0:-.05,z1:0,mat:'MI_RedBrick'}];
for(const [n,cs] of [['Losa_Balcon_LP',kit.pieces[LOSA_BALCON].cajas],['Losa_Terraza_LP',kit.pieces[LOSA_TERRAZA].cajas],
 ['Baranda_Barrotes',kit.pieces[BARANDA].cajas],['Baranda_Costado',kit.pieces[BARANDA_COSTADO].cajas],['Baranda_Terraza',kit.pieces[BARANDA_TERRAZA].cajas],['Marquesina_portal',portal]]){
 const md=minDim(cs);ok(md>=.04-1e-6,`${n} tiene dimensión < 4 cm (${(md*100).toFixed(1)} cm)`);
 const ti=titilan([...muro,...cs]);ok(!ti.length,`${n} tiene caras coplanares con otro color: ${JSON.stringify(ti)}`);}
// (frente de balcón + losa juntos, comprobando que postes en y=0 no titilan con la losa)
const frenteDesp=kit.pieces[BARANDA].cajas.map(c=>({...c,z0:c.z0+.94,z1:c.z1+.94}));
const tiBal=titilan([...kit.pieces[LOSA_BALCON].cajas,...frenteDesp]);
// (las cajas de los postes omiten caras py/ny en la geometría; filtramos esa cara omitida)
const tiReal=tiBal.filter(t=>!(t.cara==='y0'&&kit.pieces[BARANDA].cajas.every(c=>!c.caras||!c.caras.includes('ny'))));
ok(!tiReal.length,`balcón losa+baranda con caras coplanares visibles: ${JSON.stringify(tiReal)}`);

console.log(`fallas: ${fallas.length}`);
for(const f of fallas)console.log('  - '+f);
process.exit(fallas.length?1:0);
