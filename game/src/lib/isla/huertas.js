// LAS HUERTAS Y LOS FRUTALES, fuera de la vista (cortado de island3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearHuertas(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import * as THREE from 'three';

export function crearHuertas(X){
 // ---------- Huertas y frutales de las fincas (con las plantas del paquete de cultivos) ----------
 // Cada finca de las afueras tiene al costado una huerta de un solo cultivo en surcos, y del otro lado unos frutales.
 // Con su propio azar: así el resto de la isla (casas, árboles, nombres) queda igual que sin el paquete.
 const plots=[],crops={},fruit=[],bushes=[],pr=X.rng(X.map.seed*613+29);
 // Los lotes de la grilla (terrazas con c.lote) quedan libres para construir: ahí no van árboles, rocas ni arbustos.
 const lotes=new Set(X.fromPlan?X.plan.isla.cells.filter(c=>c.lote).map(c=>c.x+','+c.y):[]),enLote=(x,z)=>lotes.has(Math.floor(x/6)+','+Math.floor(z/6));
 const inPlot=(x,z,m=0)=>enLote(x,z)||plots.some(p=>{const [lx,lz]=localOf(p,x,z);return Math.abs(lx)<p.w/2+m&&Math.abs(lz)<p.d/2+m;});
 const localOf=(h,x,z)=>{const dx=x-h.x,dz=z-h.z;return [dx*Math.cos(h.ry)-dz*Math.sin(h.ry),dx*Math.sin(h.ry)+dz*Math.cos(h.ry)];};
 const toWorld=(h,lx,lz)=>[h.x+lx*Math.cos(h.ry)+lz*Math.sin(h.ry),h.z-lx*Math.sin(h.ry)+lz*Math.cos(h.ry)];
 // Cada cultivo: modelo, escala, distancia entre plantas y entre surcos (el trigo es un tallo solo: va tupido).
 const CROPS=[['Corn_4',1.05,1.1,1.5],['Wheat_4',1.3,.28,.5],['Lettuce_4',1.5,.9,1.5],['Carrot_4',1.4,.8,1.5],['Tomato_4',1.3,1,1.5],['Pumpkin_4',1.2,1.3,1.5],['Watermelon_4',1.2,1.2,1.5]];
 if(X.plants){
  const farms=[...X.modelHouses.filter(h=>h.kind==='afueras'),...X.houses.filter(h=>h.kind==='afueras'&&(!h.planKind||h.planKind==='finca'))];
  for(const f of farms){
   // Se prueba a un lado de la casa, al otro y detrás; sirve el primero que quede sobre terreno de pendiente suave.
   const first=pr()<.5?1:-1,w=9+pr()*4,d=6+pr()*3;let plot=null,side=first;
   for(const [sx,sz] of [[first,-1],[-first,-1],[0,-(f.d/2+d/2+2.5)]]){
    const [px,pz]=toWorld(f,sx*(f.w/2+w/2+2.5),sz),p={x:px,z:pz,ry:f.ry,w,d};
    const corners=[[-1,-1],[1,-1],[-1,1],[1,1],[0,0]].map(([a,b])=>toWorld(p,a*w/2,b*d/2)),hs=corners.map(([x,z])=>X.height(x,z));
    const clash=[...X.houses,...X.modelHouses].some(h=>h!==f&&Math.hypot(h.x-px,h.z-pz)<Math.max(w,d)/2+Math.max(h.w,h.d)/2+1);
    if(Math.min(...hs)<.95||Math.max(...hs)-Math.min(...hs)>3.4||corners.some(([x,z])=>X.beyond(x,z)>-4||X.outside(x,z)<4)||clash||inPlot(px,pz,Math.max(w,d)/2+1))continue;
    plot=p;side=sx||first;break;}
   if(!plot)continue;
   plots.push(plot);const [name,sc,gap,rowGap]=CROPS[Math.floor(pr()*CROPS.length)];plot.crop=name;
   for(let lz=-d/2+.8;lz<=d/2-.7;lz+=rowGap)for(let lx=-w/2+.7;lx<=w/2-.6;lx+=gap){const [x,z]=toWorld(plot,lx+(pr()-.5)*.15,lz);(crops[name]||(crops[name]=[])).push({x,y:X.height(x,z)+.05,z,ry:pr()*6.28,s:sc*(.85+pr()*.3)});}
   // Frutales del otro lado de la casa, en fila, y un par de arbustos de moras junto a la puerta.
   const kind=pr()<.5?'Apple_4':'Orange_4';
   for(let i=0;i<2+Math.floor(pr()*3);i++){const [x,z]=toWorld(f,-side*(f.w/2+3+i%2*3.5),-f.d/2+1+Math.floor(i/2)*4),h=X.height(x,z);if(h<.95||X.beyond(x,z)>-4||X.outside(x,z)<4)continue;fruit.push({x,y:h-.05,z,ry:pr()*6.28,s:1.6+pr()*.4,kind});}
   for(const sx of [-1,1]){if(pr()<.4)continue;const [x,z]=toWorld(f,sx*(f.w/2+.9),f.d/2+.9),h=X.height(x,z);if(h>.6)bushes.push({x,y:h-.05,z,ry:pr()*6.28,s:.9+pr()*.3});}
  }
  // La tierra de cada huerta: una malla que sigue el terreno, con surcos (franjas más oscuras).
  const sp=[],sc=[],soil=new THREE.Color('#7a5536'),furrow=new THREE.Color('#5e3f27');
  for(const p of plots){const nx=12,nz=10;for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
   const q=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]].map(([a,b])=>{const [x,z]=toWorld(p,-p.w/2+a/nx*p.w,-p.d/2+b/nz*p.d);return [x,X.height(x,z)+.07,z];});
   const c=(j%2?furrow:soil);for(const v of [q[0],q[2],q[1],q[0],q[3],q[2]]){sp.push(...v);sc.push(c.r,c.g,c.b);}}}
  if(sp.length){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(sp,3));g.setAttribute('color',new THREE.Float32BufferAttribute(sc,3));g.computeVertexNormals();
   const m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,flatShading:true,side:THREE.DoubleSide});const mesh=new THREE.Mesh(g,m);mesh.receiveShadow=true;X.group.add(mesh);X.own.push(g,m);}
  for(const [name,list] of Object.entries(crops))X.plantar(X.plants,name,list,X.group);
  X.plantar(X.plants,'Apple_4',fruit.filter(t=>t.kind==='Apple_4'),X.group);X.plantar(X.plants,'Orange_4',fruit.filter(t=>t.kind==='Orange_4'),X.group);
  X.plantar(X.plants,'BushBerries_4',bushes,X.group);
 }

 return {inPlot,enLote,pr,plots};}
