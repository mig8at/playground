// LA VISTA DE LA PREGUNTA, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearVista(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {createHouses} from '../../lib/vivienda3d.js';
import * as THREE from 'three';

export function crearVista(X){
// LA VISTA, SOBRE UN PLANO DESPEJADO (2026-11-27, Miguel: «al dar Mayús clic debe rotar la casa sobre un plano despejado, lo mismo para buses,
// carros y apartamentos»): lo elegido, armado solo —el edificio (mundoDeLote), la casa (createHouses), el vehículo (autoAislado)— en una escena
// propia, sin la ciudad: el piso gris del estudio con su grilla, sus luces y nada más. Se arma al abrir la pregunta y se suelta al cerrarla.
const VISTA={fondo:'#393b40',piso:'#4a4d53'};let vista3d=null;
function armarVista(q){soltarVista();let cont=null;try{
  if(q.tipo==='vehiculo')cont=X.autoAislado(q,{grilla:false});
  else if(q.tipo==='edificio'){cont=X.mundoDeLote(q.lote);const T=X.tapadasGrupo(X.plan.lots[q.lote]);cont.group.add(T);const d0=cont.dispose;cont.dispose=()=>{T.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose?.();});cont.group.remove(T);d0?.();};/* (el cascarón: lo que pega con el vecino, cerrado con el muro rojo —2026-11-27, Miguel: «que la parte que no tiene pared, roja, como AQUÍ NO SE PUEDE PINTAR»—) */}
  else if(q.tipo==='casa')cont=createHouses([X.itemDeCasa(X.plan.isla.casas[q.casa])],{kit:X.kitCasas()});
  else if(q.tipo==='depto')cont=q.D.casa!=null?createHouses([X.itemDeCasa(X.plan.isla.casas[q.D.casa])],{kit:X.kitCasas()}):X.mundoDeLote(q.D.lote);}catch(e){console.warn('la vista',e);}
 if(!cont)return;
 // (el apartamento o el cuarto de un edificio: con su interior —tabiques, marcos, muebles— hasta su piso; world3d armarInterior, como el estudio)
 let interior=null;if(q.tipo==='depto'&&q.D.casa==null&&cont.world?.armarInterior){interior=cont.world.armarInterior(q.D.lote,{pisos:new Set(Array.from({length:q.D.nivel+1},(_,i)=>i))});cont.group.add(interior.group);}
 const S=new THREE.Scene(),B=X.cajasDe(q),base=Math.min(...B.map(b=>b.y-b.h/2))-(q.tipo==='depto'?.05:0),R=Math.max(12,q.radio*2.2),c=q.centro;
 S.add(new THREE.HemisphereLight(0xe3eef8,0x8a8170,1.6));const sol=new THREE.DirectionalLight(0xfff1dc,2.2);sol.position.set(c.x+30,c.y+50,c.z+20);sol.target.position.set(c.x,c.y,c.z);S.add(sol,sol.target);
 const piso=new THREE.Mesh(new THREE.CircleGeometry(R,48),new THREE.MeshStandardMaterial({color:VISTA.piso,roughness:1}));piso.rotation.x=-Math.PI/2;piso.position.set(c.x,base-.03,c.z);S.add(piso);
 const grilla=new THREE.GridHelper(R*2,Math.round(R*2),0x6c7078,0x55585e);grilla.position.set(c.x,base-.02,c.z);grilla.material.transparent=true;grilla.material.opacity=.55;S.add(grilla);
 S.add(cont.group);vista3d={S,cont,piso,grilla,interior};}
function soltarVista(){if(!vista3d)return;const V=vista3d;vista3d=null;if(V.interior){V.cont.group.remove(V.interior.group);V.interior.dispose();}V.S.remove(V.cont.group);V.cont.dispose?.();for(const o of [V.piso,V.grilla]){o.geometry.dispose();o.material.dispose();}}
function dibujarVista(dt){const q=X.pregunta.value,el=X.cajaVista.value;if(!q||!el)return;const R=X.renderer.domElement.getBoundingClientRect(),b=el.getBoundingClientRect(),x=b.left-R.left,y=R.bottom-b.bottom,w=b.width,h=b.height;if(w<4||h<4)return;
 X.camVista=X.camVista||new THREE.PerspectiveCamera(40,1,.1,1500);X.camVista.aspect=w/h;X.camVista.updateProjectionMatrix();X.vistaAng+=dt*.55;const d=q.radio*1.55+3,c=q.centro;
 const alto=q.tipo==='vehiculo'?q.radio*.45+1.2:q.tipo==='depto'?q.radio*.95+3:q.radio*.55+2,dd=q.tipo==="vehiculo"?q.radio*.95+1.5:q.tipo==='depto'?q.radio*.6+2:d;/* (sola sobre su plano, nada la tapa: al vehículo, casi a su altura; al apartamento, desde arriba —sin techo—) */X.camVista.position.set(c.x+Math.sin(X.vistaAng)*dd,c.y+alto,c.z+Math.cos(X.vistaAng)*dd);/* (desde un poco arriba: los árboles de la vereda tapan menos) */X.camVista.lookAt(c.x,c.y,c.z);
 const ac=X.renderer.autoClear;X.renderer.autoClear=false;X.renderer.setScissorTest(true);X.renderer.setScissor(x,y,w,h);X.renderer.setViewport(x,y,w,h);X.renderer.setClearColor(vista3d?VISTA.fondo:0xcad9e2,1);X.renderer.clear();const cortes=X.renderer.clippingPlanes;
 if(vista3d&&q.tipo==='depto'){/* (el apartamento, como casa de muñecas —sin lo de arriba ni lo de afuera—: primero el plano entero, sin corte; encima, lo cortado) */const V=vista3d;V.cont.group.visible=false;X.renderer.render(V.S,X.camVista);V.cont.group.visible=true;V.piso.visible=V.grilla.visible=false;X.renderer.clippingPlanes=X.cortesDepto(q.D);X.renderer.render(V.S,X.camVista);V.piso.visible=V.grilla.visible=true;}
 else{if(q.tipo==='depto')X.renderer.clippingPlanes=X.cortesDepto(q.D);X.renderer.render(vista3d?vista3d.S:X.scene,X.camVista);}X.renderer.clippingPlanes=cortes;
 X.renderer.setScissorTest(false);X.renderer.setViewport(0,0,R.width,R.height);X.renderer.autoClear=ac;}
 return {armarVista,soltarVista,dibujarVista,get vista3d(){return vista3d;}};}
