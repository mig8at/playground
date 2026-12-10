// QUÉ PIEZA VA EN CADA MÓDULO DE CADA FACHADA (2026-11-21, Miguel: «sigue con los planos: es lo único que matemáticamente
// nos puede ahorrar trabajo para el mapa completo», y «debemos tener cálculos exactos de grillas»).
//
// Hasta hoy esto lo decidía el 3D mientras armaba (lib/town3d.js) y el plano lo adivinaba. Ahora lo decide el plano, en
// su GRILLA, y el 3D lo lee:
//   · una casilla del mapa mide CELL (6 m) y cada lado suyo que da afuera tiene 3 MÓDULOS de 2 m (k = 0, 1, 2);
//   · cada módulo, en cada PISO (3 m), lleva UNA cosa: muro, ventana (con su modelo), ventanal, vidriera, puerta, puerta
//     doble, portón, balcón, o la mitad de una ventana doble (que ocupa dos módulos);
//   · de la pieza sale su vidrio exacto (fachada.js VIDRIO_PIEZA): un rectángulo dentro del módulo de 2 × 3 m.
// Las reglas, las mismas con las que el 3D armaba:
//   · contra un vecino igual de alto o más, ese lado no tiene fachada; contra uno más bajo, sólo de su techo para arriba;
//   · planta baja: la puerta de calle donde el plano la pone (doble si mide 1,6 m o más; portón si es de vehículos); la
//     vidriera donde hay una ventana de local —o cualquier ventana, si ahí no se vive—; si no, la ventana de su familia;
//   · arriba: la ventana que eligió el plano para ese cuarto (w.pieza) o, si no, la grande en el primer piso y la liviana
//     más arriba; el balcón, en el módulo del medio desde el segundo piso, sólo hacia afuera; la doble, en dos módulos
//     seguidos con ventana que no tengan un tabique en el medio (primero los dos de la izquierda).
// Puro: sale del plano, sin azar. modulosDeFachada(bp, L) da la lista; cada uno {lote, x, y, dx, dy, k, f, tipo, pieza}.
import {CELL} from './veredas.js';
import {ALTURA,esVidriera,PUERTA} from './medidas.js';
import {facadeStyle,LEGACY,WINDOWS,VIDRIO_PIEZA,VIDRIO_VENTANAL,ACABADO,VIDRIERA} from './fachada.js';

export const DOBLE={hueco:.9};// (m: el muro que puede quedar entre las dos ventanas del plano que se juntan en una doble)
export const GRILLA_FACHADA={casilla:CELL,modulo:2,modulos:3,piso:ALTURA.piso};
// El estilo de fachada con el que se arma un edificio: el suyo o, sin fachada, el de siempre. LO QUE SE LEVANTA LA PLANTA BAJA (la
// escalinata, RAISE): la del estilo con que de verdad se arma (world3d pone raise: fs?.raise). (2026-12-03: sin los edificios públicos ni
// el objetivo, que no llevaban estilo)
export const subidaDe=B=>B?.fachada?facadeStyle(B.fachada).raise||0:0;
export const estiloDeLote=B=>B.fachada?facadeStyle(B.fachada):facadeStyle({estilo:LEGACY.ladrillo||'casona'});
export const VENTANAL='ventanal';// (la pieza propia del ventanal de vivienda: el 3D le pone su nombre según el material)

const celdas=new WeakMap();
// De qué edificio es cada casilla del mapa (−1: de ninguno).
export function loteEn(bp){let M=celdas.get(bp);if(!M){const W=bp.map.W,H=bp.map.H,o=new Int32Array(W*H).fill(-1);for(const L of bp.lots)for(const p of L.parts||[])for(let y=p.y/CELL;y<(p.y+p.h)/CELL;y++)for(let x=p.x/CELL;x<(p.x+p.w)/CELL;x++)o[y*W+x]=L.id;M={o,W,H};celdas.set(bp,M);}
 return (x,y)=>x>=0&&y>=0&&x<M.W&&y<M.H?M.o[y*M.W+x]:-1;}
const porLinea=list=>{const m=new Map();for(const s of list){const k=Math.abs(s.y0-s.y1)<1e-6?'h:'+s.y0.toFixed(2):'v:'+s.x0.toFixed(2);(m.get(k)||m.set(k,[]).get(k)).push(s);}return m;};
const aLoLargo=(s,h)=>h?[Math.min(s.x0,s.x1),Math.max(s.x0,s.x1)]:[Math.min(s.y0,s.y1),Math.max(s.y0,s.y1)];

export function modulosDeFachada(bp,B){const S=CELL,de=loteEn(bp),id=B.id,fs=estiloDeLote(B),out=[],floors=B.floors;if(!B.levels?.length)return out;
 const lines=B.levels.map(lv=>({w:porLinea(lv.windows||[]),d:porLinea((lv.doors||[]).filter(d=>d.street))}));
 const cells=[];for(const p of B.parts)for(let y=p.y/S;y<(p.y+p.h)/S;y++)for(let x=p.x/S;x<(p.x+p.w)/S;x++)cells.push([x,y]);
 for(const [x,y] of cells)for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,ny=y+dy;if(de(nx,ny)===id)continue;
  const ex=(x+.5+dx*.5)*S,ez=(y+.5+dy*.5)*S,tx=dy,tz=-dx,h=dy!==0,lineKey=h?'h:'+ez.toFixed(2):'v:'+ex.toFixed(2),other=de(nx,ny);
  let f0=0;if(other>=0){const O=bp.lots[other];if(O.floors>=floors)continue;f0=O.floors;}
  const hit=(list,coord)=>(list||[]).find(s=>{const [a,b]=aLoLargo(s,h);return coord>a-.01&&coord<b+.01;});
  const coordDe=k=>{const c=-S/2+1+2*k;return h?ex+tx*c:ez+tz*c;};
  // (el ventanal de la escalera no cuenta: no se junta en una doble ni lleva balcón)
  const winMod=(k,f)=>{if(!(f>0))return false;const w=hit(lines[f].w.get(lineKey),coordDe(k));return !!w&&!w.escalera;};
  // los tabiques que llegan a esta fachada en el piso f: una ventana doble no se pone sobre uno
  const line=h?ez:ex,partsAt=f=>{const lv=B.levels[f],o=[];for(const q of [...lv.rooms,...lv.corridor,lv.core].filter(Boolean)){const toca=h?Math.abs(q.y-line)<.05||Math.abs(q.y+q.h-line)<.05:Math.abs(q.x-line)<.05||Math.abs(q.x+q.w-line)<.05;if(toca)o.push(...(h?[q.x,q.x+q.w]:[q.y,q.y+q.h]));}return o;};
  const freeEdge=(f,k)=>{const cb=-S/2+2+2*k,at=h?ex+tx*cb:ez+tz*cb;return !partsAt(f).some(p=>Math.abs(p-at)<.35);};
  // (2026-11-22, la auditoría de coherencia: el balcón, sólo delante de un cuarto donde se está —una sala, una alcoba, una
  // oficina—; antes salía también delante de una cocineta. Lo de detrás: el cuarto 30 cm adentro del centro del módulo)
  const detras=f=>{const c=coordDe(1),px=h?c:ex-dx*.3,pz=h?ez-dy*.3:c;return B.levels[f]?.rooms.find(q=>px>q.x&&px<q.x+q.w&&pz>q.y&&pz<q.y+q.h);};
  const balconyAt=f=>fs.balconies&&f>=2&&other<0&&winMod(1,f)&&BALCON_DELANTE.has(detras(f)?.type);
  // (EL BALCÓN CORRIDO DEL DÚPLEX —Miguel, 2026-11-22: «balcones para los dúplex más modernos y amplios», «en el piso de
  // abajo»—: en el piso de abajo de un dúplex, la casilla de fachada entera —sus tres módulos con ventana y la planta abierta
  // detrás— es una terraza de TERRAZA.fondo con baranda de vidrio; los costados, paños de vidrio, y el del medio, el paso)
  const detrasK=(k,f)=>{const c=coordDe(k),px=h?c:ex-dx*.3,pz=h?ez-dy*.3:c;return B.levels[f]?.rooms.find(q=>px>q.x&&px<q.x+q.w&&pz>q.y&&pz<q.y+q.h);};
  // (2026-12-03: y con ventanas del plano de TERRAZA.ventanaMin o más: el vidrio de la terraza va de lado a lado del módulo y, detrás de una zona
  // de 2 m —ventanas de 0,8 m—, pasaba por donde el plano dice muro: lib/fugas-luz.js lo midió en un dúplex de la ciudad 1)
  const anchaK=(k,f)=>{const a=hit(lines[f].w.get(lineKey),coordDe(k));if(!a)return false;const [a0,a1]=aLoLargo(a,h);return a1-a0>=TERRAZA.ventanaMin-1e-6;};
  const terrazaAt=f=>!!B.duplex&&f===floors-1&&f>=1&&other<0&&[0,1,2].every(k=>winMod(k,f)&&detrasK(k,f)?.abierto&&anchaK(k,f));
  // (2026-12-01: y sólo si las dos ventanas del plano quedan juntas —a lo sumo DOBLE.hueco de muro entre ellas—: la doble es un solo vidrio
  // centrado en la junta, y con dos ventanas separadas su vidrio pasaba por donde el plano dice muro —lib/fugas-luz.js lo medía como fuga—)
  const juntas=(f,k)=>{const a=hit(lines[f].w.get(lineKey),coordDe(k)),b=hit(lines[f].w.get(lineKey),coordDe(k+1));if(!a||!b)return false;if(a===b)return true;const [a0,a1]=aLoLargo(a,h),[b0,b1]=aLoLargo(b,h);return Math.max(a0,b0)-Math.min(a1,b1)<=DOBLE.hueco+1e-6;};
  const pairOf=[];for(let f=0;f<floors;f++)pairOf[f]=fs.double&&f>=Math.max(1,f0)&&!balconyAt(f)&&!terrazaAt(f)?(winMod(0,f)&&winMod(1,f)&&freeEdge(f,0)&&juntas(f,0)?0:winMod(1,f)&&winMod(2,f)&&freeEdge(f,1)&&juntas(f,1)?1:-1):-1;
  for(let k=0;k<3;k++){const coord=coordDe(k);
   for(let f=f0;f<floors;f++){const win=hit(lines[f].w.get(lineKey),coord),door=f===0?hit(lines[f].d.get(lineKey),coord):null,pon=(tipo,pieza=null)=>out.push({lote:id,x,y,dx,dy,k,f,tipo,pieza});
    if(door&&door.bay){pon('porton');continue;}
    if(door){const dw=Math.hypot(door.x1-door.x0,door.y1-door.y0);if(dw>=1.6){pon('puerta_doble');out[out.length-1].ancho=+dw.toFixed(2);}else pon('puerta',fs.door);continue;}
    const vidriera=f===0&&!!win&&esVidriera(B.type,win),len=win?Math.hypot(win.x1-win.x0,win.y1-win.y0):0;
    const pieza=f===0&&!(win&&!vidriera)?(win?fs.shop:fs.wall):(win?(win.pieza==='ventanal'?VENTANAL:win.pieza&&WINDOWS[win.pieza]?WINDOWS[win.pieza].p:f<=1&&len>=1?fs.win1:fs.win):fs.plain);
    if(terrazaAt(f)){pon('terraza',k===1?TERRAZA.paso:TERRAZA.vidrio);continue;}
    if(k===1&&balconyAt(f))pon('balcon',BALCON_MARCO);
    else if(pairOf[f]===k)pon('doble',fs.double);
    else if(pairOf[f]<0||pairOf[f]!==k-1){pon(vidriera?'vidriera':win&&(f>0||!vidriera)&&pieza!==fs.plain&&pieza!==fs.wall?'ventana':'muro',pieza);if(win?.escalera&&!vidriera)out[out.length-1].escalera=true;}
    else pon('doble2');}}}
 return out;}

// El vidrio exacto de un módulo, dentro de su rectángulo de 2 × 3 m: [x0, x1, y0, y1] desde el centro del módulo y desde
// su piso; null si es muro. La doble va centrada en la junta con el módulo siguiente (su vidrio pasa a ese módulo).
// LO QUE OCUPA CADA MÓDULO, CON SU MARCO (2026-11-21): el rectángulo que no es muro, [x0, x1, y0, y1] desde el centro del
// módulo y desde su piso; null si el módulo es muro (o la segunda mitad de una doble).
//   · ventana: su vidrio más el CERCO (marco de 8 cm, alféizar y dintel), sin salirse de su módulo;
//   · doble: lo mismo, sobre sus dos módulos;
//   · puerta: el vano de su marco, con el marco y el dintel (PUERTA_VANO: medido de las tres piezas del paquete como las
//     arma fachada3d.js —la de madera ocupa el módulo entero; la de piedra y la de metal, menos—);
//   · puerta doble: el ancho que dice el plano más su marco, hasta 2,6 m (encima queda un paño de muro de 40 cm);
//   · vidriera, portón y balcón: el módulo entero (la losa del balcón sale delante del muro: no es vano).
export const CERCO={lado:.16,abajo:.24,arriba:.26};
// (2026-11-23, el marco HERMÉTICO —fachada3d.js—: los tres marcos tienen el mismo vano, el largo de la puerta de calle de
// ancho —la luz libre más sus dos jambas— y de alto la hoja más el dintel)
const W_CALLE=(PUERTA.calle-2*PUERTA.marco)/2,VANO_CALLE=[-(W_CALLE+PUERTA.jamba(W_CALLE)),W_CALLE+PUERTA.jamba(W_CALLE),0,PUERTA.alto+PUERTA.dintel];
export const PUERTA_VANO={DoorFrame_Wooden:VANO_CALLE,DoorFrame_Trim:VANO_CALLE,DoorFrame_Metal_Single:VANO_CALLE};
export const PUERTA_DOBLE_ALTO=PUERTA.alto+PUERTA.dintel;// (el marco hermético: la hoja más el dintel; antes 2,6, con la banderola)
// El balcón: el marco de una puerta sencilla, sin hoja (se sale caminando), y sólo delante de estos cuartos.
// (la terraza del dúplex: el paso, el marco metálico de una puerta sin hoja; los costados, paños de vidrio entero)
// (rejas: la baranda de la terraza —2026-11-24, Miguel: «los balcones… los dejas como si fueran vidrios, de pronto por el estilo
// moderno; déjalos mejor como barandas»—: la de barrotes de lib/downtown3d.js BARANDA, también en el frente del balcón común, y
// no un paño de vidrio bajo ni el antepecho macizo Trim_Wall_Guard)
export const TERRAZA={fondo:1.4,ventanaMin:1.2,paso:'DoorFrame_Metal_Single',vidrio:'Metal_FullWindow',baranda:1.05,rejas:'Baranda_Barrotes'};
export const BALCON_MARCO='DoorFrame_Trim',BALCON_DELANTE=new Set(['dormitorio','sala','sala_cocina','estudio','habitacion','habitacion_h','oficina','abierta','reuniones','comedor']);
// (el módulo RECORTADO por un muro de 25 cm que llega en la esquina —engine/grafo-muros.js recortarModulos—: su vano y su pieza
// van en los 2 − r m que sobran, del lado contrario al muro: x' = d + x·e, con e = (2 − r)/2 y d = −lado·r/2)
export const RECORTE=m=>m.recorte?{e:(2-m.recorte.r)/2,d:-m.recorte.lado*m.recorte.r/2}:null;
// LO QUE NO SE PINTA DE UN MÓDULO, AJUSTADO A LA PIEZA (2026-11-24, Miguel: «aprovechar toda la pared: las ventanas quedan con un padding;
// que la grilla vaya hasta el borde del marco de la ventana»). vanoDeModulo es la caja de lo que ocupa —con CERCO: 16 cm a cada lado y
// 24 abajo— y la siguen usando los portales y los cortes de muro; para pintar, una ventana es lo que de verdad arma fachada3d.js: el
// vidrio con su marco (ACABADO.marco), el alféizar debajo y el dintel encima, cada uno con lo que sobra a sus lados —tres rectángulos—.
// La vidriera de la planta baja no lleva alféizar ni dintel. Los demás módulos —puertas, balcones—, su vano de siempre.
// Devuelve [[x0, x1, y0, y1], …] desde el centro del módulo y su piso, con el recorte de la esquina ya puesto.
export function huecosDeModulo(m){const R=RECORTE(m),rx=x=>R?R.d+x*R.e:x,cl=(v,a,b)=>Math.max(a,Math.min(b,v));
 const vidrioDe=m.tipo==='ventana'||m.tipo==='doble'?vidrioCrudo(m):m.tipo==='terraza'&&m.pieza!==TERRAZA.paso?VIDRIO_PIEZA[m.pieza]:null;
 if(!vidrioDe){const v=vanoSinRecorte(m);return v?[[rx(v[0]),rx(v[1]),v[2],v[3]]]:[];}
 const g=vidrioDe,x1=m.tipo==='doble'?3:1,F=ACABADO.marco,S=ACABADO.alfeizar,D=ACABADO.dintel,V=[g[0]-F,g[1]+F,g[2]-F,g[3]+F];
 const out=[V];/* (sólo el vidrio con su marco: sin alféizar ni dintel desde el 2026-12-10 —lib/fachada3d.js—; esa pared se pinta) */void S;void D;
 return out.map(r=>[rx(cl(r[0],-1,x1)),rx(cl(r[1],-1,x1)),cl(r[2],0,3),cl(r[3],0,3)]).filter(r=>r[1]-r[0]>.005&&r[3]-r[2]>.005);}
export function vanoDeModulo(m){const v=vanoSinRecorte(m),R=RECORTE(m);return v&&R?[R.d+v[0]*R.e,R.d+v[1]*R.e,v[2],v[3]]:v;}
function vanoSinRecorte(m){const cl=(v,a,b)=>Math.max(a,Math.min(b,v));
 if(m.tipo==='ventana'||m.tipo==='doble'){const g=vidrioCrudo(m),x1=m.tipo==='doble'?3:1;return g?[cl(g[0]-CERCO.lado,-1,x1),cl(g[1]+CERCO.lado,-1,x1),cl(g[2]-CERCO.abajo,0,3),cl(g[3]+CERCO.arriba,0,3)]:[-1,x1,.3,2.8];}
 if(m.tipo==='puerta')return PUERTA_VANO[m.pieza]||[-1,1,0,3];
 if(m.tipo==='puerta_doble'){const a=cl(PUERTA.doble.ancho/2+PUERTA.jamba(PUERTA.doble.ancho/2),0,1);return [-a,a,0,PUERTA_DOBLE_ALTO];}
 if(m.tipo==='vidriera')return [-1+VIDRIERA.muro,1-VIDRIERA.muro,VIDRIERA.pie,VIDRIERA.techo];/* (hasta el borde de arriba de su marco, no hasta el piso de arriba —2026-12-10—) *//* (desde el 2026-12-10, desde su pie: sin zócalo, la pared de abajo se pinta) *//* (2026-11-28: con su pared a los lados —fachada.js VIDRIERA—, que se pinta) */
 if(m.tipo==='porton')return [-1,1,0,3];
 // (2026-11-22, Miguel: «esto debería ser lineal, sin sobreposiciones: ¿por qué el morado baja más de su planta?»: el
 // balcón ocupaba desde −0,15 —el canto de su losa— y se metía 15 cm en el piso de abajo. La losa sale hacia afuera, delante
 // del muro: en el plano de la fachada el vano es la puerta, de su piso al de arriba, como todo módulo)
 // (2026-11-22, Miguel: «parece un hueco raro: debería ser sólo la puerta, o incluso sin puerta para que sea más jugable»:
 // el marco de una puerta sencilla, sin hoja; antes el de la entrada del edificio, de 2 m, con un hueco oscuro alrededor)
 if(m.tipo==='balcon')return PUERTA_VANO[BALCON_MARCO];
 // (la terraza: el paso, su marco; los costados, el paño de vidrio con su cerco)
 if(m.tipo==='terraza'){if(m.pieza===TERRAZA.paso)return PUERTA_VANO[TERRAZA.paso];const g=VIDRIO_PIEZA[m.pieza];return g?[cl(g[0]-CERCO.lado,-1,1),cl(g[1]+CERCO.lado,-1,1),cl(g[2]-CERCO.abajo,0,3),cl(g[3]+CERCO.arriba,0,3)]:[-1,1,0,3];}
 return null;}
export function vidrioDeModulo(m){const g=vidrioCrudo(m),R=RECORTE(m);return g&&R?[R.d+g[0]*R.e,R.d+g[1]*R.e,g[2],g[3]]:g;}
function vidrioCrudo(m){if(m.tipo==='terraza'&&m.pieza!==TERRAZA.paso)return VIDRIO_PIEZA[m.pieza]||null;if(m.tipo==='ventana')return m.pieza===VENTANAL?VIDRIO_VENTANAL:VIDRIO_PIEZA[m.pieza]||null;if(m.tipo==='doble'){const g=VIDRIO_PIEZA[m.pieza];return g?[g[0]+1,g[1]+1,g[2],g[3]]:null;}return null;}

