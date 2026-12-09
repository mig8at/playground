// LOS GRÁFICOS, fuera de la vista (2026-11-28, Miguel: «ordenar el proyecto y el código para que sea más fácil de mantener»): la calidad
// (baja, media, alta), la resolución —fija o que se adapta sola— y la medición de cada cuadro vivían en views/DemoView.vue.
// crearGraficos(X) recibe de la vista el dibujante, el compositor, el sol, el brillo, el lienzo y el recuadro de los cuadros (X.rinde).
import * as THREE from 'three';
import {reactive,watch} from 'vue';
import {AUTOS_DETALLE} from '../../lib/autos3d.js';
import {NIEBLA_DETALLE} from '../../lib/niebla-detalle.js';

export function crearGraficos(X){
let rindeN=0,rindeT=0,rindeLlamadas=0,rindeTris=0,rindePeor=0,rindeUlt=0;
// LA RESOLUCIÓN QUE SE ADAPTA (2026-11-26, Miguel, con Chrome a pantalla completa en su monitor 5K: 13 cuadros/s): el juego dibuja a 1,5 × la
// resolución de la ventana —en 5K, casi 4K, con suavizado y dos pasos de posproceso encima—. Cada medio segundo mira lo que tardó el cuadro:
// pasado RESOLUCION.lento ms, baja la escala de píxeles un 15 % (hasta RESOLUCION.min); por debajo de RESOLUCION.holgado, la sube de a 8 %
// hasta la de siempre. El recuadro de los cuadros dice la tarjeta que usa el navegador y a cuánto dibuja. ?resolucion=fija la deja quieta.
const RESOLUCION={max:Math.min(1.5,window.devicePixelRatio||1),min:.5,lento:36,holgado:22,fija:new URLSearchParams(location.search).get('resolucion')==='fija'};
// LA CALIDAD Y LA RESOLUCIÓN, A ELEGIR (2026-11-27, Miguel: «agrégale resolución para poder hacer pruebas, e incluso low, medium, high para el
// rendimiento del PC»). El botón Gráficos (o la tecla G) abre el menú; se guarda en este navegador y también va por la dirección
// (?calidad=baja|media|alta&resolucion=auto|50|75|100). La calidad decide:
//  · max: la escala de píxeles más alta (sobre los píxeles de la ventana; 1,5 es más fino que la pantalla);
//  · msaa: el suavizado de bordes (muestras); sombras: el tamaño del mapa de sombras del sol (0, sin sombras);
//  · brillo (el bloom de la noche) y contornos (las aristas de adentro de los edificios);
//  · autos: los píxeles de alto en que cada auto baja de nivel (autos3d AUTOS_DETALLE); plantas: dónde, dentro de la niebla, bajan las
//    plantas (niebla-detalle NIEBLA_DETALLE.pasos).
// La resolución: auto —baja sola si el cuadro pasa de 36 ms y vuelve cuando sobra—, o fija al 50, 75 o 100 % de la pantalla.
const CALIDADES={baja:{nombre:'Baja',max:1,msaa:0,sombras:0,brillo:false,contornos:false,autos:[120,50,20],plantas:[.45,.6,.75]},
 media:{nombre:'Media',max:1.25,msaa:2,sombras:1024,brillo:true,contornos:true,autos:[80,35,14],plantas:[.6,.72,.85]},
 alta:{nombre:'Alta',max:1.5,msaa:4,sombras:2048,brillo:true,contornos:true,autos:[60,25,10],plantas:[.7,.8,.9]}};
const ESCALAS=['auto','50','75','100'];
const grafico=reactive((()=>{const q=new URLSearchParams(location.search);let g={};try{g=JSON.parse(localStorage.getItem('mycity:graficos')||'{}');}catch{}
 const calidad=CALIDADES[q.get('calidad')]?q.get('calidad'):CALIDADES[g.calidad]?g.calidad:'alta',escala=ESCALAS.includes(q.get('resolucion'))?q.get('resolucion'):q.get('resolucion')==='fija'?'100':ESCALAS.includes(g.escala)?g.escala:'auto';return {calidad,escala,abierto:false};})());
function aplicarGraficos(){const C=CALIDADES[grafico.calidad],dpr=window.devicePixelRatio||1;try{localStorage.setItem('mycity:graficos',JSON.stringify({calidad:grafico.calidad,escala:grafico.escala}));}catch{}
 RESOLUCION.max=Math.min(C.max,dpr*1.5);RESOLUCION.fija=grafico.escala!=='auto';AUTOS_DETALLE.px=[...C.autos];NIEBLA_DETALLE.pasos=[...C.plantas];
 if(!X.renderer||!X.composer)return;const pr=RESOLUCION.fija?dpr*(+grafico.escala)/100:RESOLUCION.max;
 const w=X.host.value.clientWidth,h=X.host.value.clientHeight;X.renderer.setPixelRatio(pr);X.renderer.setSize(w,h);
 for(const rt of [X.composer.renderTarget1,X.composer.renderTarget2])if(rt.samples!==C.msaa){rt.samples=C.msaa;rt.dispose();}X.composer.setPixelRatio(pr);X.composer.setSize(w,h);
 if(X.sun){X.sun.castShadow=C.sombras>0;if(C.sombras&&X.sun.shadow.mapSize.x!==C.sombras){X.sun.shadow.mapSize.set(C.sombras,C.sombras);X.sun.shadow.map?.dispose();X.sun.shadow.map=null;}X.renderer.shadowMap.needsUpdate=true;}
 if(X.bloom&&!C.brillo)X.bloom.enabled=false;else X.applyLight?.(true);}
watch(()=>[grafico.calidad,grafico.escala],aplicarGraficos);
const _tamBuf=new THREE.Vector2();let _tarjeta=null;
function tarjetaDe(){if(_tarjeta!=null)return _tarjeta;try{const gl=X.renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info'),t=e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
  const m=/ANGLE \(([^,]*),\s*([^,(]*)/.exec(t);_tarjeta=(m?m[2]:t).replace(/\/PCIe.*|Direct3D.*|\(0x[0-9a-f]+\)/gi,'').replace(/\s+/g,' ').trim().slice(0,34);}catch{_tarjeta='—';}return _tarjeta;}
function ajustarResolucion(ms){if(RESOLUCION.fija||!X.composer)return;const pr=X.renderer.getPixelRatio();let n=pr;
 if(ms>RESOLUCION.lento&&pr>RESOLUCION.min)n=Math.max(RESOLUCION.min,pr*.85);else if(ms<RESOLUCION.holgado&&pr<RESOLUCION.max)n=Math.min(RESOLUCION.max,pr*1.08);
 if(Math.abs(n-pr)<.01)return;const w=X.host.value.clientWidth,h=X.host.value.clientHeight;X.renderer.setPixelRatio(n);X.renderer.setSize(w,h);X.composer.setPixelRatio(n);X.composer.setSize(w,h);}
function medir(){
 const ahora=performance.now(),dt=rindeUlt?(ahora-rindeUlt)/1000:0;rindeUlt=ahora;if(!dt||dt>1)return;// (el tiempo de verdad entre cuadros: el del bucle va recortado a 50 ms)
 const I=X.renderer.info.render;rindeN++;rindeT+=dt;rindeLlamadas+=I.calls;rindeTris+=I.triangles;rindePeor=Math.max(rindePeor,dt);X.renderer.info.reset();
 if(rindeT>=.5){const ms=rindeT/rindeN*1000;ajustarResolucion(ms);const b=X.renderer.getDrawingBufferSize(_tamBuf);
  X.rinde.value={fps:Math.round(rindeN/rindeT),ms:ms.toFixed(1),peor:Math.round(rindePeor*1000),llamadas:Math.round(rindeLlamadas/rindeN),tris:Math.round(rindeTris/rindeN/1000),tarjeta:tarjetaDe(),res:`${b.x}×${b.y}`,escala:Math.round(100*X.renderer.getPixelRatio()/(window.devicePixelRatio||1))};/* (sobre los píxeles de la pantalla) */rindeN=rindeT=rindeLlamadas=rindeTris=rindePeor=0;}
}
 return {CALIDADES,ESCALAS,RESOLUCION,grafico,aplicarGraficos,ajustarResolucion,tarjetaDe,medir};}
