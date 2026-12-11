// EL GRAFITI: PIXEL ART SOBRE UN MURO ENTERO (2026-11-21, Miguel: «que las personas puedan hacer pixel art en las
// fachadas»; y el mismo día, al verlo: «la zona de pintado es una pared completa, sin incluir ventanas ni puertas, tanto
// exteriores como interiores, para que las personas puedan decorar sus apartamentos o casas; y la grilla, más densa»).
//
// Un MURO (engine/muros.js) es un rectángulo de `ancho` × `alto` metros con sus HUECOS (las ventanas y las puertas, con
// su marco). Acá se vuelve una GRILLA de píxeles de GRAFITI.px de lado (1 cm desde el 2026-12-10: un piso de 3 m son 300 píxeles de
// alto; antes 5 cm), los que entran enteros en las CELDAS de GRAFITI.celda (5 cm), centrados. Se puede pintar todo píxel cuyo centro no cae en un hueco. No dibuja ni guarda: da las
// cuentas, para que el editor del plano 2D, el 3D y un servidor que reciba lo que pinta alguien usen lo mismo.
//   Un grafiti: {cols, rows, d}: d es un Uint8Array con un número por píxel, de izquierda a derecha y de ARRIBA hacia
//   abajo; 0 es sin pintar y 1…15, el color de ese lugar de la PALETA. Para guardarlo o mandarlo: aTexto / deTexto (por
//   tramos del mismo color: una pared casi vacía ocupa unas pocas letras).
// (marco: lo que se aparta de un hueco; 2026-11-24, «que la grilla vaya hasta el borde del marco»: medio píxel —antes 8 cm, encima del
// cerco que ya traía el hueco—: un píxel se pinta si cae entero fuera del hueco, sin tocar el marco de la ventana)
import {PALETA} from './medidas.js';
// LA DENSIDAD (2026-12-10, Miguel: «para apreciar el pixel art toca desde lejos… la gente va a caminar por la carretera… la densidad de píxel
// deberíamos aumentarla a un centímetro… si alguien quiere hacer estilo pixel art, pues aumenta el grosor del lápiz»): el píxel es de 1 cm
// (px) dentro de la CELDA de 5 cm (celda), que sigue siendo la de antes: lo que entra de un muro y a dónde se redondean sus cortes —y por eso
// su huella— no cambian, y lo pintado a 5 cm pasa a 1 cm sin ambigüedad: cada píxel viejo, un cuadro de 5 × 5 (ampliar; el servidor lo hace
// solo al abrir su base —servidor/pintura.mjs, DENSIDAD—).
export const GRAFITI={px:.01,celda:.05,marco:.005,paleta:[null,'#16181b','#ffffff','#e2433b','#f07f2c','#f2c230','#2f9e6b','#3fb6c4','#2f6fbf','#6a3fa0','#c2408a','#8a5a3a','#9aa3a8','#5d6266','#9ed27a','#f4c7c3',
 // LOS COLORES DE LA CIUDAD (2026-11-28, Miguel: sí al gotero del mundo): las 13 paredes y lo fijo —marcos, madera, techos— de PALETA
 // (medidas.js), para pintar con el color de lo que hay —tapar, empalmar con la pared, camuflar—. Van al final: lo ya pintado conserva sus
 // números. 32 lugares en total, uno por dígito de base 32 (aTexto).
 ...Object.values(PALETA.pared).map(p=>p[1]),PALETA.fijo.marco,PALETA.fijo.puerta,PALETA.fijo.techo]};

// La grilla de un muro: cuántos píxeles tiene y lo que sobra a cada lado (du, dy), en metros.
// (las celdas que entran enteras, y cada una partida en POR × POR píxeles)
export const POR=Math.round(GRAFITI.celda/GRAFITI.px);
export function lienzoDe(m){const px=GRAFITI.px,ce=GRAFITI.celda,cc=Math.floor(m.ancho/ce+1e-6),cr=Math.floor(m.alto/ce+1e-6);return {cols:cc*POR,rows:cr*POR,px,du:(m.ancho-cc*ce)/2,dy:(m.alto-cr*ce)/2};}
// Lo pintado a otra densidad, k veces más fino: cada píxel, un cuadro de k × k (la grilla, el texto con su paleta, o RGBA).
export function ampliar(g,k){if(!(k>1))return g;const out=vacio(g.cols*k,g.rows*k);for(let f=0;f<g.rows;f++){const fila=g.d.subarray(f*g.cols,(f+1)*g.cols),o=f*k*out.cols;for(let c=0;c<g.cols;c++){const v=fila[c];if(v)for(let x=0;x<k;x++)out.d[o+c*k+x]=v;}for(let y=1;y<k;y++)out.d.copyWithin(o+y*out.cols,o,o+out.cols);}return out;}
export function ampliarTexto(t,cols,rows,k){const g=deTexto(t,cols,rows);if(!g)return null;const pal=paletaDeTexto(t);return {cols:cols*k,rows:rows*k,t:aTexto(ampliar(g,k),pal===GRAFITI.paleta?null:pal)};}
export function ampliarRGBA(rgba,cols,rows,k){const C=cols*k,out=new Uint8Array(C*rows*k*4),v=new Uint32Array(rgba.buffer.slice(rgba.byteOffset,rgba.byteOffset+rgba.length)),o32=new Uint32Array(out.buffer);
 for(let f=0;f<rows;f++){const o=f*k*C;for(let c=0;c<cols;c++){const x=v[f*cols+c];if(x)for(let i=0;i<k;i++)o32[o+c*k+i]=x;}for(let y=1;y<k;y++)o32.copyWithin(o+y*C,o,o+C);}return {cols:C,rows:rows*k,rgba:out};}
export const vacio=(cols,rows)=>({cols,rows,d:new Uint8Array(cols*rows)});
// El centro de un píxel, en metros del muro (u desde su borde izquierdo, y desde abajo).
export const centroDe=(L,c,f)=>({u:L.du+(c+.5)*L.px,y:L.dy+(L.rows-1-f+.5)*L.px});
// ¿Se puede pintar este píxel? Su centro no cae en un hueco (agrandado por el marco).
// (E: un píxel que sólo TOCA el borde del hueco —su centro a medio píxel justo— se pinta; sin esto, el redondeo decidía distinto en la
// fachada y en la pared —validar-grafiti, 2026-11-24—)
const E=1e-6;
export function pintable(m,c,f,L=lienzoDe(m)){if(c<0||f<0||c>=L.cols||f>=L.rows)return false;const {u,y}=centroDe(L,c,f),k=GRAFITI.marco-E;for(const h of m.huecos||[])if(u>h.u0-k&&u<h.u1+k&&y>h.y0-k&&y<h.y1+k)return false;return true;}
// La máscara entera (1: se puede pintar), para no preguntar píxel por píxel al dibujar.
export function mascaraDe(m){const L=lienzoDe(m),M=new Uint8Array(L.cols*L.rows).fill(1),k=GRAFITI.marco-E;for(const h of m.huecos||[]){const c0=Math.max(0,Math.ceil((h.u0-k-L.du)/L.px-.5)),c1=Math.min(L.cols-1,Math.floor((h.u1+k-L.du)/L.px-.5)),y0=h.y0-k,y1=h.y1+k;
  for(let f=0;f<L.rows;f++){const y=L.dy+(L.rows-1-f+.5)*L.px;if(!(y>y0&&y<y1))continue;for(let c=c0;c<=c1;c++){const u=L.du+(c+.5)*L.px;if(u>h.u0-k&&u<h.u1+k)M[f*L.cols+c]=0;}}}return M;}
export const colorEn=(g,c,f)=>c<0||f<0||c>=g.cols||f>=g.rows?null:GRAFITI.paleta[g.d[f*g.cols+c]]||null;
// Pinta un píxel de ESTE grafiti (color: su lugar en la paleta; 0 borra). Devuelve si cambió algo. mascara: la del muro.
export function pintar(g,c,f,color,mascara=null){if(c<0||f<0||c>=g.cols||f>=g.rows||!(Number.isInteger(color)&&color>=0&&color<GRAFITI.paleta.length))return false;const i=f*g.cols+c;if(mascara&&!mascara[i])return false;if(g.d[i]===color)return false;g.d[i]=color;return true;}
export const pintados=g=>{let n=0;for(let i=0;i<g.d.length;i++)if(g.d[i])n++;return n;};
// LA PALETA DE CADA MURAL (2026-12-10, Miguel: «que cada quien cree su propia paleta de colores… con el cuadrito de muchos colores o el
// hexadecimal»): un grafiti puede traer SU paleta —hasta PALETA_MAX lugares, el 0 vacío— en vez de la de los grafitis. Viaja en el texto
// mismo, adelante: «p:» + los colores del 1 en adelante (6 cifras hexadecimales cada uno, sin #) + «;» + los tramos. Así lo guardado, los
// borradores, publicar y la versión de lo pintado (que se saca del texto) no cambian; deTexto la salta y paletaDeTexto la lee. Sin
// prefijo, la de siempre. (Como el cubo, que ya traía la suya: engine/cubo-diseno.js pal.)
export const PALETA_MAX=32;
const ES_HEX=/^#[0-9a-f]{6}$/;
// (¿es una paleta propia válida? [null, '#rrggbb'…], de 2 a PALETA_MAX lugares)
export const paletaValida=p=>Array.isArray(p)&&p.length>=2&&p.length<=PALETA_MAX&&p[0]==null&&p.slice(1).every(h=>typeof h==='string'&&ES_HEX.test(h.toLowerCase()));
// (la paleta de lo guardado: la del prefijo, o la de los grafitis)
export function paletaDeTexto(t){const s=String(t||'');if(!s.startsWith('p:'))return GRAFITI.paleta;const k=s.indexOf(';');if(k<0)return GRAFITI.paleta;const h=s.slice(2,k);if(h.length%6||!/^[0-9a-f]*$/i.test(h))return GRAFITI.paleta;
 const out=[null];for(let i=0;i<h.length;i+=6)out.push('#'+h.slice(i,i+6).toLowerCase());return out.length>=2&&out.length<=PALETA_MAX?out:GRAFITI.paleta;}
// (¿es la de los grafitis? —entonces no hace falta escribirla—)
export const esPaletaBase=p=>!p||p===GRAFITI.paleta||p.length===GRAFITI.paleta.length&&p.every((h,i)=>(h||null)===(GRAFITI.paleta[i]||null));
// Para guardar: tramos «letra del color + cuántos seguidos (en base 36)», separados por punto. pal: la paleta propia, si la hay.
// SÓLO LOS COLORES QUE USA (2026-12-10, Miguel: «solo colores usados»): al guardar una pared, su paleta se achica a los colores que de
// verdad pinta —una pared con dos colores de un mural de 31 no lleva los 31— y sus números se rehacen. Si todos están en la paleta de los
// grafitis, se escribe con los números de ésa y sin prefijo (es lo más corto); si no, con una paleta propia de sólo esos. → {g, pal}
export function compactar(g,pal=GRAFITI.paleta){pal=pal||GRAFITI.paleta;const usados=[];const ya=new Set();for(let i=0;i<g.d.length;i++){const v=g.d[i];if(v&&!ya.has(v)){ya.add(v);usados.push(v);}}
 if(!usados.length)return {g,pal:null};const base=new Map(GRAFITI.paleta.map((h,i)=>[h&&h.toLowerCase(),i]).filter(([h])=>h)),mapa=new Map();let todos=true;
 for(const v of usados){const k=base.get(String(pal[v]||'').toLowerCase());if(k==null){todos=false;break;}mapa.set(v,k);}
 if(!todos){mapa.clear();usados.sort((a,b)=>a-b).forEach((v,i)=>mapa.set(v,i+1));}
 const d=new Uint8Array(g.d.length);for(let i=0;i<d.length;i++)d[i]=g.d[i]?mapa.get(g.d[i]):0;
 return {g:{cols:g.cols,rows:g.rows,d},pal:todos?null:[null,...usados.map(v=>String(pal[v]).toLowerCase())]};}
export function aTexto(g,pal=null){const t=tramos(g);return esPaletaBase(pal)?t:'p:'+pal.slice(1).map(h=>h.slice(1).toLowerCase()).join('')+';'+t;}
function tramos(g){const out=[];let i=0;const d=g.d;while(i<d.length){let j=i+1;while(j<d.length&&d[j]===d[i])j++;out.push(d[i].toString(32)+(j-i).toString(36));/* (el color, un dígito de base 32 —hasta el 15 es el mismo de antes, en base 16—) */i=j;}return out.join('.');}
export function deTexto(t,cols,rows){const g=vacio(cols,rows);let i=0,s=String(t||'');if(s.startsWith('p:')){const k=s.indexOf(';');if(k<0)return null;s=s.slice(k+1);}/* (la paleta propia, adelante: paletaDeTexto) */for(const tr of s.split('.')){if(!tr)continue;const c=parseInt(tr[0],32),n=parseInt(tr.slice(1),36);if(!(c>=0&&c<32)||!(n>0)||i+n>g.d.length)return null;g.d.fill(c,i,i+n);i+=n;}return i===g.d.length?g:null;}
// ¿Este grafiti es de este muro? (lo que valida un servidor antes de aceptarlo): su grilla, sus colores, y nada pintado
// encima de una ventana o de una puerta.
export function valido(g,m){const L=lienzoDe(m);if(!g||g.cols!==L.cols||g.rows!==L.rows||!g.d||g.d.length!==L.cols*L.rows)return {ok:false,razon:`La grilla de este muro es de ${L.cols} × ${L.rows} píxeles.`};
 const M=mascaraDe(m);for(let i=0;i<g.d.length;i++){if(g.d[i]>=GRAFITI.paleta.length)return {ok:false,razon:'Hay un color que no es de la paleta.'};if(g.d[i]&&!M[i])return {ok:false,razon:'Hay algo pintado sobre una ventana o una puerta.'};}return {ok:true};}
// De un punto del muro (u, y en metros) a su píxel {c, f}; null si cae en el margen.
export function pixelEn(m,u,y){const L=lienzoDe(m),c=Math.floor((u-L.du)/L.px),f=L.rows-1-Math.floor((y-L.dy)/L.px);return c<0||f<0||c>=L.cols||f>=L.rows?null:{c,f};}
// EL DETALLE SEGÚN LA DISTANCIA (2026-12-08, Miguel: «arranca» —como las colisiones, que omiten detalle—): un grafiti en una grilla f veces
// más gruesa —de f × f píxeles, un cuadro—: el cuadro sale pintado si al menos la mitad de sus píxeles lo están, del color que más tiene. De
// lejos se ve igual y pesa ~f² veces menos (f 4: cuadros de 20 cm; f 16, de 80 cm). Las orillas: el último cuadro puede ser más chico.
export const DETALLE={medio:4,lejos:16};
export function reducir(g,f){if(!(f>1))return g;const cols=Math.ceil(g.cols/f),rows=Math.ceil(g.rows/f),out=vacio(cols,rows),cuenta=new Uint16Array(Math.max(GRAFITI.paleta.length,g.colores||0));/* (g.colores: otra paleta, más larga —una obra libre de pocos colores, servidor/pieles.mjs—) */
 for(let F=0;F<rows;F++)for(let C=0;C<cols;C++){cuenta.fill(0);let total=0,pint=0;const f0=F*f,c0=C*f,f1=Math.min(g.rows,f0+f),c1=Math.min(g.cols,c0+f);
  for(let y=f0;y<f1;y++)for(let x=c0;x<c1;x++){const v=g.d[y*g.cols+x];total++;if(v){pint++;cuenta[v]++;}}
  if(pint*2>=total&&pint){let m=1;for(let k=2;k<cuenta.length;k++)if(cuenta[k]>cuenta[m])m=k;out.d[F*cols+C]=m;}}
 return out;}
// La clave de una ciudad en lo guardado.
export const claveCiudad=(seed,team)=>seed+'|'+team;

// LA HUELLA DE UNA PARED Y LA VERSIÓN DE LA CIUDAD (2026-11-21). El número de 10 cifras dice DÓNDE está una pared en la
// cuenta de su edificio, y esa cuenta cambia cuando se ajusta el generador (las suites de hotel de hoy renumeraron sus
// pisos): lo pintado quedaba apuntando a otra pared, o a ninguna. Por eso con cada pared pintada se guarda además su
// HUELLA: un hash de lo que la pared ES —clase, piso, centro, hacia dónde mira, ancho y alto, al centímetro—. Al cargar:
//   · el número sigue ahí y la huella es la misma → vigente;
//   · la huella está en otra pared (la misma pared, renumerada) → se MUDA a su número nuevo;
//   · la huella ya no existe (la pared cambió de medida o desapareció) → HUÉRFANA: no se dibuja ni se pisa, se aparta.
// La versión de la ciudad es el hash de todas las huellas con su número: dice de un vistazo si hay que conciliar.
const cm=v=>Math.round(v*100);
const fnv=t=>{let a=0x811c9dc5,b=0x9747b28c;for(let i=0;i<t.length;i++){const c=t.charCodeAt(i);a=Math.imul(a^c,0x01000193);b=Math.imul(b^c,0x5bd1e995)^(b>>>13);}return (a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0');};
// EL MARCO DE UNA PARED EN EL MUNDO (2026-11-28, las caras acostadas —el techo plano y las terrazas de las casas: w.plano==='h'—): de dónde
// sale su lienzo (O: su esquina de abajo a la izquierda, mirándola), hacia dónde corre (T), hacia dónde sube (U) y hacia dónde mira (N).
// La parada: c es el medio de su pie, n hacia donde mira, y0 su pie. La acostada: c es su centro, n hacia donde «sube» el lienzo —el fondo
// de la casa—, y0 su altura, y `alto` su fondo; mira hacia arriba.
export function marcoDe(w){const ry=Math.atan2(w.n[0],w.n[1]),co=Math.cos(ry),si=Math.sin(ry),h=w.ancho/2;
 if(w.plano==='h')return {T:[-co,0,si],U:[w.n[0],0,w.n[1]],N:[0,1,0],O:[w.c.x+co*h-w.n[0]*w.alto/2,w.y0||0,w.c.z-si*h-w.n[1]*w.alto/2]};
 return {T:[co,0,-si],U:[0,1,0],N:[w.n[0],0,w.n[1]],O:[w.c.x-co*h,w.y0||0,w.c.z+si*h]};}
export const huellaDePared=w=>fnv([w.clase,w.nivel,cm(w.c.x),cm(w.c.z),w.n[0],w.n[1],cm(w.y0),cm(w.ancho),cm(w.alto),...(w.plano?[w.plano]:[])].join('|'));
export function versionDeParedes(paredes){const t=paredes.map(w=>w.numero+':'+huellaDePared(w)).sort().join(',');return {version:fnv(t),paredes:paredes.length};}
// guardados: {numero: {h?, cols, rows, t}}. Devuelve {vigentes: {numero: {h, cols, rows, t}}, mudadas: [{de, a}],
// huerfanas: {numero: lo guardado}}. (lo guardado antes de la huella —sin `h`— vale si su grilla es la de esa pared)
export function conciliar(paredes,guardados){const porNumero=new Map(),porHuella=new Map();for(const w of paredes){const h=huellaDePared(w);porNumero.set(w.numero,{w,h});porHuella.set(h,w);}
 const vigentes={},mudadas=[],huerfanas={},cabe=(s,w)=>{const L=lienzoDe(w);return s.cols===L.cols&&s.rows===L.rows;},pendientes=[];
 for(const [num,s] of Object.entries(guardados||{})){if(!s?.t)continue;const e=porNumero.get(num);
  if(e&&(s.h?s.h===e.h:cabe(s,e.w)))vigentes[num]={h:e.h,cols:s.cols,rows:s.rows,t:s.t};else pendientes.push([num,s]);}
 // (las mudanzas, después: una pared con lo suyo vigente no se pisa con lo de otra)
 for(const [num,s] of pendientes){const w=s.h&&porHuella.get(s.h);if(w&&!vigentes[w.numero]&&cabe(s,w)){vigentes[w.numero]={h:s.h,cols:s.cols,rows:s.rows,t:s.t};mudadas.push({de:num,a:w.numero});}else huerfanas[num]=s;}
 return {vigentes,mudadas,huerfanas};}
