// LA ROCA QUE CUELGA BAJO LA ISLA, fuera de la vista (cortado de island3d.js con harness/cortar-bloque.mjs, 2026-11-28).
// crearRoca(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.
import {CLIFF,WATER} from '../../engine/isla.js';
import * as THREE from 'three';

export function crearRoca(X){
 // ---------- Abajo: la roca que cuelga, en anillos que se angostan hasta una punta, con vetas de tierra ----------
 const N=320,K=7,depth=150+60*X.r(),rings=[];
 for(let k=0;k<=K;k++){const t=k/K,y=CLIFF+2-depth*Math.pow(t,1.15),shrink=Math.pow(1-t,.85);
  rings.push(Array.from({length:N},(_,i)=>{const a=i/N*Math.PI*2,R=(X.edgeAlong(a)+X.rimOf(a))*(k?shrink*(.88+.24*X.fbm(i*.4+k*7,k*3.1,2)):1.02),off=k?(X.fbm(i*.2,k,2)-.5)*12:0;
   return [X.cx+Math.cos(a)*R+off,y+(k?(X.fbm(i*.7,k*2,2)-.5)*14:0),X.cz+Math.sin(a)*R+off];}));}
 const tip=[X.cx+(X.r()-.5)*30,CLIFF-depth-25,X.cz+(X.r()-.5)*30];
 const STRATA=['#8a6242','#7a5438','#6b4a33','#5d4030','#523a2c','#46342a','#3d2f27','#35291f'].map(h=>new THREE.Color(h));
 const triU=(a,b,d,k)=>{X.c.copy(STRATA[Math.min(STRATA.length-1,k)]).multiplyScalar(.85+.3*X.fbm(a[0]*.05,a[2]*.05,2));for(const p of [a,b,d]){X.pos.push(...p);X.col.push(X.c.r,X.c.g,X.c.b);}};
 for(let k=0;k<K;k++)for(let i=0;i<N;i++){const a=rings[k][i],b=rings[k][(i+1)%N],d=rings[k+1][i],e=rings[k+1][(i+1)%N];triU(a,d,b,k);triU(b,d,e,k);}
 for(let i=0;i<N;i++)triU(rings[K][i],tip,rings[K][(i+1)%N],K);

 // La pared del borde: desde lo alto de la orilla (o el nivel del agua) baja en estratos que se adelantan y se retraen,
 // con alturas irregulares, hasta la roca que cuelga. Así el barranco no es una pared lisa.
 const SK=[0,.1,.26,.44,.62,.8,1],WALLC=['#8a6646','#7a5638','#94704c','#6b4a33','#7f5a3a','#5d4030','#523a2c'].map(h=>new THREE.Color(h));
 const skirt=[];for(let i=0;i<N;i++){const a=i/N*Math.PI*2,R=X.rimAt(a),x=X.cx+Math.cos(a)*R,z=X.cz+Math.sin(a)*R,top=Math.max(X.landH(x,z),WATER);
  skirt.push(SK.map((t,ri)=>{if(ri===0)return [x,top,z];if(ri===SK.length-1)return rings[0][i];
   const y=top+(CLIFF+2-top)*t+(X.fbm(i*.35,ri*3.1,2)-.5)*4,jut=(X.fbm(i*.18+ri*5,ri*1.7,2)-.45)*7+(ri%2?1.6:-.4),rr=R*(1+.02*t)+Math.max(-1,jut);
   return [X.cx+Math.cos(a)*rr,y,X.cz+Math.sin(a)*rr];}));}
 for(let i=0;i<N;i++)for(let ri=0;ri<SK.length-1;ri++){const a=skirt[i][ri],b=skirt[(i+1)%N][ri],d=skirt[i][ri+1],e=skirt[(i+1)%N][ri+1];
  X.c.copy(WALLC[ri]).multiplyScalar(.85+.3*X.fbm(i*.4,ri*2,2));for(const v of [a,d,b,b,d,e]){X.pos.push(...v);X.col.push(X.c.r,X.c.g,X.c.b);}}
 const tg=new THREE.BufferGeometry();tg.setAttribute('position',new THREE.Float32BufferAttribute(X.pos,3));tg.setAttribute('color',new THREE.Float32BufferAttribute(X.col,3));tg.computeVertexNormals();
 const terrain=new THREE.Mesh(tg,new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.95,side:THREE.DoubleSide}));terrain.name='suelo:terreno';terrain.receiveShadow=true;terrain.castShadow=true;X.group.add(terrain);X.own.push(tg,terrain.material);

 return {N,SK,skirt,depth};}
