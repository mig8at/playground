// LA PRESENCIA POR UNA CONEXIÓN PERMANENTE (2026-12-07, Miguel: «dale, mídelo» —pasar la presencia a WebSocket—). Por HTTP cada jugador hacía
// 4 pedidos por segundo y el servidor se topaba con lo que cuesta CADA pedido (cabeceras, la ruta, armar la respuesta: ~22 mil por segundo en un
// núcleo, harness/pruebas/medir-carga.mjs). Acá, una conexión por jugador que queda abierta:
//  · al abrir, el juego manda {ciudad, usuario, token, x, y, z, yaw, anda} y se revisa quién es UNA vez (servidor/pintura.mjs presencia(); un
//    nombre con cuenta necesita su sesión); contesta los cercanos, o {ok:false, razon} y cierra;
//  · después el juego manda sólo [x, y, z, yaw, anda] —cuando se mueve, o cada tanto para no vencer— y el servidor, cada PRESENCIA.cada s, le
//    manda a cada uno los cercanos de su celda, un marco por celda y por foto, que comparten todos los de esa celda (escribir a uno no arma
//    nada). Desde el 2026-12-08, EN BINARIO (engine/presencia-bin.js; servidor/pintura.mjs «en binario y sólo lo que cambió»): el saludo
//    contesta {ok, id, hay} —mi número— y luego llegan marcos binarios, completos cada PRESENCIA.completoCada tics y parciales en los otros;
//    los nombres de los números se piden con {nombres: [id…]} → {nombres: {id: nombre}};
//  · al que no manda nada en VIVO.callado ms se le cierra; al cerrarse, su punto sale ya (por HTTP tardaba PRESENCIA.vence s);
//  · LO QUE SE PINTA (2026-12-08): una vez por segundo (VIVO.pinturaCada tics), por cada ciudad con gente, si cambió su marca o alguna
//    pared, un texto {pintura: {marca, paredes: [numero…] | null}} a todos los de esa ciudad —null: fueron más de PINTURA.lote, que lo
//    traigan todo—; el juego pide sólo esas paredes (servidor/pintura.mjs paredes) en vez de toda la pintura de la ciudad;
//  · LAS BALDOSAS (2026-12-08, Miguel: «que le diga cada vez que cambie qué cambió: sólo el número de baldosa»): el juego con baldosas dice
//    {baldosasDesde: marca} —la de su índice—; en el mismo tic que lo pintado, a cada uno se le mandan los cambios desde su marca:
//    {baldosas: {m, c: [[pieza-f-i-j, versión]…]}} —o {m, todo: true}: que vuelva a traer el índice— (servidor/pieles.mjs crearBaldosasVivas).
//    Desde el mismo día, sólo lo de las celdas cercanas a donde está (cambiosCerca: c.cb, hasta qué marca conoce cada celda);
//  · un cliente lento no acumula: si tiene más de VIVO.cola bytes sin salir, ese tic no se le escribe.
// Sin dependencias: el saludo y los marcos del protocolo (RFC 6455) están acá —texto, cierre, ping/pong, mensajes partidos—, sólo lo que manda
// un navegador; el resto cierra la conexión.
import {createHash} from 'node:crypto';
import {PRESENCIA,PINTURA} from './pintura.mjs';
import {carpetaCiudad} from './pieles.mjs';

export const VIVO={pinturaCada:4,ruta:'/api/presencia',mensaje:4096,cola:256*1024,callado:PRESENCIA.vence*1000};
const GUID='258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

// (un marco del servidor: sin máscara, entero)
export function marco(datos,op=1){const n=datos.length;let h;
 if(n<126)h=Buffer.from([0x80|op,n]);else if(n<65536)h=Buffer.from([0x80|op,126,n>>8,n&255]);else{h=Buffer.alloc(10);h[0]=0x80|op;h[1]=127;h.writeBigUInt64BE(BigInt(n),2);}
 return Buffer.concat([h,datos]);}

// crearVivo(base, {baldosas}) → {atender(req, socket, head) → true si era suyo, cerrar(), cuantas()}. base: una función que da la base de la
// pintura (se abre con el primer pedido, servidor/rutas.mjs); baldosas: servidor/pieles.mjs crearBaldosasVivas, o nada.
// (porIP —2026-12-10, producción—: cuántas conexiones abiertas a la vez desde una misma dirección; detrás de Cloudflare la dice CF-Connecting-IP. 0: sin tope)
export function crearVivo(base,{baldosas=null,porIP=0}={}){const deIP=new Map();const ipDe=req=>String(req.headers['cf-connecting-ip']||req.socket?.remoteAddress||'');
 const conexiones=new Set(),marcos=new WeakMap();/* (los bytes de una celda → su marco: uno por celda y por foto) */let reloj=null,tics=0;const marcas=new Map();/* (ciudad → su última marca de pintura) */const ultimo=new Map();/* (ciudad → la hora de la foto de su tic anterior: los parciales traen lo que cambió desde entonces) */
 const tic=()=>{const B=base(),ahora=Date.now();
  const completo=tics++%PRESENCIA.completoCada===0,vistas=new Set();
  for(const c of conexiones){if(!c.ciudad)continue;if(ahora-c.visto>VIVO.callado){c.cerrar(1001,'sin noticias');continue;}vistas.add(c.ciudad);
   const b=B.cercanosBin(c.ciudad,c.x,c.z,completo,ultimo.get(c.ciudad)??0,ahora);if(!b||c.s.writableLength>VIVO.cola)continue;let m=marcos.get(b);if(!m)marcos.set(b,m=marco(b,2));c.s.write(m);}
  if(tics%VIVO.pinturaCada===1&&B.cambiosPintura){const cs=new Map(B.cambiosPintura());
   if(baldosas?.alPintar)for(const [k,ps] of cs)if(ps.length)baldosas.alPintar(k,ps);/* (lo guardado rehace sus baldosas: sus avisos salen abajo, en este mismo tic) */
   for(const k of marcas.keys())if(!vistas.has(k))marcas.delete(k);
   for(const k of vistas){const m=B.marca(k)?.marca,ps=cs.get(k)||[],antes=marcas.get(k);marcas.set(k,m);if(antes===undefined&&!ps.length)continue;if(antes===m&&!ps.length)continue;
    const f=marco(Buffer.from(JSON.stringify({pintura:{marca:m,paredes:ps.length>PINTURA.lote?null:ps}})));for(const c of conexiones)if(c.ciudad===k&&!c.s.destroyed)c.s.write(f);}}
  if(tics%VIVO.pinturaCada===1&&baldosas)/* (sólo lo cercano: lo de las celdas a su alrededor que no conoce —servidor/pieles.mjs cambiosCerca—) */
   for(const c of conexiones){if(c.mb==null||!c.ciudad||c.s.destroyed||c.s.writableLength>VIVO.cola)continue;const r=baldosas.cambiosCerca(carpetaCiudad(c.ciudad),c.x,c.z,c.cb,c.mb);if(!r)continue;c.s.write(marco(Buffer.from(JSON.stringify({baldosas:r}))));if(r.todo)c.mb=null;/* (que vuelva a traer el índice: hasta que diga su marca nueva, nada más) */}
  for(const k of ultimo.keys())if(!vistas.has(k))ultimo.delete(k);for(const k of vistas)ultimo.set(k,B.horaFoto(k)??ahora);
  if(!conexiones.size){clearInterval(reloj);reloj=null;}};
 function atender(req,socket,head){let u;try{u=new URL(req.url,'http://x');}catch{return false;}if(u.pathname!==VIVO.ruta)return false;
  const k=req.headers['sec-websocket-key'];
  if(String(req.headers.upgrade||'').toLowerCase()!=='websocket'||!k||req.headers['sec-websocket-version']!=='13'){socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');return true;}
  const ip=ipDe(req);if(porIP>0&&(deIP.get(ip)||0)>=porIP){socket.end('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n');return true;}deIP.set(ip,(deIP.get(ip)||0)+1);socket.once('close',()=>{const n=(deIP.get(ip)||1)-1;if(n>0)deIP.set(ip,n);else deIP.delete(ip);});
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(k+GUID).digest('base64')}\r\n\r\n`);
  socket.setNoDelay(true);
  const c={s:socket,ciudad:null,usuario:null,x:0,z:0,visto:Date.now(),cerrado:false,mb:null};
  c.cerrar=(codigo=1000,razon='')=>{if(c.cerrado)return;c.cerrado=true;conexiones.delete(c);if(c.ciudad)base().irse(c.ciudad,c.usuario);
   if(!socket.destroyed){const r=Buffer.from(String(razon).slice(0,100)),p=Buffer.alloc(2+r.length);p.writeUInt16BE(codigo);r.copy(p,2);socket.end(marco(p,8));}};
  const manda=o=>{if(!socket.destroyed)socket.write(marco(Buffer.isBuffer(o)?o:Buffer.from(JSON.stringify(o))));};
  const mensaje=t=>{c.visto=Date.now();let o;try{o=JSON.parse(t);}catch{return c.cerrar(1003,'no es JSON');}const B=base();
   if(!c.ciudad){/* (el saludo: quién es, revisado una vez) */const r=B.presencia(o&&typeof o==='object'?o:{},c.visto);if(!r.ok){manda({ok:false,razon:r.razon});return c.cerrar(1008,'no');}
    c.ciudad=String(o.ciudad);c.usuario=String(o.usuario);c.x=+o.x||0;c.z=+o.z||0;manda({ok:true,id:B.idDe(c.ciudad,c.usuario),hay:r.hay});
    /* (y ya, todos los cercanos: no espera al próximo completo) */const b=B.cercanosBin(c.ciudad,c.x,c.z,true,0,c.visto);if(b)socket.write(marco(b,2));return;}
   if(o&&Array.isArray(o.nombres)){manda({nombres:B.nombres(c.ciudad,o.nombres)});return;}
   if(o&&Number.isInteger(o.baldosasDesde)){c.mb=o.baldosasDesde;c.cb=new Map();return;}/* (desde qué marca de baldosas avisarle) */
   if(!Array.isArray(o))return;const [x,y,z,yaw,anda]=o,r=B.punto({ciudad:c.ciudad,usuario:c.usuario,x,y,z,yaw,anda},c.visto);
   if(!r.ok){manda(r);return c.cerrar(1008,'llena');}c.x=+x||0;c.z=+z||0;};
  // (los marcos que llegan: siempre con máscara; los de control, en el medio de uno partido)
  let resto=head?.length?Buffer.from(head):Buffer.alloc(0),partes=[],tam=0;
  socket.on('data',d=>{resto=resto.length?Buffer.concat([resto,d]):d;
   while(resto.length>=2&&!c.cerrado){const fin=resto[0]&0x80,op=resto[0]&15;let n=resto[1]&127,o=2;
    if(!(resto[1]&0x80))return c.cerrar(1002,'sin máscara');
    if(n===126){if(resto.length<4)return;n=resto.readUInt16BE(2);o=4;}else if(n===127){if(resto.length<10)return;const g=resto.readBigUInt64BE(2);if(g>BigInt(VIVO.mensaje))return c.cerrar(1009,'muy grande');n=Number(g);o=10;}
    if(n>VIVO.mensaje)return c.cerrar(1009,'muy grande');if(resto.length<o+4+n)return;
    const m=resto.subarray(o,o+4),p=Buffer.from(resto.subarray(o+4,o+4+n));for(let i=0;i<n;i++)p[i]^=m[i&3];resto=resto.subarray(o+4+n);
    if(op===8)return c.cerrar(1000);if(op===9){socket.write(marco(p,10));continue;}if(op===10)continue;if(op!==0&&op!==1&&op!==2)return c.cerrar(1003,'no');
    if(op!==0){partes=[];tam=0;}partes.push(p);tam+=n;if(tam>VIVO.mensaje)return c.cerrar(1009,'muy grande');if(!fin)continue;
    const t=partes.length===1?partes[0]:Buffer.concat(partes);partes=[];tam=0;mensaje(t.toString());}});
  socket.on('close',()=>c.cerrar());socket.on('error',()=>{c.cerrar();socket.destroy();});
  conexiones.add(c);if(!reloj){reloj=setInterval(tic,PRESENCIA.cada*1000);reloj.unref?.();}return true;}
 return {atender,cuantas:()=>conexiones.size,cerrar(){for(const c of [...conexiones])c.cerrar(1001,'el servidor se apaga');clearInterval(reloj);reloj=null;}};}
