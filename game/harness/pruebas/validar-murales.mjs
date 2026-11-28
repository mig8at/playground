// Valida los murales (2026-11-24, engine/murales.js y servidor/pintura.mjs): quién puede pintar qué, cuándo y los votos.
//  · un diseño junta paredes de UN edificio —también de varias fachadas: dobla la esquina— (o una de adentro); no mezcla edificios ni adentro con afuera; su lienzo cubre sus
//    paredes, partirlo y volver a armarlo da lo mismo, y lo que cae en una ventana no se lleva;
//  · reservar: la pared que otro reservó no se toma hasta que vence; al vencer, sí;
//  · el borrador no lo ve nadie más: lo publicado de la pared sigue igual hasta publicar; publicar es de una vez;
//  · la protección: lo publicado afuera no se pinta encima por 7 días; los likes la alargan, los dislikes la liberan antes;
//    adentro no hay protección;
//  · los votos: uno por persona, se cambia y se quita; el autor no vota lo suyo; la cuenta queda en el diseño;
//  · pintar encima: el diseño de antes pierde esas paredes, o queda reemplazado si las pierde todas.
// Uso: node harness/pruebas/validar-murales.mjs [ciudades=1] [semilla0=1]
import {generateBlueprint} from '../../src/engine/blueprint.js';
import {paredesDeLaCiudad,PENTHOUSE} from '../../src/engine/muros.js';
import {validarDiseno,lienzoDeDiseno,lienzoDesplegado,partirDiseno,componerDiseno,protegidoHasta,PROTECCION} from '../../src/engine/murales.js';
import {vacio,aTexto,lienzoDe,huellaDePared,marcoDe,GRAFITI} from '../../src/engine/grafiti.js';
import {abrir} from '../../servidor/pintura.mjs';
import {planoCascaron} from '../../src/lib/capas3d.js';
import {paredesDeCasas} from '../../src/engine/casas-muros.js';
import {plantaDe,trazarDivision,validarDivisiones,paredesDeDivisiones} from '../../src/engine/divisiones.js';

const N=+(process.argv[2]||1),S0=+(process.argv[3]||1);
const medAc={techos:0,terrazas:0};const medPH={lotes:0,con:0,paredes:0,hueco:0};const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<3)f.ej.push(ej);};
const DIA=864e5,t=(d,h=0)=>new Date(Date.UTC(2026,10,24)+d*DIA+h*36e5).toISOString();
// (lo pintado de una pared: todo de un color, recortado por su máscara vía el lienzo del diseño)
const pinta=(bp,ws,color)=>{const Z=lienzoDeDiseno(bp,ws),g=vacio(Z.cols,Z.rows);g.d.fill(color);return partirDiseno(Z,g);};
let disenos=0,votos=0,grupo=0;
for(let s=S0;s<S0+N;s++){const bp=generateBlueprint({seed:s,team:3}),PC=paredesDeCasas(bp),P=paredesDeLaCiudad(bp),clave=s+'|3',porN=new Map([...P,...PC].map(w=>[w.numero,w]));
 // (las casas del monte —2026-11-24—: sus paredes juntan diseño entre ellas, y no con las de un edificio ni con las de otra casa)
 {const c0=PC.filter(w=>w.casa===PC[0].casa&&w.clase==='exterior'),c1=PC.find(w=>w.casa!==PC[0].casa&&w.clase==='exterior');if(c0.length>1&&!validarDiseno(c0.slice(0,2)).ok)falla('no deja juntar dos paredes de una casa',{ciudad:s});
  // (las de adentro —2026-11-27—: juntan las de un mismo piso de la casa, no con las de afuera ni con las de otro piso)
  const i0=PC.filter(w=>w.casa===PC[0].casa&&w.clase==='interior'),ip=i0.filter(w=>w.nivel===i0[0].nivel),io=i0.find(w=>w.nivel!==i0[0].nivel);if(ip.length>1&&!validarDiseno(ip.slice(0,2)).ok)falla('no deja juntar dos paredes de adentro de un piso de una casa',{ciudad:s});if(i0.length&&validarDiseno([i0[0],c0[0]]).ok)falla('deja juntar una pared de adentro de una casa con una de afuera',{ciudad:s});if(io&&validarDiseno([i0[0],io]).ok)falla('deja juntar paredes de adentro de dos pisos de una casa',{ciudad:s});if(validarDiseno([c0[0],c1]).ok||validarDiseno([c0[0],P.find(w=>w.clase==='exterior')]).ok)falla('deja juntar una casa con otra o con un edificio',{ciudad:s});
  const Z=lienzoDeDiseno(bp,c0.slice(0,2)),g=vacio(Z.cols,Z.rows);for(let i=0;i<g.d.length;i++)g.d[i]=1+i%13;const v=componerDiseno(Z,partirDiseno(Z,g));for(let i=0;i<g.d.length;i++)if(Z.mascara[i]&&v.d[i]!==g.d[i]){falla('el lienzo de una casa no guarda lo que se pinta',{ciudad:s});break;}}
 // 1: el diseño y su lienzo
 const porFachada=new Map();for(const w of P)if(w.clase==='exterior'){const k=w.lote+':'+w.codigo;(porFachada.get(k)||porFachada.set(k,[]).get(k)).push(w);}
 const fach=[...porFachada.values()].sort((a,b)=>b.length-a.length)[0],otra=[...porFachada.values()].find(v=>v!==fach),dentro=P.find(w=>w.clase==='interior');
 if(!validarDiseno(fach.slice(0,3)).ok)falla('no deja juntar paredes de una misma fachada',{ciudad:s});
 {const misma=P.find(w=>w.clase==='exterior'&&w.lote===fach[0].lote&&w.codigo!==fach[0].codigo),ajena=P.find(w=>w.clase==='exterior'&&w.lote!==fach[0].lote);
  if(misma&&!validarDiseno([fach[0],misma]).ok)falla('no deja doblar la esquina: dos fachadas del mismo edificio',{ciudad:s});if(validarDiseno([fach[0],ajena]).ok)falla('deja juntar paredes de dos edificios',{ciudad:s});
  if(misma){const Z=lienzoDeDiseno(bp,[fach[0],misma]),g=vacio(Z.cols,Z.rows);for(let i=0;i<g.d.length;i++)g.d[i]=1+i%15;const vuelta=componerDiseno(Z,partirDiseno(Z,g));for(let i=0;i<g.d.length;i++)if(Z.mascara[i]&&vuelta.d[i]!==g.d[i]){falla('el lienzo que dobla la esquina no guarda lo que se pinta',{ciudad:s});break;}}}
 if(validarDiseno([fach[0],dentro]).ok)falla('deja mezclar adentro con afuera',{ciudad:s});
 if(!validarDiseno([dentro]).privado)falla('una pared de adentro no queda privada',{ciudad:s});
 {const ws=fach.slice(0,Math.min(6,fach.length)),Z=lienzoDeDiseno(bp,ws);grupo=Math.max(grupo,ws.length);
  for(const p of Z.partes){const w=porN.get(p.numero),L=lienzoDe(w);if(p.cols!==L.cols||p.rows!==L.rows)falla('una pared no cae entera en el lienzo del diseño',{ciudad:s,numero:p.numero});}
  const g=vacio(Z.cols,Z.rows);for(let i=0;i<g.d.length;i++)g.d[i]=1+i%15;const partes=partirDiseno(Z,g),vuelta=componerDiseno(Z,partes);
  for(let i=0;i<g.d.length;i++){if(Z.mascara[i]&&vuelta.d[i]!==g.d[i]){falla('partir y armar el lienzo no da lo mismo',{ciudad:s,i});break;}if(!Z.mascara[i]&&vuelta.d[i]){falla('se llevó algo pintado sobre una ventana o fuera del diseño',{ciudad:s,i});break;}}}
 // (adentro —2026-11-24—: paredes de un mismo departamento se juntan; de dos, no; su lienzo desarmado guarda lo que se pinta)
 {const por=new Map();for(const w of P)if(w.clase==='interior'&&w.unidad!=null){const k=w.lote+':'+w.nivel+':'+w.unidad;(por.get(k)||por.set(k,[]).get(k)).push(w);}
  const [u1,u2]=[...por.values()].filter(v=>v.length>=3);if(u1){if(!validarDiseno(u1.slice(0,3)).ok)falla('no deja juntar paredes de un departamento',{ciudad:s});if(u2&&validarDiseno([u1[0],u2[0]]).ok)falla('deja juntar paredes de dos departamentos',{ciudad:s});
   const Z=lienzoDesplegado(bp,u1.slice(0,3)),g=vacio(Z.cols,Z.rows);for(let i=0;i<g.d.length;i++)g.d[i]=1+i%11;const v=componerDiseno(Z,partirDiseno(Z,g));let mal=0;for(let i=0;i<g.d.length;i++)if(Z.mascara[i]&&v.d[i]!==g.d[i])mal++;if(mal)falla('el departamento desarmado no guarda lo que se pinta',{ciudad:s,mal});
   if(Z.partes.length!==3)falla('el departamento desarmado no lleva las paredes elegidas',{ciudad:s,partes:Z.partes.length});}}
 // (el penthouse —2026-11-28, Miguel: «primero el penthouse»—: su fachada SE PINTA, como las demás —engine/muros.js PENTHOUSE.pintable—; con el
 // interruptor apagado, ninguna pared de afuera de su piso es pintable)
 // (LAS CARAS ACOSTADAS de las casas —2026-11-28, Miguel: «en los dúplex… pintar también el tejado, las terrazas»; engine/casas-muros.js—:
 // toda casa de techo plano tiene su techo pintable; cada acostada, con su marco derecho —T × U = N, hacia arriba— y su centro dentro de la
 // casa; y la casa entera desarmada las lleva al final y guarda lo que se pinta en ellas)
 {const cs=bp.isla?.casas||[],ac=PC.filter(w=>w.plano);medAc.techos+=ac.filter(w=>w.parte==='techo').length;medAc.terrazas+=ac.filter(w=>w.parte==='terraza').length;
  cs.forEach((c,i)=>{if(c.spec?.techo==='plano'&&!ac.some(w=>w.casa===i&&w.parte==='techo'))falla('una casa de techo plano sin su techo pintable',{ciudad:s,casa:i});});
  for(const w of ac){const F=marcoDe(w),x=[F.T[1]*F.U[2]-F.T[2]*F.U[1],F.T[2]*F.U[0]-F.T[0]*F.U[2],F.T[0]*F.U[1]-F.T[1]*F.U[0]];if(Math.hypot(x[0]-F.N[0],x[1]-F.N[1],x[2]-F.N[2])>1e-3||F.N[1]!==1)falla('una cara acostada con el marco torcido',{ciudad:s,pared:w.id});
   const c=cs[w.casa];if(Math.hypot(w.c.x-c.x,w.c.z-c.z)>12)falla('una cara acostada lejos de su casa',{ciudad:s,pared:w.id});if(w.y0<(c.nivel||0)+2)falla('una cara acostada a ras del suelo',{ciudad:s,pared:w.id,y0:w.y0});}
  const i=ac[0]?.casa;if(i!=null){const ws=PC.filter(w=>w.casa===i&&w.clase==='exterior');if(!validarDiseno(ws).ok)falla('no deja juntar la casa entera con su techo',{ciudad:s,casa:i});
   const Z=lienzoDesplegado(bp,ws),g=vacio(Z.cols,Z.rows);for(let k=0;k<g.d.length;k++)g.d[k]=1+k%11;const v=componerDiseno(Z,partirDiseno(Z,g));let mal=0;for(let k=0;k<g.d.length;k++)if(Z.mascara[k]&&v.d[k]!==g.d[k])mal++;if(mal)falla('la casa desarmada con su techo no guarda lo que se pinta',{ciudad:s,casa:i,mal});
   const n=ws.filter(w=>w.plano).length,fin=Z.caras.slice(-n).map(q=>q.nombre);if(!fin.every(t=>t==='Techo'||t==='Terraza'))falla('el techo y las terrazas no van al final del lienzo',{ciudad:s,casa:i,fin});
   const T=ws.find(w=>w.parte==='techo'),q=Z.partes.find(q=>q.numero===T.numero);if(!q||q.cols!==Math.round(T.ancho/GRAFITI.px)||q.rows!==Math.round(T.alto/GRAFITI.px))falla('el techo no entra entero al lienzo',{ciudad:s,casa:i,q:q&&[q.cols,q.rows],mide:[T.ancho,T.alto]});}}
 // (el cascarón —lib/capas3d.js planoCascaron— lleva su plano ENTERO: de él salen las paredes que se pintan; del hueco saldrían otras —una por
 // fachada y piso— y los pisos altos a la calle sin acceso, por no tener núcleo)
 {const C=planoCascaron(bp);if(C.entero!==bp)falla('el cascarón no lleva su plano entero',{ciudad:s});else{const deAfuera=P.filter(w=>w.clase==='exterior').length,delHueco=paredesDeLaCiudad(C).filter(w=>w.clase==='exterior').length;medPH.hueco+=deAfuera-delHueco;}}
 {const conPH=bp.lots.filter(l=>l.duplex?.penthouse);medPH.lotes+=conPH.length;for(const L of conPH){const n=P.filter(w=>w.lote===L.id&&w.clase==='exterior'&&w.nivel>=L.floors-1).length;medPH.paredes+=n;if(n)medPH.con++;if(n&&!PENTHOUSE.pintable)falla('una pared de afuera del penthouse es pintable con el interruptor apagado',{ciudad:s,lote:L.id});}}
 // 2: el servidor, con el plano de esta ciudad
 const B=abrir(':memory:',{plano:c=>c===clave?{paredes:porN}:null});const A=fach.slice(0,2).map(w=>w.numero),Bn=[fach[2]?.numero||A[1]];
 const r1=B.crear({ciudad:clave,usuario:'ana',titulo:'Sol',paredes:A},t(0));if(!r1.ok)falla('no se pudo crear un diseño',{ciudad:s,r:r1});
 const r2=B.crear({ciudad:clave,usuario:'beto',titulo:'Luna',paredes:[A[0]]},t(0,.1));if(r2.ok||r2.conflictos?.[0]?.razon!=='reservada')falla('tomó una pared reservada por otro',{ciudad:s,r:r2});
 {const ajena=P.find(w=>w.clase==='exterior'&&w.lote!==fach[0].lote);if(B.crear({ciudad:clave,usuario:'beto',paredes:[fach[0].numero,ajena.numero]},t(0)).ok)falla('el servidor dejó juntar paredes de dos edificios',{ciudad:s});}
 // (el borrador: guardarlo, que nadie más lo vea)
 const pA=pinta(bp,A.map(n=>porN.get(n)),3);if(!B.borrador({ciudad:clave,usuario:'ana',diseno:r1.diseno,cambios:pA},t(0,.2)).ok)falla('no guardó el borrador',{ciudad:s});
 if(Object.keys(B.leer(clave).paredes).length)falla('el borrador se ve como publicado',{ciudad:s});
 if(B.murales(clave,'beto').mios.length)falla('otro ve el borrador ajeno',{ciudad:s});if(!B.murales(clave,'ana').mios[0]?.borrador?.[A[0]])falla('el autor no ve su borrador',{ciudad:s});
 if(B.borrador({ciudad:clave,usuario:'beto',diseno:r1.diseno,cambios:pA},t(0,.2)).ok)falla('otro guardó en un borrador ajeno',{ciudad:s});
 // (la reserva vence: a los 31 minutos otro puede tomar la pared)
 const r3=B.crear({ciudad:clave,usuario:'beto',titulo:'Luna',paredes:[A[0]]},t(0,.2+31/60));if(!r3.ok)falla('la reserva no venció',{ciudad:s,r:r3});
 // (publicar: ana perdió la reserva de A[0] —beto la tomó—; no puede publicar hasta que beto la suelte)
 if(B.publicar({ciudad:clave,usuario:'ana',diseno:r1.diseno},t(0,1)).ok)falla('publicó sobre una pared reservada por otro',{ciudad:s});
 B.soltar({ciudad:clave,usuario:'beto',diseno:r3.diseno});
 const pub=B.publicar({ciudad:clave,usuario:'ana',diseno:r1.diseno},t(0,1));if(!pub.ok)falla('no publicó',{ciudad:s,r:pub});disenos++;
 const L1=B.leer(clave);if(A.some(n=>!L1.paredes[n]))falla('publicar no dejó todas las paredes',{ciudad:s});
 // (la protección: beto no puede pintar encima a los 3 días; a los 8, sí)
 if(B.crear({ciudad:clave,usuario:'beto',paredes:[A[0]]},t(3)).conflictos?.[0]?.razon!=='protegida')falla('dejó pintar encima de algo protegido',{ciudad:s});
 // (los votos: 4 likes → 7 días + 2; el autor no vota; un voto por persona)
 if(B.votar({ciudad:clave,usuario:'ana',diseno:r1.diseno,valor:1}).ok)falla('el autor votó lo suyo',{ciudad:s});
 for(const u of ['c1','c2','c3','c4'])B.votar({ciudad:clave,usuario:u,diseno:r1.diseno,valor:1});B.votar({ciudad:clave,usuario:'c1',diseno:r1.diseno,valor:1});votos+=4;
 let d=B.murales(clave).disenos.find(x=>x.id===r1.diseno);if(d.likes!==4||d.dislikes!==0)falla('la cuenta de votos no da',{ciudad:s,d:[d.likes,d.dislikes]});
 const esperado=Date.parse(t(0,1))+(PROTECCION.dias*24+4*PROTECCION.porLike)*36e5;if(Date.parse(d.protegidoHasta)!==esperado)falla('los likes no alargan la protección como dice la regla',{ciudad:s,hasta:d.protegidoHasta});
 if(B.crear({ciudad:clave,usuario:'beto',paredes:[A[0]]},t(8)).ok)falla('a los 8 días, con 4 likes, ya dejó pintar encima',{ciudad:s});
 // (cambiar y quitar votos; los dislikes liberan: 4 cambian a −1 y 3 más → 0 likes, 7 dislikes: libre)
 for(const u of ['c1','c2','c3','c4','c5','c6','c7'])B.votar({ciudad:clave,usuario:u,diseno:r1.diseno,valor:-1});B.votar({ciudad:clave,usuario:'c7',diseno:r1.diseno,valor:0});votos+=7;
 d=B.murales(clave).disenos.find(x=>x.id===r1.diseno);if(d.likes!==0||d.dislikes!==6)falla('cambiar o quitar un voto no cuenta bien',{ciudad:s,d:[d.likes,d.dislikes]});if(d.protegidoHasta)falla('con 6 dislikes y ningún like sigue protegido',{ciudad:s});
 // (pintar encima de una parte: el diseño de antes pierde esa pared y sigue con la otra)
 const r4=B.crear({ciudad:clave,usuario:'beto',titulo:'Luna',paredes:[A[0]]},t(1));if(!r4.ok)falla('no dejó pintar encima de algo liberado por los votos',{ciudad:s,r:r4});
 else{B.borrador({ciudad:clave,usuario:'beto',diseno:r4.diseno,cambios:pinta(bp,[porN.get(A[0])],8)},t(1));const p4=B.publicar({ciudad:clave,usuario:'beto',diseno:r4.diseno},t(1));disenos++;
  const M=B.murales(clave),viejo=M.disenos.find(x=>x.id===r1.diseno);if(!p4.ok||!viejo||viejo.paredes.includes(A[0])||!viejo.paredes.includes(A[1]))falla('el diseño de antes no perdió sólo la pared pintada encima',{ciudad:s,viejo:viejo?.paredes});}
 // (las divisiones —2026-11-24—: se trazan dentro del departamento, alineadas y en la grilla; el servidor las guarda y sus paredes se pintan)
 {const u=P.find(w=>w.clase==='interior'&&w.unidad!=null),L=bp.lots.find(l=>l.id===u.lote),planta=plantaDe(L,u.nivel,u.unidad),r=planta.sort((a,b)=>b.w*b.h-a.w*a.h)[0];
  const d=trazarDivision(planta,{x:r.x+.3,z:r.y+r.h/2+.07},{x:r.x+r.w-.3,z:r.y+r.h/2+.4});if(d.razon)falla('no se pudo trazar una división adentro',{ciudad:s,razon:d.razon});
  else{if(d.z0!==d.z1)falla('la división no quedó alineada',{ciudad:s,d});if(!trazarDivision(planta,{x:-500,z:-500},{x:-490,z:-500}).razon)falla('dejó trazar una división fuera del departamento',{ciudad:s});
   if(validarDivisiones(planta,[d]))falla('la división trazada no pasa la validación',{ciudad:s});if(!validarDivisiones(planta,[{...d,x0:d.x0+.07}]))falla('aceptó una división fuera de la grilla',{ciudad:s});
   const B2=abrir(':memory:',{plano:c=>c===clave?{bp,paredes:porN}:null}),g=B2.divisiones({ciudad:clave,usuario:'ana',lote:u.lote,nivel:u.nivel,unidad:u.unidad,lista:[d]});if(!g.ok)falla('el servidor no guardó la división',{ciudad:s,g});
   const md=B2.murales(clave).divisiones?.[0],pw=md&&paredesDeDivisiones(md,md.lista);if(!pw||pw.length!==2)falla('una división no da sus dos paredes',{ciudad:s});
   else{const c=B2.crear({ciudad:clave,usuario:'ana',paredes:[pw[0].numero,u.numero]},t(0));if(!c.ok)falla('no deja pintar una pared de una división junto a otra del departamento',{ciudad:s,c});}B2.cerrar();}}
 // (adentro: sin protección; publicar dos veces seguidas la misma pared, de dos personas, se puede)
 const i1=B.crear({ciudad:clave,usuario:'ana',paredes:[dentro.numero]},t(2));B.borrador({ciudad:clave,usuario:'ana',diseno:i1.diseno,cambios:pinta(bp,[dentro],5)},t(2));B.publicar({ciudad:clave,usuario:'ana',diseno:i1.diseno},t(2));
 if(!B.crear({ciudad:clave,usuario:'beto',paredes:[dentro.numero]},t(2,1)).ok)falla('adentro quedó protegido',{ciudad:s});
 // (un borrador vacío no se publica)
 const v1=B.crear({ciudad:clave,usuario:'ana',paredes:[fach[3]?.numero||fach.at(-1).numero]},t(9));if(B.publicar({ciudad:clave,usuario:'ana',diseno:v1.diseno},t(9)).ok)falla('publicó un borrador vacío',{ciudad:s});
 B.cerrar();}
console.log(`murales · ${N} ciudades · ${disenos} diseños publicados, el mayor de ${grupo} paredes en un lienzo · ${votos} votos · protección: ${PROTECCION.dias} días, +${PROTECCION.porLike} h por like neto hasta ${PROTECCION.max}; se libera con ${-PROTECCION.libera.neto} dislikes netos y ${PROTECCION.libera.votos} votos`);
if(PENTHOUSE.pintable&&medPH.lotes&&!medPH.con)falla('hay penthouses y ninguno tiene una pared de afuera pintable',medPH);
console.log(`casas · caras acostadas pintables: ${medAc.techos} techos y ${medAc.terrazas} terrazas`);
console.log(`penthouse · ${medPH.lotes} edificios con penthouse, ${medPH.con} con su fachada pintable (${medPH.paredes} paredes) · interruptor PENTHOUSE.pintable=${PENTHOUSE.pintable} · el cascarón lleva su plano entero (del hueco saldrían ${medPH.hueco} paredes de afuera menos)`);
for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n        ${f.ej.map(e=>JSON.stringify(e)).join('\n        ')}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);process.exit(fallas.size?1:0);
