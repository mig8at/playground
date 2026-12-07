// LOS MUEBLES DEL PLANO: amoblar cada cuarto y comprobar que se puede mover — movido de blueprint.js con harness/mover-declaraciones.mjs (2026-11-28).
import {MURO,INTERIOR,JUEGO_PASO,mm,ERGO,CHOQUE_MUEBLE} from '../medidas.js';
import {USOS} from '../usos.js';
import {MINIMOS} from '../cuartos-minimos.js';
import {RECIPE,PROG_BY,catalogFor,PROGRAMS,programExtras,USE_AT,sinInusables,roomBox,ITEMS,SIZES} from '../blueprint.js';

// Barajar con la semilla (nunca r() dentro de un sort: cuántas veces se llama depende del navegador).
const shuffle=(a,r)=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
// (2026-12-07: también la caminadora y las mancuernas —en un gimnasio, las caminadoras van en fila en el medio y el estante de mancuernas
// se para solo—: en un local chico con cuatro puertas, contra la pared no les quedaba lugar y el negocio se quedaba sin ellas —validar-giros—)
const SUELTO=new Set(['banco','bicicleta','colchoneta','perchero','maniqui','caminadora','mancuernas']);
const TABLES=[[1.6,.9],[1.2,.8],[.9,.9],[.8,.8]],HOME=new Set(['cocina','sala_cocina','estudio','comedor_casa','sala']);
// El triángulo de trabajo de una cocina (medidas.js INTERIOR.triangulo): del mesón —el lavaplatos— a la estufa y a la
// nevera, cada lado ≤ 2,7 m y los tres ≤ 7,9. Devuelve cuánto se pasa, en metros (0: en regla; sin los tres, 0).
function triangulo(its){const c=k=>{const it=its.find(i=>i.kind===k);return it&&[(it.u0+it.u1)/2,(it.v0+it.v1)/2];},m=c('meson'),e=c('estufa'),n=c('nevera');if(!m||!e||!n)return 0;
 const l=[[m,e],[e,n],[n,m]].map(([a,b])=>Math.hypot(a[0]-b[0],a[1]-b[1])),T=INTERIOR.triangulo;return l.reduce((a,x)=>a+Math.max(0,x-T.lado[1]),0)+Math.max(0,l[0]+l[1]+l[2]-T.total[1]);}
const DEPOSITO_CLASES=[['caja','caja','armario'],['archivador','archivador','caja'],['casillero','caja','caja'],['perchero','armario','caja'],['comoda','caja','caja']],
 TRASTERO_CLASES=[['armario','caja'],['casillero','caja'],['comoda','caja'],['caja','caja']];
const BANO_JUSTO=['ducha:0.8x0.8','inodoro','lavamanos:0.45x0.36'];
const fitsMin=(q,k)=>{const w=q.u1-q.u0,d=q.v1-q.v0,M=MINIMOS[k];return !!M&&['hondo','ancho'].some(o=>M[o]&&w*d>=.85*M[o][0]*M[o][1]&&Math.min(w,d)>=Math.min(...M[o])-.3);};
export function furnish(F,plan,open,r,want){const items=[];
 // (en cada departamento, el dormitorio más grande es el principal)
 const first=new Set();{const by={};for(const q of plan.rooms)if(q.unit&&q.type==='dormitorio')(by[q.unit]||(by[q.unit]=[])).push(q);
  for(const l of Object.values(by))first.add(l.sort((a,b)=>(b.u1-b.u0)*(b.v1-b.v0)-(a.u1-a.u0)*(a.v1-a.v0))[0]);}
 for(const q of plan.rooms){let recipe=RECIPE[q.giro?'local_'+q.giro:q.type]||[];if(!recipe.length)continue;
  // La cocina angosta (2 m): en línea, sin mesa, y la nevera al final: como no es esencial, va sólo si cabe sin
  // estorbar (con la fachada a lo largo no entran las tres cosas).
  if(q.type==='cocina'&&Math.min(q.u1-q.u0,q.v1-q.v0)<2.5)recipe=RECIPE.cocina_linea;
  // (2026-11-21, calibración: en una sala con cocina de 4 m de ancho o menos, el escritorio opcional más la mesa cerraban el
  // paso al hall de las alcobas —validar-interiores, ciudad 1, lote 50, con las franjas de 4 y 2 m—. Ahí no va)
  if(q.type==='sala_cocina'&&Math.min(q.u1-q.u0,q.v1-q.v0)<=4+1e-6)recipe=recipe.filter(e=>e!=='escritorio?');
  // (el trastero de un piso de departamentos: 2 × 4 m, sólo cajas —con el estante del depósito de siempre, a la del fondo no
  // se llegaba caminando: validar-juego—)
  // LO QUE SE GUARDA (2026-11-21, Miguel: «hay muchas partes donde hay cajas que deberían ser otro tipo de muebles»): todo
  // depósito llevaba tres cajas —610 de las 687 cajas de la ciudad 1— y todo trastero, dos. Ahora cada uno es de una clase,
  // siempre la misma para ese cuarto (sale de dónde está, sin gastar azar: lo demás de la ciudad no se mueve): bodega con
  // armario, archivo muerto, casilleros, ropero o cómoda. Todos conservan al menos una caja: en planta baja es donde se
  // esconde la bolsa. Sólo muebles que ya tienen su modelo y su regla de choque.
  let variante='';
  if(q.trastero||q.type==='deposito'&&!q.giro){const L=q.trastero?TRASTERO_CLASES:DEPOSITO_CLASES,i=Math.abs(Math.round(q.u0*31+q.v0*17+(q.Lu||0)*5+(q.Lv||0)*3+(q.u1-q.u0)*7))%L.length;recipe=L[i];variante=(q.trastero?'|trastero':'|deposito')+i;}
  // (2026-11-20: el baño que no es de nadie —sin departamento y sin un cuarto al que se abra: el de un piso de oficinas, el
  // del fondo de un local— es un sanitario: inodoro y lavamanos. Con la receta de siempre, 128 baños de oficina de la
  // ciudad 1 tenían ducha.)
  // (y el que mide más de 10 m² —los de 2 × 7,5 m de los lotes hondos— es un sanitario de varios puestos: dos y dos)
  if(q.type==='bano'&&!q.unit&&!q.doorTo&&!q.propio)recipe=(q.u1-q.u0)*(q.v1-q.v0)>10?RECIPE.sanitario_grande:RECIPE.sanitario_piso;
  let C=null,used=recipe,sinBano=null;const lists=q.unit&&PROG_BY[q.type];
  if(lists)for(const k of (q.type==='dormitorio'&&!first.has(q)?lists[1]:lists[0])){if(k==='*'){const c=catalogFor(q,open,recipe);
    // (2026-11-21: la receta general de un baño trae la bañera como opcional, y en un baño angosto —3 × 2 m— quedaba
    // «entera» sin ella: un baño de departamento sin dónde bañarse, y la ducha chica de la receta justa ni se probaba.
    // Si lo que salió no tiene ducha ni bañera, se guarda como último recurso y se sigue con la receta justa)
    if(!c[0].missing){if(q.type==='bano'&&!c[0].items.some(it=>it.kind==='ducha'||it.kind==='banera'||it.kind==='tina')){sinBano=c;continue;}C=c;break;}continue;}
   // (2026-11-20: antes de dejar el único baño de un departamento sin ducha —medio baño—, una ducha de 80 cm y el lavamanos
   // chico, en otro orden: la ducha primero, al rincón)
   // (sólo una distribución entera y en regla: sin nada delante de la ventana —validar-ciudad—; si no la hay, medio baño)
   if(k==='medio_bano'){const c=catalogFor(q,open,BANO_JUSTO,'|justo'),v=c.find(v=>!v.missing&&v.full&&!v.win);if(v){C=[v];used=BANO_JUSTO;q.prog='bano';break;}}
   if(!fitsMin(q,k))continue;
   const rec=[...PROGRAMS[k].recipe,...programExtras(k,q.type)];used=rec;
   const c=catalogFor(q,open,rec,'|'+k);if(!c[0].missing){C=c;q.prog=k;break;}used=recipe;}
  // (el baño de una habitación de hotel u hospital: si con la receta general queda sin ducha ni bañera —el de 2 m de ancho a
  // un costado—, la receta justa de los departamentos: ducha de 80 cm al rincón y lavamanos chico)
  if(!lists&&q.type==='bano'&&q.doorTo){const c=catalogFor(q,open,recipe);if(c[0].missing||!c[0].items.some(it=>it.kind==='ducha'||it.kind==='banera'||it.kind==='tina')){const j=catalogFor(q,open,BANO_JUSTO,'|justo'),v=j.find(v=>!v.missing&&v.full&&!v.win)||j.find(v=>!v.missing);if(v){C=[v];used=BANO_JUSTO;}}}
  if(!C&&sinBano){C=sinBano;used=recipe;}// (ni la justa entró: queda el baño sin ducha, y la auditoría lo cuenta)
  // (sin programa, la receta general; en una alcoba más chica que la doble de la norma —INTERIOR.alcobaDoble—, con cama
  // sencilla: la regla de las cortinas dejaba a veces sin programa a una de 8 m² y caía la cama de dos plazas)
  if(!C&&q.type==='dormitorio'){const a=q.u1-q.u0-MURO.tabique,b=q.v1-q.v0-MURO.tabique,N=INTERIOR.alcobaDoble;if(a*b<N.m2-1e-6||Math.min(a,b)<N.ancho-1e-6){recipe=recipe.map(e=>e==='cama'?'cama_s':e);used=recipe;}}
  // (el catálogo se guarda por la forma del cuarto, no por la receta: el sanitario lleva su marca, o un baño de casa con la
  // misma forma que uno de oficina heredaba el catálogo sin ducha —y al revés—)
  if(!C)C=catalogFor(q,open,recipe,recipe===RECIPE.sanitario_piso?'|sanitario':recipe===RECIPE.sanitario_grande?'|sanitario2':variante);
  let V=C[Math.floor(r()*C.length)];
  // (si la distribución no es completa —un mueble sin uso, una puerta que no se alcanza—, se prueba sin los opcionales:
  // lo que no se puede usar no se pone; 2026-10-15)
  // (la caché de distribuciones es por firma del cuarto; si la elegida no anda EN ESTE cuarto —con la misma prueba de
  // movimiento—, se calcula una para él: dos cuartos con la misma firma podían necesitar muebles distintos y la ciudad
  // salía distinta según qué se había generado antes, 2026-10-15)
  if(V.full){const its=V.items.map(it=>({...it,u0:it.u0+q.u0,u1:it.u1+q.u0,v0:it.v0+q.v0,v1:it.v1+q.v0})),{flow,doorPts}=makeMovement(q,open),fl=flow(its);
   if(fl.doorsOk<doorPts.length||its.some(it=>USE_AT[it.kind]&&!fl.use.has(it))||fl.ventanas<(open.windows||[]).filter(w=>w.a===q.id&&!w.shop).length){const C2=catalogFor(q,open,used,'|aqui|'+[q.u0,q.v0,q.u1,q.v1,q.Lu,q.Lv].join(','));V=C2.find(v=>v.full)||C2[0];}}
  if(!V.full){const lean=used.filter(e=>!e.endsWith('?'));if(lean.length<used.length){const V2=catalogFor(q,open,lean,'|lean|'+lean.join(',')).find(v=>v.full&&!v.missing);if(V2)V=V2;}}
  want.pcs+=V.pcs;
  for(const it of sinInusables(q,open,V.items.map(it=>({...it,u0:it.u0+q.u0,u1:it.u1+q.u0,v0:it.v0+q.v0,v1:it.v1+q.v0})),used))items.push({...it,room:q.id});}
 return items;}
const WIN_TALL=new Set(['cama','cama_s','cama_h','lavamanos']),ESSENTIAL=new Set(['cama','cama_s','cama_h','litera','catre','lavamanos','inodoro','estufa','meson']);
const SIDEWAYS=new Set(['cama','cama_s','cama_h','litera','catre']);
// ---- La prueba de movimiento (2026-10-12; sacada de furnishRoom el 2026-10-15 para que sea UNA: la usan el amueblado,
// el cálculo de los mínimos y el resultado final de cada cuarto que lee el validador) ----
// makeMovement(q, open, box): flow(list, all) dice, con el cuerpo de ERGO.radioPrueba, cuántas puertas del cuarto se
// alcanzan desde la primera y qué muebles de list se pueden usar (su lugar de uso libre y alcanzable).
export function makeMovement(q,open,box=roomBox(q),rb=null){const wins=(open.windows||[]).filter(w=>w.a===q.id&&!w.shop);
 const FG=Math.max(.15,Math.sqrt((box.u1-box.u0)*(box.v1-box.v0))/30),RB=rb??mm(ERGO.radioPrueba),fnu=Math.max(1,Math.round((box.u1-box.u0)/FG)),fnv=Math.max(1,Math.round((box.v1-box.v0)/FG));
 const doorPts=open.doors.filter(d=>d.a===q.id||d.b===q.id).map(d=>{const m=d.from+d.len/2;
  if(d.axis==='u'){const lo=Math.abs(d.at-q.v0)<.02;return [m,lo?box.v0+RB+.03:box.v1-RB-.03];}const lo=Math.abs(d.at-q.u0)<.02;return [lo?box.u0+RB+.03:box.u1-RB-.03,m];});
 const usePts=it=>{const u=it.kind==='silla'&&rb!=null?'cuatro':USE_AT[it.kind];if(!u)return null;const d=it.dir||[0,1],cu=(it.u0+it.u1)/2,cv=(it.v0+it.v1)/2,hu=(it.u1-it.u0)/2,hv=(it.v1-it.v0)/2;
  if(u==='lados'){const s=[d[1],d[0]],h=Math.abs(s[0])?hu:hv;return [[cu+s[0]*(h+RB+.05),cv+s[1]*(h+RB+.05)],[cu-s[0]*(h+RB+.05),cv-s[1]*(h+RB+.05)]];}
  if(u==='cuatro')return [[cu,cv+hv+RB+.05],[cu,cv-hv-RB-.05],[cu+hu+RB+.05,cv],[cu-hu-RB-.05,cv]];
  // (lo ancho —una ducha, un mesón, un sofá— se usa desde cualquier parte del frente: el centro y cerca de cada punta)
  const h=Math.abs(d[0])?hu:hv,wd=Math.abs(d[0])?hv:hu,p=[cu+d[0]*(h+RB+.05),cv+d[1]*(h+RB+.05)];if(wd<.45)return [p];
  const o=wd-.3;return [p,[p[0]+d[1]*o,p[1]+d[0]*o],[p[0]-d[1]*o,p[1]-d[0]*o]];};
 // (la grilla: lo que queda lejos de las paredes, y cada mueble tapa de una vez las casillas que alcanza)
 const base=new Uint8Array(fnu*fnv);for(let j=0;j<fnv;j++)for(let i=0;i<fnu;i++){const u=box.u0+(i+.5)*FG,v=box.v0+(j+.5)*FG;if(u>=box.u0+RB&&u<=box.u1-RB&&v>=box.v0+RB&&v<=box.v1-RB)base[j*fnu+i]=1;}
 const flow=(list,all=false)=>{const ok=base.slice();
  for(const b of list){if(b.kind==='silla')continue;const i0=Math.max(0,Math.ceil((b.u0-RB-box.u0)/FG-.5+1e-9)),i1=Math.min(fnu-1,Math.floor((b.u1+RB-box.u0)/FG-.5-1e-9)),j0=Math.max(0,Math.ceil((b.v0-RB-box.v0)/FG-.5+1e-9)),j1=Math.min(fnv-1,Math.floor((b.v1+RB-box.v0)/FG-.5-1e-9));
   for(let j=j0;j<=j1;j++)ok.fill(0,j*fnu+i0,j*fnu+i1+1);}
  const near=([u,v],rad,max2=1e9)=>{let best=-1,bd=1e9;const i0=Math.floor((u-box.u0)/FG),j0=Math.floor((v-box.v0)/FG),R=Math.ceil(rad/FG);
   for(let dj=-R;dj<=R;dj++)for(let di=-R;di<=R;di++){const i=i0+di,j=j0+dj;if(i<0||j<0||i>=fnu||j>=fnv||!ok[j*fnu+i])continue;const dd=di*di+dj*dj;if(max2<1e9&&(box.u0+(i+.5)*FG-u)**2+(box.v0+(j+.5)*FG-v)**2>max2)continue;if(dd<bd){bd=dd;best=j*fnu+i;}}return best;};
  // (el lugar de uso: el centro de una casilla libre a 15 cm como mucho del punto: la tolerancia de los medidores)
  // (sin puertas —el cuarto abierto al pasillo—, desde lo libre más cerca del centro)
  const starts=doorPts.map(p=>near(p,.35)),s0=doorPts.length?starts.find(k=>k>=0):near([(box.u0+box.u1)/2,(box.v0+box.v1)/2],3);const seen=new Uint8Array(fnu*fnv);
  if(s0!=null){const st=[s0];seen[s0]=1;while(st.length){const c=st.pop(),i=c%fnu,j=(c-i)/fnu;for(const [a,b] of [[i+1,j],[i-1,j],[i,j+1],[i,j-1]]){if(a<0||b<0||a>=fnu||b>=fnv)continue;const n=b*fnu+a;if(ok[n]&&!seen[n]){seen[n]=1;st.push(n);}}}}
  const doorsOk=starts.filter(k=>k>=0&&seen[k]).length,use=new Set();
  for(const it of list){const ps=usePts(it);if(ps&&ps.some(p=>{const k=near(p,.1,.15*.15+1e-6);return k>=0&&seen[k];}))use.add(it);}
  // Las cortinas (2026-10-16, usos.js): cada ventana del cuarto se alcanza si hay una casilla caminada delante desde donde
  // el brazo (USOS.cortina.brazo) llega a su borde; más lejos que USOS.cortina.antes, sólo por encima de lo que no pase de
  // USOS.cortina.bajo (la cama contra la ventana sí, el armario no). ventanas: cuántas se alcanzan.
  let ventanas=0;const C=USOS.cortina,alto=b=>{const r=CHOQUE_MUEBLE[b.kind];return r&&r.choque!=='ninguno'?r.alto:0;};
  for(const w of wins){const la=w.len/2,m=w.from+la,inn=w.axis==='u'?(Math.abs(w.at-q.v0)<.02?1:-1):(Math.abs(w.at-q.u0)<.02?1:-1);let ok=false;
   for(const dd of C.fondos){if(ok)break;for(let t=-la-C.costado;t<=la+C.costado+1e-6&&!ok;t+=C.paso){const tc=Math.max(-la,Math.min(la,t)),hu=w.axis==='u'?m+tc:w.at,hv=w.axis==='u'?w.at:m+tc,pu=w.axis==='u'?m+t:w.at+inn*dd,pv=w.axis==='u'?w.at+inn*dd:m+t,dist=Math.hypot(pu-hu,pv-hv);
    if(dist>C.brazo)continue;const k=near([pu,pv],.1,.15*.15+1e-6);if(k<0||!seen[k])continue;
    if(dist>C.antes+1e-6){let bajo=true;for(let f=.1;f<.95&&bajo;f+=.1){const x=pu+(hu-pu)*f,y=pv+(hv-pv)*f;for(const b of list)if(x>b.u0&&x<b.u1&&y>b.v0&&y<b.v1&&alto(b)>C.bajo){bajo=false;break;}}if(!bajo)continue;}ok=true;}}
   if(ok)ventanas++;}
  // (all: también cuánto del piso se camina, sólo para puntuar el intento terminado)
  let reach=0,cells=0;if(all)for(let k=0;k<seen.length;k++){if(seen[k])reach++;if(base[k])cells++;}
  return {doorsOk,use,reach,cells,ventanas};};
return {flow,doorPts};}

export function furnishRoom(q,open,r,want,recipe,existing=[]){
 // DEPTH: lo que se deja libre delante de cada puerta (lo que barre la hoja; que el cuarto se pueda recorrer lo asegura flow)
 const items=[],DEPTH=.7;{
  // Lo usable del cuarto: sin el grosor de las paredes (la fachada del MegaKit tiene su cara de adentro 20 cm hacia el
  // interior; los tabiques, 6 cm de cada lado). Un borde en el límite del lote es fachada o medianera.
  const box=roomBox(q),placed=[...existing];
  // Delante de cada puerta del cuarto, 1 m libre.
  const keep=open.doors.filter(d=>d.a===q.id||d.b===q.id).map(d=>d.axis==='u'?{u0:d.from-.05,u1:d.from+d.len+.05,v0:d.at-DEPTH,v1:d.at+DEPTH}:{u0:d.at-DEPTH,u1:d.at+DEPTH,v0:d.from-.05,v1:d.from+d.len+.05});
  const glass=open.windows.filter(w=>w.a===q.id);
  const hit=(a,list)=>list.some(b=>a.u0<b.u1&&a.u1>b.u0&&a.v0<b.v1&&a.v1>b.v0);
  const inside=a=>a.u0>=box.u0+.05&&a.u1<=box.u1-.05&&a.v0>=box.v0+.05&&a.v1<=box.v1-.05;
  // ¿Tapa una ventana? Un mueble alto a menos de 45 cm de una ventana del cuarto, de frente o de costado (2026-10-12: antes
  // sólo se miraba la pared de atrás del mueble, y uno puesto de costado tapaba la ventana con su punta).
  const nearWin=a=>glass.some(w=>w.axis==='u'?a.u0<w.from+w.len+.1&&a.u1>w.from-.1&&Math.min(Math.abs(a.v0-w.at),Math.abs(a.v1-w.at))<.45:a.v0<w.from+w.len+.1&&a.v1>w.from-.1&&Math.min(Math.abs(a.u0-w.at),Math.abs(a.u1-w.at))<.45);
  const underWindow=(side,a)=>glass.some(w=>w.axis===(side==='n'||side==='s'?'u':'v')&&Math.abs(w.at-(side==='n'?q.v0:side==='s'?q.v1:side==='w'?q.u0:q.u1))<.01&&a[w.axis==='u'?'u0':'v0']<w.from+w.len&&a[w.axis==='u'?'u1':'v1']>w.from);
  // dir: hacia dónde mira el mueble (desde su pared hacia el cuarto), en el marco local.
  const DIR={n:[0,1],s:[0,-1],w:[1,0],e:[-1,0],c:[0,1]};
  const put=(kind,a,face,extra={})=>{placed.push(a);items.push({kind,...a,face,dir:DIR[face],room:q.id,...extra});return a;};
  // ---- El movimiento adentro (2026-10-12) ----
  // flow(list): con un cuerpo de 25 cm en una grilla de 15 cm, cuántas puertas del cuarto se alcanzan desde la primera y
  // cuántos muebles se pueden usar (su lugar de uso —delante, o a un costado en las camas— libre y alcanzable). Un lugar
  // para un mueble se acepta sólo si no rompe nada de lo que ya andaba y el mueble nuevo también se puede usar.
  // (el cuerpo, de 28 cm: 3 cm de holgura para no dejar pasos al filo —con muebles a la medida quedaban muchos—)
  // (la casilla crece con el cuarto: 15 cm en los chicos, donde cada centímetro cuenta; más gruesa en las salas grandes)
  const {flow,doorPts}=makeMovement(q,open,box);
  // ¿Se puede poner it sin romper nada? (doors: las mismas conectadas; use: todo lo que se usaba, y el nuevo)
  // (lo de antes no cambia hasta que se pone otro mueble: se calcula una vez por cantidad de muebles)
  // (con los muebles que el cuarto ya tenía —existing—: al agregar el escritorio de la trama no se miraban, y tapaba el
  // paso a ellos; 2026-10-15)
  let memo=null;const fits=it=>{if(!memo||memo.n!==items.length)memo={n:items.length,f:flow([...existing,...items])};const before=memo.f,after=flow([...existing,...items,it]);if(after.doorsOk<before.doorsOk)return false;
   for(const o of before.use)if(!after.use.has(o))return false;if(after.ventanas<before.ventanas)return false;return !USE_AT[it.kind]||after.use.has(it);};
  // Contra una pared: prueba las cuatro (en orden al azar) y posiciones cada 0,5 m.
  // Nada contra una ventana (las de los edificios bajan casi hasta el piso: tapa cualquier mueble); lo esencial —camas,
  // lavamanos— si no cabe en ningún lado, va igual.
  // side: la cama de costado (el lado largo contra la pared), para los cuartos angostos donde no entra de cabecera. Orden:
  // de cabecera sin tapar ventanas, de costado sin tapar, y lo esencial, como sea.
  // (any: 0 todo en regla; 1 puede tapar una ventana pero no estorbar el paso; 2 como sea)
  const wall=(kind,tall,any=0,side=false,size=null,esc=true)=>{const [w0,d0]=size||ITEMS[kind],[w,d]=side?[d0,w0]:[w0,d0];let sides=shuffle(['n','s','w','e'],r);
   // La mesa de noche, a un lado de la cabecera: primero la pared de la cama y, en ella, pegada a la cama.
   const bed=kind==='mesa_noche'?items.find(i=>/^cama/.test(i.kind)&&i.face!=='c'&&!(i.dir&&DIR[i.face]&&(i.dir[0]!==DIR[i.face][0]||i.dir[1]!==DIR[i.face][1]))):null;
   if(bed)sides=[bed.face,...sides.filter(x=>x!==bed.face)];
   // La estufa y la nevera, junto al mesón y en su misma pared (la cocina en línea: el triángulo de trabajo cerrado,
   // INTERIOR.triangulo; 2026-10-15): primero esa pared y, en ella, pegadas a una punta del mesón.
   const mes=kind==='estufa'||kind==='nevera'?items.find(i=>i.kind==='meson'&&i.face!=='c'):null;
   if(mes)sides=[mes.face,...sides.filter(x=>x!==mes.face)];
   // (con mesón: todos los lugares de las cuatro paredes, primero los que cierran el triángulo y, entre ellos, del más
   // cercano al mesón al más lejano —en línea, o en L doblando la esquina—, en vez de pared por pared)
   const cand=[];
   for(const s of sides){const along=s==='n'||s==='s',len=along?box.u1-box.u0:box.v1-box.v0;
    // Dónde probar a lo largo de la pared: pegado a cada punta, cada 25 cm y pegado a los muebles que ya están contra esa
    // pared, de un lado y del otro (así la estufa entra entre el mesón y la nevera, y el lavamanos junto al inodoro).
    const ts=[.05,len-w-.05];for(let t=.1;t+w<=len-.1;t+=.25)ts.push(t);
    for(const o of placed){const onWall=s==='n'?o.v0<=box.v0+.02:s==='s'?o.v1>=box.v1-.02:s==='w'?o.u0<=box.u0+.02:o.u1>=box.u1-.02;if(!onWall)continue;
     const [o0,o1]=along?[o.u0-box.u0,o.u1-box.u0]:[o.v0-box.v0,o.v1-box.v0];if(bed&&o.u0===bed.u0&&o.v0===bed.v0&&o.u1===bed.u1)ts.unshift(o1+.02,o0-w-.02);else if(mes&&o.u0===mes.u0&&o.v0===mes.v0&&o.u1===mes.u1)ts.unshift(o1+.01,o0-w-.01);else ts.push(o1+.01,o0-w-.01);}
    for(const t of ts){if(t<.05||t+w>len-.05)continue;const a=s==='n'?{u0:box.u0+t,u1:box.u0+t+w,v0:box.v0,v1:box.v0+d}:s==='s'?{u0:box.u0+t,u1:box.u0+t+w,v0:box.v1-d,v1:box.v1}:
      s==='w'?{u0:box.u0,u1:box.u0+d,v0:box.v0+t,v1:box.v0+t+w}:{u0:box.u1-d,u1:box.u1,v0:box.v0+t,v1:box.v0+t+w};
     const ok=()=>inside({...a,u0:a.u0+.06,u1:a.u1-.06,v0:a.v0+.06,v1:a.v1-.06})&&!hit(a,keep)&&!hit(a,placed)&&!(any<1&&nearWin(a))&&(any>=2||fits({kind,...a,dir:side?(along?[1,0]:[0,1]):DIR[s]}));
     const go=()=>put(kind,a,s,{...(side?{dir:along?[1,0]:[0,1]}:{}),...(size?{fit:true}:{})});
     if(mes){cand.push({d:100*triangulo([...items,{kind,...a}])+Math.hypot((a.u0+a.u1-mes.u0-mes.u1)/2,(a.v0+a.v1-mes.v0-mes.v1)/2),ok,go});continue;}
     if(ok())return go();}}
   if(mes){cand.sort((x,y)=>x.d-y.d);for(const c of cand)if(c.ok())return c.go();}
   if(!side&&SIDEWAYS.has(kind)){const b=wall(kind,tall,any,true,size,false);if(b)return b;}
   return esc&&any<2&&ESSENTIAL.has(kind)?wall(kind,tall,any+1,side,size):null;};
  // A la medida: de la medida que toca para abajo, todas en regla; si ninguna entra, la más chica como lo esencial.
  const pick=list=>{const k=Math.floor(r()*r()*list.length);return list.slice(k);};
  const wallFit=(kind,tall,fixed=null)=>{if(!SIZES[kind]&&!fixed)return wall(kind,tall);const L=fixed?[fixed]:pick(SIZES[kind]);
   for(const sz of L){const a=wall(kind,tall,0,false,sz,false);if(a)return a;}return wall(kind,tall,0,false,L[L.length-1]);};
  // Al centro: la medida que toca (a lo largo del lado largo del cuarto) y, de lo más cerca del centro para afuera, una
  // grilla de lugares de 35 cm en todo el cuarto (antes, siete lugares junto al centro: la segunda mesa de un local no
  // encontraba dónde ir); la prueba de movimiento, sólo en los 30 primeros que no chocan.
  const center=(kind,size=null)=>{const long=box.u1-box.u0>=box.v1-box.v0,list=size?[size]:SIZES[kind]?pick(SIZES[kind]).map(([w,d])=>long?[w,d]:[d,w]):[ITEMS[kind]],cu=(box.u0+box.u1)/2,cv=(box.v0+box.v1)/2;
   const U=[0],V=[0];for(let t=.35;t<=(box.u1-box.u0)/2;t+=.35)U.push(t,-t);for(let t=.35;t<=(box.v1-box.v0)/2;t+=.35)V.push(t,-t);const spots=U.flatMap(a=>V.map(b=>[a,b]));
   spots.sort((x,y)=>x[0]**2+x[1]**2-y[0]**2-y[1]**2);
   for(const [w,d] of list){let tries=0;for(const [ou,ov] of spots){const a={u0:cu+ou-w/2,u1:cu+ou+w/2,v0:cv+ov-d/2,v1:cv+ov+d/2};if(!inside(a)||hit(a,keep)||hit(a,placed))continue;if(++tries>30)break;
    if(fits({kind,...a,dir:[0,1]}))return put(kind,a,'c',size||SIZES[kind]?{fit:true}:{});}}return null;};
  // La mesa de la casa: a lo largo del lado largo del cuarto, de la medida que toca para abajo.
  const table=(fixed=null)=>{const long=box.u1-box.u0>=box.v1-box.v0;for(const [w,d] of fixed?[fixed]:pick(TABLES)){const a=center('mesa',long?[w,d]:[d,w]);if(a)return a;}return null;};
  // Escritorio con su silla delante (y computador encima si toca).
  // (el escritorio con computador cuenta como alto: el monitor tapa la ventana)
  const desk=(pc,fixed=null)=>{const a=wallFit('escritorio',pc,fixed);// (fixed: la medida del programa —'escritorio:1.2x0.65'—, que antes se ignoraba)
  if(!a)return false;const it=items[items.length-1],s=it.face,cu=(a.u0+a.u1)/2,cv=(a.v0+a.v1)/2;if(pc){it.pc=true;want.pcs++;}
   const ch=s==='n'?{u0:cu-.25,u1:cu+.25,v0:a.v1,v1:a.v1+.5}:s==='s'?{u0:cu-.25,u1:cu+.25,v0:a.v0-.5,v1:a.v0}:s==='w'?{u0:a.u1,u1:a.u1+.5,v0:cv-.25,v1:cv+.25}:{u0:a.u0-.5,u1:a.u0,v0:cv-.25,v1:cv+.25};
   if(!hit(ch,keep)&&inside(ch)){put('silla',ch,s);const d=DIR[s];items[items.length-1].dir=[-d[0],-d[1]];}return true;};
  let missing=0;// lo obligatorio de la receta que no encontró lugar (para que el catálogo busque un intento completo)
  // La cama con sus mesas de noche, como un bloque: se busca lugar para todo junto (de cabecera contra la pared) y se
  // parte en la cama al medio y una mesa a cada lado (antes cada mesa iba a cualquier rincón, a veces a los pies).
  let skipNS=0;const NS=.56;
  const bedGroup=(kind,fixed)=>{const nn=Math.min(2,recipe.filter(e=>e==='mesa_noche').length);if(!nn)return null;
   for(const [bw,bd] of fixed?[fixed]:SIZES[kind]?pick(SIZES[kind]):[ITEMS[kind]]){const n0=items.length,a=wall(kind,true,0,false,[bw+nn*NS,bd],false);if(!a)continue;
    const it=items[items.length-1],s0=it.face,head=it.dir&&DIR[s0]&&it.dir[0]===DIR[s0][0]&&it.dir[1]===DIR[s0][1];
    items.length=n0;placed.pop();if(!head)continue;// (de costado no: ahí la cabecera no da a la pared)
    const along=s0==='n'||s0==='s',L0=along?a.u0:a.v0,first=nn===2||r()<.5,b0=L0+(first?NS:0),seg=(x0,x1)=>along?{u0:x0,u1:x1,v0:a.v0,v1:a.v0+(a.v1-a.v0)}:{u0:a.u0,u1:a.u1,v0:x0,v1:x1};
    const bedR=seg(b0,b0+bw),nsD=.5,nsR=x0=>{const r0=seg(x0,x0+NS);return s0==='n'?{...r0,v1:r0.v0+nsD}:s0==='s'?{...r0,v0:r0.v1-nsD}:s0==='w'?{...r0,u1:r0.u0+nsD}:{...r0,u0:r0.u1-nsD};};
    put(kind,bedR,s0,fixed||SIZES[kind]?{fit:true}:{});if(first)put('mesa_noche',nsR(L0),s0);if(nn===2||!first)put('mesa_noche',nsR(b0+bw),s0);
    skipNS=nn;return bedR;}
   return null;};
  // La cocina en línea, como un bloque (2026-10-15): el mesón con la estufa y la nevera a un lado, en ese orden —o el
  // espejo—, contra la misma pared; se busca lugar para todo junto y se parte. Así el triángulo de trabajo queda cerrado
  // (INTERIOR.triangulo: del lavaplatos a la estufa y a la nevera); si no entra junto, cada uno va por su lado.
  const skipK=new Set(),sz=k=>{const e=recipe.find(x=>x.replace(/[?!]$/,'').split(':')[0]===k);return e?(e.includes(':')?e.replace(/[?!]$/,'').split(':')[1].split('x').map(Number):ITEMS[k].slice(0,2)):null;};
  const kitchenLine=fixed=>{const E=sz('estufa'),N=sz('nevera');if(!E)return null;
   for(const [mw,md] of fixed?[fixed]:pick(SIZES.meson)){const D=Math.max(md,E[1],N?N[1]:0),n0=items.length,a=wall('meson',false,0,false,[mw+E[0]+(N?N[0]:0),D],false);if(!a)continue;
    const it=items[items.length-1],s0=it.face;items.length=n0;placed.pop();
    const along=s0==='n'||s0==='s',L0=along?a.u0:a.v0,mir=r()<.5,parts=[['meson',mw,md],['estufa',...E],...(N?[['nevera',...N]]:[])],seq=mir?parts.reverse():parts;
    const seg=(x0,x1,d)=>{const r0=along?{u0:x0,u1:x1,v0:a.v0,v1:a.v1}:{u0:a.u0,u1:a.u1,v0:x0,v1:x1};return s0==='n'?{...r0,v1:r0.v0+d}:s0==='s'?{...r0,v0:r0.v1-d}:s0==='w'?{...r0,u1:r0.u0+d}:{...r0,u0:r0.u1-d};};
    // (partido, cada pieza se tiene que poder usar —la prueba del bloque mira su frente entero, no el de cada una—)
    const before=flow([...existing,...items]),p0=items.length;let x=L0,m=null;for(const [k,w,d] of seq){const R=seg(x,x+w,d);put(k,R,s0,k==='meson'?{fit:true}:{});if(k==='meson')m=R;x+=w;}
    const after=flow([...existing,...items]);
    if(after.doorsOk<before.doorsOk||[...before.use].some(o=>!after.use.has(o))||items.slice(p0).some(i=>!after.use.has(i))){items.length=p0;placed.length-=seq.length;continue;}
    skipK.add('estufa');if(N)skipK.add('nevera');return m;}
   return null;};
  for(let entry of recipe){const opt=entry.endsWith('?'),must=entry.endsWith('!');entry=entry.replace(/[?!]$/,'');
   // (un hall: lo opcional —la planta— sólo si deja el paso libre del juego, JUEGO_PASO.casa)
   if(opt&&q.type==='hall'&&q.u1!=null&&Math.min(q.u1-q.u0,q.v1-q.v0)-MURO.tabique-.5<JUEGO_PASO.casa-1e-6)continue;
   if(skipK.has(entry.split(':')[0])){skipK.delete(entry.split(':')[0]);continue;}
   if(entry.split(':')[0]==='meson'&&!opt){const fx=entry.includes(':')?entry.split(':')[1].split('x').map(Number):null;if(kitchenLine(fx))continue;}
   // (una medida fija: 'cama:1.4x1.95' —los programas de minRoom—)
   let fixed=null;if(entry.includes(':')){const [n,sz]=entry.split(':');entry=n;fixed=sz.split('x').map(Number);}
   if(entry==='mesa_noche'&&skipNS>0){skipNS--;continue;}
   if((entry==='cama'||entry==='cama_s')&&!skipNS&&bedGroup(entry,fixed))continue;
   if(opt&&r()<.55&&!(entry==='escritorio'&&want.need&&r()<.7))continue;
   if(entry==='escritorio'){if(!desk(must||r()<.8,fixed)&&!opt)missing++;continue;}
   // El baño: tina si el cuarto es largo (a veces), si no ducha.
   // Hotel: la mitad de las habitaciones con camarote.
   if(entry==='cama_hotel')entry='cama';
   if(entry==='banera')entry=Math.max(box.u1-box.u0,box.v1-box.v0)>=3.2&&r()<.5?'tina':'ducha';
   if(entry==='escritorios'){// sala abierta: filas de escritorios espalda con espalda, cada uno con su computador
    const rows=Math.max(1,Math.floor((box.v1-box.v0-1.6)/2.4)),cols=Math.max(1,Math.floor((box.u1-box.u0-.2)/1.7));
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){const u=box.u0+.1+i*1.7,v=box.v0+1.2+j*2.4,a={u0:u,u1:u+1.56,v0:v,v1:v+.73};if(inside(a)&&!hit(a,keep)&&!hit(a,placed)&&!nearWin(a)&&fits({kind:'escritorio',...a,dir:[0,1]})){put('escritorio',a,'n',{pc:true});want.pcs++;const ch={u0:u+.53,u1:u+1.03,v0:v+.73,v1:v+1.23};if(inside(ch)&&!hit(ch,keep)){put('silla',ch,'n');items[items.length-1].dir=[0,-1];}}}continue;}
   if(entry==='estantes'){// sala de estanterías: filas de libreros a lo ancho, con pasillos de 1,2 m
    for(let v=box.v0+1.1;v+.42<=box.v1-.2;v+=1.62)for(let u=box.u0+.15;u+1.12<=box.u1-.15;u+=1.17){const a={u0:u,u1:u+1.12,v0:v,v1:v+.42};if(inside(a)&&!hit(a,keep)&&!hit(a,placed)&&!nearWin(a)&&fits({kind:'estante',...a,dir:DIR[v-box.v0<(box.v1-box.v0)/2?'n':'s']}))put('estante',a,v-box.v0<(box.v1-box.v0)/2?'n':'s');}continue;}
   // El aula (2026-10-17, Miguel: «faltan buenas mesas»): pupitres con su silla detrás, en columnas con pasillo de 0,8 m
   // entre ellas y filas cada 1,65 m (con 0,65 m la prueba de movimiento, de radio 0,3 en grilla de 0,5, sacaba 1 de cada 5
   // sillas: medido 2026-10-17, 217 de 268; así quedan 246 de 248) y 0,8 m junto a las paredes; delante, 2 m
   // para el pizarrón y el escritorio del profesor. Tantas columnas y filas como entren, centradas.
   // Mirando al pizarrón, en la pared que le tocó (con s a lo largo de esa pared y t hacia adentro del cuarto).
   if(entry==='pupitres'){const tb=items.find(it=>it.kind==='tablero'&&it.room===q.id),d=tb?.dir||[0,1],fa=Object.keys(DIR).find(k=>k!=='c'&&DIR[k][0]===d[0]&&DIR[k][1]===d[1]),
     fb=Object.keys(DIR).find(k=>k!=='c'&&DIR[k][0]===-d[0]&&DIR[k][1]===-d[1]),porU=d[0]!==0,S0=porU?box.v0:box.u0,S1=porU?box.v1:box.u1,T=porU?box.u1-box.u0:box.v1-box.v0,
     R=(s0,s1,t0,t1)=>{const [a0,a1]=(d[0]||d[1])>0?[(porU?box.u0:box.v0)+t0,(porU?box.u0:box.v0)+t1]:[(porU?box.u1:box.v1)-t1,(porU?box.u1:box.v1)-t0];return porU?{u0:a0,u1:a1,v0:s0,v1:s1}:{u0:s0,u1:s1,v0:a0,v1:a1};};
    const CU=1.5,CV=1.65,cols=Math.max(1,Math.floor((S1-S0-1.6+.8)/CU)),s00=(S0+S1)/2-(cols*CU-.8)/2;
    for(let t=2;t+.95<=T-.6;t+=CV)for(let i=0;i<cols;i++){const s=s00+i*CU,a=R(s,s+.7,t,t+.5);if(inside(a)&&!hit(a,keep)&&!hit(a,placed)&&fits({kind:'pupitre',...a,dir:d})){put('pupitre',a,fa);// (con la prueba de movimiento: en un aula angosta tapaban el pizarrón)
     const ch=R(s+.1,s+.6,t+.5,t+.95);if(inside(ch)){put('silla',ch,fb);}}}continue;}
   const spec=ITEMS[entry];if(!spec)continue;
   if(spec[3]==='c'){const home=entry==='mesa'&&HOME.has(q.type),a=home?table(fixed):fixed?center(entry,(box.u1-box.u0>=box.v1-box.v0)?fixed:[fixed[1],fixed[0]]):center(entry);if(!a&&!opt)missing++;if(a&&entry==='mesa'){const cu=(a.u0+a.u1)/2,cv=(a.v0+a.v1)/2,W=a.u1-a.u0,D=a.v1-a.v0;
     // las sillas: en la de la casa, una por cada lado largo (dos desde 1,4 m) y una en cada punta desde 0,9 m: 2, 4 o 6
     // puestos; las otras, una a cada lado
     const U=(x,s0)=>[{u0:x-.25,u1:x+.25,v0:s0<0?a.v0-.55:a.v1+.05,v1:s0<0?a.v0-.05:a.v1+.55},[0,-s0]],V=(z,s0)=>[{u0:s0<0?a.u0-.55:a.u1+.05,u1:s0<0?a.u0-.05:a.u1+.55,v0:z-.25,v1:z+.25},[-s0,0]];
     const chs=[];if(!home)chs.push(V(cv,-1),V(cv,1));
     else{const longU=W>=D,L=longU?W:D,n=L>=1.4?2:1;for(let k=0;k<n;k++){const off=n===1?0:(k-.5)*L/2;for(const s0 of [-1,1])chs.push(longU?U(cu+off,s0):V(cv+off,s0));}
      if(L>=.9)for(const s0 of [-1,1])chs.push(longU?V(cv,s0):U(cu,s0));}
     for(const [ch,d] of chs)if(inside(ch)&&!hit(ch,keep)&&!hit(ch,placed)){put('silla',ch,'c');items[items.length-1].dir=d;}}continue;}
   // (lo que también va suelto en el medio, como en un gimnasio, si contra las paredes no entra)
   // (2026-11-20: el estante de pared volvió a tener medida, pero sólo se pone el que trae la suya en la receta —los
   // programas de las casas: 'estante:0.9x0.38'—. El de las recetas de la ciudad (oficinas, locales, ropas) sigue sin
   // ponerse, como desde el 17 de octubre: al devolverlo, una persona saltaba 140 m de un cuadro a otro —validar-caminar— y
   // en los depósitos tapaba las cajas. Devolverlo a la ciudad pide recalibrar esos cuartos: queda pendiente.)
   if(entry==='estante'&&!fixed)continue;
   if(!wallFit(entry,!!spec[2]||WIN_TALL.has(entry),fixed)&&!(SUELTO.has(entry)&&center(entry,fixed))&&!opt)missing++;}
  // Cómo quedó: puertas conectadas, muebles que se pueden usar y cuántos tapan una ventana (para elegir el mejor intento).
  const fl=flow(items,true);items.quality={missing,fill:items.reduce((a,it)=>a+(it.fit?(it.u1-it.u0)*(it.v1-it.v0):0),0)/Math.max(1,(box.u1-box.u0)*(box.v1-box.v0)),free:fl.reach/Math.max(1,fl.cells),doors:fl.doorsOk,doorsN:doorPts.length,use:fl.use.size,useN:items.filter(it=>USE_AT[it.kind]).length,win:items.filter(it=>it.kind!=='silla'&&nearWin(it)).length,tri:triangulo(items),vent:fl.ventanas,ventN:glass.filter(w=>!w.shop).length};
 }
 return items;}
