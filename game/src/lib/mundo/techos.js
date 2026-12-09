// LO DE LOS TECHOS, fuera de la vista (cortado de world3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearTechos(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import * as THREE from 'three';

export function crearTechos(X){
 // ---------- Techos: tanques de agua, aires acondicionados y antenas ----------
 const tanks=[],tankBase=[],acs=[],antennas=[];
 for(let y=1;y<X.H-1;y++)for(let x=1;x<X.W-1;x++){
  // (2026-11-22: no en los edificios del plano —hollow—: su azotea la reparte engine/azoteas.js y deja libre la escalera; acá
  // caían tanques y antenas al azar, también dentro del hueco de la escalera que sube al techo —lo vio Miguel—)
  const k=X.kind[y*X.W+x];if(X.OPEN.has(k)||k===X.K.border||X.hollow[y*X.W+x]||X.DIRS.some(([dx,dy])=>X.OPEN.has(X.at(x+dx,y+dy))))continue;
  const hh=X.info(x,y).h,r=X.hash(x,y,X.map.seed+71),cx=(x+.3+.4*X.hash(y,x,5))*X.S,cz=(y+.3+.4*X.hash(x,y,6))*X.S;
  if(r<.07){tankBase.push({x:cx,y:hh,z:cz});tanks.push({x:cx,y:hh+.45,z:cz,color:r<.035?'#2b3a4a':'#d9d4c8'});}
  else if(r<.17)acs.push({x:cx,y:hh,z:cz,ry:Math.floor(r*40)*Math.PI/2});
  else if(r<.2)antennas.push({x:cx,y:hh,z:cz});
 }
 X.capa('edificios:azoteas');X.instanced(X.group,X.geo(X.base(new THREE.CylinderGeometry(.7,.7,1.3,14))),X.mat({roughness:.5}),tanks);
 X.instanced(X.group,X.geo(X.base(new THREE.BoxGeometry(1.3,.45,1.3))),X.metal,tankBase);
 X.instanced(X.group,X.geo(X.base(new THREE.BoxGeometry(1.1,.75,.85))),X.mat({color:'#c9cbc8',roughness:.5,metalness:.3}),acs);
 X.instanced(X.group,X.geo(X.base(new THREE.CylinderGeometry(.035,.05,3.2,5))),X.metal,antennas);

  X.WORLD_TIMES.lap('consultas');
 return {};}
