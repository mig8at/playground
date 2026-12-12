import {createRouter,createWebHistory} from 'vue-router';
import {ciudadDe} from './engine/lugares.js';

// MYCITY (2026-11-22, Miguel: «quitemos todo lo de policías y ladrones para trabajar solamente en mycity»). El juego de
// policías y ladrones y su entrada (salas, bandos, perfil) quedaron en before/; el método de trabajo —las pruebas del 2D,
// el probador y el calibrador por consola— sigue en harness/pruebas/.
//  · / : la entrada: el país y la ciudad (engine/lugares.js);
//  · /ciudad : la ciudad para caminar (?lugar=bogota; ?ciudad= y ?jugadores= cambian la semilla y el tamaño). /juego y
//    /demo, las rutas de antes, llevan a /ciudad con lo que traigan.
// (2026-12-05: /trafico y los /prototipo-* de personajes y ropa se borraron con lo suyo: un enlace viejo lleva a /)
const router=createRouter({
 history:createWebHistory(),
 routes:[
  {path:'/',name:'inicio',component:()=>import('./views/InicioView.vue'),meta:{title:'mycity'}},
  {path:'/inicio',redirect:to=>({path:'/',query:to.query})},
  {path:'/ciudad',name:'ciudad',component:()=>import('./views/DemoView.vue'),meta:{title:'La ciudad'}},
  {path:'/juego',redirect:to=>({path:'/ciudad',query:to.query})},
  {path:'/demo',redirect:to=>({path:'/ciudad',query:to.query})},
  // (LA CIUDAD POR SU NOMBRE —2026-12-12, Miguel: «/colombia/bogota?x=34&y=657&z=45, para ubicar el personaje rápido; así, si recargo,
  //  está en el lugar»—: /<país>/<ciudad> es /ciudad?lugar=<ciudad>; x e y, el lugar en el plano —en metros, el x y el z del mundo 3D—; z, la
  //  altura de los pies; r, hacia dónde mira, en grados. La ciudad las escribe sola mientras se camina —views/demo/carga.js—. Un país o
  //  una ciudad que no existe lleva a la entrada)
  {path:'/:pais/:lugar',name:'lugar',component:()=>import('./views/DemoView.vue'),meta:{title:'La ciudad'},beforeEnter:to=>{const c=ciudadDe(to.params.lugar);return c&&c.pais.id===to.params.pais?true:{path:'/'};}},
  // (sin las vistas de laboratorio desde el 2026-12-11, Miguel: «borrar todo el código viejo y en desuso»: /plano, /mesa, /cuartos, /autos,
  // /fachadas y /catalogo —y /linterna, que llevaba a la mesa—; lo que sigue en git. Cualquier otra ruta va a la entrada)
  {path:'/:resto(.*)*',redirect:'/'},
 ],
});
// (el nombre que se ve: mycity, 2026-11-22, Miguel: «se me ocurre que se va a llamar mycity por el momento»)
router.afterEach(to=>{document.title=to.meta.title&&to.meta.title!=='mycity'?`${to.meta.title} · mycity`:'mycity';});
export default router;
