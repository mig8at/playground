// LA LUZ QUE SE ESCAPA, MEDIDA EN LO DIBUJADO (2026-11-29, Miguel: «valida que no tenga huecos de salida de luz que no sean las puertas,
// ventanas y balcones; si sale luz de otro lugar es porque hay que validar por qué pasa y corregirlo»). engine/unidades.js prueba que el PLANO
// de un apartamento cierra; esto mira el 3D que salió de ese plano. Parado adentro —en el centro de cada zona, a la altura de los ojos— se
// dibuja hacia las seis caras de un cubo y se lee, píxel por píxel, A QUÉ DISTANCIA está lo primero que se ve. Por el plano se sabe a qué
// distancia termina el apartamento en esa dirección (su pared, su piso o su techo): si lo que se ve está MÁS LEJOS que eso, por ahí no hay nada
// que tape —una fuga—. Cada fuga se clasifica por dónde sale: por una VENTANA o una PUERTA del plano (permitido: son sus aberturas), o por un
// MURO, el PISO o el TECHO (no debería: eso es lo que se corrige en el generador).
// Para medir, todo se dibuja opaco —un vidrio cuenta como cerrado— y sólo se usa la profundidad. No toca el juego: arma su propio lienzo.
import * as THREE from 'three';
// (duplexHasta: en un dúplex —techoAbierto— sólo se mide su primer nivel hasta esa altura: arriba, la sala a doble altura sigue hacia su
// segundo nivel y su mansarda, que tienen otra forma que este medidor todavía no conoce; queda dicho en el resultado: `parcial`)
export const FUGAS={lado:96,ojos:1.5,margen:.6,paso:.1,lejos:80,minimo:4,cercaVano:.45,alto:3,duplexHasta:2.6};
let rtA=null,rtB=null,quad=null,camQ=null,escQ=null,camC=null;const OPACO=new THREE.MeshBasicMaterial({color:0x000000,fog:false});
function preparar(S){if(rtA)return;rtA=new THREE.WebGLRenderTarget(S,S,{depthTexture:new THREE.DepthTexture(S,S,THREE.UnsignedIntType)});rtB=new THREE.WebGLRenderTarget(S,S,{type:THREE.FloatType,format:THREE.RGBAFormat,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
 camC=new THREE.PerspectiveCamera(90,1,.05,400);camQ=new THREE.OrthographicCamera(-1,1,1,-1,0,1);escQ=new THREE.Scene();
 quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:{tD:{value:null},near:{value:.05},far:{value:400}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:'#include <packing>\nuniform sampler2D tD;uniform float near,far;varying vec2 v;void main(){float z=texture2D(tD,v).x;gl_FragColor=vec4(-perspectiveDepthToViewZ(z,near,far),0.,0.,1.);}'}));escQ.add(quad);}
const CARAS=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
// Las fugas desde un punto: {renderer, scene}, ojo {x,y,z}, salida(dx,dy,dz) → {t, por:'muro'|'piso'|'techo', x,y,z} (dónde termina el
// apartamento en esa dirección), vano(x,y,z) → 'ventana' | 'puerta' | null (¿ese punto del borde es una abertura del plano?).
export function fugasDesde({renderer,scene},ojo,salida,vano){const S=FUGAS.lado;preparar(S);const fondo=scene.background,niebla=scene.fog,om=scene.overrideMaterial,rt=renderer.getRenderTarget(),buf=new Float32Array(S*S*4),d=new THREE.Vector3(),f=new THREE.Vector3();
 const cuenta={ventana:0,puerta:0,muro:0,piso:0,techo:0},donde=new Map();let pixeles=0;scene.overrideMaterial=OPACO;scene.fog=null;scene.background=null;
 try{for(const c of CARAS){camC.position.set(ojo.x,ojo.y,ojo.z);camC.up.set(Math.abs(c[1])>.5?0:0,Math.abs(c[1])>.5?0:1,Math.abs(c[1])>.5?1:0);camC.lookAt(ojo.x+c[0],ojo.y+c[1],ojo.z+c[2]);camC.updateMatrixWorld(true);
   renderer.setRenderTarget(rtA);renderer.clear();renderer.render(scene,camC);quad.material.uniforms.tD.value=rtA.depthTexture;scene.overrideMaterial=null;renderer.setRenderTarget(rtB);renderer.render(escQ,camQ);scene.overrideMaterial=OPACO;renderer.readRenderTargetPixels(rtB,0,0,S,S,buf);
   camC.getWorldDirection(f);for(let j=0;j<S;j++)for(let i=0;i<S;i++){pixeles++;d.set((i+.5)/S*2-1,(j+.5)/S*2-1,.5).unproject(camC).sub(camC.position).normalize();const cos=d.dot(f),dist=Math.min(FUGAS.lejos,buf[(j*S+i)*4]/Math.max(.05,cos)),e=salida(d.x,d.y,d.z);
     if(!e||dist<=e.t+FUGAS.margen)continue;const k=e.por==='muro'?(vano(e.x,e.y,e.z)||'muro'):e.por;cuenta[k]++;if(k==='muro'||k==='piso'||k==='techo'){const q=k+'@'+(Math.round(e.x*2)/2)+','+(Math.round(e.y*2)/2)+','+(Math.round(e.z*2)/2);donde.set(q,(donde.get(q)||0)+1);}}}}
 finally{scene.overrideMaterial=om;scene.fog=niebla;scene.background=fondo;renderer.setRenderTarget(rt);}
 return {pixeles,cuenta,donde:[...donde].sort((a,b)=>b[1]-a[1]).slice(0,6)};}
// Las fugas de UN APARTAMENTO: L y lv del plano (el lote y su nivel), n su número, y0 la altura de su piso. Un punto por zona.
// → {puntos, pixeles, cuenta, fugas: [{por, en:[x,y,z], pixeles, zona}], cumple}
export function fugasDeUnidad(X,L,lv,n,y0,{techoAbierto=false}={}){const qs=lv.rooms.filter(q=>q.unit===n),ids=new Set(qs.map(q=>q.id)),y1=y0+FUGAS.alto,P=FUGAS.paso,dentro=(x,z)=>qs.some(q=>x>=q.x&&x<=q.x+q.w&&z>=q.y&&z<=q.y+q.h);
 const vanos=[...(lv.windows||[]).map(w=>({...w,k:'ventana'})),...(lv.doors||[]).filter(d=>ids.has(d.a)!==ids.has(d.b)).map(d=>({...d,k:'puerta'}))];
 const vano=(x,y,z)=>{for(const v of vanos){const ax=v.x1-v.x0,az=v.y1-v.y0,l2=ax*ax+az*az||1,t=Math.max(0,Math.min(1,((x-v.x0)*ax+(z-v.y0)*az)/l2));if(Math.hypot(x-(v.x0+ax*t),z-(v.y0+az*t))<FUGAS.cercaVano)return v.k;}return null;};
 const total={ventana:0,puerta:0,muro:0,piso:0,techo:0},fugas=[];let pixeles=0;
 for(const q of qs){const ojo={x:q.x+q.w/2,y:y0+FUGAS.ojos,z:q.y+q.h/2};
  const salida=(dx,dy,dz)=>{for(let t=P;t<60;t+=P){const x=ojo.x+dx*t,y=ojo.y+dy*t,z=ojo.z+dz*t;if(y<=y0)return {t,por:'piso',x,y,z};if(y>=y1)return techoAbierto?null:{t,por:'techo',x,y,z};if(!dentro(x,z))return techoAbierto&&y>y0+FUGAS.duplexHasta?null:{t,por:'muro',x,y,z};}return null;};
  const r=fugasDesde(X,ojo,salida,vano);pixeles+=r.pixeles;for(const k in total)total[k]+=r.cuenta[k];for(const [donde,px] of r.donde)if(px>=FUGAS.minimo){const [por,xyz]=donde.split('@');fugas.push({por,en:xyz.split(',').map(Number),pixeles:px,zona:q.type});}}
 return {puntos:qs.length,pixeles,cuenta:total,fugas,cumple:!fugas.length,parcial:!!techoAbierto};}
