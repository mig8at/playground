// LOS PERSONAJES DIBUJADOS A MANO, MEDIDOS (2026-12-05, Miguel: «haz mejor tú un personaje sin ayuda de Nano Banana» y «crea los personajes
// sin ropa para poder compartir la ropa y accesorios»). En node, TODAS las combinaciones de cuerpo × prenda (con todos los accesorios a la vez
// y sin ninguno):
//  · arman un diseño del bloque alto que se puede guardar, vuelve igual de su texto y cabe en la paleta (31 colores);
//  · la prenda tapa el torso del cuerpo y deja la cara igual: el mismo cuerpo con otra prenda tiene la misma cara;
//  · lo que da la vuelta empalma en las aristas (el borde del frente y el del costado que lo toca, del mismo color en la mitad de las filas
//    como mínimo) y los dos costados son espejo uno del otro;
//  · los personajes armados cambian de color sin redibujar;
//  · el limpio (2026-12-06: gris, sólo los ojos) no trae paleta propia y se guarda; ampliar la paleta para pintar no mueve ningún índice.
// Uso: node harness/pruebas/validar-personajes.mjs
import * as M from '../../src/engine/cubo-diseno.js';
import {CATALOGO,PERSONAJES,armarPersonaje,disenoDePersonaje,personajeLimpio,LIMPIO} from '../../src/engine/personajes.js';
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const W=M.DISENO.cara-1,H=M.DISENO.lado,U=M.DISENO.cara/32;
const col=(D,c,x,y)=>{const P=M.paletaDe(D),v=M.colorDe(D,c,x,y);return v?P[v]:P[D.base];};
let combinaciones=0,maxColores=0,minEmpalme=1;const todos=Object.keys(CATALOGO.accesorios);
for(const cu of Object.keys(CATALOGO.cuerpos))for(const pr of Object.keys(CATALOGO.prendas))for(const ac of [[],todos]){
 const p={cuerpo:cu,prenda:pr,accesorios:ac},D=armarPersonaje(p),id=`${cu}+${pr}${ac.length?'+todo':''}`;combinaciones++;
 if(!D){falla('una combinación no se arma',{id});continue;}
 const t=M.aTextoDiseno(D),V=M.validarDiseno(t);maxColores=Math.max(maxColores,D.pal.length-1);
 if(!V.ok)falla('una combinación no se puede guardar',{id,razon:V.razon});else if(V.D.g.d.some((v,i)=>v!==D.g.d[i]))falla('una combinación no vuelve igual de su texto',{id});
 let igual=0;for(let y=0;y<H;y++){if(col(D,M.CARA.frente,W,y)===col(D,M.CARA.derecha,0,y))igual++;if(col(D,M.CARA.frente,0,y)===col(D,M.CARA.izquierda,W,y))igual++;}
 minEmpalme=Math.min(minEmpalme,igual/(2*H));if(igual<H)falla('el frente no empalma con los costados',{id,filas:igual,de:2*H});
 let espejo=true;for(let y=0;y<H&&espejo;y++)for(let x=0;x<=W;x++)if(M.colorDe(D,M.CARA.derecha,x,y)!==M.colorDe(D,M.CARA.izquierda,W-x,y)){espejo=false;break;}
 if(!espejo)falla('los costados no son espejo uno del otro',{id});}
// (la cara no depende de la prenda: los ojos, la nariz y la boca del frente, iguales con cualquier prenda)
for(const cu of Object.keys(CATALOGO.cuerpos)){const a=armarPersonaje({cuerpo:cu}),zona=[];for(let y=15*U;y<28*U;y++)for(let x=5*U;x<27*U;x++)zona.push([x,y]);
 for(const pr of Object.keys(CATALOGO.prendas)){const b=armarPersonaje({cuerpo:cu,prenda:pr});if(zona.some(([x,y])=>col(a,M.CARA.frente,x,y)!==col(b,M.CARA.frente,x,y)))falla('la prenda cambió la cara',{cuerpo:cu,prenda:pr});
  if(pr!=='ninguna'&&col(b,M.CARA.frente,16*U,52*U)===col(a,M.CARA.frente,16*U,52*U))falla('la prenda no tapa el torso',{cuerpo:cu,prenda:pr});}}
for(const id of Object.keys(PERSONAJES)){const D=disenoDePersonaje(id),otro=disenoDePersonaje(id,{piel:'#123456'});
 if(!D)falla('un personaje armado no se arma',{id});else if(otro.g.d.some((v,i)=>v!==D.g.d[i])||!otro.pal.includes('#123456'))falla('cambiar un color redibujó el personaje (o no cambió el color)',{id});}
{const L=personajeLimpio(),P=M.paletaDe(L),usados=new Set(Array.from(L.g.d).filter(v=>v).map(v=>P[v]));
 if(L.pal)falla('el limpio trae paleta propia',{});if(P[L.base]!==LIMPIO.gris)falla('el limpio no es gris',{base:P[L.base]});
 if([...usados].some(h=>h!=='#ffffff'&&h!=='#16181b'))falla('el limpio tiene algo más que los ojos',{usados:[...usados]});
 for(let y=0;y<H;y++)for(let x=0;x<=W;x++)if(M.colorDe(L,M.CARA.frente,x,y)&&(y<15*U||y>=24*U))falla('el limpio tiene algo fuera de los ojos',{x,y});
 if(!M.validarDiseno(M.aTextoDiseno(L)).ok)falla('el limpio no se puede guardar',{});}
for(const id of Object.keys(PERSONAJES)){const D=disenoDePersonaje(id),antes=D.pal.slice(),A=M.ampliarPaleta(M.copiaDe(D));
 if(A.pal.length-1>31||antes.some((h,i)=>A.pal[i]!==h))falla('ampliar la paleta movió un índice o pasó de 31',{id,n:A.pal.length});else if(!M.validarDiseno(M.aTextoDiseno(A)).ok)falla('el personaje con la paleta ampliada no se puede guardar',{id});}
console.log(`personajes · ${Object.keys(CATALOGO.cuerpos).length} cuerpos × ${Object.keys(CATALOGO.prendas).length} prendas × ${todos.length} accesorios: ${combinaciones} combinaciones, hasta ${maxColores} colores, empalman al menos ${(minEmpalme*100).toFixed(0)} % de las filas · ${Object.keys(PERSONAJES).length} personajes armados · el limpio y la paleta ampliada`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e).slice(0,400)).join('\n')}`);
process.exit(fallas.size?1:0);
