// LAS RUTAS DEL SERVIDOR (2026-12-07, Miguel: «arranca» —sacar el servidor del de desarrollo de vite, para el multijugador de verdad—): lo que
// antes vivía en los plugins de vite.config.js, aparte, para que lo usen igual el servidor de desarrollo (vite.config.js, con ssrLoadModule)
// y el servidor propio (servidor/produccion.mjs, con import()). crearRutas({raiz, cargar, google}) → {plano, pintura, ciudades}: dos
// manejadores (req, res, next) de node —lo que no es suyo pasa a next—, las ciudades y vivo (la presencia por WebSocket, en /api/presencia).
//  · /api/plano: la ciudad en piezas con su versión —la base, publicada o la del motor, y cada capa— (servidor/ciudades.mjs):
//      GET /api/plano/indice?seed=&team=&parks= → {base:{version, publicada, dejada?, modo}, capas:[{nombre, version, depende, campos}]};
//      GET /api/plano/base?… y /api/plano/capa?nombre=…&… → la pieza empacada (src/lib/empaque.js) y comprimida, con X-Plano-Version; con
//      &tengo=<esa versión>, 204 y X-Plano-Igual. Sin semilla, 400 (+null es 0: mandaba la ciudad 0).
//  · /api/pintura: lo pintado, las compras, las cuentas (servidor/pintura.mjs, en datos/pintura.sqlite). Para reservar, publicar, votar y
//    comprar necesita las paredes y las viviendas de la ciudad: las saca de la MISMA base que se entrega —la publicada, si la hay—.
// google: lo de entrar con Google (servidor/pintura.mjs), o una función que lo da —se llama al abrir la base—; null, sin botón. MYCITY_DATOS cambia la carpeta de datos.
import {crearCiudades} from './ciudades.mjs';
import {abrir,atender} from './pintura.mjs';
import {crearVivo} from './presencia-ws.mjs';
import {crearPieles,crearBaldosasVivas} from './pieles.mjs';
import path from 'node:path';

export function crearRutas({raiz,cargar,google=null,pagos=null,directo=true,limiteBytes=undefined,porIP=0,datos=process.env.MYCITY_DATOS||path.join(raiz,'datos')}){/* (directo, limiteBytes, porIP: lo de producción —servidor/produccion.mjs, game/DESPLIEGUE.md—) *//* (pagos: el medio para comprar monedas —servidor/pintura.mjs—; {simulado: true} en desarrollo; null, no se venden) */
 const ciudades=crearCiudades({raiz,cargar,datos});
 const plano=async(req,res,next)=>{const u=new URL(req.url,'http://x');if(!u.pathname.startsWith('/api/plano/')&&u.pathname!=='/api/plano')return next();
  try{const q=u.searchParams;res.setHeader('Cache-Control','no-store');
   if(!q.get('seed')||!q.get('team')||!Number.isInteger(+q.get('seed'))||!Number.isInteger(+q.get('team'))){res.statusCode=400;res.end('seed y team');return;}
   const a={seed:+q.get('seed'),team:+q.get('team'),...(q.get('parks')==null?{}:{parks:q.get('parks')==='true'||q.get('parks')==='1'})},ruta=u.pathname.slice('/api/plano'.length).replace(/\/+$/,'');
   if(ruta==='/indice'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(await ciudades.indice(a)));return;}
   const P=ruta==='/base'?await ciudades.base(a):ruta==='/capa'?await ciudades.capa(q.get('nombre'),a):undefined;
   if(P===undefined){res.statusCode=404;res.end('rutas: /indice, /base, /capa?nombre=');return;}if(!P){res.statusCode=404;res.end('no hay capa '+q.get('nombre'));return;}
   res.setHeader('X-Plano-Version',P.version);if(q.get('tengo')===P.version){res.setHeader('X-Plano-Igual','1');res.statusCode=204;res.end();return;}
   res.setHeader('Content-Type','application/json');res.setHeader('Content-Encoding','gzip');res.setHeader('Content-Length',P.gz.length);res.end(P.gz);}
  catch(e){res.statusCode=500;res.end(String(e?.message||e));}};
 // (la pintura: la base de la ciudad y sus paredes, una vez por versión de la base; la base de datos se abre con el primer pedido)
 const planos=new Map(),planoDe=clave=>planos.get(clave)?.v||null;
 const antes=async clave=>{const m=/^(\d+)\|(\d+)$/.exec(String(clave||''));if(!m)return;const M=await cargar('/src/engine/muros.js'),K=await cargar('/src/engine/casas-muros.js');
  const a={seed:+m[1],team:+m[2]},v=(await ciudades.base(a)).version;const p=planos.get(clave);if(p&&p.f===v)return;
  const bp=await ciudades.baseObjeto(a),ps=[...M.paredesDeLaCiudad(bp),...K.paredesDeCasas(bp)];/* (y las de las casas del monte) */planos.set(clave,{f:v,v:{bp,paredes:new Map(ps.map(w=>[w.numero,w]))}});};
 let base=null;const abre=()=>base||(base=abrir(path.join(datos,'pintura.sqlite'),{plano:planoDe,google:typeof google==='function'?google():google,pagos}));
 const pintura=atender(new Proxy({},{get:(_,k)=>(...a)=>abre()[k](...a)}),{antes,directo,...(limiteBytes?{limiteBytes}:{})});
 // (la presencia por una conexión permanente —servidor/presencia-ws.mjs—: vivo.atender va en el evento 'upgrade' del servidor http)
 // (las baldosas al día y sus avisos —servidor/pieles.mjs crearBaldosasVivas—: pintar por HTTP sólo con MYCITY_BALDOSAS_PRUEBA=1)
 // (las piezas de la ciudad para las baldosas —cada fachada de edificio entera, con engine/murales.js lienzoDeDiseno; cada pared de casa, sola—,
 // de la misma base que la pintura; una vez por versión de la base. porPared: numero → su lugar en su pieza y su máscara)
 const piezasCache=new Map();
 const piezasDe=async clave=>{await antes(clave);const P=planos.get(clave);if(!P)return null;const v=planos.get(clave).f,c=piezasCache.get(clave);if(c?.version===v)return c;
  const MU=await cargar('/src/engine/murales.js'),G=await cargar('/src/engine/grafiti.js'),bp=P.v.bp,ws=[...P.v.paredes.values()].filter(w=>w.clase==='exterior'&&w.lote!=null);
  const fach=new Map(),sueltas=[];for(const w of ws){if(typeof w.lote!=='number'||w.plano){sueltas.push(w);continue;}const k=w.lote+'-'+w.codigo;(fach.get(k)||fach.set(k,[]).get(k)).push(w);}
  const piezas=[],porPared=new Map(),porNumero=new Map(ws.map(w=>[String(w.numero),w]));
  for(const [k,l] of fach){const Z=MU.lienzoDeDiseno(bp,l),F=Z.muro,id='F'+k;piezas.push({id,lote:l[0].lote,cols:Z.cols,rows:Z.rows,partes:Z.partes,muro:{c:F.c,n:F.n,y0:F.y0||0,ancho:F.ancho,alto:F.alto,sale:F.sale},u0:Z.u0,vb:Z.y0});
   for(const pa of Z.partes)porPared.set(String(pa.numero),{...pa,pieza:id,mascara:G.mascaraDe(porNumero.get(String(pa.numero)))});}
  for(const w of sueltas){const L=G.lienzoDe(w),pa={numero:w.numero,h:G.huellaDePared(w),c0:0,f0:0,cols:L.cols,rows:L.rows};piezas.push({id:String(w.numero),lote:w.lote,cols:L.cols,rows:L.rows,partes:[pa],muro:{c:w.c,n:w.n,y0:w.y0,ancho:w.ancho,alto:w.alto,sale:w.sale,plano:w.plano},u0:L.du,vb:L.dy});
   porPared.set(String(w.numero),{...pa,pieza:String(w.numero),mascara:G.mascaraDe(w)});}
  const r={version:v,piezas,porPared};piezasCache.set(clave,r);return r;};
 const baldosas=crearBaldosasVivas({datos,escribe:process.env.MYCITY_BALDOSAS_PRUEBA==='1',piezasDe,pintura:()=>abre(),...(process.env.MYCITY_BALDOSAS_GRACIA?{gracia:+process.env.MYCITY_BALDOSAS_GRACIA,barrerCada:Math.max(200,Math.min(60000,+process.env.MYCITY_BALDOSAS_GRACIA/2))}:{})});/* (MYCITY_BALDOSAS_GRACIA: la espera antes de borrar lo retirado, en ms —para probarlo—) */
 const vivo=crearVivo(abre,{baldosas,porIP});
 // (las pieles de los edificios —servidor/pieles.mjs—: archivos de <datos>/pieles/, como los serviría S3 + una CDN)
 const pieles=crearPieles({datos,vivas:baldosas});
 return {plano,pintura,ciudades,vivo,pieles,baldosas};}
