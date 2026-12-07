// EL EMPAQUE DE LA CIUDAD (2026-12-07, Miguel: «que el backend, cuando alguien se conecta, le envíe la última versión del mapa, que la
// descargue y se arme en el navegador»): el plano viaja del servidor al navegador como texto JSON, y tiene que llegar igual a como lo deja el
// motor —con sus Map, Set, arreglos tipados, undefined y los objetos que están en dos lados a la vez (una parte de un lote que también está en
// la lista de partes: el mismo objeto, no una copia)—. JSON solo pierde todo eso; v8.serialize lo guarda pero sólo lo lee node. Este empaque
// es JSON con marcas, de los dos lados (node y navegador), sin dependencias:
//   · un objeto que aparece más de una vez sale entero la primera vez, con su número —{"~":"#", "i": n, "v": …}—, y después como {"~":"@","i":n};
//     así quedan también los ciclos;
//   · Map → {"~":"M","v":[[clave, valor]…]}; Set → {"~":"S","v":[…]}; un arreglo tipado → {"~":"T","t":"Float32Array","b":base64};
//     un arreglo con propiedades con nombre colgadas —una carretera de la isla: r.puntos, r.ancho— → {"~":"A","v":[…],"p":{…}} (JSON las
//     pierde; IndexedDB y v8 las conservan: sin ellas el asfalto de la isla salía NaN);
//     undefined → {"~":"u"}; NaN, ±Infinity y −0 → {"~":"n","v":"NaN"}; un objeto que tenga la clave «~» → {"~":"O","v":{…}}.
// empacar(valor) → texto · desempacar(texto) → valor. Lo de otras clases llega como objeto plano (el plano no tiene: v8 tampoco las conserva).
const TIPADOS={Int8Array,Uint8Array,Uint8ClampedArray,Int16Array,Uint16Array,Int32Array,Uint32Array,Float32Array,Float64Array,BigInt64Array,BigUint64Array};
const B64='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',INV=new Uint8Array(128);for(let i=0;i<64;i++)INV[B64.charCodeAt(i)]=i;
function aBase64(bytes){let s='';const n=bytes.length;for(let i=0;i<n;i+=3){const a=bytes[i],b=i+1<n?bytes[i+1]:0,c=i+2<n?bytes[i+2]:0;
 s+=B64[a>>2]+B64[((a&3)<<4)|(b>>4)]+(i+1<n?B64[((b&15)<<2)|(c>>6)]:'=')+(i+2<n?B64[c&63]:'=');}return s;}
function deBase64(s){const pad=s.endsWith('==')?2:s.endsWith('=')?1:0,n=s.length/4*3-pad,out=new Uint8Array(n);let o=0;
 for(let i=0;i<s.length;i+=4){const a=INV[s.charCodeAt(i)],b=INV[s.charCodeAt(i+1)],c=INV[s.charCodeAt(i+2)],d=INV[s.charCodeAt(i+3)],v=(a<<18)|(b<<12)|(c<<6)|d;
  if(o<n)out[o++]=v>>16&255;if(o<n)out[o++]=v>>8&255;if(o<n)out[o++]=v&255;}return out;}
const esTipado=v=>ArrayBuffer.isView(v)&&!(v instanceof DataView);
// (las claves con nombre de un arreglo —las que no son índices—)
const extras=v=>{const ks=Object.keys(v);if(ks.length===v.length)return null;const out=ks.filter(k=>!(String(+k)===k&&+k>=0&&+k<v.length&&Number.isInteger(+k)));return out.length?out:null;};

export function empacar(raiz){
 // primera pasada: cuántas veces aparece cada objeto (sin entrar dos veces al mismo: así los ciclos no cuelgan)
 const veces=new Map(),pila=[raiz];
 while(pila.length){const v=pila.pop();if(v===null||typeof v!=='object')continue;const n=veces.get(v)||0;veces.set(v,n+1);if(n)continue;
  if(esTipado(v))continue;if(v instanceof Map){for(const [k,x] of v){pila.push(k,x);}continue;}if(v instanceof Set){for(const x of v)pila.push(x);continue;}
  if(Array.isArray(v)){for(const x of v)pila.push(x);for(const k of extras(v)||[])pila.push(v[k]);continue;}for(const k in v)if(Object.prototype.hasOwnProperty.call(v,k))pila.push(v[k]);}
 const ids=new Map();let sig=0;
 const enc=v=>{if(v===undefined)return {'~':'u'};if(typeof v==='number')return Number.isFinite(v)&&!Object.is(v,-0)?v:{'~':'n','v':Object.is(v,-0)?'-0':String(v)};
  if(v===null||typeof v!=='object')return typeof v==='function'||typeof v==='symbol'?{'~':'u'}:typeof v==='bigint'?{'~':'b','v':String(v)}:v;
  const ya=ids.get(v);if(ya!=null)return {'~':'@','i':ya};
  let id=null;if(veces.get(v)>1){id=sig++;ids.set(v,id);}
  let out;
  if(esTipado(v))out={'~':'T','t':v.constructor.name,'b':aBase64(new Uint8Array(v.buffer,v.byteOffset,v.byteLength))};
  else if(v instanceof Map)out={'~':'M','v':[...v].map(([k,x])=>[enc(k),enc(x)])};
  else if(v instanceof Set)out={'~':'S','v':[...v].map(enc)};
  else if(Array.isArray(v)){const ex=extras(v),a=Array.from(v,enc);out=ex?{'~':'A','v':a,'p':Object.fromEntries(ex.map(k=>[k,enc(v[k])]))}:a;}
  else{const o={};for(const k in v)if(Object.prototype.hasOwnProperty.call(v,k))o[k]=enc(v[k]);out='~' in o?{'~':'O','v':o}:o;}
  return id==null?out:{'~':'#','i':id,'v':out};};
 return JSON.stringify(enc(raiz));}

export function desempacar(texto){const porId=[];
 // (un objeto con número se crea vacío ANTES de llenarlo y se anota: así un ciclo —que lo nombra desde adentro— ya lo encuentra)
 const dec=x=>{if(x===null||typeof x!=='object')return x;
  if(Array.isArray(x))return x.map(dec);
  const t=x['~'];if(t===undefined){const o={};for(const k in x)o[k]=dec(x[k]);return o;}
  if(t==='u')return undefined;if(t==='n')return Number(x.v);if(t==='b')return BigInt(x.v);if(t==='@')return porId[x.i];
  if(t==='T'){const C=TIPADOS[x.t]||Uint8Array,b=deBase64(x.b);return new C(b.buffer,b.byteOffset,b.byteLength/(C.BYTES_PER_ELEMENT||1));}
  if(t==='M'){const m=new Map();for(const [k,v] of x.v)m.set(dec(k),dec(v));return m;}
  if(t==='S')return new Set(x.v.map(dec));
  if(t==='A'){const a=x.v.map(dec);for(const k in x.p)a[k]=dec(x.p[k]);return a;}
  if(t==='O'){const o={};for(const k in x.v)o[k]=dec(x.v[k]);return o;}
  if(t==='#'){const v=x.v;let dst;
   if(Array.isArray(v)){dst=[];porId[x.i]=dst;for(const e of v)dst.push(dec(e));return dst;}
   const tt=v['~'];
   if(tt==='M'){dst=new Map();porId[x.i]=dst;for(const [k,e] of v.v)dst.set(dec(k),dec(e));return dst;}
   if(tt==='S'){dst=new Set();porId[x.i]=dst;for(const e of v.v)dst.add(dec(e));return dst;}
   if(tt==='T'){dst=dec(v);porId[x.i]=dst;return dst;}
   if(tt==='A'){dst=[];porId[x.i]=dst;for(const e of v.v)dst.push(dec(e));for(const k in v.p)dst[k]=dec(v.p[k]);return dst;}
   const src=tt==='O'?v.v:v;dst={};porId[x.i]=dst;for(const k in src)dst[k]=dec(src[k]);return dst;}
  return x;};
 return dec(JSON.parse(texto));}
