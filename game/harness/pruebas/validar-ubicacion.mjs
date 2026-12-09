// Valida «dónde estoy» (2026-10-16, Miguel: «que me diga en qué calle y en
// qué carrera estoy mientras camino o sobrevuelo», «que caiga de la altura donde esté»):
// La ubicación (direcciones.js ubicacionDe):
//  · cada casilla abierta de la ciudad (calle, avenida, callejón, plaza) tiene una;
//  · en una casilla de una calle o carrera con nombre, la ubicación la nombra (y en el cruce de dos, las dos);
//  · frente a cada puerta de calle (a 1,5 m), la ubicación dice la vía, la cruzada y los metros de su placa (±3,5 m);
//  · a lo largo de cada vía, el número (cruzada y metros) crece;
//  · sobre las vías rectas del monte, la ubicación las nombra.
// (el aterrizaje del dron —engine/aterrizaje.js— se probaba aquí hasta el 2026-12-05: no lo usaba el 3D y se borró)
// Uso: node scripts/validar-ubicacion.mjs [ciudades=4] [semilla0=1] [--ver]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {ubicacionDe} from '../../src/engine/direcciones.js';
import {cuerpoCasa} from '../../src/engine/circulacion.js';
import {CELL} from '../../src/engine/veredas.js';
import City from '../../src/engine/ciudad.js';

const A=process.argv.slice(2).filter(a=>!a.startsWith('--')),N=+(A[0]||4),S0=+(A[1]||1),VER=process.argv.includes('--ver'),K=City.K;
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const ABIERTA=new Set([K.street,K.avenue,K.alley,K.plaza,K.kiosk]);
const num=c=>{const m=/^(\d+)([A-H]?)$/.exec(c||'');return m?+m[1]+(m[2]?(m[2].charCodeAt(0)-64)/10:0):NaN;};
const med={casillas:0,tipos:{},puertas:0,bis:0,monte:0,ejemplos:[]};
for(let s=S0;s<S0+N;s++){const bp=generateBlueprint({seed:s,team:3}),m=bp.map,V=bp.vias,{W,H}=m,n=m.names;
 const viaDeLinea=id=>{const l=n.lines[id];return V[l.axis].find(v=>v.ciudad&&v.nombre===l.name);};
 // las casillas abiertas, y el orden a lo largo de cada línea
 const porLinea=new Map();
 for(let cy=0;cy<H;cy++)for(let cx=0;cx<W;cx++){const k=cy*W+cx;if(!ABIERTA.has(m.kind[k]))continue;const x=(cx+.5)*CELL,z=(cy+.5)*CELL,u=ubicacionDe(V,x,z),ej={semilla:s,x,z};med.casillas++;
  if(!u){falla('casilla de la ciudad sin ubicación',ej);continue;}med.tipos[u.tipo]=(med.tipos[u.tipo]||0)+1;if(VER&&med.ejemplos.length<8&&(cx+cy)%37===0)med.ejemplos.push(`${u.titulo} · ${u.detalle}`);
  const h=n.hLine[k],v=n.vLine[k],vh=h>=0?viaDeLinea(h):null,vv=v>=0?viaDeLinea(v):null;
  if(vh&&u.calle!==vh.corto)falla('la ubicación no nombra la calle de la casilla',{...ej,calle:vh.corto,dice:u.titulo});
  if(vv&&u.carrera!==vv.corto)falla('la ubicación no nombra la carrera de la casilla',{...ej,carrera:vv.corto,dice:u.titulo});
  if(vh&&vv&&u.tipo!=='cruce')falla('un cruce que no se dice como cruce',{...ej,dice:u.titulo});
  for(const [id,e,vi] of [[h,'h',vh],[v,'v',vv]])if(vi&&!(vh&&vv)&&u.tipo==='via'){(porLinea.get(vi.corto)||porLinea.set(vi.corto,[]).get(vi.corto)).push({along:e==='h'?x:z,orden:num(u.cruce)*1000+u.metros,texto:u.detalle});}}
 for(const [via,g] of porLinea){g.sort((a,b)=>a.along-b.along);for(let i=1;i<g.length;i++)if(g[i].orden<g[i-1].orden){falla('el número no crece a lo largo de la vía',{semilla:s,via,a:g[i-1].texto,b:g[i].texto});break;}}
 // frente a las puertas de calle: lo de la placa
 // (desde 1,5 m frente a la puerta hacia afuera, hasta 15 m —las casas del monte quedan retiradas de su vía, tras el
 // porche y el jardín—: el primer punto sobre la vía de la placa)
 const frente=(dir,x,z,nx,nz,que)=>{if(!dir)return;if(/Bis/.test(dir.via)){med.bis++;return;}med.puertas++;let u=null,px,pz,visto=null;
  for(let d=1.5;d<=15;d+=.5){px=x+nx*d;pz=z+nz*d;const w=ubicacionDe(V,px,pz);if(w&&w.tipo!=='cerca')visto??=w;if(w&&w.tipo!=='cerca'&&(w.calle===dir.via||w.carrera===dir.via)){u=w;break;}}
  const ej={semilla:s,que,placa:dir.texto,x:+px.toFixed(1),z:+pz.toFixed(1)};
  if(!u){falla(visto?'la ubicación frente a la puerta no es la vía de su placa':'frente a la puerta no se está sobre la vía de su placa',{...ej,dice:visto?.titulo});return;}
  if(u.tipo==='via'&&(u.cruce!==dir.cruce||Math.abs(u.metros-dir.metros)>3.5))falla('el número frente a la puerta no es el de su placa',{...ej,dice:u.detalle});};
 for(const L of [...bp.lots,...(bp.isla.lots||[]).filter(l=>l.levels)]){const lv=L.levels?.find(l=>l.level===0);if(!lv)continue;const dentro=(x,z)=>(L.parts||[]).some(p=>x>p.x&&x<p.x+p.w&&z>p.y&&z<p.y+p.h);
  for(const d of lv.doors||[]){if(!d.street)continue;const hz=Math.abs(d.y1-d.y0)<1e-6,mx=(d.x0+d.x1)/2,mz=(d.y0+d.y1)/2,nx=hz?0:(dentro(mx+.3,mz)?-1:1),nz=hz?(dentro(mx,mz+.3)?-1:1):0;frente(d.direccion,mx,mz,nx,nz,L.type);}}
 for(const h of bp.isla.casas||[]){const c=cuerpoCasa(h);frente(h.direccion,c.puerta.x,c.puerta.z,c.afuera.x,c.afuera.z,'casa');}
 // las vías rectas del monte
 for(const e of ['h','v'])for(const v of V[e].filter(v=>v.monte))for(let a=v.desde;a<=v.hasta;a+=4){const x=e==='h'?a:v.coord,z=e==='h'?v.coord:a,u=ubicacionDe(V,x,z);med.monte++;
  if(!u||u.tipo==='cerca'||(e==='h'?u.calle:u.carrera)!==v.corto)falla('punto de una vía del monte que no la nombra',{semilla:s,via:v.corto,x:+x.toFixed(1),z:+z.toFixed(1),dice:u?.titulo});}
}
const q=(a,p)=>{const b=[...a].sort((x,y)=>x-y);return b.length?b[Math.min(b.length-1,Math.floor(p*b.length))]:NaN;};
console.log(`ubicación · ${med.casillas} casillas de la ciudad (${Object.entries(med.tipos).map(([k,v])=>k+' '+v).join(', ')}) · ${med.puertas} puertas con la ubicación de su placa (${med.bis} en callejón, sin revisar) · ${med.monte} puntos de vías del monte`);
if(VER)console.log(med.ejemplos.map(e=>'  '+e).join('\n'));
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
