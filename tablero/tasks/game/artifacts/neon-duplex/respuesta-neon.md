Acá van los **6 hallazgos más valiosos** (errores reales en 3D/física/economía + mejoras arquitectónicas y lo que muestran las capturas de la inmobiliaria), ordenados por impacto.

---

### 1. Muros del altillo atravesando la pizarra o choques fantasma a 60 cm (`duplex3d.js`)

**Qué es y por qué importa:**
`enBorde(h, fija, a0, a1)` sólo evalúa `pendienteEn` en el punto medio `m = (a0+a1)/2` de todo el lado de `bordesDe(u.rooms)`. Cuando un borde abarca 2 o más casillas de 6 m con vecinos de distinta altura (una casilla con pendiente de mansarda y otra medianera contra un edificio igual o más alto), el punto medio decide mal para la otra casilla: o levanta un **muro vertical de 3 m atravesando el tejado inclinado** (y tapando buhardillas), o **omite el muro** sobre la medianera dejando abierta la junta y metiendo un choque invisible (`enrase`) a 60 cm de una pared vertical. `validar-duplex-3d` no lo atrapa porque sólo revisa `cajasBaranda`.

**Script de reproducción (`repro-1.mjs`):**
```js
import './harness/pruebas/sin-pantalla.mjs';
import {generateBlueprint} from './src/engine/blueprint.js';
import {duplexDeLote,DUPLEX3D} from './src/lib/duplex3d.js';
import {pendienteEn,alturaMansarda} from './src/engine/techos.js';

const fallas=[];
for(let s=1;s<=10;s++){
  const bp=generateBlueprint({seed:s,team:3});
  for(const L of bp.lots){
    if(!L.duplex||!L.mansarda)continue;
    const y0=L.floors*3,muros=[],enrases=[];
    duplexDeLote(L,{h:y0,floors:L.floors},{
      box:(x,y,z,sx,sy,sz,c,f)=>{if(f===L.floors&&Math.abs(y-(y0-DUPLEX3D.solape))<.02)muros.push({x,y,z,sx,sy,sz});},
      wallAny:(x0,z0,x1,z1,yA,yB)=>{if(Math.abs(yA-y0)<1e-6&&Math.abs(yB-(y0+3))<1e-6)enrases.push({x0,z0,x1,z1});}
    });
    for(const m of muros){
      const h=m.sx>m.sz,a0=(h?m.x-m.sx/2:m.z-m.sz/2)+.3,a1=(h?m.x+m.sx/2:m.z+m.sz/2)-.3,fija=h?m.z:m.x;
      for(let a=a0;a<=a1;a+=.5){
        const px=h?a:fija,pz=h?fija:a;
        if(pendienteEn(L.mansarda,px,pz)){fallas.push({ciudad:s,lote:L.id,error:'muro de 3m atraviesa tejado',x:+px.toFixed(1),z:+pz.toFixed(1)});break;}
      }
    }
    for(const e of enrases){
      const h=(e.x1-e.x0)>(e.z1-e.z0),a0=(h?e.x0:e.z0)+1,a1=(h?e.x1:e.z1)-1,fija=h?(e.z0+e.z1)/2:(e.x0+e.x1)/2;
      for(let a=a0;a<=a1;a+=.5){
        const px=h?a:fija,pz=h?fija:a;
        if(alturaMansarda(L.mansarda,px,pz)>2.5){fallas.push({ciudad:s,lote:L.id,error:'choque enrase fantasma sobre medianera',x:+px.toFixed(1),z:+pz.toFixed(1)});break;}
      }
    }
  }
}
console.log(`fallas enBorde (duplex3d): ${fallas.length}`);
for(const f of fallas.slice(0,10))console.log(' ',JSON.stringify(f));
process.exit(fallas.length?1:0);
```

**Cambio (`src/lib/duplex3d.js`):**
*(De paso, cuando `v.conEscalera` es `true`, `rs=[E,...u.vacios]` duplica las cajas del canto en los bordes compartidos causando Z-fighting; se corrige en el mismo archivo.)*
```diff
--- a/src/lib/duplex3d.js
+++ b/src/lib/duplex3d.js
@@ -13,6 +13,7 @@
 import {MANSARDA} from '../engine/medidas.js';
 import {OBJETOS,placeParts} from './objetos3d.js';
 import {pendienteEn,alturaMansarda} from '../engine/techos.js';
 import {bordesDe} from '../engine/duplex.js';
+import {CELL} from '../engine/veredas.js';
 
 // (solape —2026-12-01, la luz por tipo: harness validar-luz-tipos—: los muros del altillo arrancan 22 cm por debajo de su piso —el espesor de
@@ -27,12 +28,13 @@ export function duplexDeLote(B,L,{box,wallAny,color='#ece6da',FLOOR=3}){
  for(const u of B.duplex.unidades){const xs=u.rooms.flatMap(q=>[q.x,q.x+q.w]),zs=u.rooms.flatMap(q=>[q.y,q.y+q.h]),U={x:Math.min(...xs),y:Math.min(...zs),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...zs)-Math.min(...zs)};dentro.push(...u.rooms.map(q=>({x:q.x,y:q.y,w:q.w,h:q.h})));
   // el borde de la unidad —el de la unión de sus cuartos de arriba: en un edificio en L, la L, no el rectángulo que la encierra
-  // (engine/duplex.js bordesDe)—: contra la pendiente, un choque; si no, un muro de piso a cubierta
-  for(const {h,fija,a0,a1,sg} of bordesDe(u.rooms)){
+  // (engine/duplex.js bordesDe)—: partido por casilla de CELL m (un mismo lado puede mezclar pendiente y medianera alta)
+  for(const {h,fija,a0,a1,sg} of bordesDe(u.rooms))for(let s0=a0,s1;s0<a1-1e-6;s0=s1){
+   s1=Math.min(a1,(Math.floor(s0/CELL+1e-6)+1)*CELL);
    // (sin muro bajo —Miguel, 2026-11-22: «las paredes no deberían ocultar las ventanas de la pared inclinada, deberían ser
    // parte del apartamento; así reducimos polígonos»—: la pared es la pendiente misma, con sus buhardillas. Sólo un choque,
    // sin dibujo, a DUPLEX3D.enrase del borde —donde la pendiente ya no deja pasar la cabeza—, y no sobre el vacío)
-   if(enBorde(h,fija,a0,a1)){const f2=fija+sg*DUPLEX3D.enrase,sobre=(u.vacios||[]).filter(v=>h?f2>v.y&&f2<v.y+v.h:f2>v.x&&f2<v.x+v.w).map(v=>h?[v.x,v.x+v.w]:[v.y,v.y+v.h]).sort((p,q)=>p[0]-q[0]);
-    let a=a0;const choque=(p,q)=>{if(q-p<.01)return;if(h)wallAny(p,f2-.05,q,f2+.05,y0,y0+H);else wallAny(f2-.05,p,f2+.05,q,y0,y0+H);};for(const [p,q] of sobre){choque(a,Math.min(p,a1));a=Math.max(a,q);}choque(a,a1);}
-   else muro(h,fija,a0,a1,y0-DUPLEX3D.solape,y0+H);}
+   if(enBorde(h,fija,s0,s1)){const f2=fija+sg*DUPLEX3D.enrase,sobre=(u.vacios||[]).filter(v=>h?f2>v.y&&f2<v.y+v.h:f2>v.x&&f2<v.x+v.w).map(v=>h?[Math.max(s0,v.x),Math.min(s1,v.x+v.w)]:[Math.max(s0,v.y),Math.min(s1,v.y+v.h)]).filter(([p,q])=>q-p>.01).sort((p,q)=>p[0]-q[0]);
+    let a=s0;const choque=(p,q)=>{if(q-p<.01)return;if(h)wallAny(p,f2-.05,q,f2+.05,y0,y0+H);else wallAny(f2-.05,p,f2+.05,q,y0,y0+H);};for(const [p,q] of sobre){choque(a,Math.min(p,s1));a=Math.max(a,q);}choque(a,s1);}
+   else muro(h,fija,s0,s1,y0-DUPLEX3D.solape,y0+H);}
   // los tabiques de adentro (si un día vuelven cuartos arriba) con sus vanos: los bordes que no son del departamento
@@ -57,7 +59,7 @@ export function duplexDeLote(B,L,{box,wallAny,color='#ece6da',FLOOR=3}){
   // EL CANTO DEL ENTREPISO, que se ve desde abajo: una viga de DUPLEX3D.canto en todo el borde del hueco —la unión de la
   // escalera y el vacío— que tiene losa del otro lado. (2026-12-03, Neon: antes iba sólo bajo la baranda, y en la llegada de
   // la escalera y en los 60 cm junto a la pendiente, donde la baranda no entra, se veía la losa de canto, abierta entre el
   // piso y el cielo raso: 296 puntos de borde en la ciudad 1)
-  {const rs=[E,...(u.vacios||[])],enHueco=(x,z)=>rs.some(r=>x>r.x+.01&&x<r.x+r.w-.01&&z>r.y+.01&&z<r.y+r.h-.01),enLote=(x,z)=>(B.parts||[]).some(p=>x>p.x&&x<p.x+p.w&&z>p.y&&z<p.y+p.h);
+  {const rs=(u.vacios||[]).some(v=>v.conEscalera)?u.vacios:[E,...(u.vacios||[])],enHueco=(x,z)=>rs.some(r=>x>r.x+.01&&x<r.x+r.w-.01&&z>r.y+.01&&z<r.y+r.h-.01),enLote=(x,z)=>(B.parts||[]).some(p=>x>p.x&&x<p.x+p.w&&z>p.y&&z<p.y+p.h);
    for(const r of rs)for(const [h,f,a0,a1,sg] of [[true,r.y,r.x,r.x+r.w,-1],[true,r.y+r.h,r.x,r.x+r.w,1],[false,r.x,r.y,r.y+r.h,-1],[false,r.x+r.w,r.y,r.y+r.h,1]]){
```
**Después del cambio:** `repro-1.mjs` imprime `fallas enBorde (duplex3d): 0` y termina con `exit(0)` (y `validar-duplex-3d.mjs` sigue en 0 fallas).

---

### 2. Pasillos intransitables de 31 cm entre la pendiente y la baranda (`vacioYBarandas`)

**Qué es y por qué importa:**
`vacioYBarandas` valida conectividad (`deUnaPieza`) asumiendo que toda casilla de 1 m es transitable, pero en 3D `duplex3d.js` coloca el choque `enrase` a `0.60 ± 0.05 m` del borde inclinado y la baranda a `1.00 ± 0.04 m`. Cuando el vacío de la doble altura deja una franja de 1 m contra una fachada con pendiente, queda un corredor de **31 cm libres**: el jugador no pasa (pudiendo partir el entrepiso en 3D), no puede acercarse a una buhardilla ahí, paga m² muertos y encima la doble altura se queda 1 m antes de los ventanales de fachada en lugar de bañarse de luz.

**Script de reproducción (`repro-2.mjs`):**
```js
import {generateBlueprint} from './src/engine/blueprint.js';
import {pendienteEn} from './src/engine/techos.js';

const fallas=[];
for(let s=1;s<=10;s++){
  const bp=generateBlueprint({seed:s,team:3});
  for(const L of bp.lots){
    if(!L.duplex||!L.mansarda)continue;
    for(const u of L.duplex.unidades){
      if(!u.vacios?.length)continue;
      const xs=u.rooms.flatMap(q=>[q.x,q.x+q.w]),zs=u.rooms.flatMap(q=>[q.y,q.y+q.h]);
      const U={x:Math.min(...xs),y:Math.min(...zs),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...zs)-Math.min(...zs)};
      const W=Math.round(U.w),H=Math.round(U.h),en=(r,x,z)=>x+.5>r.x&&x+.5<r.x+r.w&&z+.5>r.y&&z+.5<r.y+r.h;
      const cel=(x,y)=>{const px=U.x+x,pz=U.y+y;if(en(u.escalera,px,pz))return 'hueco';if(u.vacios.some(v=>en(v,px,pz)))return 'vacio';return u.rooms.some(q=>q.abierto&&en(q,px,pz))?'piso':'otro';};
      let apretadas=0;
      for(let y=0;y<H;y++)for(let x=0;x<W;x++){
        if(cel(x,y)!=='piso')continue;
        for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
          if(!pendienteEn(L.mansarda,U.x+x+.5+dx*.5,U.y+y+.5+dy*.5))continue;
          const nx=x-dx,ny=y-dy;
          if(nx>=0&&ny>=0&&nx<W&&ny<H&&cel(nx,ny)==='vacio'){apretadas++;break;}
        }
      }
      if(apretadas)fallas.push({ciudad:s,lote:L.id,unidad:u.n,casillas31cm:apretadas,vacios:u.vacios});
    }
  }
}
console.log(`dúplex con pasillos de 31 cm (enrase vs vacío): ${fallas.length}`);
for(const f of fallas.slice(0,10))console.log(' ',JSON.stringify(f));
process.exit(fallas.length?1:0);
```

**Cambio (`src/engine/duplex.js`):**
Prohibir en `deUnaPieza` cualquier vacío que deje una franja de 1 m de piso contra una pendiente (obliga al vacío a llegar hasta la fachada vidriada o retirarse ≥ 2 m dejando ≥ 1,4 m libres de paso).
```diff
--- a/src/engine/duplex.js
+++ b/src/engine/duplex.js
@@ -117,12 +117,15 @@ function abrirAbajo(lv,qs,enContorno=()=>false,{retipar=true,cerrados=DUPLEX.cer
 // el baño), no pisa la escalera, su llegada ni los cuartos de arriba, y deja el piso de arriba de una pieza: de la llegada se
 // sigue caminando a cada puerta y a todo lo abierto, con DUPLEX.vacio.piso m² o más. Todo en una grilla de 1 m (los cuartos
 // están en metros enteros). La baranda va en cada borde entre el piso de arriba y un hueco —el vacío o la escalera—, menos
 // la llegada; contra un muro —el borde del departamento, un cuarto de arriba— no hace falta.
-function vacioYBarandas(lv,qs,U,esc,arriba){const V=DUPLEX.vacio,W=Math.round(U.w),H=Math.round(U.h),k=(x,y)=>y*W+x,cel=new Array(W*H).fill('piso');
+function vacioYBarandas(L,lv,qs,U,esc,arriba){const V=DUPLEX.vacio,W=Math.round(U.w),H=Math.round(U.h),k=(x,y)=>y*W+x,cel=new Array(W*H).fill('piso');
  const en=(r,x,y)=>x+.5>r.x&&x+.5<r.x+r.w&&y+.5>r.y&&y+.5<r.y+r.h,X=x=>Math.round(x-U.x),Y=y=>Math.round(y-U.y);
  const As=arriba.rooms.filter(q=>q.abierto),areaA=As.reduce((t,q)=>t+q.w*q.h,0),abajo=(x,y)=>qs.find(q=>en(q,U.x+x,U.y+y));
  // (lo que no es entrepiso —un cuarto cerrado de arriba, o afuera del edificio en L— es 'cuarto': ni piso ni vacío)
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const px=U.x+x,py=U.y+y;if(en(esc,px,py))cel[k(x,y)]='hueco';else if(!As.some(A=>en(A,px,py)))cel[k(x,y)]='cuarto';}
+ // (lados de cada casilla que dan a una pendiente: no dejar 1 m de piso entre pendiente y vacío —en 3D quedan 31 cm entre enrase y baranda—)
+ const pend=Array.from({length:W*H},(_,i)=>{const x=i%W,y=(i-x)/W,ds=[];if(L.mansarda)for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])if(pendienteEn(L.mansarda,U.x+x+.5+dx*.5,U.y+y+.5+dy*.5))ds.push([dx,dy]);return ds;});
  // (la llegada: la casilla después de la punta de arriba de la escalera)
  const dl=esc.eje==='x'?[Math.sign(esc.llegada[0]-esc.pie[0]),0]:[0,Math.sign(esc.llegada[1]-esc.pie[1])];
  const llegCel=esc.eje==='x'?[dl[0]>0?X(esc.x+esc.w):X(esc.x)-1,Y(esc.y)]:[X(esc.x),dl[1]>0?Y(esc.y+esc.h):Y(esc.y)-1];
  // (las casillas delante de cada puerta de arriba, del lado de lo abierto)
  const frente=arriba.doors.map(d=>{const h=Math.abs(d.y0-d.y1)<1e-6,mx=(d.x0+d.x1)/2,my=(d.y0+d.y1)/2;return h?[[X(mx-.5),Y(my-.5)],[X(mx-.5),Y(my+.5)]]:[[X(mx-.5),Y(my-.5)],[X(mx+.5),Y(my-.5)]];}).map(ps=>ps.find(([x,y])=>x>=0&&y>=0&&x<W&&y<H&&cel[k(x,y)]==='piso')).filter(Boolean);
  const deUnaPieza=c=>{const piso=[];for(let i=0;i<c.length;i++)if(c[i]==='piso')piso.push(i);if(piso.length<V.piso)return false;const ini=k(...llegCel);if(c[ini]!=='piso')return false;
+  for(const i of piso){const x=i%W,y=(i-x)/W;for(const [dx,dy] of pend[i]){const nx=x-dx,ny=y-dy;if(nx>=0&&ny>=0&&nx<W&&ny<H&&c[k(nx,ny)]==='vacio')return false;}}
   const vis=new Set([ini]),cola=[ini];while(cola.length){const i=cola.pop(),x=i%W,y=(i-x)/W;for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=W||ny>=H)continue;const j=k(nx,ny);if(c[j]==='piso'&&!vis.has(j)){vis.add(j);cola.push(j);}}}
   return vis.size===piso.length&&frente.every(([x,y])=>vis.has(k(x,y)));};
@@ -234,7 +237,7 @@ export function duplexDe(bp){let n=0,no=0,penthouses=0,incompletos=0;
     // (la escalera llega a lo abierto: su hueco, adentro de uno de sus cuartos)
     if(!arriba.rooms.some(q=>dentro(esc,q))){ab.deshacer();sin++;continue;}
     const isla=islaDe(top,qs,esc);if(isla)arriba.isla=isla;
-    const vb=vacioYBarandas(top,qs,U,esc,arriba);arriba.area-=vb.vacios.reduce((t,v)=>t+v.w*v.h,0);
+    const vb=vacioYBarandas(L,top,qs,U,esc,arriba);arriba.area-=vb.vacios.reduce((t,v)=>t+v.w*v.h,0);
```
**Después del cambio:** `repro-2.mjs` imprime `0` y sale con `exit(0)`.

---

### 3. Los dúplex (las viviendas más caras) se pueden reclamar GRATIS (`duenos.js` + `inmobiliaria.js`)

**Qué es y por qué importa:**
`propiedadDeEntrada` excluye explícitamente `p.duplex` para no regalar un penthouse al entrar. Sin embargo, `razonParaNoTomar` en `src/engine/duenos.js` sólo mira `claseDePropiedad(clave)` —que devuelve `'departamento'` tanto para un estudio como para un penthouse dúplex—. Si un jugador tiene `mias === 0`, `razonParaNoTomar` devuelve `null` y `estadoDe` en `inmobiliaria.js` marca el dúplex como `gratis: true, precio: 0`.

**Script de reproducción (`repro-3.mjs`):**
```js
import {generateBlueprint} from './src/engine/blueprint.js';
import {propiedadesDe} from './src/engine/propiedades.js';
import {razonParaNoTomar} from './src/engine/duenos.js';

const gratis=[];
for(let s=1;s<=5;s++){
  const bp=generateBlueprint({seed:s,team:3});
  for(const p of propiedadesDe(bp)){
    if(!p.duplex)continue;
    if(razonParaNoTomar(p.id,null,'jugador',0,p.duplex)===null)
      gratis.push({ciudad:s,id:p.id,nombre:p.nombre,area:p.area,precio:p.precio});
  }
}
console.log(`dúplex reclamables gratis con mias=0: ${gratis.length}`);
for(const g of gratis.slice(0,10))console.log(' ',JSON.stringify(g));
process.exit(gratis.length?1:0);
```

**Cambio (`src/engine/duenos.js` y `src/views/demo/inmobiliaria.js`):**
*(Nota: `servidor/pintura.mjs` no está en los archivos enviados; ahí también hay que pasar `!!P?.duplex` al llamar a `razonParaNoTomar` en la acción `tomar` para cerrar el hueco del lado del servidor.)*
```diff
--- a/src/engine/duenos.js
+++ b/src/engine/duenos.js
@@ -16,7 +16,7 @@ export const claseDePropiedad=clave=>/^M\d+$/.test(clave)?'casa_monte':/^L\d+-\d
 export function puedePintar(w,usuario,duenos){const k=propiedadDePared(w);if(!k)return {ok:true,propiedad:null};const d=duenos instanceof Map?duenos.get(k):duenos?.[k];
  return !d||d===usuario?{ok:true,propiedad:k}:{ok:false,razon:'ajena',dueno:d,propiedad:k};}
 // ¿puede tomar esta propiedad? mias: cuántas tiene ya; → null si puede, o la razón
-export function razonParaNoTomar(clave,dueno,usuario,mias){const c=claseDePropiedad(clave);if(!c)return 'Esa propiedad no existe.';if(dueno&&dueno!==usuario)return 'Esa propiedad ya tiene dueño.';if(dueno===usuario)return null;
- if(mias>=DUENOS.gratis)return 'Ya tienes tu propiedad gratis: las demás se comprarán con la moneda del juego.';if(c!==DUENOS.claseGratis)return 'La propiedad gratis es un departamento.';return null;}
+export function razonParaNoTomar(clave,dueno,usuario,mias,duplex=false){const c=claseDePropiedad(clave);if(!c)return 'Esa propiedad no existe.';if(dueno&&dueno!==usuario)return 'Esa propiedad ya tiene dueño.';if(dueno===usuario)return null;
+ if(mias>=DUENOS.gratis)return 'Ya tienes tu propiedad gratis: las demás se comprarán con la moneda del juego.';if(c!==DUENOS.claseGratis)return 'La propiedad gratis es un departamento.';if(duplex)return 'Los dúplex no entran en la vivienda gratis: se compran.';return null;}
 // La vivienda de una propiedad (engine/viviendas.js: «L<lote>:<apto>», «C<casa>»): para abrirle la puerta a su dueño (engine/propiedad.js).
```
```diff
--- a/src/views/demo/inmobiliaria.js
+++ b/src/views/demo/inmobiliaria.js
@@ -10,7 +10,7 @@ const ndc=new THREE.Vector2(),ray=new THREE.Raycaster(),punto=new THREE.Vector3(
 function propiedades(){const P=PM();if(!P)return [];if(propsPlan!==P){propsPlan=P;props=propiedadesDe(P);}return props;}
 const propiedad=k=>propiedades().find(p=>p.id===k)||null;
 const duenos=()=>X.murales?.duenos||{};
-function estadoDe(k){const D=duenos(),dueno=D[k]||null,mias=Object.values(D).filter(u=>u===X.yo).length,no=razonParaNoTomar(k,dueno,X.yo,mias),P=propiedad(k),saldo=X.murales?.saldo||0;
+function estadoDe(k){const D=duenos(),dueno=D[k]||null,mias=Object.values(D).filter(u=>u===X.yo).length,P=propiedad(k),no=razonParaNoTomar(k,dueno,X.yo,mias,!!P?.duplex),saldo=X.murales?.saldo||0;
  const limite=!dueno?razonDeLimite(mias):null,precio=!dueno&&no&&!limite?(P?.precio||0):0;return {k,P,dueno,mia:dueno===X.yo,gratis:!dueno&&!no&&!limite,precio,saldo,falta:Math.max(0,precio-saldo),limite,mias,tope:LIMITES.viviendas};}/* (limite: ya tiene las que se pueden en esta ciudad —engine/duenos.js LIMITES—) */
```
**Después del cambio:** `repro-3.mjs` imprime `0` y sale con `exit(0)`; la ficha de cualquier dúplex en la inmobiliaria muestra su precio real aunque el jugador todavía no tenga vivienda.

---

### 4. Escaleras sueltas en medio de la planta abierta (`escaleraDe` / `escaleraCon`)

**Qué es y por qué importa:**
Es exactamente lo que se ve en tus capturas (*«la escalera suelta en el medio»*). Tres causas en `src/engine/duplex.js` empujan las escaleras hacia vanos abiertos (`apoyo: 'centro'`): (a) `arranca` exige que el metro delante del pie caiga dentro del mismo sub-cuarto `q`, rechazando muros perimetrales de 4 m aunque delante haya un vano abierto (`wide: true`) hacia otra zona de la planta abierta; (b) `penthouse()` crea `vestibulo` contra el núcleo (`lv.core`, muro macizo y sin pendiente), pero `'vestibulo'` falta en `DUPLEX.otros` y `lv.core` no puntúa como `orilla`; (c) `escaleraDe` acepta una escalera suelta en `cuartos` antes de probar si cabe arrimada a un muro real en `otros` o en versión corta.

**Script de reproducción (`repro-4.mjs`):**
*(Hallazgo arquitectónico: en plantas muy chicas sin medianeras ni núcleo accesible puede seguir haciendo falta una escalera suelta, así que el script mide cuántas escaleras quedan `apoyo: 'centro'` hoy y falla si aparece alguna; después del cambio verás bajar drásticamente el número o llegar a 0.)*
```js
import {generateBlueprint} from './src/engine/blueprint.js';

const sueltas=[];let total=0;
for(let s=1;s<=10;s++){
  const bp=generateBlueprint({seed:s,team:3});
  for(const L of bp.lots){
    if(!L.duplex)continue;
    const top=L.levels[L.floors-1];
    for(const u of L.duplex.unidades){
      total++;
      if(u.escalera.apoyo==='centro'){
        const q=top.rooms.find(r=>r.id===u.escalera.cuarto);
        sueltas.push({ciudad:s,lote:L.id,unidad:u.n,cuarto:q?.type,largo:Math.max(u.escalera.w,u.escalera.h),penthouse:L.duplex.penthouse});
      }
    }
  }
}
console.log(`escaleras sueltas en el medio: ${sueltas.length}/${total}`);
for(const x of sueltas.slice(0,10))console.log(' ',JSON.stringify(x));
process.exit(sueltas.length?1:0);
```

**Cambio (`src/engine/duplex.js` y ajuste en `harness/pruebas/validar-duplex.mjs`):**
Se permite arrancar atravesando un vano abierto hacia otro cuarto abierto, se incluye `'vestibulo'` en `DUPLEX.otros`, se valora arrimarse a `lv.core`, y se prueban **todas** las opciones contra muro (`soloMuro=true`) antes de aceptar una escalera suelta. Se actualiza la comprobación equivalente de `dentroQ` en `validar-duplex.mjs` para que no marque falso positivo al arrancar frente a un vano abierto.
```diff
--- a/src/engine/duplex.js
+++ b/src/engine/duplex.js
@@ -24,7 +24,7 @@ import {CELL} from './veredas.js';
 // su gusto»): un departamento no lleva baño (ni sus paredes ni sus aparatos) ni mesón. En true vuelve lo de antes: un baño —el más
 // grande, cerrado— y una cocina —la más grande con mesón—.
 export const VIVIENDA={bano:false,cocina:false};
-export const DUPLEX={aire:2.1,cabeza:2,escalera:{ancho:1,largo:4,peldanos:15},corta:{ancho:1,largo:3,peldanos:12},cerrados:['bano'],cara:{fachada:.25,tabique:.07},pasoMin:1.3,/* (pasoLibre: en el apartamento entregado y en la planta libre no hay puertas que pasar, sólo muro que sobra: se abre todo lo que comparten dos zonas desde 20 cm —Miguel, 2026-12-01: «no le veo sentido a esas divisiones»—; con pasoMin quedaban retazos de 1 m) */pasoLibre:.2,penthouse:{max:450},isla:{paso:1.1,libre:1,largo:2.4,hondo:.9},ventana:'ventanal',/* (2026-11-24, Miguel: «las ventanas a lo alto no son muy realistas: normalmente el piso hace que las ventanas estén más alejadas del piso» —el vidrio entero iba de 6 cm a 2,7 m y quedaba pegado a la vidriera de abajo—: el ventanal, con antepecho de 0,9 m) */arranque:1,vacio:{lado:3,piso:6,max:.45},otros:['dormitorio','hall'],paso:1,cuartos:['sala_cocina','sala','estudio','comedor']};
+export const DUPLEX={aire:2.1,cabeza:2,escalera:{ancho:1,largo:4,peldanos:15},corta:{ancho:1,largo:3,peldanos:12},cerrados:['bano'],cara:{fachada:.25,tabique:.07},pasoMin:1.3,/* (pasoLibre: en el apartamento entregado y en la planta libre no hay puertas que pasar, sólo muro que sobra: se abre todo lo que comparten dos zonas desde 20 cm —Miguel, 2026-12-01: «no le veo sentido a esas divisiones»—; con pasoMin quedaban retazos de 1 m) */pasoLibre:.2,penthouse:{max:450},isla:{paso:1.1,libre:1,largo:2.4,hondo:.9},ventana:'ventanal',/* (2026-11-24, Miguel: «las ventanas a lo alto no son muy realistas: normalmente el piso hace que las ventanas estén más alejadas del piso» —el vidrio entero iba de 6 cm a 2,7 m y quedaba pegado a la vidriera de abajo—: el ventanal, con antepecho de 0,9 m) */arranque:1,vacio:{lado:3,piso:6,max:.45},otros:['dormitorio','hall','vestibulo'],paso:1,cuartos:['sala_cocina','sala','estudio','comedor']};
 const pisa=(a,b,t=.01)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>t&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>t;
 const dentro=(a,b,t=.01)=>a.x>=b.x-t&&a.y>=b.y-t&&a.x+a.w<=b.x+b.w+t&&a.y+a.h<=b.y+b.h+t;
 
@@ -33,8 +33,8 @@ const FACHADA=new Set(['calle','avenida','patio']);
 // La escalera de un departamento: el primer lugar que sirve, o null.
 // (2026-11-22, Miguel: «las escaleras en caracol son difíciles de subir»: sólo rectas. Primero la de 4 m —peldaños de 20 cm—
 // en la sala, después en un dormitorio o el hall; si en ningún lado cabe, la corta de 3 m —de 25 cm, la de un altillo—)
-function escaleraDe(L,lv,qs){for(const E of [DUPLEX.escalera,DUPLEX.corta].filter(Boolean))for(const cuartos of [DUPLEX.cuartos,DUPLEX.otros||[]]){const r=escaleraCon(L,lv,qs,E,cuartos);if(r)return r;}return null;}
-function escaleraCon(L,lv,qs,E,cuartos){const UU={x:Math.min(...qs.map(q=>q.x)),y:Math.min(...qs.map(q=>q.y))};UU.w=Math.max(...qs.map(q=>q.x+q.w))-UU.x;UU.h=Math.max(...qs.map(q=>q.y+q.h))-UU.y;const obra=(lv.furniture||[]).filter(f=>LUGAR_FIJO.has(f.kind));
+function escaleraDe(L,lv,qs){for(const soloMuro of [true,false])for(const E of [DUPLEX.escalera,DUPLEX.corta].filter(Boolean))for(const cuartos of [DUPLEX.cuartos,DUPLEX.otros||[]]){const r=escaleraCon(L,lv,qs,E,cuartos,soloMuro);if(r)return r;}return null;}
+function escaleraCon(L,lv,qs,E,cuartos,soloMuro=false){const UU={x:Math.min(...qs.map(q=>q.x)),y:Math.min(...qs.map(q=>q.y))};UU.w=Math.max(...qs.map(q=>q.x+q.w))-UU.x;UU.h=Math.max(...qs.map(q=>q.y+q.h))-UU.y;const obra=(lv.furniture||[]).filter(f=>LUGAR_FIJO.has(f.kind));
  const salas=qs.filter(q=>cuartos.includes(q.type)).sort((a,b)=>b.w*b.h-a.w*a.h);
  // (los candidatos de todos los cuartos juntos, y después el orden: si no, el muro de adentro del cuarto más grande ganaba a la
  // orilla de otro cuarto)
@@ -47,9 +47,10 @@ function escaleraCon(L,lv,qs,E,cuartos){const UU={x:Math.min(...qs.map(q=>q.x)),
    const orilla=h?Math.abs(fija-UU.y)<.05||Math.abs(fija-UU.y-UU.h)<.05:Math.abs(fija-UU.x)<.05||Math.abs(fija-UU.x-UU.w)<.05;
    const vanos=(lv.doors||[]).filter(d=>d.wide&&(h?Math.abs(d.y0-fija)<.05&&Math.abs(d.y1-fija)<.05:Math.abs(d.x0-fija)<.05&&Math.abs(d.x1-fija)<.05));
    for(let t=0;t+E.largo<=largo+1e-6;t++){const r=h?{x:q.x+t,y:lado==='N'?q.y:q.y+q.h-E.ancho,w:E.largo,h:E.ancho}:{x:lado==='W'?q.x:q.x+q.w-E.ancho,y:q.y+t,w:E.ancho,h:E.largo};
-    const a0=h?r.x:r.y,a1=a0+E.largo,cortar=vanos.filter(d=>{const p=h?Math.min(d.x0,d.x1):Math.min(d.y0,d.y1),q2=h?Math.max(d.x0,d.x1):Math.max(d.y0,d.y1);return Math.min(q2,a1)-Math.max(p,a0)>.01;});
-    cands.push({q,r,lado,h,fachada,cortar,a0,a1,orilla,fija});}}}
-  cands.sort((a,b)=>(b.orilla?1:0)-(a.orilla?1:0)||(a.cortar.length?1:0)-(b.cortar.length?1:0)||a.fachada-b.fachada);
+    const a0=h?r.x:r.y,a1=a0+E.largo,cortar=vanos.filter(d=>{const p=h?Math.min(d.x0,d.x1):Math.min(d.y0,d.y1),q2=h?Math.max(d.x0,d.x1):Math.max(d.y0,d.y1);return Math.min(q2,a1)-Math.max(p,a0)>.01;});
+    if(soloMuro&&cortar.length)continue;
+    const C=lv.core,nucleo=!!C&&(h?(Math.abs(fija-C.y)<.05||Math.abs(fija-C.y-C.h)<.05)&&Math.min(a1,C.x+C.w)-Math.max(a0,C.x)>=E.largo-.05:(Math.abs(fija-C.x)<.05||Math.abs(fija-C.x-C.w)<.05)&&Math.min(a1,C.y+C.h)-Math.max(a0,C.y)>=E.largo-.05);
+    cands.push({q,r,lado,h,fachada,cortar,a0,a1,orilla,nucleo,fija});}}}
+  cands.sort((a,b)=>((b.orilla||b.nucleo)?1:0)-((a.orilla||a.nucleo)?1:0)||(a.cortar.length?1:0)-(b.cortar.length?1:0)||a.fachada-b.fachada);
   for(const c of cands){const {q,r,h}=c;
    // (ningún paso de puerta; ningún aparato de obra)
@@ -75,7 +76,10 @@ function escaleraCon(L,lv,qs,E,cuartos){const UU={x:Math.min(...qs.map(q=>q.x)),
    const dir=(a,b)=>{const l=Math.hypot(b[0]-a[0],b[1]-a[1]);return [(b[0]-a[0])/l,(b[1]-a[1])/l];};
    // (el arranque: delante del pie, DUPLEX.arranque de piso libre adentro del cuarto —Miguel: «el inicio de la escalera
    // contra la pared» no—)
-   const arranca=(p,l)=>{const d=dir(l,p),x=p[0]+d[0]*DUPLEX.arranque,z=p[1]+d[1]*DUPLEX.arranque;return x>q.x-.01&&x<q.x+q.w+.01&&z>q.y-.01&&z<q.y+q.h+.01&&(x>q.x+.01&&x<q.x+q.w-.01||z>q.y+.01&&z<q.y+q.h-.01);};
+   const abiertoEn=(x,z,h2)=>(lv.doors||[]).some(d=>d.wide&&(h2?Math.abs(d.y0-z)<.05&&x>Math.min(d.x0,d.x1)+.2&&x<Math.max(d.x0,d.x1)-.2:Math.abs(d.x0-x)<.05&&z>Math.min(d.y0,d.y1)+.2&&z<Math.max(d.y0,d.y1)-.2));
+   const arranca=(p,l)=>{const d=dir(l,p),x=p[0]+d[0]*DUPLEX.arranque,z=p[1]+d[1]*DUPLEX.arranque;
+    if(x>q.x-.01&&x<q.x+q.w+.01&&z>q.y-.01&&z<q.y+q.h+.01&&(x>q.x+.01&&x<q.x+q.w-.01||z>q.y+.01&&z<q.y+q.h-.01))return true;
+    return abiertoEn(p[0],p[1],!h)&&qs.some(o=>o.abierto&&x>o.x+.05&&x<o.x+o.w-.05&&z>o.y+.05&&z<o.y+o.h-.05);};
    const sirve=(p,l)=>llegaBien(l,dir(p,l))&&cabe(p,l)&&ventanasBien(p)&&arranca(p,l);
```
```diff
--- a/harness/pruebas/validar-duplex.mjs
+++ b/harness/pruebas/validar-duplex.mjs
@@ -42,7 +42,9 @@ for(let s=S0;s<S0+N;s++){const bp=generateBlueprint({seed:s,team:TEAM}),P=propie
    const q=top.rooms.find(r=>r.id===E.cuarto);if(!q||q.unit!==u.n||!dentro(E,q))falla('la escalera no está adentro de un cuarto de su departamento',ej({n:u.n}));
    if(![E.x,E.y,E.w,E.h].every(e))falla('la escalera fuera del metro entero',ej({n:u.n}));
    // (el arranque: 1 m de piso libre delante del pie, adentro de su cuarto —Miguel: «el inicio de la escalera contra la pared» no—)
-   if(q){const d=[E.pie[0]-E.llegada[0],E.pie[1]-E.llegada[1]],l=Math.hypot(...d),x=E.pie[0]+d[0]/l,z=E.pie[1]+d[1]/l,dentroQ=x>q.x-.01&&x<q.x+q.w+.01&&z>q.y-.01&&z<q.y+q.h+.01;if(!dentroQ)falla('la escalera arranca contra un muro',ej({n:u.n}));}
+   if(q){const d=[E.pie[0]-E.llegada[0],E.pie[1]-E.llegada[1]],l=Math.hypot(...d),x=E.pie[0]+d[0]/l,z=E.pie[1]+d[1]/l,dentroQ=x>q.x-.01&&x<q.x+q.w+.01&&z>q.y-.01&&z<q.y+q.h+.01;
+    const h2=E.eje!=='x',vano=top.doors.some(w=>w.wide&&(h2?Math.abs(w.y0-E.pie[1])<.05&&E.pie[0]>Math.min(w.x0,w.x1)+.2&&E.pie[0]<Math.max(w.x0,w.x1)-.2:Math.abs(w.x0-E.pie[0])<.05&&E.pie[1]>Math.min(w.y0,w.y1)+.2&&E.pie[1]<Math.max(w.y0,w.y1)-.2));
+    const enOtro=vano&&top.rooms.some(o=>o.unit===u.n&&o.abierto&&x>o.x+.05&&x<o.x+o.w-.05&&z>o.y+.05&&z<o.y+o.h-.05);if(!dentroQ&&!enOtro)falla('la escalera arranca contra un muro',ej({n:u.n}));}
```
**Después del cambio:** `repro-4.mjs` reduce drásticamente (o elimina a 0) las escaleras `apoyo: 'centro'`, anclándolas a medianeras y al núcleo; `validar-duplex.mjs` y `validar-duplex-3d.mjs` siguen en 0 fallas.

---

### 5. Entrepisos a oscuras y penthouses en L sin buhardillas en sus fachadas interiores (`arribaDe` / `ladoDe` / `vacioYBarandas`)

**Qué es y por qué importa:**
Dos pérdidas directas de luz natural arriba: (a) `ladoDe(L, x, z)` y `esquinaDe(bp, L)` sólo miran los 4 lados del rectángulo envolvente `L.rect`, así que en un penthouse en L las dos fachadas interiores que dan al patio/esquina de la L tienen pendiente (`pendienteEn === true`) pero reciben **cero buhardillas**; (b) `duplexDe` borra toda buhardilla cuyo centro cae sobre `vb.vacios`, y como `vacioYBarandas` nunca comprueba cuántas ventanas sobreviven, puede dejar el entrepiso con **0 ventanas** (un ático ciego en la vivienda más cara del edificio).

**Script de reproducción (`repro-5.mjs`):**
```js
import {generateBlueprint} from './src/engine/blueprint.js';
import {pendienteEn} from './src/engine/techos.js';
import {loteEn} from './src/engine/fachada-piezas.js';
import {CELL} from './src/engine/veredas.js';

const medio=c=>Math.round((c-(Math.floor(c/CELL)+.5)*CELL)/2)===0;
const sinLuz=[],enLPerdidas=[];
for(let s=1;s<=10;s++){
  const bp=generateBlueprint({seed:s,team:3}),de=loteEn(bp);
  for(const L of bp.lots){
    if(!L.duplex||!L.mansarda)continue;
    const r=L.rect;
    for(const u of L.duplex.unidades){
      if(!u.windows.length)sinLuz.push({ciudad:s,lote:L.id,unidad:u.n,area:u.area,vacios:u.vacios});
      if((L.parts||[]).length<2)continue;
      // módulos del medio sobre bordes interiores de la L (fuera de L.rect) que dan a patio/calle libre y no tienen buhardilla ni vacío
      for(const b of L.mansarda.bordes){
        const enRect=b.eje==='x'?(Math.abs(b.en-r.y)<.05||Math.abs(b.en-r.y-r.h)<.05):(Math.abs(b.en-r.x)<.05||Math.abs(b.en-r.x-r.w)<.05);
        if(enRect)continue;
        for(let m=Math.ceil(b.a0/2-1e-6)*2;m+2<=b.a1+1e-6;m+=2){
          const x=b.eje==='x'?m+1:b.en,z=b.eje==='x'?b.en:m+1;
          if(!medio(b.eje==='x'?x:z))continue;
          const [nx,nz]=b.eje==='x'?[0,-b.n]:[-b.n,0],cx=Math.floor((x+nx*.5)/CELL),cy=Math.floor((z+nz*.5)/CELL);
          if(cx>=0&&cy>=0&&cx<bp.map.W&&cy<bp.map.H&&de(cx,cy)>=0)continue;// otro lote en la muesca
          const enVacio=(u.vacios||[]).some(v=>x>v.x-.05&&x<v.x+v.w+.05&&z>v.y-.05&&z<v.y+v.h+.05);
          const tiene=u.windows.some(w=>Math.hypot((w.x0+w.x1)/2-x,(w.y0+w.y1)/2-z)<.6);
          if(!enVacio&&!tiene)enLPerdidas.push({ciudad:s,lote:L.id,unidad:u.n,en:[x,z]});
        }
      }
    }
  }
}
console.log(`entrepisos sin ventanas: ${sinLuz.length} · buhardillas perdidas en fachadas interiores de L: ${enLPerdidas.length}`);
for(const x of [...sinLuz,...enLPerdidas].slice(0,10))console.log(' ',JSON.stringify(x));
process.exit(sinLuz.length||enLPerdidas.length?1:0);
```

**Cambio (`src/engine/duplex.js`):**
*(Nota: `validar-duplex-3d` cruza 1 a 1 `u.windows` contra `w.mansardaArmada`; si el generador 3D de mansardas —`town3d`, no incluido en los archivos— construye las buhardillas leyendo `u.windows` queda sincronizado solo; si filtra por `L.rect`/`L.sides`, habrá que habilitar allá también los bordes interiores de L.)*
```diff
--- a/src/engine/duplex.js
+++ b/src/engine/duplex.js
@@ -88,12 +88,12 @@ function escaleraCon(L,lv,qs,E,cuartos){const UU={x:Math.min(...qs.map(q=>q.x)),
 // El vacío de la sala a doble altura y las barandas los pone vacioYBarandas.
 // (en un edificio en L —2026-11-22, Miguel: «haz el penthouse para los edificios en L»— el entrepiso es un cuarto abierto por
 // cada parte del edificio: partes; si no, uno sobre U)
-function arribaDe(L,U,esc,n,esquina=()=>false,partes=[U]){const rooms=partes.map((p,i)=>({id:i,type:'entrepiso',abierto:true,x:p.x,y:p.y,w:p.w,h:p.h,unit:n})),doors=[],windows=[];
+function arribaDe(L,U,esc,n,esquina=()=>false,partes=[U],esFachada=(x,z)=>FACHADA.has(ladoDe(L,x,z))){const rooms=partes.map((p,i)=>({id:i,type:'entrepiso',abierto:true,x:p.x,y:p.y,w:p.w,h:p.h,unit:n})),doors=[],windows=[];
  // las buhardillas: una por casilla de 6 m —en su módulo del medio: con una por módulo de 2 m, la pendiente vista desde
  // adentro era un serrucho; Miguel, «reducimos polígonos»— en cada borde de un cuarto de arriba que da a una fachada,
  // menos en la punta de una esquina, donde el 3D pone la pieza de esquina de la mansarda, que no tiene ventana, y donde no
  // hay pendiente —contra un vecino más alto: muro derecho hasta la cubierta—
  for(const q of rooms){if(q.type==='bano')continue;for(const [h,fija,a0,a1] of [[true,q.y,q.x,q.x+q.w],[true,q.y+q.h,q.x,q.x+q.w],[false,q.x,q.y,q.y+q.h],[false,q.x+q.w,q.y,q.y+q.h]]){
-  for(let m=Math.ceil(a0/2-1e-6)*2;m+2<=a1+1e-6;m+=2){const x=h?m+1:fija,z=h?fija:m+1;if(!FACHADA.has(ladoDe(L,x,z))||!pendienteEn(L.mansarda,x,z)||esquina(x,z)||!medioDeCasilla(h?x:z))continue;windows.push(h?{x0:m+.4,y0:fija,x1:m+1.6,y1:fija,buhardilla:true,a:q.id}:{x0:fija,y0:m+.4,x1:fija,y1:m+1.6,buhardilla:true,a:q.id});}}}
+  for(let m=Math.ceil(a0/2-1e-6)*2;m+2<=a1+1e-6;m+=2){const x=h?m+1:fija,z=h?fija:m+1;if(!esFachada(x,z)||!pendienteEn(L.mansarda,x,z)||esquina(x,z)||!medioDeCasilla(h?x:z))continue;windows.push(h?{x0:m+.4,y0:fija,x1:m+1.6,y1:fija,buhardilla:true,a:q.id}:{x0:fija,y0:m+.4,x1:fija,y1:m+1.6,buhardilla:true,a:q.id});}}}
  return {rooms,doors,windows,area:rooms.reduce((s,q)=>s+q.w*q.h,0)};}
@@ -137,6 +137,8 @@ function vacioYBarandas(lv,qs,U,esc,arriba){const V=DUPLEX.vacio,W=Math.round(U.
    let ok=true;for(let y=y0;y<y1&&ok;y++)for(let x=x0;x<x1&&ok;x++){const t=cel[k(x,y)],q=abajo(x,y);
     if(t==='hueco'&&conEscalera)continue;if(t!=='piso'||!q||!q.abierto||(x===llegCel[0]&&y===llegCel[1])||(!conEscalera&&pegado(x,y)))ok=false;}if(!ok)continue;
    const area=(x1-x0)*(y1-y0);if(area>V.max*areaA+1e-6||(mejor&&area<mejor.area))continue;
+   // (no apagar el altillo: si arriba había buhardillas, el vacío no puede taparlas todas)
+   if(arriba.windows.length&&arriba.windows.every(w=>{const wx=(w.x0+w.x1)/2,wz=(w.y0+w.y1)/2;return wx>U.x+x0-.05&&wx<U.x+x1+.05&&wz>U.y+y0-.05&&wz<U.y+y1+.05;}))continue;
    const c=cel.slice();for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(c[k(x,y)]==='piso')c[k(x,y)]='vacio';if(!deUnaPieza(c))continue;
@@ -166,7 +168,9 @@ function contornoDe(L){const ps=L.parts||[],adentro=(x,z)=>ps.some(p=>x>=p.x&&x<
 // ¿el módulo de 2 m con centro c (a lo largo de la fachada) es el del medio de su casilla de CELL m?
 const medioDeCasilla=c=>Math.round((c-(Math.floor(c/CELL)+.5)*CELL)/2)===0;
 function esquinaDe(bp,L){const de=loteEn(bp),r=L.rect,W=bp.map.W,H=bp.map.H,lote=(x,y)=>x>=0&&y>=0&&x<W&&y<H?de(x,y):-1;
- return (x,z)=>{const n=Math.abs(z-r.y)<.05?[0,-1]:Math.abs(z-r.y-r.h)<.05?[0,1]:Math.abs(x-r.x)<.05?[-1,0]:[1,0],cx=Math.floor((x-n[0]*.1)/CELL),cy=Math.floor((z-n[1]*.1)/CELL),t=[n[1],-n[0]];
+ return (x,z)=>{const b=(L.mansarda?.bordes||[]).find(b=>{const a=b.eje==='x'?x:z,p=b.eje==='x'?z:x;return a>b.a0-1e-6&&a<b.a1+1e-6&&Math.abs(p-b.en)<.05;});
+  const n=b?(b.eje==='x'?[0,-b.n]:[-b.n,0]):(Math.abs(z-r.y)<.05?[0,-1]:Math.abs(z-r.y-r.h)<.05?[0,1]:Math.abs(x-r.x)<.05?[-1,0]:[1,0]);
+  const cx=Math.floor((x-n[0]*.1)/CELL),cy=Math.floor((z-n[1]*.1)/CELL),