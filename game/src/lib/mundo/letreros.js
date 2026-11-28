// LOS LETREROS DE LOS LOCALES, fuera de la vista (cortado de world3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearLetreros(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {LOWPOLY} from '../downtown3d.js';

export function crearLetreros(X){
 // ---------- Letreros de los locales (sin toldo): nombres de barrio, de un solo color, encendidos de noche ----------
 const shops=[];
 for(const f of X.streetFaces){
  if(f.inf.site||f.inf.station||f.inf.civic||f.nk===X.K.plaza||X.hash(f.x,f.y,f.dx*5+f.dy+31)<=.24||X.hash(f.x,f.y,91)>.42)continue;
  const [ax,az,bx,bz]=f.e;shops.push({x:(ax+bx)/2+f.dx*.05,y:2.58+(f.inf.raise||0),z:(az+bz)/2+f.dy*.05,ry:Math.atan2(f.dx,f.dy),k:Math.floor(X.hash(f.y,f.x,92)*X.SHOPS.length)});
 }
 const shopMats=X.shopMaterials();
 X.capa('edificios:letreros');if(!LOWPOLY.on)shopMats.forEach((m,k)=>X.instanced(X.group,X.shopPlane(),m,shops.filter(s=>s.k===k),{cast:false}));

 for(const [key,qq] of Object.entries(X.Q)){
  const [name,tint]=key.split(':'),mat=tint?X.M[name==='fac'?'facade':'store'].get(tint):X.M[name];
  X.capa(/^(asphalt|paving|grass|court|sidewalk|marking)/.test(name)?'calle:suelo':'edificios:estructura');const mesh=qq.mesh(mat,{cast:!['asphalt','paving','court','marking','ceiling','wood','tile','vault'].includes(name)});if(mesh){mesh.name=(['asphalt','paving','grass','court','sidewalk'].includes(name)?'suelo:':'ciudad:')+key;const bs=X.partirEnBaldosas(mesh);for(const b of bs)X.group.add(b);if(bs[0]!==mesh)mesh.geometry.dispose();}// (el nombre: para medir sin pantalla —validar-triangulos—; «suelo:…» es piso de la calle)
 }

  X.WORLD_TIMES.lap('mobiliario');
 return {};}
