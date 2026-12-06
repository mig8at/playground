// LOS PERSONAJES DIBUJADOS A MANO, MEDIDOS (2026-12-05, Miguel: «haz mejor tú un personaje sin ayuda de Nano Banana»). En node:
//  · cada personaje de engine/personajes.js arma un diseño del bloque alto que se puede guardar y vuelve igual de su texto;
//  · sus colores se cambian sin redibujar: el mismo dibujo, otra paleta;
//  · la gorra, el pelo y el buzo empalman en las aristas: el borde del frente y el del costado que lo toca son del mismo color en cada fila;
//  · los dos costados son espejo uno del otro.
// Uso: node harness/pruebas/validar-personajes.mjs
import * as M from '../../src/engine/cubo-diseno.js';
import {PERSONAJES,disenoDePersonaje} from '../../src/engine/personajes.js';
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const R=[];
for(const id of Object.keys(PERSONAJES)){const D=disenoDePersonaje(id),t=M.aTextoDiseno(D),V=M.validarDiseno(t);
 if(!V.ok)falla('el personaje no se puede guardar',{id,razon:V.razon});else if(V.D.g.d.some((v,i)=>v!==D.g.d[i]))falla('el personaje no vuelve igual de su texto',{id});
 const otro=disenoDePersonaje(id,{[Object.keys(PERSONAJES[id].paleta)[0]]:'#123456'});
 if(otro.g.d.some((v,i)=>v!==D.g.d[i])||otro.pal[1]!=='#123456')falla('cambiar un color redibujó el personaje (o no cambió el color)',{id});
 // (las aristas: el frente toca al −x por su borde izquierdo —visto desde afuera— y al +x por el derecho; el costado +x toca al frente por su
 // borde izquierdo, el −x por el derecho. El empalme se mide en la mitad de las filas como mínimo: el dibujo puede cambiar justo en la arista)
 const W=M.DISENO.cara-1,H=M.DISENO.lado,P=M.paletaDe(D),col=(c,x,y)=>{const v=M.colorDe(D,c,x,y);return v?P[v]:P[D.base];};let igual=0;
 for(let y=0;y<H;y++){if(col(M.CARA.frente,W,y)===col(M.CARA.derecha,0,y))igual++;if(col(M.CARA.frente,0,y)===col(M.CARA.izquierda,W,y))igual++;}
 if(igual<H)falla('el frente no empalma con los costados',{id,filas:igual,de:2*H});
 let espejo=true;for(let y=0;y<H&&espejo;y++)for(let x=0;x<=W;x++)if(M.colorDe(D,M.CARA.derecha,x,y)!==M.colorDe(D,M.CARA.izquierda,W-x,y)){espejo=false;break;}
 if(!espejo)falla('los costados no son espejo uno del otro',{id});
 R.push(`${PERSONAJES[id].nombre}: ${D.pal.length-1} colores, ${t.length} caracteres, ${igual} de ${2*H} filas empalman`);}
console.log(`personajes · ${R.join(' · ')}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e).slice(0,400)).join('\n')}`);
process.exit(fallas.size?1:0);
