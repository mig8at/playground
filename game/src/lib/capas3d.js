// LAS CAPAS DE LA CIUDAD (2026-11-26, Miguel: «no tenemos desacopladas las cosas… quedan cosas volando… poder desarmar la ciudad de forma
// fácil: si digo quitar los árboles, se quiten todos los árboles; todo lo de la calle —postes, alumbrado, semáforos— con un solo comando;
// todos los edificios, todas las casas… también a nivel de pisos… los objetos que están dentro de una casa deberían pertenecer a esa casa:
// si quito la casa, sale con todos sus objetos»). Cada cosa de la escena lleva su capa en userData.capa —un nombre con «:» por niveles,
// «edificios:interiores», «calle:alumbrado»— y la heredan sus partes; quitar una capa quita también las de adentro («edificios» se lleva
// sus interiores, letreros y toldos). Lo que no tiene capa sale en el inventario como «sin capa»: la prueba (harness/pruebas/
// validar-capas.mjs) falla si queda algo así, que es lo que después queda flotando.
import {Matrix4} from 'three';
export const CAPAS={
 'edificios':'Edificios de la ciudad: todo lo suyo','edificios:estructura':'Paredes, pisos, techos y fachadas','edificios:interiores':'Tabiques, muebles, escaleras y puertas de adentro',
 'edificios:vidrios':'Vidrios y paños de las ventanas','edificios:letreros':'Letreros, avisos y placas de los locales','edificios:azoteas':'Lo de las azoteas: tanques, antenas, escaleras',
 'edificios:toldos':'Toldos y marquesinas','edificios:grafitis':'Lo pintado en sus paredes','casas:grafitis':'Lo pintado en las paredes de las casas','edificios:publicos':'Edificios públicos: comisaría, hospital…',
 'casas':'Casas del monte: todo lo suyo','casas:jardines':'Jardines, cercas y caminos de las casas','barrios':'Barrios del monte',
 'calle':'Todo lo de la calle','calle:suelo':'Asfalto, andenes y pintura','calle:alumbrado':'Postes de luz y faroles','calle:semaforos':'Semáforos',
 'calle:mobiliario':'Bancas, basureros, paraderos, señales…','calle:publicidad':'Vallas y pantallas','calle:placas':'Placas de dirección',
 'naturaleza':'Todo lo vegetal','naturaleza:arboles':'Árboles y palmeras','naturaleza:plantas':'Matas, flores y pasto',
 'isla':'La isla: terreno, playa, mar y monte','grafitis':'Lo que pintaron los jugadores','pintura':'La cuadrícula de pintar','jugador':'El muñeco del jugador','depuracion':'Marcas de depuración','trafico':'Carros, buses y motos','gente':'Personas','animales':'Animales','cielo':'Cielo, estrellas y nubes',
};
// (marcar una cosa con su capa —y lo que se quiera: lote, piso—)
export function etiquetar(o,capa,extra=null){if(!o)return o;o.userData.capa=capa;if(extra)Object.assign(o.userData,extra);return o;}
// (un grupo que etiqueta todo lo que se le agrega mientras haya una capa puesta: así un armado largo se marca por tramos —capa('calle:alumbrado'),
// y todo lo que se agregue de ahí en adelante es de esa capa— sin tocar cada group.add)
export function conCapa(group){let actual=null;const add0=group.add.bind(group);
 group.add=(...os)=>{if(actual)for(const o of os)if(o&&o.userData&&!o.userData.capa)o.userData.capa=actual;return add0(...os);};
 return c=>{actual=c;};}
// (la capa de una cosa: la suya o la de su ancestro más cercano)
export function capaDe(o){for(let p=o;p;p=p.parent)if(p.userData?.capa)return p.userData.capa;return null;}
const dentroDe=(c,k)=>c===k||c?.startsWith(k+':');
// (los triángulos que dibuja una malla —una instanciada, por sus instancias—)
const triDe=m=>{const g=m.geometry;if(!g)return 0;const n=(g.index?g.index.count:g.attributes.position?.count||0)/3;return m.isInstancedMesh?n*m.count:n;};
// EL INVENTARIO: por capa, cuántas mallas, cuántos triángulos y cuántas visibles; «sin capa» es lo que falta etiquetar.
export function inventario(raiz){const por=new Map();
 raiz.traverse(o=>{if(!(o.isMesh||o.isLine||o.isPoints||o.isSprite))return;const c=capaDe(o)||'sin capa';let e=por.get(c);if(!e)por.set(c,e={capa:c,mallas:0,tri:0,visibles:0});e.mallas++;e.tri+=triDe(o);
  let vis=true;for(let p=o;p;p=p.parent)if(!p.visible){vis=false;break;}if(vis)e.visibles++;});
 return [...por.values()].sort((a,b)=>a.capa.localeCompare(b.capa));}
// QUITAR Y PONER: las cosas marcadas con esa capa o una de adentro (la marca más alta de cada rama), visible o no. Lo que un armado dinámico
// agrega después —los interiores que se arman al acercarse— hereda la marca de su grupo, así que también queda quitado.
export function mostrarCapa(raiz,capa,on){let n=0;raiz.traverse(o=>{const c=o.userData?.capa;if(!c||!dentroDe(c,capa))return;
  // (sólo la marca más alta: si un ancestro ya es de esta capa, ése manda)
  for(let p=o.parent;p;p=p.parent)if(p.userData?.capa&&dentroDe(p.userData.capa,capa))return;
  if(o.visible!==on){o.visible=on;n++;}if(on)o.userData.quitada=false;else o.userData.quitada=true;});return n;}

// HASTA EL PISO N (2026-11-26, Miguel: «a nivel de pisos: quiero quitar todos los pisos, sólo me quiero quedar con el primer piso de toda la
// ciudad»): el plano con cada edificio recortado a sus primeros n pisos —sus niveles, sus módulos de fachada y su alto— y cada casa del
// monte también; la ciudad se arma con él como si fuera así (fachadas, techo, muebles, escaleras y la oclusión, coherentes: no queda nada
// flotando, porque lo de arriba no se arma). Copia lo que cambia; el plano de entrada no se toca. ?pisos=1 en la dirección.
export function planoHastaPiso(plan,n){if(!(n>=1))return plan;
 const lots=plan.lots.map(L=>{if(!(L.floors>n))return L;return {...L,floors:n,levels:L.levels?.slice(0,n),modulos:L.modulos?.filter(m=>(m.f??0)<n)};});
 const casas=plan.isla?.casas?.map(c=>c.spec&&c.spec.pisos>n?{...c,spec:{...c.spec,pisos:n}}:c);
 return {...plan,lots,...(plan.isla?{isla:{...plan.isla,...(casas?{casas}:{})}}:{})};}

// SÓLO EL PISO N, VISTO DESDE ARRIBA (2026-12-01, Miguel: «un menú donde yo pueda decir que sólo me muestre el primer piso de todos los
// edificios y casas… para darme cuenta cómo se están creando por dentro los apartamentos… si me pongo a volar, ver el primer piso, o el segundo,
// y así ir subiendo hasta la mayor cantidad de pisos que haya»). Como planoHastaPiso, pero el piso n queda DESTAPADO: cada edificio y cada casa
// que llega a ese piso se arma hasta él y sin techo (`sinTecho`: sin cubierta, mansarda, altillo de dúplex ni cosas de azotea); el que tiene
// menos pisos queda entero, con su techo —se ve que ahí termina—. pisosMax: el edificio más alto del plano entero, para el menú. ?piso=N.
export const pisosMaxDe=plan=>Math.max(1,...plan.lots.map(L=>L.levels?L.floors||1:1),...(plan.isla?.casas||[]).map(c=>c.spec?(c.spec.hogar?.floors||c.spec.pisos||1):1));
export function planoSoloPiso(plan,n){if(!(n>=1))return plan;const pisosMax=plan.pisosMax||pisosMaxDe(plan);
 const lots=plan.lots.map(L=>!L.levels||!(L.floors>=n)?L:{...L,floors:n,levels:L.levels.slice(0,n),modulos:L.modulos?.filter(m=>(m.f??0)<n),duplex:null,mansarda:null,azotea:null,sinTecho:true,sigue:L.floors>n});
 const casas=plan.isla?.casas?.map(c=>{const s=c.spec,H=s?.hogar,p=s?(H?.floors||s.pisos||1):0;return !s||p<n?c:{...c,spec:{...s,pisos:n,sinTecho:true,...(H?{hogar:{...H,floors:n,levels:H.levels.slice(0,n)}}:{})}};});
 return {...plan,lots,soloPiso:n,pisosMax,...(plan.isla?{isla:{...plan.isla,...(casas?{casas}:{})}}:{})};}

// EL CASCARÓN (2026-11-28, Miguel: «por el momento elimina todas las divisiones entre pisos: quedémonos con un edificio con sólo el cascarón de
// afuera… igual para las casas»): el plano con cada edificio hueco —cada nivel sin cuartos, pasillos, núcleo, puertas de adentro, muebles ni
// escalera; su fachada (módulos, ventanas, puertas de calle), su alto y su techo, intactos— y `cascaron: true`, que le dice al 3D que no arme
// las losas entre pisos. Como planoHastaPiso: la ciudad se arma con él como si fuera así, y lo de adentro no se arma (no se esconde). Copia lo
// que cambia; el plano de entrada no se toca. Vuelve entero con ?completo=1.
// (enteros —2026-11-29, «el interior se arma donde alguien entra»—: los lotes que NO se vacían —el edificio donde el jugador tiene su
// propiedad—: quedan como en el plano entero, marcados `armado` para que el 3D les ponga sus losas)
export function planoCascaron(plan,{enteros=null}={}){
 const lots=plan.lots.map(L=>!L?.levels?L:enteros?.has(L.id)?{...L,armado:true}:{...L,levels:L.levels.map(lv=>({...lv,rooms:[],corridor:[],core:null,units:[],doors:(lv.doors||[]).filter(d=>d.street),furniture:(lv.furniture||[]).filter(f=>f.kind==='vehiculo'&&f.giro==='concesionario')/* (la mercancía del concesionario se queda, como en la entrega —engine/entrega.js—) */,stair:null}))});
 const casas=plan.isla?.casas?.map(c=>c.spec?{...c,spec:{...c.spec,cascaron:true}}:c);
 // (`entero`: el plano completo, a mano y sin copiarse —no enumerable—. LAS PAREDES QUE SE PINTAN SALEN DE ÉL (views/demo/carga.js), no del
 // cascarón —2026-11-28—: sin los departamentos, cada fachada era una sola pared por piso —otra que la del servidor de murales, que mira el
 // plano completo— y, sin el núcleo, los pisos altos a la calle perdían su acceso por la azotea (engine/muros.js accesoDe): no se podían pintar)
 const out={...plan,cascaron:true,lots,...(plan.isla?{isla:{...plan.isla,...(casas?{casas}:{})}}:{})};Object.defineProperty(out,'entero',{value:plan.entero||plan,enumerable:false});return out;}

// LAS CAPAS, AL CATÁLOGO (lib/piezas3d.js, 2026-11-28, Miguel: «sí, sigue»: las casas, la calle y los árboles): lo que ya lleva capa —un
// farol, una banca, un árbol— se vuelve fila: tipo, la raíz de su capa ('calle', 'naturaleza', 'isla', 'barrios'); parte, lo que sigue
// ('alumbrado', 'arboles'…; si no hay, el nombre de la malla); id, el número de la pieza en su malla; x, z, su lugar —para consultar por
// zona: «quitar donde tipo=naturaleza y x>100»—. Una malla instanciada da una fila por instancia (se quita con su matriz en cero y vuelve
// con la suya); las demás, una fila por malla (su `visible`). Devuelve {filas, refrescar}: lo que pide catalogo.agregar.
export function filasDeCapas(raiz,tipos=['calle','naturaleza','isla','barrios']){const filas=[],ims=new Set(),cero=new Matrix4().makeScale(0,0,0),m=new Matrix4(),w=new Matrix4();raiz.updateMatrixWorld(true);
 raiz.traverse(o=>{if(!(o.isMesh||o.isLine||o.isPoints)||o.userData.lod||o.userData.conDueno)return;/* (lo que reparte un nivel de detalle —lod3d— y lo que ya tiene dueño —el jardín de una casa, casas3d— traen sus propias filas) */const c=capaDe(o);if(!c)return;const [tipo,...resto]=c.split(':');if(!tipos.includes(tipo))return;const parte=resto.join(':')||o.name||'malla',tg=o.geometry?(o.geometry.index?o.geometry.index.count:o.geometry.attributes.position?.count||0)/3:0;
  if(o.isInstancedMesh){ims.add(o);for(let i=0;i<o.count;i++){o.getMatrixAt(i,m);const m0=m.clone();w.multiplyMatrices(o.matrixWorld,m0);filas.push({tipo,id:i,parte,piso:0,material:o.name||'',tri:tg,x:Math.round(w.elements[12]*10)/10,z:Math.round(w.elements[14]*10)/10,clase:'im',o,i,m0,quitada:false});}}
  else{const e=o.matrixWorld.elements;filas.push({tipo,id:filas.length,parte,piso:0,material:o.name||'',tri:tg,x:Math.round(e[12]*10)/10,z:Math.round(e[14]*10)/10,clase:'obj',o,quitada:false});}});
 const refrescar=()=>{const tocadas=new Set();for(const f of filas){if(f.clase==='im'){f.o.getMatrixAt(f.i,m);const es=m.elements[0]===0&&m.elements[5]===0&&m.elements[10]===0;if(es!==f.quitada){f.o.setMatrixAt(f.i,f.quitada?cero:f.m0);tocadas.add(f.o);}}else if(f.o.visible===f.quitada)f.o.visible=!f.quitada;}
  for(const o of tocadas){o.instanceMatrix.needsUpdate=true;o.computeBoundingSphere?.();}};
 return {filas,refrescar};}
