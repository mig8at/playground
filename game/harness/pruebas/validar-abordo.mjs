// SUBIRSE A UN BUS, EN EL JUEGO (2026-11-26, Miguel: «alguien puede subirse a un bus y, si hay un asiento libre, va a poder ver desde el
// asiento, por la ventana»): la ciudad en el navegador sin ventana (con el servidor en 5181), con los ganchos de desarrollo:
//  · parado a 1 m del costado de un bus quieto, el juego ofrece subir, y al subir queda en un asiento libre de pasajero;
//  · durante un viaje de 90 s la cámara no se separa de los ojos del asiento (engine/cabina.js) y gira lo mismo que el bus;
//  · el bus ANDA con el jugador adentro (no lo toma por un peatón delante y se queda frenado); si en esos 90 s no avanzó porque espera a
//    otros —un rojo, el cruce tomado—, no cuenta: los tranques los mide el tráfico;
//  · cambiar de asiento pasa a otro libre y suelta el anterior; al bajar queda al costado del bus, de pie, y su asiento libre.
// Uso: node harness/pruebas/validar-abordo.mjs
import {abrirNavegador} from './navegador.mjs';
const fallas=[],N=await abrirNavegador({ancho:1100,alto:620});let r=null;
try{const P=await N.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&trafico=1');
 await P.evaluar(`(async()=>{for(let i=0;i<120&&!(window.__demo&&window.__demo.recuadro);i++)await new Promise(r=>setTimeout(r,1000));await new Promise(r=>setTimeout(r,2500));return 1})()`,{tiempo:150000});
 r=JSON.parse(await P.evaluar(`(async()=>{const d=window.__demo,T=d.traffic.motor,C=await import('/src/engine/cabina.js');const out={};
  const paso=n=>{for(let i=0;i<n;i++){d.step(1/30);d.traffic.update(1/30,{player:d.aBordo?null:d.player,people:[]});d.seguirBus();}};
  let v=null;for(let i=0;i<30*90&&!v;i++){paso(1);v=T.vehicles.find(q=>q.type==='bus'&&q.speed<.3&&q.x>20&&q.z>20&&!q._enP);}if(!v)return JSON.stringify({sinBus:true});
  const lado=C.enMundo(v,{x:-(v.wid/2+1),y:0,z:0});d.player.x=lado.x;d.player.z=lado.z;d.player.feet=(v.y||0)+.2;d.step(.2);
  const cerca=d.busCerca();out.ofrece=!!cerca&&cerca.v===v;out.sube=d.subirBus(v);if(!out.sube)return JSON.stringify(out);const a=d.aBordo.a;out.asiento={id:a.id,conductor:a.conductor,ventana:a.ventana};
  let maxE=0,maxV=0,giro=0,yawA=v.yaw;const x0=v.x,z0=v.z,e0=d.euler.clone();e0.setFromQuaternion(d.camera.quaternion,'YXZ');
  for(let i=0;i<30*90;i++){paso(1);const o=C.enMundo(v,C.ojo(d.aBordo.a));maxE=Math.max(maxE,Math.hypot(d.camera.position.x-o.x,d.camera.position.y-o.y,d.camera.position.z-o.z));maxV=Math.max(maxV,v.speed);let g=v.yaw-yawA;g-=Math.round(g/6.2832)*6.2832;giro+=g;yawA=v.yaw;}
  const e1=d.euler.clone();e1.setFromQuaternion(d.camera.quaternion,'YXZ');let dc=e1.y-e0.y-giro;dc-=Math.round(dc/6.2832)*6.2832;
  {const vis=new Set(),cad=[],cola=[v.id];while(cola.length&&cad.length<12){const id=cola.shift();if(vis.has(id))continue;vis.add(id);const w=T.vehicles[id];cad.push({id,tipo:w.type,x:+w.x.toFixed(1),z:+w.z.toFixed(1),vel:+w.speed.toFixed(1),motivo:w.motivo,rojo:!!w.rojo,linea:w.enLinea!=null,espera:w.waitIds,jam:+(w.jam||0).toFixed(0),monte:!!w._enP,tramos:w.route.map(g=>g.exc?'paseo':g.cx+','+g.cy).join(' '),pide:(w.pending||[]).map(g=>g.exc?'paseo':g.cx+','+g.cy).join(' ')});cola.push(...(w.waitIds||[]));}out.bus=cad;out.jugador=[+d.player.x.toFixed(1),+d.player.z.toFixed(1)];}out.viaje={metros:Math.hypot(v.x-x0,v.z-z0),velMax:maxV,lejos:maxE,giroBus:giro*57.3,giroDistinto:Math.abs(dc*57.3)};
  d.cambiarAsiento();out.otro=d.aBordo.a.id;out.ocupados=[...v.pasajeros];
  let esp=0;while(v.speed>2.2&&esp++<30*90)paso(1);out.baja=d.bajarBus();paso(20);out.despues={aBordo:!!d.aBordo,alLado:Math.hypot(d.player.x-v.x,d.player.z-v.z),pies:d.player.feet-(v.y||0),ocupados:[...v.pasajeros]};
  return JSON.stringify(out);})()`,{tiempo:500000}));
 if(r.sinBus)fallas.push('en 90 s ningún bus se detuvo en la ciudad');else{
  if(!r.ofrece)fallas.push('junto a un bus quieto el juego no ofrece subir');if(!r.sube)fallas.push('no deja subir a un bus con asientos libres');
  else{if(r.asiento.conductor)fallas.push('sienta al jugador en el asiento del conductor');
   if(r.viaje.lejos>.02)fallas.push(`la cámara se separa del asiento ${r.viaje.lejos.toFixed(2)} m`);if(r.viaje.giroDistinto>1)fallas.push(`la cámara no gira con el bus: ${r.viaje.giroDistinto.toFixed(1)}° de diferencia`);
   /* (quieto porque espera a otros —un rojo, el cruce tomado— no es por el jugador: eso lo mide el tráfico) */if((r.viaje.metros<15||r.viaje.velMax<2)&&!(r.bus?.[0]?.rojo||r.bus?.[0]?.espera?.length))fallas.push(`el bus no anda con el jugador adentro: ${r.viaje.metros.toFixed(1)} m en 90 s`);
   if(r.otro===r.asiento.id||r.ocupados.length!==1||r.ocupados[0]!==r.otro)fallas.push('cambiar de asiento no pasa a otro libre: '+JSON.stringify([r.asiento.id,r.otro,r.ocupados]));
   if(!r.baja||r.despues.aBordo)fallas.push('no deja bajar con el bus frenado');else{if(r.despues.alLado<1.2||r.despues.alLado>6)fallas.push(`al bajar no queda al costado del bus: a ${r.despues.alLado.toFixed(1)} m`);if(Math.abs(r.despues.pies)>.6)fallas.push(`al bajar no queda de pie en el suelo: ${r.despues.pies.toFixed(2)} m`);if(r.despues.ocupados.length)fallas.push('al bajar su asiento queda ocupado');}}}
}finally{await N.cerrar();}
console.log(`abordo · ${r?.sube?`sube al asiento ${r.asiento.id}${r.asiento.ventana?' (ventana)':''} · en 90 s el bus anda ${r.viaje.metros.toFixed(0)} m, hasta ${(r.viaje.velMax*3.6).toFixed(0)} km/h, y gira ${Math.abs(r.viaje.giroBus).toFixed(0)}° · la cámara, a ${(r.viaje.lejos*100).toFixed(1)} cm del asiento y ${r.viaje.giroDistinto.toFixed(2)}° de su giro · cambia al ${r.otro} · baja a ${r.despues?.alLado?.toFixed(1)} m del bus`:'no subió'}`);
console.log(`fallas: ${fallas.length}`);for(const f of fallas)console.log('  1\t'+f);if(fallas.length)for(const c of r?.bus||[])console.log('        '+JSON.stringify(c));
process.exit(0);
