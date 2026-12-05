// Valida §8 (tres arquetipos de ventana) y §16 (cajas de lejos con el color real del lote) de mejoras-3d/edificios.md, en Node (2026-12-05;
// el script lo escribió Gemini 4 Neon con el parche): triángulos por ventana y arquetipo, huella, paño pintable, ménsula del balcón de arriba,
// imposta, la baranda de la terraza del dúplex, 4 cm, caras coplanares, el vidrio quieto y el color de cada caja de lejos.
// Uso: node harness/pruebas/validar-ventanas-lejos.mjs
import {readFileSync,existsSync} from 'node:fs';
import * as THREE from 'three';
import {piezaLowPoly,ventanalLowPoly,ARQUETIPOS,arquetipoDe} from '../../src/lib/fachada3d.js';
import {WINDOWS,DOUBLES,FAMILIES,VIDRIO_TOPE,VIDRIO_VENTANAL,ACABADO} from '../../src/engine/fachada.js';
import {huecosDeModulo,VENTANAL as VENTANAL_PLANO,TERRAZA} from '../../src/engine/fachada-piezas.js';
import {buildDowntown,LOSA_BALCON,balconLowPoly,BARANDA_MEDIDA} from '../../src/lib/downtown3d.js';
import {createColorPlano} from '../../src/lib/colorPlano3d.js';
import {armonizar} from '../../src/engine/colores.js';
import {ALTURA} from '../../src/engine/medidas.js';

const DIR='public/models/downtown/Exports/glTF (Godot)/';
const medidas=n=>{const f=DIR+n+'.gltf';if(!existsSync(f))return null;const g=JSON.parse(readFileSync(f,'utf8')),M={};let X=[1e9,-1e9],Y=[1e9,-1e9];
 for(const m of g.meshes)for(const p of m.primitives){const mat=g.materials[p.material]?.name||'?';if(mat.startsWith('MI_FakeInterior'))continue;const a=g.accessors[p.attributes.POSITION],B=M[mat]||(M[mat]={min:[1e9,1e9,1e9],max:[-1e9,-1e9,-1e9]});
  for(let i=0;i<3;i++){B.min[i]=Math.min(B.min[i],a.min[i]);B.max[i]=Math.max(B.max[i],a.max[i]);}X=[Math.min(X[0],a.min[0]),Math.max(X[1],a.max[0])];Y=[Math.min(Y[0],a.min[1]),Math.max(Y[1],a.max[1])];}
 M.__x=X;M.__y=Y;return M;};
const tris=cs=>cs.reduce((a,c)=>a+(c.caras?(Array.isArray(c.caras)?c.caras.length:1)*2:12),0);
// Triángulos antes del §8 (muro + marco + parante + alféizar/dintel de 12 tris c/u + vidrio)
const trisAntes=(M)=>{const X=M.__x||[-1,1],Y=M.__y||[0,3],g=M.MI_Glass,gy1=Math.min(g.max[1],VIDRIO_TOPE),F=ACABADO.marco;
 const v=[Math.max(X[0],g.min[0]-F),Math.min(X[1],g.max[0]+F),Math.max(Y[0],g.min[1]-F),Math.min(Y[1],gy1+F)];
 const muroTris=((v[0]>X[0]+1e-6)+(v[1]<X[1]-1e-6)+(v[2]>Y[0]+1e-6)+(v[3]<Y[1]-1e-6))*4;
 const marcoTris=48+(g.max[0]-g.min[0]>=.9?12:0);
 const remTris=(v[2]-ACABADO.alfeizar.alto>=Y[0]-1e-6?12:0)+(v[3]+ACABADO.dintel.alto<=Y[1]+1e-6?12:0);
 return muroTris+marcoTris+remTris+12;};
const minDim=cs=>Math.min(...cs.filter(c=>c.mat!=='MI_Glass'&&c.caras!=='pz'&&c.caras!=='nz').flatMap(c=>{
 const ds=[c.x1-c.x0,c.y1-c.y0,c.z1-c.z0];
 if(c.arriba?.z1!=null)ds.push(c.arriba.z1-c.z0);
 if(c.abajo?.z1!=null)ds.push(c.abajo.z1-c.z0);
 return ds;}));
const titilan=C=>{const out=[];for(let i=0;i<C.length;i++)for(let j=i+1;j<C.length;j++){const a=C[i],b=C[j];if(a.mat===b.mat)continue;
 for(const [k,u,v] of [['x','y','z'],['y','x','z'],['z','x','y']])for(const l of ['0','1']){if(Math.abs(a[k+l]-b[k+l])>1e-4)continue;
  const ou=Math.min(a[u+'1'],b[u+'1'])-Math.max(a[u+'0'],b[u+'0']),ov=Math.min(a[v+'1'],b[v+'1'])-Math.max(a[v+'0'],b[v+'0']);
  if(ou>.002&&ov>.002)out.push({cara:k+l,en:+a[k+l].toFixed(3),mats:[a.mat,b.mat]});}}return out;};

const fallas=[];const ok=(cond,msg)=>{if(!cond)fallas.push(msg);};
// Holguras de referencia (§5 imposta, §7 ménsula de balcón, §9 toldo)
const kitRef={pieces:{}};balconLowPoly(kitRef);
const mensulaY=ALTURA.piso+Math.min(...kitRef.pieces[LOSA_BALCON].cajas.map(c=>c.y0)); // 2.76
const impostaY0=ALTURA.piso+Math.min(...piezaLowPoly('Brick_Ornament_Horizontal',{MI_Trim:{min:[-1,0,-.2],max:[1,.14,0]},__x:[-1,1],__y:[0,.14]}).map(c=>c.y0)); // 2.86

// 1. Revisión de todas las ventanas (simples, dobles y ventanal) en los 3 arquetipos
const simples=Object.values(WINDOWS).map(w=>w.p),dobles=Object.values(DOUBLES).map(d=>d.p).filter(Boolean);
const casos=[
 ...simples.map(n=>({nombre:n,M:medidas(n),doble:false,mod:{tipo:'ventana',pieza:n}})),
 ...dobles.map(n=>({nombre:n,M:medidas(n),doble:true,mod:{tipo:'doble',pieza:n}})),
 ...[['MI_RedBrick','ladrillo'],['MI_Trim','piedra'],['MI_Trim_MetalConcrete','metal']].map(([p,a])=>({
  nombre:'LP_Ventanal_'+p,M:{[p]:{min:[-1,0,-.2],max:[1,3,0]},MI_Glass:{min:[VIDRIO_VENTANAL[0],VIDRIO_VENTANAL[2],-.1],max:[VIDRIO_VENTANAL[1],VIDRIO_VENTANAL[3],-.1]},__x:[-1,1],__y:[0,3]},
  doble:false,mod:{tipo:'ventana',pieza:VENTANAL_PLANO},soloArq:a,ventanal:p}))];

console.log(`ventanas · ${casos.length} piezas × arquetipos`);
for(const c of casos){
 if(!c.M){fallas.push(`falta .gltf de ${c.nombre}`);continue;}
 const X=c.M.__x,Y=c.M.__y,Zs=Object.entries(c.M).filter(([k])=>!k.startsWith('__')).map(([,v])=>v),Zmax=Math.max(...Zs.map(v=>v.max[2]));
 const huecos=huecosDeModulo(c.mod),dxH=c.doble?1:0,t0=trisAntes(c.M);
 const arqs=c.soloArq?[c.soloArq]:ARQUETIPOS;
 for(const a of arqs){
  const C=c.ventanal?ventanalLowPoly(c.ventanal,VIDRIO_VENTANAL):piezaLowPoly(c.nombre,c.M,a);
  const t1=tris(C),ext=C.filter(b=>b.z1>1e-4&&b.mat!=='MI_Glass');
  const y1Max=ext.length?Math.max(...ext.map(b=>b.y1)):0,z1Max=ext.length?Math.max(...ext.map(b=>b.z1)):0;
  if(a===arquetipoDe(c.nombre,c.ventanal||'MI_RedBrick',a))
   console.log(`  ${c.nombre} (${a}): ${t0} → ${t1} (${t1-t0>=0?'+':''}${t1-t0}) · z1=${z1Max.toFixed(2)} · y1=${y1Max.toFixed(2)}`);
  // a) Huella X/Y/Z
  const xLim=c.doble?2:1;
  for(const b of C){
   ok(b.x0>=Math.max(-xLim,X[0])-.01&&b.x1<=Math.min(xLim,X[1])+.01,`${c.nombre}@${a} sale de X (±${xLim})`);
   ok(b.y0>=Y[0]-.02&&b.y1<=Y[1]+.02,`${c.nombre}@${a} sale de Y`);
   ok(b.z1<=Zmax+.25+1e-6,`${c.nombre}@${a} vuela > Z+0,25 (${b.z1.toFixed(3)})`);}
  // b) Paños pintables de huecosDeModulo (grilla de 1 cm sobre toda caja que sobresale a z > 0)
  // (lo que agregan los arquetipos —las cajas `extra` de fachada3d—: el marco, el alféizar, el dintel y las molduras de siempre ya rozaban los
  // bordes del paño antes del §8 —medido el 2026-12-05: las mismas cuentas antes y después, 0 en las metálicas—)
  for(const b of ext.filter(b=>b.extra)){
   for(let x=b.x0+.005;x<b.x1;x+=.01)for(let y=b.y0+.005;y<b.y1;y+=.01){
    const xm=x+dxH,enHueco=huecos.some(r=>xm>=r[0]-1e-4&&xm<=r[1]+1e-4&&y>=r[2]-1e-4&&y<=r[3]+1e-4);
    if(!enHueco){fallas.push(`${c.nombre}@${a} invade paño pintable en (${xm.toFixed(2)}, ${y.toFixed(2)})`);x=b.x1;break;}}}
  // c) Holgura contra ménsula del balcón (2,76) e imposta (2,86)
  ok(y1Max<=mensulaY+1e-6,`${c.nombre}@${a} choca con ménsula de balcón arriba (${y1Max.toFixed(3)} > ${mensulaY})`);
  ok(y1Max<impostaY0-1e-3,`${c.nombre}@${a} invade la imposta (${y1Max.toFixed(3)} >= ${impostaY0})`);
  // d) Terraza de dúplex: en Metal_FullWindow ninguna aleta baja a la baranda (1,05 m)
  if(c.nombre===TERRAZA.vidrio){
   const aletas=ext.filter(b=>b.z1>.1&&b.y0<b.y1-.3);
   for(const al of aletas)ok(al.y0>=BARANDA_MEDIDA.alto+.05,`${c.nombre}@${a} aleta choca baranda terraza (y0=${al.y0})`);}
  // e) Espesor mínimo ≥ 4 cm
  const md=minDim(C);ok(md>=.04-1e-6,`${c.nombre}@${a} dimensión < 4 cm (${(md*100).toFixed(2)} cm)`);
  // f) Cero caras coplanares con otro material
  const ti=titilan(C);ok(!ti.length,`${c.nombre}@${a} caras coplanares: ${JSON.stringify(ti)}`);
  // g) MI_Glass sin mover
  const gv=C.find(b=>b.mat==='MI_Glass'),g0=c.M.MI_Glass;
  ok(gv&&Math.abs(gv.x0-g0.min[0])<1e-3&&Math.abs(gv.x1-g0.max[0])<1e-3&&Math.abs(gv.y0-g0.min[1])<1e-3&&Math.abs(gv.y1-Math.min(g0.max[1],VIDRIO_TOPE))<1e-3,`${c.nombre}@${a} movió MI_Glass`);
 }
}
// h) Vidriera planta baja intacta (debajo del toldo en 2,84 y sin arquetipos)
for(const shop of new Set(Object.values(FAMILIES).map(f=>f.shop))){
 const M=medidas(shop);if(!M)continue;
 const C=piezaLowPoly(shop,M,'ladrillo'),zMax=Math.max(...C.map(b=>b.z1));
 ok(zMax<=ACABADO.saliente+1e-3,`${shop} agregó saliente inesperado (${zMax})`);}

// 2. §16: cajas de lejos con color real armonizado + intactas tras createColorPlano()
const lotes=[{lote:1,color:'#d9765f',cajas:[{x:0,y:0,z:0,w:6,h:12,d:6}]},
             {lote:2,color:'#8fb5a5',cajas:[{x:10,y:0,z:0,w:6,h:9,d:6}]},
             {lote:3,color:'#6f8fb5',cajas:[{x:20,y:0,z:0,w:6,h:15,d:6}]}];
const res=buildDowntown({pieces:{}},[],[],{cascarones:lotes});
const cajasBM=res.group.children.find(o=>o.name==='cajas de lejos');
ok(!!cajasBM,'buildDowntown no creó cajas de lejos');
if(cajasBM){
 ok(cajasBM.material.userData.plano===true,'cajasBM.material debe llevar userData.plano=true');
 ok(cajasBM.material.color.getHexString()==='ffffff','cajasBM.material base debe ser #ffffff');
 const m0=cajasBM.material,cp=createColorPlano();cp.aplicar(res.group);
 ok(cajasBM.material===m0,'createColorPlano() reemplazó el material de cajasBM');
 const got=new THREE.Color(),exp=new THREE.Color();
 lotes.forEach((l,i)=>{
  cajasBM.getColorAt(i,got);exp.set(armonizar(l.color));
  const d=Math.abs(got.r-exp.r)+Math.abs(got.g-exp.g)+Math.abs(got.b-exp.b);
  ok(d<.02,`caja de lejos lote ${l.lote} color #${got.getHexString()} != armonizar(${l.color}) #${exp.getHexString()}`);});
 console.log(`cajas de lejos · ${lotes.length} lotes coloreados con armonizar() · material plano=#${cajasBM.material.color.getHexString()} intacto`);
 cp.dispose();}
res.dispose();

console.log(`fallas: ${fallas.length}`);
for(const f of fallas)console.log('  - '+f);
process.exit(fallas.length?1:0);
