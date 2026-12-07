// LA LUZ QUE SE ESCAPA, MEDIDA EN LO DIBUJADO (2026-11-29, Miguel: «valida que no tenga huecos de salida de luz que no sean las puertas,
// ventanas y balcones; si sale luz de otro lugar es porque hay que validar por qué pasa y corregirlo»). engine/unidades.js prueba que el PLANO
// de un apartamento cierra; esto mira el 3D que salió de ese plano. Parado adentro —en el centro de cada zona, a la altura de los ojos— se
// dibuja hacia las seis caras de un cubo y se lee, píxel por píxel, A QUÉ DISTANCIA está lo primero que se ve. Por el plano se sabe a qué
// distancia termina el apartamento en esa dirección (su pared, su piso o su techo): si lo que se ve está MÁS LEJOS que eso, por ahí no hay nada
// que tape —una fuga—. Cada fuga se clasifica por dónde sale: por una VENTANA o una PUERTA del plano (permitido: son sus aberturas), o por un
// MURO, el PISO o el TECHO (no debería: eso es lo que se corrige en el generador).
// Se dibuja CON LOS MATERIALES DEL JUEGO, tal como se ve, y sólo se usa la profundidad (2026-12-01: forzar un material único engañaba de dos
// maneras —con una sola cara, el techo de la mansarda, que se ve por detrás, salía abierto; con las dos, la «caja de lejos» del edificio tapaba
// una fachada quitada y el medidor quedaba ciego—). Un vidrio que no escribe profundidad cuenta como abertura: sale por su ventana, permitido.
// No toca el juego: arma su propio lienzo.
import * as THREE from 'three';
import {MANSARDA} from '../engine/medidas.js';
// (minimo: los píxeles juntos, en un mismo medio metro del borde, que hacen una fuga. Con 4, nueve tipos de la ciudad 1 dan grupos de 4 a 6
// píxeles en esquinas del edificio y en el borde de los vacíos de los dúplex; no se confirmaron a la vista —pueden ser el canto de dos piezas
// visto casi de lado— y con 8 no cuentan. Queda anotado: es el límite de lo que este medidor asegura)
export const FUGAS={lado:96,ojos:1.5,margen:.6,paso:.1,lejos:80,minimo:8,cercaVano:.45,alto:3};
let rtA=null,rtB=null,quad=null,camQ=null,escQ=null,camC=null;
function preparar(S){if(rtA)return;rtA=new THREE.WebGLRenderTarget(S,S,{depthTexture:new THREE.DepthTexture(S,S,THREE.UnsignedIntType)});rtB=new THREE.WebGLRenderTarget(S,S,{type:THREE.FloatType,format:THREE.RGBAFormat,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
 camC=new THREE.PerspectiveCamera(90,1,.05,400);camQ=new THREE.OrthographicCamera(-1,1,1,-1,0,1);escQ=new THREE.Scene();
 quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:{tD:{value:null},near:{value:.05},far:{value:400}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:'#include <packing>\nuniform sampler2D tD;uniform float near,far;varying vec2 v;void main(){float z=texture2D(tD,v).x;gl_FragColor=vec4(-perspectiveDepthToViewZ(z,near,far),0.,0.,1.);}'}));escQ.add(quad);}
const CARAS=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
// Las fugas desde un punto: {renderer, scene}, ojo {x,y,z}, salida(dx,dy,dz) → {t, por:'muro'|'piso'|'techo', x,y,z} (dónde termina el
// apartamento en esa dirección), vano(x,y,z) → 'ventana' | 'puerta' | null (¿ese punto del borde es una abertura del plano?).
// (sonda —opcional—: recibe cada píxel (salida, distancia vista): para mirar de cerca un lugar)
export function fugasDesde({renderer,scene},ojo,salida,vano,sonda=null){const S=FUGAS.lado;preparar(S);const fondo=scene.background,niebla=scene.fog,rt=renderer.getRenderTarget(),buf=new Float32Array(S*S*4),d=new THREE.Vector3(),f=new THREE.Vector3();
 const cuenta={ventana:0,puerta:0,muro:0,piso:0,techo:0,entrepiso:0},donde=new Map();let pixeles=0;scene.fog=null;scene.background=null;
 try{for(const c of CARAS){camC.position.set(ojo.x,ojo.y,ojo.z);camC.up.set(Math.abs(c[1])>.5?0:0,Math.abs(c[1])>.5?0:1,Math.abs(c[1])>.5?1:0);camC.lookAt(ojo.x+c[0],ojo.y+c[1],ojo.z+c[2]);camC.updateMatrixWorld(true);
   renderer.setRenderTarget(rtA);renderer.clear();renderer.render(scene,camC);quad.material.uniforms.tD.value=rtA.depthTexture;renderer.setRenderTarget(rtB);renderer.render(escQ,camQ);renderer.readRenderTargetPixels(rtB,0,0,S,S,buf);
   camC.getWorldDirection(f);for(let j=0;j<S;j++)for(let i=0;i<S;i++){pixeles++;d.set((i+.5)/S*2-1,(j+.5)/S*2-1,.5).unproject(camC).sub(camC.position).normalize();const cos=d.dot(f),dist=Math.min(FUGAS.lejos,buf[(j*S+i)*4]/Math.max(.05,cos)),e=salida(d.x,d.y,d.z);if(sonda&&e)sonda(e,dist);
     if(!e||dist<=e.t+FUGAS.margen)continue;const k=e.por==='muro'?(vano(e.x,e.y,e.z)||'muro'):e.por;cuenta[k]++;if(k==='muro'||k==='piso'||k==='techo'||k==='entrepiso'){const q=k+'@'+(Math.round(e.x*2)/2)+','+(Math.round(e.y*2)/2)+','+(Math.round(e.z*2)/2);donde.set(q,(donde.get(q)||0)+1);}}}}
 finally{scene.fog=niebla;scene.background=fondo;renderer.setRenderTarget(rt);}
 return {pixeles,cuenta,donde:[...donde].sort((a,b)=>b[1]-a[1]).slice(0,6)};}
// Las fugas de UN APARTAMENTO: L y lv del plano (el lote y su nivel), n su número, y0 la altura de su piso. Un punto por zona.
// EL DÚPLEX ENTERO (2026-12-01, Miguel: «sí, los dúplex»): si el apartamento es un dúplex (engine/duplex.js: L.duplex.unidades), su volumen son
// DOS cajas —abajo, sus zonas hasta FUGAS.alto; arriba, su entrepiso hasta la cumbrera de la mansarda (MANSARDA.alto + cubierta)— unidas por
// sus VACÍOS (la sala a doble altura, el hueco de su escalera): por un vacío se pasa de un nivel al otro; fuera de él, entre los dos hay losa
// («entrepiso»: verla de lejos también es una fuga). Arriba el muro de la mansarda va retirado hacia adentro: queda más cerca que la caja, y
// eso no molesta —sólo cuenta lo que se ve MÁS LEJOS que la caja—. Se mira también desde arriba: un punto del entrepiso que no cae en un vacío.
// → {puntos, pixeles, cuenta, fugas: [{por, en:[x,y,z], pixeles, zona}], cumple, duplex}
export function fugasDeUnidad(X,L,lv,n,y0,{techoAbierto=false}={}){const qs=lv.rooms.filter(q=>q.unit===n),ids=new Set(qs.map(q=>q.id)),y1=y0+FUGAS.alto,P=FUGAS.paso,en=(rs,x,z)=>rs.some(q=>x>=q.x&&x<=q.x+q.w&&z>=q.y&&z<=q.y+q.h),dentro=(x,z)=>en(qs,x,z);
 const dx=lv.level===L.floors-1||L.levels.indexOf(lv)===L.floors-1?L.duplex?.unidades?.find(u=>u.n===n):null,arriba=dx?.rooms||[],vacios=dx?[...(dx.vacios||[]),...(dx.escalera?[dx.escalera]:[])]:[],/* (y el hueco de la escalera, también cuando va aparte de la doble altura —2026-12-06, engine/duplex.js vacioYBarandas: antes siempre iba adentro—) */y2=y1+MANSARDA.alto+MANSARDA.cubierta;
 const vanos=[...(lv.windows||[]).map(w=>({...w,k:'ventana'})),...(lv.doors||[]).filter(d=>ids.has(d.a)!==ids.has(d.b)).map(d=>({...d,k:'puerta'})),...(dx?.windows||[]).map(w=>({...w,k:'ventana'})),...(dx?.doors||[]).filter(d=>d.afuera||d.terraza||typeof d.b==='string').map(d=>({...d,k:'puerta'}))];
 const vano=(x,y,z)=>{for(const v of vanos){const ax=v.x1-v.x0,az=v.y1-v.y0,l2=ax*ax+az*az||1,t=Math.max(0,Math.min(1,((x-v.x0)*ax+(z-v.y0)*az)/l2));if(Math.hypot(x-(v.x0+ax*t),z-(v.y0+az*t))<FUGAS.cercaVano)return v.k;}return null;};
 const total={ventana:0,puerta:0,muro:0,piso:0,techo:0,entrepiso:0},fugas=[];let pixeles=0;
 // (dónde termina el apartamento desde `ojo` en una dirección: marchando de a FUGAS.paso por sus dos cajas)
 const salidaDe=ojo=>(ddx,ddy,ddz)=>{let abajo=ojo.y<y1;for(let t=P;t<60;t+=P){const x=ojo.x+ddx*t,y=ojo.y+ddy*t,z=ojo.z+ddz*t;if(y<=y0)return {t,por:'piso',x,y,z};
   if(y<y1){if(!abajo){if(!en(vacios,x,z))return {t,por:'entrepiso',x,y,z};abajo=true;}if(!dentro(x,z))return {t,por:'muro',x,y,z};}
   else{if(!dx)return techoAbierto?null:{t,por:'techo',x,y,z};if(abajo){if(!en(vacios,x,z))return {t,por:'entrepiso',x,y,z};abajo=false;}if(y>=y2)return {t,por:'techo',x,y,z};if(!en(arriba,x,z))return {t,por:'muro',x,y,z};}}return null;};
 const ojos=qs.map(q=>({x:q.x+q.w/2,y:y0+FUGAS.ojos,z:q.y+q.h/2,zona:q.type}));
 // (arriba: el punto del entrepiso más cerca de su centro que no cae en un vacío)
 for(const r of arriba){let mejor=null,md=1e9;const cx=r.x+r.w/2,cz=r.y+r.h/2;for(let x=r.x+1;x<r.x+r.w;x+=1)for(let z=r.y+1;z<r.y+r.h;z+=1){if(en(vacios.map(v=>({x:v.x-.6,y:v.y-.6,w:v.w+1.2,h:v.h+1.2})),x,z))continue;const d=Math.hypot(x-cx,z-cz);if(d<md){md=d;mejor={x,z};}}if(mejor)ojos.push({x:mejor.x,y:y1+FUGAS.ojos,z:mejor.z,zona:'entrepiso'});}
 for(const ojo of ojos){const r=fugasDesde(X,ojo,salidaDe(ojo),vano);pixeles+=r.pixeles;for(const k in total)total[k]+=r.cuenta[k]||0;for(const [donde,px] of r.donde)if(px>=FUGAS.minimo){const [por,xyz]=donde.split('@');fugas.push({por,en:xyz.split(',').map(Number),pixeles:px,zona:ojo.zona});}}
 return {puntos:ojos.length,pixeles,cuenta:total,fugas,cumple:!fugas.length,duplex:!!dx,parcial:false};}

// Las fugas de UNA CASA del monte (2026-12-01, Miguel: «sí, pasa a las casas»). h: la casa armada (lib/vivienda3d.js: {x, y, z, ry, plan}),
// con su plano de adentro en plan.spec.hogar (u a lo ancho, v desde el frente; en la casa, x = u − ox, z = D − v − oz, y la casa girada ry en
// el mundo). Su volumen: una caja por piso —sus cuartos de adentro; el porche y la terraza son afuera— y, entre los dos pisos, el hueco de la
// ESCALERA: por ahí se pasa de uno a otro; fuera de él hay losa («entrepiso»). Las aberturas son las del plano armado (plan.openings: cada
// puerta y cada ventana de afuera, con su ancho y su alto): salir por una, dentro de su alto, está permitido. Un punto por cuarto.
export function fugasDeCasa(X,h){const P=h.plan,H=P.spec.hogar,co=Math.cos(h.ry||0),si=Math.sin(h.ry||0),AF=new Set(['porche','terraza']),paso=FUGAS.paso;
 const aLocal=(wx,wy,wz)=>{const dx=wx-h.x,dz=wz-h.z;return [dx*co-dz*si,wy-h.y,dx*si+dz*co];},aMundo=(lx,ly,lz)=>({x:h.x+lx*co+lz*si,y:h.y+ly,z:h.z-lx*si+lz*co});
 const rect=q=>({x0:q.u0-P.ox,x1:q.u1-P.ox,z0:P.D-q.v1-P.oz,z1:P.D-q.v0-P.oz,tipo:q.type}),en=(rs,x,z)=>rs.some(r=>x>=r.x0&&x<=r.x1&&z>=r.z0&&z<=r.z1);
 const N=H.levels.map(lv=>lv.rooms.filter(q=>!AF.has(q.type)).map(rect)),yN=[P.FLOOR0,P.H1,P.H1+(P.H1-P.FLOOR0)],dos=H.levels.length>1,esc=dos?H.levels[1].rooms.filter(q=>q.type==='escalera').map(rect):[],yTope=dos?yN[2]:yN[1];
 const vano=(wx,wy,wz)=>{const [x,y,z]=aLocal(wx,wy,wz);for(const o of P.openings||[]){if(o.inner)continue;const a=o.axis==='x'?x:z,b=o.axis==='x'?z:x,m=(o.ext??o.w/2)+.15;if(Math.abs(b-o.at)<FUGAS.cercaVano&&Math.abs(a-o.c)<m&&y>o.y0-.25&&y<o.y0+o.h+.25)return o.kind==='window'?'ventana':'puerta';}return null;};
 const total={ventana:0,puerta:0,muro:0,piso:0,techo:0,entrepiso:0},fugas=[];let pixeles=0;const ojos=[];
 H.levels.forEach((lv,k)=>{for(const q of lv.rooms){if(AF.has(q.type)||(q.type==='escalera'&&k>0))continue;const r=rect(q);ojos.push({l:[(r.x0+r.x1)/2,yN[k]+FUGAS.ojos,(r.z0+r.z1)/2],zona:q.type+(k?' (arriba)':'')});}});
 for(const o of ojos){const [ex,ey,ez]=o.l,ojo=aMundo(ex,ey,ez);
  const salida=(wdx,wdy,wdz)=>{const dx=wdx*co-wdz*si,dy=wdy,dz=wdx*si+wdz*co;let k=ey<yN[1]?0:1;const fin=(t,por,x,y,z)=>({t,por,...aMundo(x,y,z)});
   for(let t=paso;t<60;t+=paso){const x=ex+dx*t,y=ey+dy*t,z=ez+dz*t;if(y<=yN[0])return fin(t,'piso',x,y,z);if(y>=yTope)return fin(t,'techo',x,y,z);const kk=y<yN[1]?0:1;if(kk!==k){if(!en(esc,x,z))return fin(t,'entrepiso',x,y,z);k=kk;}if(!en(N[k]||[],x,z))return fin(t,'muro',x,y,z);}return null;};
  const r=fugasDesde(X,ojo,salida,vano);pixeles+=r.pixeles;for(const c in total)total[c]+=r.cuenta[c]||0;for(const [donde,px] of r.donde)if(px>=FUGAS.minimo){const [por,xyz]=donde.split('@');fugas.push({por,en:xyz.split(',').map(Number),pixeles:px,zona:o.zona});}}
 return {puntos:ojos.length,pixeles,cuenta:total,fugas,cumple:!fugas.length};}
