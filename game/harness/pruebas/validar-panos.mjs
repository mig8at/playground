// LOS PAÑOS PARA PINTAR, MEDIDOS (2026-11-28, Miguel: «des espacios entre puertas y ventanas para poder dar continuidad a las pinturas, incluso
// sin poder pintar las puertas ni ventanas»; «eliminá todas las texturas y los colores mezclados»). En node, sobre el plano:
//  · SIEMPRE HAY MURO ENTRE DOS VANOS VECINOS (PANO.minimo): ventana, puerta o vidriera; el dibujo pasa de un paño al otro. No se quitan
//    ni se achican ventanas (el módulo por medio —PANO.on— quedó apagado: lo de abajo sólo se exige con él prendido);
//  · LAS VENTANAS, MÓDULO POR MEDIO (medidas.js PANO, plano/plantas.js): en los pisos de arriba, el muro entre vano y vano de cada fachada
//    mide en su mayoría PANO.ciego o más (la mediana), y casi todo el muro ciego (PANO_MIN) está en paños de 2 m o más; antes: 0,8 m y 55 %;
//  · LAS COLUMNAS: una ventana de un piso alto cae sobre el mismo módulo que las de los otros pisos de esa fachada (COLUMNAS_MIN): el paño
//    sigue de la vereda a la cornisa;
//  · UN COLOR POR COSA (medidas.js PALETA): en cada edificio y cada casa, el zócalo, la culata y las molduras son del color de la pared; los
//    marcos, las puertas y los techos, los mismos en toda la ciudad;
//  · SIN TEXTURAS: los interruptores del 3D y del plano, apagados.
// Uso: node harness/pruebas/validar-panos.mjs [ciudades=2] [semilla0=1]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {fachadaMedida,tramosDe} from '../../src/engine/fachada-medida.js';
import {PANO,PALETA} from '../../src/engine/medidas.js';
import {deltaE,sombra} from '../../src/engine/color.js';
import {TEXTURAS2D} from '../../src/lib/texturas2d.js';
export const PANO_MIN=.85,COLUMNAS_MIN=.9;
const N=+(process.argv[2]||2),S0=+(process.argv[3]||1);
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
if(TEXTURAS2D.on)falla('las texturas del plano están prendidas',{});
{const t=(await import('node:fs')).readFileSync(new URL('../../src/lib/texturas3d.js',import.meta.url),'utf8');if(!/export const TEXTURAS3D=\{on:false/.test(t))falla('las texturas del 3D están prendidas',{});}
let pares=0,minG=9,pan=[],ancho=0,ancho2=0,vent=0,enColumna=0,deColumna=0,edif=0,casas=0;
for(let s=S0;s<S0+N;s++){const bp=generateBlueprint({seed:s,team:3});
 for(const D of [...bp.lots.filter(L=>L.colores),...(bp.isla?.casas||[]).filter(h=>h.colores)]){const C=D.colores;D.parts||D.levels?edif++:casas++;
  for(const k of ['zocalo','culata','detalle'])if(C[k]&&C[k]!==C.fachada)falla('una parte del muro no es del color de la pared',{ciudad:s,id:D.id,parte:k,color:C[k],pared:C.fachada});
  for(const k of ['marco','techo'])if(C[k]!==PALETA.fijo[k])falla('lo que no se pinta no lleva el color de toda la ciudad',{ciudad:s,id:D.id,parte:k,color:C[k]});
  // (LA CIUDAD A COLOR —2026-12-15—: la puerta, una de PALETA.puertas que se aleje de la pared; los escalones, la pared más oscura)
  {const P=(PALETA.puertas||[]).filter(c=>deltaE(c,C.fachada)>=PALETA.reglas.puerta);if(P.length?!P.includes(C.puerta):C.puerta!==PALETA.fijo.puerta)falla('la puerta no es de las puertas de la ciudad o no se aleja de su pared',{ciudad:s,id:D.id,puerta:C.puerta,pared:C.fachada});
   if(C.escalon!==sombra(C.fachada,PALETA.escalon))falla('los escalones no son la pared más oscura',{ciudad:s,id:D.id,escalon:C.escalon,pared:C.fachada});}
  if(!Object.values(PALETA.pared).some(([,c])=>c===C.fachada))falla('una pared fuera de la paleta',{ciudad:s,id:D.id,color:C.fachada});}
 for(const L of bp.lots){if(!L.levels?.length)continue;
  for(const t of tramosDe(L)){const F=fachadaMedida(L,t.codigo),altos=F.pisos.slice(1).filter(p=>p.vanos.length),cols=new Map();
   for(const p of F.pisos)for(let i=1;i<p.vanos.length;i++){const g=p.vanos[i].u0-p.vanos[i-1].u1;pares++;if(g<minG)minG=g;if(g<PANO.minimo-1e-6)falla('dos vanos vecinos sin muro entre ellos',{ciudad:s,lote:L.id,lado:t.codigo,piso:p.nivel,muro:+g.toFixed(2),entre:[p.vanos[i-1].clase,p.vanos[i].clase]});}
   for(const p of altos){vent+=p.vanos.length;for(const x of p.panios){const w=x.u1-x.u0;pan.push(w);ancho+=w;if(w>=2-1e-6)ancho2+=w;}
    for(const v of p.vanos){const k=Math.floor((v.u0+v.u1)/2/2);cols.set(k,(cols.get(k)||0)+1);}}
   // (una ventana está «en columna» si su módulo lleva ventana en la mayoría de los pisos altos de esa fachada)
   if(altos.length>1)for(const n of cols.values()){deColumna+=n;if(n>=Math.ceil(altos.length/2))enColumna+=n;}}}}
pan.sort((a,b)=>a-b);const med=pan[Math.floor(pan.length/2)]||0,parte=ancho?ancho2/ancho:1,col=deColumna?enColumna/deColumna:1;
if(PANO.on&&med<PANO.ciego-1e-6)falla('el paño típico entre ventanas es más angosto que PANO.ciego',{mediana:+med.toFixed(2),pide:PANO.ciego});
if(PANO.on&&parte<PANO_MIN)falla('poco muro en paños de 2 m o más',{parte:+parte.toFixed(2),pide:PANO_MIN});
if(col<COLUMNAS_MIN)falla('las ventanas no caen en columna de un piso a otro',{parte:+col.toFixed(2),pide:COLUMNAS_MIN});
console.log(`paños · ${N} ciudades · ${edif} edificios y ${casas} casas, todos con la pared de un solo color (${Object.keys(PALETA.pared).length} paredes; marcos ${PALETA.fijo.marco}, puertas de ${PALETA.puertas.length} colores lejos de su pared, escalones más oscuros, techos ${PALETA.fijo.techo}) · ${pares} pares de vanos vecinos, todos con muro entre ellos (el más angosto ${minG.toFixed(2)} m; mínimo ${PANO.minimo}) · pisos altos: ${vent} ventanas, paño entre ventanas: mediana ${med.toFixed(2)} m · ${Math.round(parte*100)} % del muro en paños de 2 m o más · ${Math.round(col*100)} % de las ventanas en columna · sin texturas`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
process.exit(fallas.size?1:0);
