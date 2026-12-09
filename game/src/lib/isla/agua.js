// EL AGUA Y SUS CAÍDAS, fuera de la vista (cortado de island3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearAgua(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import * as THREE from 'three';
import {WATER} from '../../engine/isla.js';

export function crearAgua(X){
 // ---------- Agua: la superficie hasta el borde, y el agua que cae por la orilla (low-poly, quieta) ----------
 // El mar: triángulos con caras planas en tonos turquesa, quietos (como en la referencia low-poly). El color de cada
 // cara lo pone la profundidad: más claro donde el agua es baja.
 const seaMat=new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.25,metalness:.05,transparent:true,opacity:.86});
 // La cascada es geometría con caras planas (sin textura ni animación): blanca arriba, celeste abajo.
 const fallMat=new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.35,metalness:.05,side:THREE.DoubleSide});
 X.own.push(seaMat,fallMat);
 const RN=160,rim=Array.from({length:RN},(_,i)=>{const a=i/RN*Math.PI*2,R=X.edgeAlong(a)+X.rimOf(a);return {a,R,x:X.cx+Math.cos(a)*R,z:X.cz+Math.sin(a)*R};});
 // El mar sigue el contorno de la isla: columnas por ángulo (las mismas que usan las cascadas) y anillos desde el borde
 // hacia la playa. El anillo de afuera queda justo en el borde y a nivel: ahí arrancan las cascadas, sin costura.
 const COLS=RN*2,rimR=a=>X.edgeAlong(a)+X.rimOf(a),RING=5;
 {const SH=new THREE.Color('#8fe3d2'),MD=new THREE.Color('#45bcc4'),DP=new THREE.Color('#2a8fb0'),cc=new THREE.Color(),p=[],col=[];
  const vert=(c,k)=>{const a=c/COLS*Math.PI*2,R=rimR(a)-k*RING,x=X.cx+Math.cos(a)*R,z=X.cz+Math.sin(a)*R;return [x,k?WATER+(X.fbm(x*.3+11,z*.3+5,1)-.5)*.12:WATER,z];};
  const maxK=Math.ceil(Math.max(...Array.from({length:COLS},(_,c)=>{const a=c/COLS*Math.PI*2;return X.rimOf(a);}))/RING)+1;
  for(let c=0;c<COLS;c++)for(let k=0;k<maxK;k++){
   const a=vert(c,k),b=vert(c+1,k),d=vert(c,k+1),e=vert(c+1,k+1);
   for(const t of [[a,d,b],[b,d,e]]){
    const mx=(t[0][0]+t[1][0]+t[2][0])/3,mz=(t[0][2]+t[1][2]+t[2][2])/3;
    // Sólo donde hay agua: fuera de la ciudad y donde el fondo queda bajo la superficie (o casi).
    if(X.outside(mx,mz)<4||X.I.landH(mx,mz)>WATER+.25)continue;// el mar, por el terreno natural (no el aplanado de calles y lotes)
    // (2026-10-16, medido sin pantalla —validar-triangulos—: el que queda entero debajo de la arena —sus tres puntas y su centro
    // 5 cm bajo el terreno dibujado— no se ve: no se dibuja; el 6,6 % del agua de la orilla)
    if([...t,[mx,0,mz]].every(v=>X.height(v[0],v[2])>WATER+.05))continue;
    const depthHere=Math.max(0,WATER-X.height(mx,mz));cc.copy(SH).lerp(MD,X.smooth(.1,1.2,depthHere)).lerp(DP,X.smooth(1.2,2.6,depthHere)).multiplyScalar(.9+.2*X.fbm(mx*.4,mz*.4,1));
    for(const v of t){p.push(...v);col.push(cc.r,cc.g,cc.b);}
   }}
  const seaGeo=new THREE.BufferGeometry();seaGeo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));seaGeo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));seaGeo.computeVertexNormals();
  const sea=new THREE.Mesh(seaGeo,seaMat);sea.name='agua:orilla';sea.receiveShadow=true;X.group.add(sea);X.own.push(seaGeo);}
 // Cortinas: en cada tramo del borde donde llega el agua (no en la montaña), el agua cae por fuera de la roca.
 // Cascadas: en los tramos del borde donde llega el agua (no en la montaña, y no en todos), el agua se curva al pasar
 // la orilla y cae en una cortina facetada con crestas verticales. Cada tramo seguido es una cascada.
 const isFall=i=>{const p=rim[(i+RN)%RN],q=rim[(i+1+RN)%RN],inside=k=>X.height(X.cx+Math.cos(k.a)*(k.R-4),X.cz+Math.sin(k.a)*(k.R-4));return inside(p)<WATER&&inside(q)<WATER&&X.fbm(((i+RN)%RN)*.3+2,7,2)>=.36;};
 const runs=[];{const on=Array.from({length:RN},(_,i)=>isFall(i));
  // Un hueco de un tramo entre dos cascadas se llena (es una sola), y no quedan chorros de uno o dos tramos.
  for(let i=0;i<RN;i++)if(!on[i]&&on[(i+RN-1)%RN]&&on[(i+1)%RN])on[i]=true;
  let start=-1;for(let i=0;i<=RN;i++){const v=i<RN&&on[i];if(v&&start<0)start=i;if(!v&&start>=0){if(i-start>=3)runs.push([start,i]);start=-1;}}}
 const fallH=60+X.depth*.18;
 // Perfil de la caída: [cuánto sale del borde, altura]. Arriba se curva sobre la orilla; después cae casi vertical.
 // Perfil de la caída: [cuánto sale del borde, altura]. Arranca en el borde del mar, se curva y cae casi vertical, por
 // fuera de la roca que cuelga (que sobresale un 2 % del borde).
 const PROFILE=[[0,WATER],[1.6,WATER+.14],[3.2,WATER-.5],[4.4,WATER-2],[5.2,-6],[5.8,-14],[6.4,-24],[7,-36],[7.6,-50],[8.2,-fallH*.8],[8.8,-fallH]];
 const TOP=new THREE.Color('#f2fbff'),MID=new THREE.Color('#bfe6f4'),LOW=new THREE.Color('#8fcbe3');
 const fp=[],fc=[],mist=[];
 for(const [i0,i1] of runs){
  const cols=[];for(let i=i0;i<=i1;i++)for(let k=0;k<(i<i1?2:1);k++){const a=(i+k/2)/RN*Math.PI*2,R=X.edgeAlong(a)+X.rimOf(a);cols.push({a,R,ridge:((i*2+k)%3===0?.9:0)+(X.fbm(i*.9+k,3,2)-.5)*1.2});}
  // Los costados se adelgazan: las últimas columnas salen menos y caen menos (un chorro que se angosta, no un corte).
  const nC=cols.length,grid=cols.map((col,ci)=>{const edge=Math.min(ci,nC-1-ci),taper=[.25,.5,.72,.9][edge]??1;
   return PROFILE.map(([off,y],ri)=>{const jr=ri<2?0:(X.fbm(ci*1.7,ri*2.3,2)-.5)*1.6,jy=ri<2?0:(X.fbm(ci*2.1+9,ri*1.3,2)-.5)*2.4,rr=col.R+(off+col.ridge*(ri>2?1:0)+jr)*(ri<2?1:taper)+col.R*.03*X.smooth(2,5,ri);
    return [X.cx+Math.cos(col.a)*rr,ri<2?y:ri<4?y+jy:y*(.35+.65*taper)+jy,X.cz+Math.sin(col.a)*rr];});});
  const color=ri=>ri<3?TOP:ri<6?TOP.clone().lerp(MID,(ri-2)/3):MID.clone().lerp(LOW,(ri-5)/(PROFILE.length-6));
  for(let ci=0;ci<nC-1;ci++)for(let ri=0;ri<PROFILE.length-1;ri++){
   const a=grid[ci][ri],b=grid[ci+1][ri],c2=grid[ci][ri+1],d2=grid[ci+1][ri+1],ca=color(ri),cb=color(ri+1);
   for(const [p,cc] of [[a,ca],[c2,cb],[b,ca],[b,ca],[c2,cb],[d2,cb]]){fp.push(...p);fc.push(cc.r,cc.g,cc.b);}
  }
  // Espuma al pie: un racimo de nubecitas blancas.
  const mid=cols[Math.floor(nC/2)],mr=mid.R*1.03+9;for(let k=0;k<4;k++)mist.push({x:X.cx+Math.cos(mid.a)*mr+(X.r()-.5)*nC*2,y:-fallH-4+(X.r()-.5)*5,z:X.cz+Math.sin(mid.a)*mr+(X.r()-.5)*nC*2,s:5+X.r()*5+nC*.4});
 }
 if(fp.length){const fg=new THREE.BufferGeometry();fg.setAttribute('position',new THREE.Float32BufferAttribute(fp,3));fg.setAttribute('color',new THREE.Float32BufferAttribute(fc,3));fg.computeVertexNormals();
  const fm=new THREE.Mesh(fg,fallMat);fm.castShadow=true;X.group.add(fm);X.own.push(fg);}
 const mistMat=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:1,flatShading:true,emissive:'#e8f4f8',emissiveIntensity:.25});X.own.push(mistMat);
 X.inst(new THREE.IcosahedronGeometry(1,1),mistMat,mist,(o,m)=>{o.position.set(m.x,m.y,m.z);o.scale.set(m.s,m.s*.6,m.s);});

 return {seaMat,fallMat,mistMat};}
