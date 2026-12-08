// LA PRESENCIA EN BINARIO (2026-12-08, Miguel: «dale, hazlo y mídelo» —menos bytes por jugador: en texto cada fila eran ~41 bytes, con el
// nombre entero cada vez—). Lo que manda el servidor por la conexión permanente (servidor/presencia-ws.mjs) y lee el juego
// (views/demo/presencia.js). Un mensaje = una cabeza de BIN.cabeza bytes y filas de BIN.fila bytes, todo little-endian:
//  · cabeza: tipo (u8: BIN.completo, todos los cercanos; BIN.parcial, sólo los de cerca que se movieron), hay (u16: todos los de la ciudad,
//    hasta 65535) y t (u32: cuándo se armó la foto, en ms, módulo 2³²);
//  · fila: id (u24: el número del jugador en esa ciudad —el nombre se pide una vez, aparte—), x y z (i24, en cm: ±83 km), y (i16, en cm:
//    ±327 m), yaw (u8: 256 pasos de una vuelta), anda (u8: 1 camina) y v (u16: la versión de su cubo, hasta 65535).
export const BIN={cabeza:7,fila:15,completo:1,parcial:2,dosPi:Math.PI*2};
const ent=(v,max)=>Math.max(-max,Math.min(max,Math.round(+v||0)));
// (el yaw en un byte: la vuelta en 256 pasos; vuelve entre 0 y 2π —el juego lo lleva suave por el camino más corto—)
const yawAByte=y=>{const a=((+y||0)%BIN.dosPi+BIN.dosPi)%BIN.dosPi;return Math.round(a/BIN.dosPi*256)&255;};

// filaBin({id, x, y, z, yaw, anda, v}) → Uint8Array de BIN.fila bytes
export function filaBin({id,x,y,z,yaw,anda,v}){const b=new Uint8Array(BIN.fila),d=new DataView(b.buffer);
 const i24=(o,val)=>{const n=ent(val,0x7fffff)&0xffffff;d.setUint16(o,n&0xffff,true);d.setUint8(o+2,n>>>16);};
 d.setUint16(0,id&0xffff,true);d.setUint8(2,(id>>>16)&255);i24(3,x*100);i24(6,z*100);d.setInt16(9,ent(y*100,0x7fff),true);d.setUint8(11,yawAByte(yaw));d.setUint8(12,anda?1:0);d.setUint16(13,Math.max(0,Math.min(0xffff,v|0)),true);return b;}
// cabezaBin(tipo, hay, t) → Uint8Array de BIN.cabeza bytes
export function cabezaBin(tipo,hay,t){const b=new Uint8Array(BIN.cabeza),d=new DataView(b.buffer);d.setUint8(0,tipo);d.setUint16(1,Math.min(0xffff,hay|0),true);d.setUint32(3,(t%2**32+2**32)%2**32,true);return b;}
// leerPresencia(bytes: ArrayBuffer o Uint8Array) → {completo, hay, t, filas: [{id, x, y, z, yaw, anda, v}]} o null si no es un mensaje
export function leerPresencia(bytes){const u=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);if(u.length<BIN.cabeza||(u.length-BIN.cabeza)%BIN.fila)return null;
 const d=new DataView(u.buffer,u.byteOffset,u.byteLength),tipo=d.getUint8(0);if(tipo!==BIN.completo&&tipo!==BIN.parcial)return null;
 const i24=o=>{const n=d.getUint16(o,true)|(d.getUint8(o+2)<<16);return n&0x800000?n-0x1000000:n;},filas=[];
 for(let o=BIN.cabeza;o<u.length;o+=BIN.fila)filas.push({id:d.getUint16(o,true)|(d.getUint8(o+2)<<16),x:i24(o+3)/100,z:i24(o+6)/100,y:d.getInt16(o+9,true)/100,yaw:d.getUint8(o+11)/256*BIN.dosPi,anda:d.getUint8(o+12),v:d.getUint16(o+13,true)});
 return {completo:tipo===BIN.completo,hay:d.getUint16(1,true),t:d.getUint32(3,true),filas};}
// (cuánto tardó en llegar, con t módulo 2³²)
export const demoraBin=(t,ahora=Date.now())=>((ahora%2**32)-t+2**32)%2**32;
