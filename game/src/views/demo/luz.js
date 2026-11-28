// LA LUZ DEL DÍA Y LA NOCHE, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearLuz(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import * as THREE from 'three';
import {plantasConNiebla,brilloDeLuz} from '../../lib/nature3d.js';

export function crearLuz(X){
// LA LUZ (2026-11-19). Antes el día y la noche eran dos estados y el cambio, un salto. Ahora son paletas que se mezclan:
// `luz.n` va de 0 (día) a 1 (noche) y `luz.w` de 0 a 1 es el atardecer o el amanecer (sol bajo y naranja, sombras
// largas). applyLight() fija a dónde hay que llegar y el bucle (pasoLuz) va hacia ahí en un par de segundos.
const PAL={
 dia:{top:'#3f7fc9',horizon:'#cfe2ee',bottom:'#9fbfd8',sunSky:'#fff2d6',cloud:'#ffffff',fog:'#cad9e2',sun:'#fff1dc',sunI:2.6,hemi:'#e3eef8',ground:'#8a8170',hemiI:1.25,exp:1,dir:[.55,.72,.38],nubes:.5},
 tarde:{top:'#3d5fa8',horizon:'#f7b98a',bottom:'#d2a08c',sunSky:'#ffc27a',cloud:'#ffd2a8',fog:'#e9c7a8',sun:'#ffbf85',sunI:2.3,hemi:'#ecd9cf',ground:'#8a705c',hemiI:1.05,exp:1.02,dir:[.78,.3,.46],nubes:.6},
 noche:{top:'#03050b',horizon:'#33293a',bottom:'#141a2a',sunSky:'#9fb0d0',cloud:'#1b2030',fog:'#1c1f2c',sun:'#8ea6e0',sunI:.35,hemi:'#4a5a7a',ground:'#1a1410',hemiI:.3,exp:1.05,dir:[-.45,.6,-.5],nubes:.35}};
for(const P of Object.values(PAL)){for(const k of ['top','horizon','bottom','sunSky','cloud','fog','sun','hemi','ground'])P[k]=new THREE.Color(P[k]);P.dir=new THREE.Vector3(...P.dir).normalize();}
const luz={n:0,w:0,tn:0,tw:0,aplicada:null,lista:false},cA=new THREE.Color(),vA=new THREE.Vector3();
const mezcla=(k,out)=>out.copy(PAL.dia[k]).lerp(PAL.tarde[k],luz.w).lerp(PAL.noche[k],luz.n),num=k=>(PAL.dia[k]+(PAL.tarde[k]-PAL.dia[k])*luz.w)*(1-luz.n)+PAL.noche[k]*luz.n;
function pintarLuz(){
 const n=luz.n,u=X.sky.material.uniforms,lerp=(a,b)=>a+(b-a)*n;
 mezcla('top',u.top.value);mezcla('horizon',u.horizon.value);mezcla('bottom',u.bottom.value);mezcla('sunSky',u.sunColor.value);mezcla('cloud',u.cloudColor.value);u.cloud.value=num('nubes');
 const dir=(X.sun.userData.dir||(X.sun.userData.dir=new THREE.Vector3())).copy(mezcla('dir',vA)).normalize();u.sunDir.value.copy(dir);
 // Desde el dron se ve lejos: la niebla se corre para que entre la ciudad entera.
 mezcla('fog',X.scene.fog.color);if(X.edificio.value){X.scene.fog.near=900;X.scene.fog.far=1000;}/* (aislado: sin niebla) */else{X.scene.fog.near=X.drone.value?lerp(150,80):lerp(45,22);X.scene.fog.far=X.drone.value?lerp(720,480):lerp(240,170);}plantasConNiebla(X.scene.fog.near,X.scene.fog.far);
 mezcla('sun',X.sun.color);X.sun.intensity=num('sunI');mezcla('hemi',X.hemi.color);mezcla('ground',X.hemi.groundColor);X.hemi.intensity=num('hemiI');brilloDeLuz(X.hemi,X.sun);/* (los carteles de las plantas lejanas, con la luz: nature3d) */
 X.renderer.toneMappingExposure=num('exp');X.stars.visible=n>.02;X.stars.material.opacity=.8*n;
 // El brillo (bloom) entra de a poco con la noche: de día no se ve y cuesta.
 X.bloom.enabled=n>.02&&X.CALIDADES[X.grafico.calidad].brillo;X.bloom.strength=.55*n;
 // Lo que es de un estado o del otro (ventanas encendidas, faros, postes) cambia a mitad de camino.
 const noche=n>.5;if(noche!==luz.aplicada){luz.aplicada=noche;X.world?.setNight(noche);X.traffic?.setNight(noche);X.island?.setNight(noche);X.barrios?.setNight(noche);X.viviendas?.setNight(noche);for(const l of X.streetLights)l.visible=noche;}
}
// ya=true: sin transición (la primera vez, las pruebas de pantalla y quien pide menos movimiento).
function applyLight(ya=false){
 luz.tn=X.night.value?1:0;if(ya||!luz.lista||X.SIN_ANIMAR){luz.n=luz.tn;luz.w=luz.tw;luz.lista=true;}
 luz.aplicada=null;pintarLuz();// (aplicada=null: una ciudad recién armada también recibe su noche)
}
function pasoLuz(dt,t){
 X.sky.material.uniforms.time.value=t/1000;
 if(Math.abs(luz.tn-luz.n)<.002&&Math.abs(luz.tw-luz.w)<.002)return;
 const k=1-Math.exp(-dt*1.8);luz.n+=(luz.tn-luz.n)*k;luz.w+=(luz.tw-luz.w)*k;
 if(Math.abs(luz.tn-luz.n)<.002)luz.n=luz.tn;if(Math.abs(luz.tw-luz.w)<.002)luz.w=luz.tw;
 pintarLuz();
}

 return {applyLight,pasoLuz,luz};}
