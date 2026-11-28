// ENCIMA DE UN VEHÍCULO, fuera de la vista (cortado de DemoView.vue con harness/cortar-bloque.mjs, 2026-11-28).
// crearEncima(X): X es lo que la vista le presta —cada X.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.


export function crearEncima(X){
// ENCIMA DE UN VEHÍCULO (2026-11-27, Miguel: «empecemos con las colisiones… si me subo a un bus y me quedo quieto, el bus debería
// arrastrarme, como que yo quedo encima»): los vehículos son cajas sólidas con techo (engine/trafico.js blocks, sobre, alLado). Parado o
// saltando sobre un techo, el jugador va guardado en el marco del vehículo —su lugar en él y el rumbo—, y en cada cuadro vuelve a ese lugar
// con el vehículo donde quedó: el vehículo lo lleva, y si gira, la vista gira con él. Caminar encima mueve ese lugar; salirse del borde lo deja
// caer. Para subirse: pegado al costado de uno con techo a no más de 3,3 m, E (o R si E ya hace otra cosa) «Subirse al techo».
let encima=null;// {v, lx, lz (su lugar en el vehículo), yaw, top}
function llevarEncima(){if(!encima)return;const {v}=encima;if(!X.traffic?.vehicles.includes(v)){encima=null;return;}const s=Math.sin(v.yaw),c=Math.cos(v.yaw),nx=v.x+encima.lx*c+encima.lz*s,nz=v.z-encima.lx*s+encima.lz*c;
 if(Math.hypot(nx-X.player.x,nz-X.player.z)>4){encima=null;return;}/* (el vehículo reapareció lejos: el jugador se queda y cae) */
 X.player.x=nx;X.player.z=nz;const top=(v.y||0)+v.alto;if(X.player.ground)X.player.feet=top;else X.player.feet+=top-encima.top;encima.top=top;
 let dy=v.yaw-encima.yaw;dy-=Math.round(dy/(2*Math.PI))*2*Math.PI;encima.yaw=v.yaw;if(dy){X.euler.setFromQuaternion(X.camera.quaternion,'YXZ');X.euler.y+=dy;X.camera.quaternion.setFromEuler(X.euler);}}
function guardarEncima(t){if(!t){encima=null;return;}const v=t.v,s=Math.sin(v.yaw),c=Math.cos(v.yaw),rx=X.player.x-v.x,rz=X.player.z-v.z;encima={v,lx:rx*c-rz*s,lz:rx*s+rz*c,yaw:v.yaw,top:t.y};}
function trepar(t){if(!t)return;X.player.x=t.x;X.player.z=t.z;X.player.feet=t.y;X.player.vy=0;X.player.vx=X.player.vz=0;X.player.ground=true;guardarEncima({v:t.v,y:t.y});X.accionCerca=null;X.accionReloj=0;}
 return {llevarEncima,guardarEncima,trepar,get encima(){return encima;}};}
