// EL PIXEL ART SOBRE LOS AUTOS, MEDIDO (2026-11-26; sobre la PIEL desde el 2026-11-28, Miguel: «en los carros se debería poder ocupar todo lo
// que no sean ventanas y la llanta… aprovechar todo el espacio posible»). La piel de cada diseño (lib/piel3d.js) contra su geometría del
// nivel 0, sin dibujo:
//  · tiene sus cinco cartas —los dos costados, arriba, el frente y la cola— y todas con píxeles;
//  · APROVECHA LA CARROCERÍA: lo pintable —píxeles × PIEL.px²— cubre al menos PIEL_MIN de lo que se ve de afuera, y no más de lo que hay
//    (las caras inclinadas se proyectan derechas: algo menos que su área);
//  · CADA PÍXEL ES CARROCERÍA: de una muestra de píxeles pintables, un rayo que entra derecho desde afuera hacia su lugar topa primero con
//    la pintura del auto —no con un vidrio, una rueda o una luz—, o con algo pegado a ella (las juntas, la franja del taxi), a RAS m o menos;
//  · las caras de adentro —el auto es hueco— no se pintan: sus uv van al píxel vacío, y ningún píxel es de dos cartas;
//  · lo pintado se guarda y vuelve igual (aTexto / deTexto de engine/grafiti.js), y fuera de la carrocería no se puede pintar.
// Uso: node harness/pruebas/validar-pintura-autos.mjs
await import('./sin-pantalla.mjs');
const THREE=await import('three');
const {DISENOS,geometriaAuto}=await import('../../src/lib/autos3d.js'),{pielDeAuto,PIEL}=await import('../../src/lib/piel3d.js');
const {vacio,pintar,aTexto,deTexto,GRAFITI}=await import('../../src/engine/grafiti.js');
export const PIEL_MIN=.85,PIEL_MAX=1.02,RAS=.02,AFUERA=.25,MUESTRA=300,PIEL_PISO={bus:20000,carro:3000};
const fallas=new Map();const falla=(k,ej)=>{const f=fallas.get(k)||fallas.set(k,{n:0,ej:[]}).get(k);f.n++;if(f.ej.length<4)f.ej.push(ej);};
let rnd=7;const azar=()=>(rnd=(rnd*16807)%2147483647)/2147483647;const filas=[],med={pixeles:0,probados:0};
for(const d of DISENOS){const S=pielDeAuto(d.id),g=geometriaAuto(d.id,0),mat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
 const mallas=[['pintura',g.pintura],['fijo',g.fijo],['vidrio',g.vidrio]].map(([k,G])=>{const m=new THREE.Mesh(G,mat);m.userData.k=k;m.updateMatrixWorld();return m;});
 const claves=S.cartas.map(c=>(c.signo>0?'+':'-')+c.eje).sort().join(' ');if(claves!=='+x +y +z -x -z')falla('un diseño sin sus cinco cartas',{diseno:d.id,claves});
 for(const c of S.cartas)if(!c.usados)falla('una carta sin píxeles',{diseno:d.id,carta:(c.signo>0?'+':'-')+c.eje});
 const cubre=S.pintables*S.px*S.px/S.afuera;if(cubre<PIEL_MIN||cubre>PIEL_MAX)falla('la piel no aprovecha la carrocería (o le sobra)',{diseno:d.id,cubre:+cubre.toFixed(2),pintables:S.pintables,afuera:+S.afuera.toFixed(1)});
 if(S.pintables<(d.bus?PIEL_PISO.bus:PIEL_PISO.carro))falla('la piel tiene menos píxeles que el piso',{diseno:d.id,pintables:S.pintables});
 if(S.mascara[0]||S.carta[0])falla('el píxel vacío —adonde apuntan las caras de adentro— es pintable',{diseno:d.id});
 for(let i=0;i<S.mascara.length;i++)if(!!S.mascara[i]!==!!S.carta[i]){falla('un píxel pintable sin carta, o al revés',{diseno:d.id,i});break;}
 // (cada píxel, a su lugar en el auto: por las uv de los triángulos de su carta; y el rayo desde afuera)
 const uv=S.geo.attributes.uv,pos=S.geo.attributes.position,porCarta=S.cartas.map(()=>[]);
 for(let t=0;t<pos.count/3;t++){const u=[0,1,2].map(k=>[uv.getX(t*3+k)*S.cols,uv.getY(t*3+k)*S.rows]);if(u.every(q=>q[0]<1&&q[1]<1))continue;const cx=(u[0][0]+u[1][0]+u[2][0])/3,cy=(u[0][1]+u[1][1]+u[2][1])/3,k=S.cartas.findIndex(c=>cx>=c.ox-.01&&cx<=c.ox+c.cols+.01&&cy>=c.oy-.01&&cy<=c.oy+c.rows+.01);if(k>=0)porCarta[k].push({t,u});}
 const pint=[];for(let i=0;i<S.mascara.length;i++)if(S.mascara[i])pint.push(i);med.pixeles+=pint.length;
 const ray=new THREE.Raycaster(),A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3();let sinLugar=0;
 for(let n=0;n<Math.min(MUESTRA,pint.length);n++){const i=pint[Math.floor(azar()*pint.length)],c=i%S.cols,f=Math.floor(i/S.cols),px=c+.5,py=f+.5,K=S.carta[i]-1,cart=S.cartas[K];let lugar=null;
  for(const {t,u} of porCarta[K]){const dd=(u[1][1]-u[2][1])*(u[0][0]-u[2][0])+(u[2][0]-u[1][0])*(u[0][1]-u[2][1]);if(Math.abs(dd)<1e-12)continue;const l1=((u[1][1]-u[2][1])*(px-u[2][0])+(u[2][0]-u[1][0])*(py-u[2][1]))/dd,l2=((u[2][1]-u[0][1])*(px-u[2][0])+(u[0][0]-u[2][0])*(py-u[2][1]))/dd;
   if(l1<-1e-4||l2<-1e-4||l1+l2>1+1e-4)continue;A.fromBufferAttribute(pos,t*3);B.fromBufferAttribute(pos,t*3+1);C.fromBufferAttribute(pos,t*3+2);const q=A.clone().multiplyScalar(l1).addScaledVector(B,l2).addScaledVector(C,1-l1-l2);if(!lugar||cart.signo*q[cart.eje]>cart.signo*lugar[cart.eje])lugar=q;/* (si dos caras comparten el píxel, la de más afuera: la que se ve) */}
  if(!lugar){sinLugar++;continue;}med.probados++;const dir=new THREE.Vector3();dir[cart.eje]=-cart.signo;ray.far=AFUERA+.3;let h=null;/* (2026-12-10, con el píxel de 1 cm: un centro que cae justo en la arista entre dos caras puede no dar con ninguna por redondeo —el rayo rasante—; se prueba también corrido medio milímetro) */for(const [du,dw] of [[0,0],[5e-4,0],[-5e-4,0],[0,5e-4],[0,-5e-4]]){const o=lugar.clone().addScaledVector(dir,-AFUERA);o[cart.eje==='x'?'z':'x']+=du;o[cart.eje==='y'?'z':'y']+=dw;ray.set(o,dir);h=ray.intersectObjects(mallas,false)[0];if(h)break;}
  if(!h){falla('un píxel que no cae sobre el auto',{diseno:d.id,c,f});continue;}const hondo=h.distance-AFUERA;
  if(h.object.userData.k==='pintura'){if(Math.abs(hondo)>RAS)falla('un píxel tapado por otra parte de la carrocería',{diseno:d.id,c,f,m:+hondo.toFixed(3)});}
  else if(hondo<-RAS)falla('un píxel que cae sobre otra cosa ('+h.object.userData.k+')',{diseno:d.id,c,f,m:+hondo.toFixed(3)});/* (lo pegado a la carrocería —a RAS— se pinta encima) */}
 if(sinLugar>MUESTRA*.05)falla('píxeles pintables que ningún triángulo cubre',{diseno:d.id,sinLugar});
 // (guardar y volver; fuera de la carrocería no se pinta)
 const G=vacio(S.cols,S.rows);for(let k=0;k<60;k++){const i=pint[Math.floor(azar()*pint.length)];pintar(G,i%S.cols,Math.floor(i/S.cols),1+Math.floor(azar()*(GRAFITI.paleta.length-1)),S.mascara);}
 const fuera=S.mascara.findIndex(x=>!x);if(pintar(G,fuera%S.cols,Math.floor(fuera/S.cols),3,S.mascara))falla('se puede pintar fuera de la carrocería',{diseno:d.id});
 const R=deTexto(aTexto(G),S.cols,S.rows);if(!R||R.d.some((x,k)=>x!==G.d[k]))falla('lo pintado no vuelve igual',{diseno:d.id});
 filas.push(`${d.nombre} ${S.pintables} px (${Math.round(cubre*100)} %)`);}
// (EL PÍXEL DE 1 CM —2026-12-10—: la piel es la de 5 cm ampliada —celdas de POR × POR—, y lo guardado a 5 cm en un navegador se lee ampliado:
// cada píxel viejo, un cuadro, en su lugar)
let migra='—';{const {calcasAuto,CALCAS}=await import('../../src/lib/calcas3d.js'),{POR}=await import('../../src/engine/grafiti.js'),S=pielDeAuto('sedan');
 if(S.cols%POR||S.rows%POR)falla('la piel no es un número entero de celdas',{cols:S.cols,rows:S.rows});
 const oc=S.cols/POR,or=S.rows/POR,v=vacio(oc,or);let k0=-1;for(let f=0;f<or&&k0<0;f++)for(let c=0;c<oc;c++){const i=(f*POR+2)*S.cols+c*POR+2;if(S.mascara[i]){k0=f*oc+c;break;}}
 if(k0>=0){v.d[k0]=3;const P={[CALCAS.parte]:aTexto(v)},C=calcasAuto('sedan',P,{grilla:false}),g=P[CALCAS.parte],F=Math.floor(k0/oc),Cc=k0%oc;let n=0;for(let y=0;y<POR;y++)for(let x=0;x<POR;x++)if(g.d[(F*POR+y)*S.cols+Cc*POR+x]===3)n++;
  const fuera=[...g.d].filter(x=>x===3).length-n;if(g.cols!==S.cols||!(n>=1)||fuera)falla('lo pintado a 5 cm no se lee ampliado en la piel de 1 cm',{n,fuera});migra=`un píxel de 5 cm guardado → ${n} de 1 cm en su celda`;C.dispose();}}
console.log(`  densidad: píxel de ${PIEL.px*100} cm en celdas de ${PIEL.celda*100} cm · ${migra}`);
console.log(`pintura de autos · la piel: ${med.pixeles} píxeles pintables en ${DISENOS.length} diseños (${med.probados} probados con su rayo) · ${filas.join(' · ')}`);
console.log(`fallas: ${[...fallas.values()].reduce((a,f)=>a+f.n,0)}`);for(const [k,f] of fallas)console.log(`  ${f.n}\t${k}\n${f.ej.map(e=>'        '+JSON.stringify(e)).join('\n')}`);
process.exit(fallas.size?1:0);
