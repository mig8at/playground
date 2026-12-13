/* Sentarse y levantarse, para cualquier personaje de /demo (gente de los edificios, de la calle y de la isla). Usa las
   animaciones SitDown y StandUp del paquete y mueve al personaje entre el punto de llegada (detrás de la silla, o
   delante de la banca) y el asiento mientras dura cada una.

   Un asiento: {x, y, z, yaw, lift, ap, by}. (x,z) es el centro de la silla; yaw, hacia dónde mira el que se sienta;
   lift, cuánto se sube el personaje (la pose de SitDown deja la cadera a ~0,28 m del piso); ap, dónde se para antes de
   sentarse, a lo largo de yaw (negativo = detrás de la silla); by, quién lo ocupa (o lo tiene reservado). */
import * as THREE from 'three';

// La pose sentada deja la cadera 0,21 m detrás del origen: se corre hacia adelante para que caiga sobre el asiento.
export const FWD=.16;
export const ease=k=>k*k*(3-2*k);
// Alto del asiento de una silla de alto total h (las del paquete andan por la mitad) → lift del personaje.
export const liftFor=h=>Math.min(.55,Math.max(.42,h*.52))-.21;

// Dónde va el personaje: k=0 sentado, k=1 parado en el punto de llegada.

// c: un personaje de makeCharacter; t: su plantilla (con las animaciones).
export function makeSitter(c,t){
 const mk=n=>{const cl=THREE.AnimationClip.findByName(t.clips,n);if(!cl)return null;const a=c.mixer.clipAction(cl);a.setLoop(THREE.LoopOnce,1);a.clampWhenFinished=true;return a;};
 const down=mk('SitDown'),up=mk('StandUp');let cur=null,time=0,dur=1;
 const go=(a,fade)=>{const from=cur||c.acts[c.state];a.reset().play();if(from&&from!==a){if(fade)from.crossFadeTo(a,fade,false);else from.stop();}cur=a;};
 return {ok:!!(down&&up),
  // Ya sentado, sin animar la bajada.
  sitNow(){c.holder.userData.sentado=true;c.mixer.stopAllAction();down.reset().play();down.time=down.getClip().duration-.001;cur=down;c.mixer.update(0);},
  begin(kind){c.holder.userData.sentado=true;const a=kind==='down'?down:up;time=0;dur=a.getClip().duration;go(a,kind==='down'?.2:0);},
  // Avanza la animación; devuelve el avance (0–1).
  step(dt){time+=dt;c.mixer.update(dt);return Math.min(1,time/dur);},
  // (sentado frente a un computador: después de sentarse, a teclear —Typing, de persona3d.js—)
  // (en una mesa de un local de comida —meal—, a comer: Eat_Sitting)
  hold(dt,pc,meal){const job=pc?c.acts.trabajar:meal?c.acts.comer:null;if(job&&cur===down&&down.time>=down.getClip().duration-.01){job.reset().setLoop(THREE.LoopRepeat).play();down.crossFadeTo(job,.4,false);cur=job;}c.mixer.update(dt);},
  // De vuelta a caminar/quieto (moveCharacter sigue desde Idle).
  release(){c.holder.userData.sentado=false;if(cur&&(cur===c.acts.trabajar||cur===c.acts.comer)){c.mixer.stopAllAction();cur=null;}const idle=c.acts.idle;idle.reset().play();if(cur&&cur!==idle)cur.crossFadeTo(idle,.25,false);c.state='idle';cur=null;}};
}

/* Lo que hace alguien con un asiento reservado (p.seat), paso a paso: llega derecho al punto de llegada ('final'), se
   sienta ('down'), se queda (p.sitTime) y se levanta ('up'). Devuelve true mientras esté ocupado con eso; al terminar
   libera el asiento y deja p.seat en null. ground: alto del piso donde camina (para el tramo final). */

/* Dormir en una cama: {x, z, top, yaw, by}. (x,z) es el centro del colchón, top su alto y yaw hacia dónde quedan los
   pies (la cabeza va a la almohada). El paquete no trae una animación de acostarse: el personaje llega al costado
   (p.side), se tiende boca arriba de a poco (gira 90° sobre su eje) y respira (Idle) un rato (p.sleepTime); después se
   incorpora al revés. Devuelve true mientras esté en eso; al terminar libera la cama y deja p.bed en null. */

/* Un camino a pie en una grilla de 25 cm alrededor de dos puntos, para tramos cortos entre muebles (adentro de una
   casa): walk(x,z) dice si se puede estar ahí. Devuelve los puntos (sólo las esquinas que hacen falta, terminando en
   `to`) o null si no se llega. */
// (R: el lado de la casilla; en las casas de la familia, 15 cm: los pasos de ~50 cm entre el sillón y la mesa de centro)
