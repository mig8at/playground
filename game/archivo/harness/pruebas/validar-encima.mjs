// ENCIMA DE UN VEHÍCULO, EN EL JUEGO (2026-11-27, Miguel: «empecemos con las colisiones… si me subo a un bus y me quedo quieto, el bus debería
// arrastrarme, como que yo quedo encima»): la ciudad en el navegador sin ventana (con el servidor en 5181), con los ganchos de desarrollo:
//  · pegado al costado de un bus quieto, el juego ofrece subirse al techo, y al subir queda parado en su techo;
//  · el bus lo lleva: en 60 s anda (más de 20 m) y el jugador no se corre de su lugar en el techo más de ENCIMA.corre m, sigue a la altura del
//    techo, y la vista gira lo mismo que el bus;
//  · caminando hacia un costado se baja del techo y cae al suelo;
//  · contra el costado de un vehículo quieto no se pasa: caminando hacia él no queda nunca adentro de su caja.
// Uso: node harness/pruebas/validar-encima.mjs
import {abrirNavegador} from './navegador.mjs';
export const ENCIMA={corre:.5};
const fallas=[],nav=await abrirNavegador({ancho:1280,alto:720});let r={};
try{const p=await nav.abrir('http://localhost:5181/ciudad?lugar=bogota&jugadores=3&ciudad=1&trafico=1');
 await p.evaluar(`(async()=>{for(let i=0;i<120&&!(window.__demo&&window.__demo.recuadro);i++)await new Promise(r=>setTimeout(r,1000));await new Promise(r=>setTimeout(r,2500));return 1})()`,{tiempo:150000});
 r=JSON.parse(await p.evaluar(`(async()=>{const d=window.__demo,T=d.traffic.motor,C=d.camera,out={};
  const paso=n=>{for(let i=0;i<n;i++){d.step(1/30);d.traffic.update(1/30,{player:d.encima?null:d.player,people:[]});}};
  let v=null;for(let i=0;i<30*90&&!v;i++){paso(1);v=T.vehicles.find(q=>q.type==='bus'&&q.speed<.3&&q.x>20&&q.z>20&&!q._enP);}if(!v)return JSON.stringify({sinBus:true});
  const s=Math.sin(v.yaw),c=Math.cos(v.yaw);d.player.x=v.x+c*(v.wid/2+.5);d.player.z=v.z-s*(v.wid/2+.5);d.player.feet=v.y||0;d.player.ground=true;paso(2);
  const al=d.traffic.alLado(d.player.x,d.player.z,.3,d.player.feet);out.ofrece=!!al&&al.v===v;d.trepar(al);paso(3);
  out.arriba={pies:+d.player.feet.toFixed(2),techo:+((v.y||0)+v.alto).toFixed(2),encima:!!d.encima};
  const e0=d.euler.clone();e0.setFromQuaternion(C.quaternion,'YXZ');let giro=0,yawA=v.yaw,dmax=0,fuera=0;const x0=v.x,z0=v.z,lx=d.encima?.lx,lz=d.encima?.lz;
  for(let i=0;i<30*60;i++){paso(1);let g=v.yaw-yawA;g-=Math.round(g/6.2832)*6.2832;giro+=g;yawA=v.yaw;if(!d.encima){fuera++;continue;}const ss=Math.sin(v.yaw),cc=Math.cos(v.yaw),rx=d.player.x-v.x,rz=d.player.z-v.z;dmax=Math.max(dmax,Math.hypot(rx*cc-rz*ss-lx,rx*ss+rz*cc-lz));}
  const e1=d.euler.clone();e1.setFromQuaternion(C.quaternion,'YXZ');let dc=e1.y-e0.y-giro;dc-=Math.round(dc/6.2832)*6.2832;
  out.viaje={metros:+Math.hypot(v.x-x0,v.z-z0).toFixed(1),velMax:+(v.speed*3.6).toFixed(0),giroBus:+(giro*57.3).toFixed(0),seCorrio:+dmax.toFixed(3),camaraDistinta:+(dc*57.3).toFixed(2),cuadrosSinIrEncima:fuera,pies:+d.player.feet.toFixed(2),techo:+((v.y||0)+v.alto).toFixed(2)};
  // (salirse por el costado: cae al suelo)
  d.teclas.add('KeyD');paso(90);d.teclas.delete('KeyD');paso(60);out.cae={pies:+d.player.feet.toFixed(2),encima:!!d.encima};
  // (contra el costado no se pasa)
  const w=T.vehicles.find(q=>q.speed<.2&&q.type!=='bus'&&!q._enP);if(w){const s2=Math.sin(w.yaw),c2=Math.cos(w.yaw);d.player.x=w.x+c2*(w.wid/2+1.2);d.player.z=w.z-s2*(w.wid/2+1.2);d.player.feet=w.y||0;const yaw=Math.atan2(-(w.x-d.player.x),-(w.z-d.player.z));d.euler.set(0,yaw,0,'YXZ');C.quaternion.setFromEuler(d.euler);
   d.caminar?.(0,0);let dentro=0;for(let i=0;i<40;i++){const fx=(w.x-d.player.x),fz=(w.z-d.player.z),L=Math.hypot(fx,fz);d.caminar?.(fx/L*.08,fz/L*.08);const rx=d.player.x-w.x,rz=d.player.z-w.z,al=Math.abs(rx*Math.sin(w.yaw)+rz*Math.cos(w.yaw)),lat=Math.abs(rx*Math.cos(w.yaw)-rz*Math.sin(w.yaw));if(al<w.len/2&&lat<w.wid/2)dentro++;}out.choque={dentro,caminar:!!d.caminar};}
  return JSON.stringify(out);})()`,{tiempo:400000}));
 if(r.sinBus)fallas.push('en 90 s ningún bus se detuvo');else{
  if(!r.ofrece)fallas.push('pegado a un bus quieto no ofrece subirse al techo');
  if(!r.arriba.encima||Math.abs(r.arriba.pies-r.arriba.techo)>.05)fallas.push('al subirse no queda parado en el techo: '+JSON.stringify(r.arriba));
  if(r.viaje.metros<20)fallas.push(`el bus no anduvo con el jugador encima: ${r.viaje.metros} m`);
  if(r.viaje.cuadrosSinIrEncima)fallas.push(`el jugador dejó de ir encima ${r.viaje.cuadrosSinIrEncima} cuadros`);
  if(r.viaje.seCorrio>ENCIMA.corre)fallas.push(`el jugador se corrió ${r.viaje.seCorrio} m de su lugar en el techo`);
  if(Math.abs(r.viaje.pies-r.viaje.techo)>.05)fallas.push('no sigue a la altura del techo');
  if(Math.abs(r.viaje.camaraDistinta)>1)fallas.push(`la vista no gira con el bus: ${r.viaje.camaraDistinta}°`);
  if(r.cae.encima||r.cae.pies>1)fallas.push('caminando hacia un costado no se baja del techo: '+JSON.stringify(r.cae));
  if(r.choque&&r.choque.dentro)fallas.push(`caminando contra un vehículo quedó adentro de su caja ${r.choque.dentro} veces`);}
}catch(err){fallas.push('el validador se cortó: '+String(err?.message||err).slice(0,200));}
finally{await nav.cerrar();}
console.log(`encima · ${r.viaje?`sube al techo del bus a ${r.arriba.pies} m · el bus lo lleva ${r.viaje.metros} m y gira ${Math.abs(r.viaje.giroBus)}° · se corre ${r.viaje.seCorrio} m, la vista ${r.viaje.camaraDistinta}° · se baja caminando y cae a ${r.cae.pies} m · contra un costado, ${r.choque?.dentro??'—'} veces adentro`:'no subió'}`);
console.log(`fallas: ${fallas.length}`);for(const f of fallas)console.log('  1\t'+f);process.exit(0);
