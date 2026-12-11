// LO PINTADO SOBRE UN AUTO (2026-11-27; sobre la PIEL desde el 2026-11-28, Miguel: «en los carros se debería poder ocupar todo lo que no sean
// ventanas y la llanta»). Antes eran rectángulos pegados a la carrocería —un costado, el capó, el techo—; ahora es la carrocería misma: la
// malla de la piel (lib/piel3d.js: cada cara con su pedazo de textura, un texel por píxel de grafiti —engine/grafiti.js—) dibujada encima
// del auto con lo pintado, y, al pintar, otra vez con la cuadrícula. Las ventanas, las ruedas y las luces no son de la piel: no se pintan.
// Lo usan la mesa de los autos (/autos, por diseño) y el taller de la ciudad (views/demo/taller.js, por vehículo): el grupo va en el marco del
// auto —se le pone su lugar y su rumbo— y mira hacia +z, como los autos.
import * as THREE from 'three';
import {pielDeAuto} from './piel3d.js';
import {GRAFITI,vacio,pintar as pintarPixel,aTexto,deTexto,pintados,ampliar,POR,paletaDeTexto,compactar} from '../engine/grafiti.js';

// (los bytes del color tal cual —la textura es sRGB—: con THREE.Color salían en lineal y lo pintado se veía más oscuro; 2026-11-28)
const aRGB=p=>p.map(h=>h?[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)):null);
export const CALCAS={verde:'#2ee88a',parte:'carroceria',grilla:8};
// (P: {carroceria: grafiti o su texto}; se completa con uno vacío y queda con el objeto —lo que se pinta lo cambia ahí mismo—)
// (LA PALETA DEL CARRO —2026-12-10, Miguel: «dale a los carros su propia paleta como los murales»—: va en el texto de lo pintado, como la de
// una pared —engine/grafiti.js «p:…;»—; lo guardado sin ella es de la paleta base. Un carro sin nada pintado empieza con `paleta` —la de
// quien pinta, lib/miPaleta.js—. ponerPaleta la cambia y repinta; texto() guarda sólo los colores que usa —compactar—)
export function calcasAuto(id,P,{grilla=true,paleta=null}={}){const S=pielDeAuto(id),{cols,rows}=S,group=new THREE.Group();group.name='calcas';
 let pal=typeof P[CALCAS.parte]==='string'?paletaDeTexto(P[CALCAS.parte]):(paleta||GRAFITI.paleta),RGB=aRGB(pal);
 // (lo guardado a 5 cm —de antes del 2026-12-10— no llena la grilla de 1 cm: se lee a la de la celda y se amplía, cada píxel un cuadro de
 // POR × POR; al guardar otra vez queda a 1 cm)
 let g=P[CALCAS.parte];if(typeof g==='string'){const t=g;g=deTexto(t,cols,rows);if(!g&&cols%POR===0&&rows%POR===0){const v=deTexto(t,cols/POR,rows/POR);if(v)g=ampliar(v,POR);}}if(!g||g.cols!==cols||g.rows!==rows)g=vacio(cols,rows);P[CALCAS.parte]=g;
 const datos=new Uint8Array(cols*rows*4),tex=new THREE.DataTexture(datos,cols,rows);tex.magFilter=tex.minFilter=THREE.NearestFilter;tex.colorSpace=THREE.SRGBColorSpace;
 const malla=new THREE.Mesh(S.geo,new THREE.MeshStandardMaterial({map:tex,transparent:true,alphaTest:.5,roughness:.5,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));malla.castShadow=false;group.add(malla);
 // (un solo lienzo: toda la carrocería; la fila f va de abajo hacia arriba, como la textura)
 const lz={p:{id:CALCAS.parte,nombre:'Carrocería'},L:{cols,rows,px:S.px},M:S.mascara,carta:S.carta,g,tex,datos,malla,grilla:null},lienzos=[lz];malla.userData.lz=lz;
 if(grilla){// (la cuadrícula: el borde de cada píxel que es carrocería, a CALCAS.grilla px de lienzo por píxel)
  // (por celdas de 5 cm —2026-12-10—: una raya por píxel de 1 cm era ruido, y la imagen, 25 veces más grande)
  const K=CALCAS.grilla,cc=Math.ceil(cols/POR),cr=Math.ceil(rows/POR),cv=document.createElement('canvas');cv.width=cc*K;cv.height=cr*K;const x=cv.getContext('2d');x.clearRect(0,0,cv.width,cv.height);x.strokeStyle='rgba(24,160,106,.6)';x.lineWidth=1;
  const hay=(C,F)=>{for(let f=F*POR;f<Math.min(rows,F*POR+POR);f++)for(let c=C*POR;c<Math.min(cols,C*POR+POR);c++)if(S.mascara[f*cols+c])return true;return false;};
  for(let F=0;F<cr;F++)for(let C=0;C<cc;C++)if(hay(C,F))x.strokeRect(C*K+.5,(cr-1-F)*K+.5,K-1,K-1);
  const gt=new THREE.CanvasTexture(cv);gt.magFilter=THREE.LinearFilter;gt.anisotropy=4;lz.grilla=new THREE.Mesh(S.geo,new THREE.MeshBasicMaterial({map:gt,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}));lz.grilla.renderOrder=3;lz.grilla.visible=false;group.add(lz.grilla);}
 function texel(_,c,f){const k=g.d[f*cols+c],i=(f*cols+c)*4,rgb=k?RGB[k]:null;if(rgb){datos[i]=rgb[0];datos[i+1]=rgb[1];datos[i+2]=rgb[2];datos[i+3]=255;}else datos[i]=datos[i+1]=datos[i+2]=datos[i+3]=0;}
 function refrescar(){for(let f=0;f<rows;f++)for(let c=0;c<cols;c++)texel(lz,c,f);tex.needsUpdate=true;}
 // (lo que tiene debajo un rayo —en el mundo—: el píxel de la piel y su carta; fuera de la carrocería —un vidrio, una rueda, la cara de adentro—, nada)
 function bajo(ray){group.updateMatrixWorld(true);const h=ray.intersectObject(malla,false)[0];if(!h?.uv)return null;const c=Math.min(cols-1,Math.floor(h.uv.x*cols)),f=Math.min(rows-1,Math.floor(h.uv.y*rows));if(!S.mascara[f*cols+c])return null;return {lz,c,f,carta:S.carta[f*cols+c]};}
 // (un píxel: sólo su texel; con `carta`, sólo si es de esa cara —el pincel ancho no salta a la cara vecina de la textura—)
 const pintarEn=(_,c,f,k,carta=null)=>{if(c<0||f<0||c>=cols||f>=rows)return false;if(carta&&S.carta[f*cols+c]!==carta)return false;if(!pintarPixel(g,c,f,k,S.mascara))return false;texel(lz,c,f);tex.needsUpdate=true;return true;};
 // (la cuadrícula se ve al pintar: modo 'pintar'; en cualquier otro, no)
 function marcar(modo){if(lz.grilla)lz.grilla.visible=modo==='pintar';}
 const cuantos=()=>pintados(g);
 function borrar(){g.d.fill(0);refrescar();}
 const texto=()=>{if(!pintados(g))return {};const c=compactar(g,pal);return {[CALCAS.parte]:aTexto(c.g,c.pal)};};
 function ponerPaleta(p){pal=p;RGB=aRGB(p);refrescar();}
 // (el balde: lo que toca del mismo color, por los cuatro lados, dentro de su cara de la piel —carta— y de la carrocería)
 function rellenar(c,f,k,carta=null){if(c<0||f<0||c>=cols||f>=rows||!S.mascara[f*cols+c])return 0;const de=g.d[f*cols+c];if(de===k)return 0;const ca=carta??S.carta[f*cols+c];let pila=new Int32Array(1024),n=0,hechos=0;
  const mete=q=>{if(n>=pila.length){const x=new Int32Array(pila.length*2);x.set(pila);pila=x;}pila[n++]=q;};mete(f*cols+c);
  while(n){const q=pila[--n];if(!S.mascara[q]||S.carta[q]!==ca||g.d[q]!==de)continue;g.d[q]=k;hechos++;const cc=q%cols,ff=(q-cc)/cols;texel(lz,cc,ff);if(cc+1<cols)mete(q+1);if(cc>0)mete(q-1);if(ff+1<rows)mete(q+cols);if(ff>0)mete(q-cols);}
  if(hechos)tex.needsUpdate=true;return hechos;}
 function verGrilla(v){if(lz.grilla)lz.grilla.visible=v;}
 function dispose(){for(const o of [malla,lz.grilla])if(o){o.material.map?.dispose();o.material.dispose();}/* (la geometría es de la piel: se comparte, no se libera) */}
 refrescar();
 return {group,lienzos,piel:S,refrescar,bajo,pintarEn,marcar,cuantos,borrar,texto,dispose,ponerPaleta,rellenar,verGrilla,g,get paleta(){return pal;}};}

// LO PINTADO, GUARDADO EN ESTE NAVEGADOR (localStorage): por clave —en la mesa, el diseño; en la ciudad, el vehículo—, {lienzo: texto}.
export function almacen(llave){let todo={};try{todo=JSON.parse(localStorage.getItem(llave)||'{}')||{};}catch{todo={};}let reloj=0;
 return {de:clave=>todo[clave]||null,todas:()=>({...todo}),poner(clave,txt){/* (txt puede ser una función: se pide al guardar, no en cada píxel) */clearTimeout(reloj);const hacer=()=>{const t=typeof txt==='function'?txt():txt;if(t&&Object.keys(t).length)todo[clave]=t;else delete todo[clave];try{localStorage.setItem(llave,JSON.stringify(todo));}catch{}};if(typeof txt==='function')reloj=setTimeout(hacer,400);else{hacer();}}};}
