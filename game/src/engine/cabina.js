// LA CABINA DE UN VEHÍCULO (2026-11-26, Miguel: «carros que tengan interior… alguien puede subirse a un bus y, si hay un asiento libre, va a
// poder ver desde el asiento, por la ventana… sigue siendo la caja, pero caja con ventanas… por eso los buses deben ser del tamaño real,
// igual que los carros»). Puro, sin dibujo. De la caja de cada tipo (engine/trafico.js CAJAS: su largo, ancho y alto, que ya son los de un
// vehículo de verdad) sale una caja HUECA: piso, paredes hasta el antepecho, una franja de ventanas todo alrededor con sus postes, el techo,
// las ruedas y los asientos. No se camina adentro: uno se sube y queda sentado, mirando por la ventana.
// Marco del vehículo: +z hacia adelante, +y arriba, y la DERECHA de la marcha es −x (como el tráfico: el conductor va a la izquierda, +x,
// y la puerta del bus a la derecha). Todo en metros desde el centro de la caja, a ras del suelo.
//  · cabinaDe(tipo) → {tipo, len, wid, alto, piso, antepecho, dintel, asientos, cajas}
//      asientos: [{id, x, z, y (el alto del cojín), conductor, ventana, fila}] —`ojo(asiento)` da el punto de vista sentado—;
//      cajas: [{parte: 'carroceria' | 'piso' | 'asiento' | 'rueda' | 'vidrio', x, y, z, w, h, d}] (centro y medidas), lo que se dibuja.
//  · enMundo(v, p): un punto de la cabina en el mundo, con el vehículo en (v.x, v.y, v.z) y su rumbo.
// (las cajas de cada tipo —eran las del tráfico, engine/trafico.js, que quedó en game/archivo/ el 2026-12-05—)
const CAJAS={car:{len:4.2,wid:1.76,alto:1.5},taxi:{len:4.2,wid:1.76,alto:1.5},cop:{len:4.4,wid:1.8,alto:1.5},moto:{len:2,wid:.8,alto:1.6},bus:{len:8.5,wid:2.45,alto:3}};
export const CABINA={pared:.06,techo:.08,poste:.1,despeje:.22,
 asiento:{ancho:.44,fondo:.44,cojin:.1,respaldo:.5,grosor:.08},ojo:.72,// (ojo: del cojín a los ojos, sentado)
 // (por clase de vehículo: el piso, el alto del cojín sobre el piso, y dónde empieza y termina la ventana)
 liviano:{piso:.3,cojin:.28,antepecho:.9,dintel:1.36,rueda:[.22,.62]},
 bus:{piso:.42,cojin:.45,antepecho:1.25,dintel:2.25,rueda:[.3,.95],filas:.78,pasillo:.5,puerta:1.1}};
export const esBus=tipo=>tipo==='bus';
const memo=new Map();
export function cabinaDe(tipo){if(memo.has(tipo))return memo.get(tipo);const c=CAJAS[tipo]||CAJAS.car,K=esBus(tipo)?CABINA.bus:CABINA.liviano,{len,wid,alto}=c,P=CABINA.pared,A=CABINA.asiento,cajas=[],asientos=[];
 const caja=(parte,x,y0,y1,z,w,d)=>cajas.push({parte,x,y:(y0+y1)/2,z,w,h:y1-y0,d});
 // el piso, las cuatro paredes hasta el antepecho, la franja de arriba de la ventana y el techo
 caja('piso',0,CABINA.despeje,K.piso,0,wid,len);
 for(const sx of [-1,1]){caja('carroceria',sx*(wid/2-P/2),K.piso,K.antepecho,0,P,len);caja('carroceria',sx*(wid/2-P/2),K.dintel,alto-CABINA.techo,0,P,len);}
 for(const sz of [-1,1]){caja('carroceria',0,K.piso,K.antepecho,sz*(len/2-P/2),wid-2*P,P);caja('carroceria',0,K.dintel,alto-CABINA.techo,sz*(len/2-P/2),wid-2*P,P);}
 caja('carroceria',0,alto-CABINA.techo,alto,0,wid,len);
 // los vidrios: un paño por lado y el parabrisas y la luneta, apenas adentro de la carrocería
 for(const sx of [-1,1])caja('vidrio',sx*(wid/2-P/2),K.antepecho,K.dintel,0,.02,len-2*CABINA.poste);
 for(const sz of [-1,1])caja('vidrio',0,K.antepecho,K.dintel,sz*(len/2-P/2),wid-2*P,.02);
 // las ruedas: cuatro, metidas medio ancho
 {const [rw,rd]=K.rueda,zr=len/2-Math.max(.85,len*.19);for(const sx of [-1,1])for(const sz of [-1,1])caja('rueda',sx*(wid/2-rw/2+.02),0,rd*.68,sz*zr,rw,rd);}
 // los asientos: todos miran hacia adelante; el cojín y el respaldo
 const pon=(x,z,extra={})=>{const y=K.piso+K.cojin,id=asientos.length;asientos.push({id,x,z,y,conductor:false,ventana:Math.abs(x)+A.ancho/2>wid/2-P-.15,fila:0,...extra});
  caja('asiento',x,K.piso,y,z,A.ancho,A.fondo);caja('asiento',x,y,y+A.respaldo,z-A.fondo/2+A.grosor/2,A.ancho,A.grosor);};
 if(esBus(tipo)){// el conductor adelante a la izquierda; después, filas de 2 + 2 con el pasillo al medio; la primera de la derecha deja la puerta
  const x1=K.pasillo/2+A.ancho/2,x2=x1+A.ancho,zc=len/2-.95;pon(x2-.1,zc,{conductor:true});
  let fila=1;for(let z=zc-1.05;z>-len/2+P+A.fondo/2+.05;z-=K.filas,fila++)for(const x of [x2,x1,-x1,-x2]){if(x<0&&z>zc-1.05-K.puerta+.4)continue;pon(x,z,{fila});}}
 else{// un carro: dos adelante —el de la izquierda maneja— y tres atrás
  const xf=wid/2-P-A.ancho/2-.1,zf=len*.06,zt=zf-.95;pon(xf,zf,{conductor:true,fila:0});pon(-xf,zf,{fila:0});for(const x of [wid/2-P-A.ancho/2-.04,0,-(wid/2-P-A.ancho/2-.04)])pon(x,zt,{fila:1});}
 // los postes entre ventanas: las cuatro esquinas y, a los lados, donde no le tapan la vista a nadie —detrás de un respaldo—: en el bus
 // cada dos filas, en el carro uno detrás de los asientos de adelante
 {const R=CABINA.poste,zs=[...new Set(asientos.filter(q=>!q.conductor).map(q=>+q.z.toFixed(3)))].sort((p,q)=>q-p),postes=[-len/2+R/2,len/2-R/2];
  if(esBus(tipo)){for(let i=0;i<zs.length;i+=2)postes.push(zs[i]-A.fondo/2-.02);postes.push(asientos[0].z-A.fondo/2-.02);}else postes.push(asientos[0].z-A.fondo/2-.06);
  for(const sx of [-1,1])for(const z of postes)caja('carroceria',sx*(wid/2-P/2),K.antepecho,K.dintel,z,P,R);}
 const r={tipo,len,wid,alto,piso:K.piso,antepecho:K.antepecho,dintel:K.dintel,asientos,cajas};memo.set(tipo,r);return r;}
// (los ojos de quien va sentado: sobre el cojín, un poco adelante del respaldo)
export const ojo=a=>({x:a.x,y:a.y+CABINA.ojo,z:a.z+.05});
// (un punto de la cabina, en el mundo: el giro del vehículo —yaw: +z de la cabina hacia (sen, cos)— y su cabeceo en las pendientes)
export function enMundo(v,p){const s=Math.sin(v.yaw),c=Math.cos(v.yaw),pi=v.pitch||0,z=p.z*Math.cos(pi)+p.y*Math.sin(pi),y=p.y*Math.cos(pi)-p.z*Math.sin(pi);return {x:v.x+p.x*c+z*s,y:(v.y||0)+y,z:v.z-p.x*s+z*c};}
// (los asientos de pasajero libres: `ocupados`, los ids tomados de ese vehículo)
export const libres=(tipo,ocupados=null)=>cabinaDe(tipo).asientos.filter(a=>!a.conductor&&!ocupados?.has?.(a.id));
