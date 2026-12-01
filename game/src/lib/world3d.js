/* La ciudad del generador en 3D, para caminarla en primera persona (/demo).
   Lee la misma grilla que juega el motor (City.generate): cada casilla mide CELL metros. Lo sólido son edificios y muros,
   lo techado son los interiores (cuartos, pasillos, salones, bóvedas, puertas) y lo abierto son calles, plazas y patios.
   Todo se arma en pocas mallas (una por material) y el mobiliario con instancias, así una ciudad de 8 contra 8 anda
   liviana. Nada de esto cambia las reglas: es sólo cómo se ve. */
import * as THREE from 'three';
import {City} from '../engine/index.js';
import {CALLE,CIRCULACION,MANSARDA} from '../engine/medidas.js';
import {alturaMansarda} from '../engine/techos.js';
import {adMaterials,setAdsNight} from './ads3d.js';
import {STYLES,buildDowntown,LOWPOLY} from './downtown3d.js';
import {facadeStyle} from '../engine/fachada.js';
import {CIVIC,CIVIC_ORDER,buildCivic} from './civic3d.js';
import {liftFor} from './sitting3d.js';
import {plantInstances} from './nature3d.js';
import {buildTown,buildCabins} from './town3d.js';
import {OBJETOS,placeParts,partsMesh,kitModel} from './objetos3d.js';
import {celdasDePiso,huecosDePiso,cuartosVisibles} from '../engine/cuartos-visibles.js';
import {VISIBLES_CALLE} from '../engine/visibles.js';
import {conCapa,etiquetar} from './capas3d.js';
import {crearCatalogo} from './piezas3d.js';
import {crearVeredas} from './mundo/veredas.js';
import {crearPintura} from './mundo/pintura.js';
import {crearToldos} from './mundo/toldos.js';
import {crearMobiliario} from './mundo/mobiliario.js';
import {crearPublicidad} from './mundo/publicidad.js';
import {crearEdificios} from './mundo/edificios.js';
import {crearPeatones} from './mundo/peatones.js';
import {crearLetreros} from './mundo/letreros.js';
import {crearNombres} from './mundo/nombres.js';
import {crearTechos} from './mundo/techos.js';
import {crearConsultas} from './mundo/consultas.js';
// (los cuartos por portales en los interiores —updateInteriors—: apagable para comparar)
export const CUARTOS={on:true};

const K=City.K;
// Metros por casilla en el 3D (el motor 2D razona en casillas: esto no lo toca). Con 4, una calle de una casilla dejaba
// 2 m de calzada (un solo sentido); con 6, veredas de 1 m y 4 m de calzada: doble vía.
export const CELL=6;
export const FLOOR=3;      // alto de un piso
export const CEIL=2.9;     // cielo raso de los interiores
export const EYE=1.65;     // altura de los ojos
const CURB=.15,SUB=6,SW=CELL/SUB; // vereda: alto y ancho (1 m: un sexto de casilla)

const OPEN=new Set([K.street,K.avenue,K.alley,K.plaza,K.courtyard,K.kiosk]);
const ROOF=new Set([K.floor,K.door,K.room,K.hall,K.vault]);
const isSolid=k=>k>=K.SOLID&&k!==K.kiosk;
const DIRS=[[1,0],[-1,0],[0,1],[0,-1]];

// Con el «Downtown City MegaKit» cargado, los edificios se arman con sus piezas y son huecos por dentro (downtown3d.js).
// Sin él quedan las fachadas propias, guiadas por el «Ultimate Textured Building Pack» de Quaternius: paleta apagada con carácter (menta, verde azulado, lavanda, pizarra, ladrillo, terracota, crema, carbón),
// molduras blancas en relieve (remate de azotea, franja entre pisos, alféizar y dintel, esquinas) y dos ventanas
// angostas por vano. Todo sale de la grilla y la semilla de la ciudad.
const TINTS=['#8fc4b3','#6aa39a','#9a94cc','#6c86b3','#b9603f','#cf8457','#e6d9bb','#4a4f57','#ecebe6','#c99398','#3f4f78','#d8b45a'];
const SITE_TINT='#e9d9a8',STATION_TINT='#7f9cc0';
// Tonos de revoque para el estilo «piedra» de los edificios armados con piezas (multiplican su textura clara).
// Nombres de edificios (se combinan con Edificio, Torre, Residencias o Casa).
const BUILDING_NAMES=['Las Palmas','El Prado','San Andrés','Bolívar','Santander','La Esperanza','Los Andes','El Dorado','Miramar','La Colina',
 'Santa Fe','Caribe','Monserrate','La Sabana','Los Almendros','El Retiro','Alameda','La Candelaria','El Faro','Mirador','Las Brisas','La Aurora',
 'San Martín','Nariño','Granada','Castilla','La Floresta','Porvenir','El Sol','Altamira','Bella Vista','Los Pinos','Primavera','La Ceiba','El Bosque',
 'Guadalupe','Victoria','Atlántico','Cristal','Esmeralda','Las Acacias','El Lago','Los Cerezos','Montecarlo','La Estrella','Cordillera','San José',
 'Colonial','Del Mar','La Fuente','Los Robles','El Mirador','Paraíso','Real','La Palma','Oriente','Occidente','Central','Panorama','Las Gaviotas',
 'Rosales','La Quinta','Puerta del Sol','Torreón','Los Olivos','Majestic','Imperial','Continental','Metropolitano','Avenida','Parque Real','Sevilla',
 'Valencia','Córdoba','Toledo','Galicia','Navarra','Aragón','Andalucía','Murillo','Velázquez','Goya','Picasso','Obregón','Botero','Cartagena',
 'Popayán','Tunja','Neiva','Pasto','Ibagué','Armenia','Pereira','Manizales','Girardot','Honda','Mompox','Villa de Leyva','Barichara','Salento'];
// Colores de los edificios armados con piezas, por estilo: el ladrillo se pinta (su textura pasa a gris claro y se tiñe),
// la piedra va en pasteles y el metal en tonos oscuros. null = el color natural del material. Sólo se tiñen las paredes
// (PAINT_ON): molduras, cornisas, columnas y marcos quedan claros para que contrasten, como en el estilo del paquete.
const BRICK_PAINTS=[null,null,'#7fb3a6','#6b8fb8','#a59ad1','#d9b45a','#e3a3a0','#8aa66a','#d98c5f','#c4c4c4','#5f9ea0'];
const PAINTS={ladrillo:BRICK_PAINTS,claro:BRICK_PAINTS,piedra:['#f4e9d4','#ecd2c2','#d5e6db','#dcd8ec','#f3e0ae','#e6e6e6','#cfe0ea','#f2c9b8','#c9e3c4'],
 metal:[null,'#3f4f78','#4a4f57','#3e5e4e','#6b4a5e','#2f5f73']};
const PAINT_ON={ladrillo:['MI_RedBrick','MI_RedBrick_Pale'],claro:['MI_RedBrick','MI_RedBrick_Pale'],piedra:['MI_Trim'],metal:['MI_Trim_Dark']};
const STONE_TINTS=['#f4e9d4','#ecd2c2','#d5e6db','#dcd8ec','#f3e0ae','#e6e6e6','#cfe0ea'];
// Las ventanas de la textura y su relieve en 3D comparten estas medidas (fracciones del vano y metros sobre el piso).
const WIN={at:[.297,.703],w:.875,bottom:.84,top:2.44};

function rng(seed){let n=seed>>>0;return()=>{n+=0x6D2B79F5;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
const lighten=(hex,f=.55)=>{const c=new THREE.Color(hex).lerp(new THREE.Color('#ffffff'),f);return [c.r,c.g,c.b];};
function hash(x,y,s=0){let h=Math.imul(x|0,374761393)+Math.imul(y|0,668265263)+Math.imul(s|0,1274126177);h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296;}

// ---------- Texturas dibujadas en canvas (una sola vez por página) ----------
function canvasTexture(w,h,draw,{srgb=true}={}){
 const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
 const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;
}
function speckle(g,w,h,n,colors,r,size=2){for(let i=0;i<n;i++){g.fillStyle=colors[Math.floor(r()*colors.length)];g.fillRect(r()*w,r()*h,size*r()+.5,size*r()+.5);}}

// Una fachada de 4×4 vanos (un vano = una casilla de ancho y un piso de alto), con ventanas que varían.
// La de noche es su máscara de luz: algunas ventanas encendidas.
function facadePair(wall,seed){
 const r=rng(seed),B=128,lit=[],PX=B/CELL,PY=B/FLOOR;
 const wx=WIN.at.map(f=>f*B-WIN.w*PX/2),ww=WIN.w*PX,wy=B-WIN.top*PY,wh=(WIN.top-WIN.bottom)*PY;
 const day=canvasTexture(512,512,g=>{
  g.fillStyle=wall;g.fillRect(0,0,512,512);speckle(g,512,512,3000,['rgba(0,0,0,.045)','rgba(255,255,255,.06)'],r,3);
  for(let by=0;by<4;by++)for(let bx=0;bx<4;bx++){
   const x=bx*B,y=by*B,curtain=r()<.5;
   for(const [k,ox] of wx.entries()){
    const X=x+ox,Y=y+wy;
    g.fillStyle='rgba(0,0,0,.22)';g.fillRect(X-2,Y-2,ww+4,wh+4);                       // hueco (sombra del marco)
    const gl=g.createLinearGradient(0,Y,0,Y+wh);gl.addColorStop(0,'#45607a');gl.addColorStop(1,'#1d2836');g.fillStyle=gl;g.fillRect(X,Y,ww,wh);
    g.fillStyle='rgba(255,255,255,.12)';g.beginPath();g.moveTo(X,Y+wh*.6);g.lineTo(X+ww*.7,Y);g.lineTo(X+ww,Y);g.lineTo(X,Y+wh*.95);g.fill();
    if(curtain&&k===(by+bx)%2){g.fillStyle=['#efe6d2','#d9c6a8','#cfd8dd','#e6c9c3'][Math.floor(r()*4)];g.globalAlpha=.9;g.fillRect(X,Y,ww*.45,wh);g.globalAlpha=1;}
    g.fillStyle='#f1eee6';g.fillRect(X-3,Y-3,ww+6,3);g.fillRect(X-3,Y+wh,ww+6,3);g.fillRect(X-3,Y,3,wh);g.fillRect(X+ww,Y,3,wh);   // marco
    g.fillRect(X+ww/2-1.5,Y,3,wh);g.fillRect(X,Y+wh*.35,ww,3);                                                                // cruz
    lit.push(r()<.34?['#ffd28a','#ffe1a8','#ffc778','#fff1c9'][Math.floor(r()*4)]:null);
   }
  }
 });
 const night=canvasTexture(512,512,g=>{
  g.fillStyle='#000';g.fillRect(0,0,512,512);
  lit.forEach((c,i)=>{if(!c)return;const b=Math.floor(i/2),x=(b%4)*B+wx[i%2],y=Math.floor(b/4)*B+wy;g.fillStyle=c;g.fillRect(x,y,ww,wh);g.fillStyle='rgba(0,0,0,.4)';g.fillRect(x+ww/2-1.5,y,3,wh);g.fillRect(x,y+wh*.35,ww,3);});
 });
 return {day,night};
}
// Planta baja: locales con vidriera y letrero, o persiana cerrada. 4 vanos de ancho, un piso de alto.
function storefrontPair(wall,seed){
 const r=rng(seed),B=128,lit=[];
 const day=canvasTexture(512,128,g=>{
  g.fillStyle=wall;g.fillRect(0,0,512,128);speckle(g,512,128,700,['rgba(0,0,0,.06)','rgba(255,255,255,.08)'],r,3);
  g.fillStyle='rgba(0,0,0,.25)';g.fillRect(0,120,512,8);                          // zócalo
  for(let bx=0;bx<4;bx++){
   const x=bx*B,kind=r();
   g.fillStyle='rgba(30,32,36,.55)';g.fillRect(x+6,6,B-12,24);g.fillStyle='rgba(255,255,255,.18)';g.fillRect(x+6,6,B-12,2);   // franja del letrero
   if(kind<.3){g.fillStyle='#8d9296';g.fillRect(x+10,36,B-20,84);g.fillStyle='rgba(0,0,0,.18)';for(let y=40;y<120;y+=6)g.fillRect(x+10,y,B-20,2);lit.push(null);}
   else{const gl=g.createLinearGradient(0,36,0,120);gl.addColorStop(0,'#5a7385');gl.addColorStop(1,'#26323b');g.fillStyle=gl;g.fillRect(x+10,36,B-20,84);
    g.fillStyle='rgba(255,255,255,.12)';g.beginPath();g.moveTo(x+10,110);g.lineTo(x+70,36);g.lineTo(x+92,36);g.lineTo(x+10,120);g.fill();
    g.fillStyle='rgba(240,240,235,.8)';g.fillRect(x+B/2-2,36,4,84);lit.push(r()<.6?['#ffe3a6','#d9f0ff','#ffd08a'][Math.floor(r()*3)]:null);}
  }
 });
 const night=canvasTexture(512,128,g=>{g.fillStyle='#000';g.fillRect(0,0,512,128);lit.forEach((c,i)=>{if(c){g.fillStyle=c;g.fillRect(i*B+10,36,B-20,84);}});});
 return {day,night};
}

// Locales de barrio: el letrero va sobre la vidriera, letras claras sobre una tabla de color.
const SHOPS=[['Panadería','#b5523e'],['Farmacia','#2e7d5b'],['Barbería','#2f3437'],['Librería','#3f4f78'],['Ferretería','#c9772f'],
 ['Café','#5b3a29'],['Frutería','#5e8f3a'],['Papelería','#7b4e7e'],['Zapatería','#8a3b3b'],['Droguería','#2a6f8f']];
let shopCache=null;
function shopMaterials(){
 if(shopCache)return shopCache;
 shopCache=SHOPS.map(([name,bg])=>{const t=canvasTexture(512,104,g=>{g.fillStyle=bg;g.fillRect(0,0,512,104);g.fillStyle='rgba(255,255,255,.18)';g.fillRect(0,0,512,6);
  g.fillStyle='#fbf6e8';g.font='italic 700 62px Georgia,"Times New Roman",serif';g.textAlign='center';g.textBaseline='middle';g.fillText(name,256,56,470);});
  t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;return new THREE.MeshStandardMaterial({map:t,emissiveMap:t,emissive:0x000000,roughness:.6});});
 return shopCache;
}
const shopPlane=()=>new THREE.PlaneGeometry(2.6,.53);

let shared=null;
function sharedMaterials(){
 if(shared)return shared;
 const r=rng(99),std=(o)=>new THREE.MeshStandardMaterial({roughness:.92,metalness:0,...o});
 const asphalt=canvasTexture(256,256,g=>{g.fillStyle='#55595c';g.fillRect(0,0,256,256);speckle(g,256,256,5000,['#4a4e51','#62676a','#5c6063','#45494b'],r,2);
  g.strokeStyle='rgba(30,30,30,.35)';g.lineWidth=1.2;for(let i=0;i<4;i++){g.beginPath();let x=r()*256,y=r()*256;g.moveTo(x,y);for(let j=0;j<6;j++){x+=(r()-.5)*40;y+=(r()-.5)*40;g.lineTo(x,y);}g.stroke();}});
 const paving=canvasTexture(256,256,g=>{g.fillStyle='#cdc3ae';g.fillRect(0,0,256,256);for(let y=0;y<8;y++)for(let x=0;x<8;x++){g.fillStyle=`hsl(38,${18+r()*10}%,${70+r()*8}%)`;g.fillRect(x*32+(y%2)*16+1,y*32+1,30,30);}speckle(g,256,256,1500,['rgba(0,0,0,.06)'],r,2);});
 const grass=canvasTexture(256,256,g=>{g.fillStyle='#6f9a4a';g.fillRect(0,0,256,256);speckle(g,256,256,9000,['#638d41','#7aa653','#5a8239','#86b15e'],r,3);for(let i=0;i<14;i++){g.fillStyle='rgba(255,255,255,.05)';g.beginPath();g.ellipse(r()*256,r()*256,20+r()*20,12+r()*10,r()*3,0,7);g.fill();}});
 const court=canvasTexture(256,256,g=>{g.fillStyle='#8f9a6f';g.fillRect(0,0,256,256);speckle(g,256,256,6000,['#7f8c5f','#a0ab7c','#899463','#97a46f'],r,3);for(let i=0;i<10;i++){g.fillStyle=`hsl(40,14%,${62+r()*10}%)`;g.beginPath();g.ellipse(r()*256,r()*256,14+r()*10,10+r()*8,r()*3,0,7);g.fill();}});
 const sidewalk=canvasTexture(128,128,g=>{g.fillStyle='#c9c5bc';g.fillRect(0,0,128,128);speckle(g,128,128,900,['rgba(0,0,0,.07)','rgba(255,255,255,.1)'],r,2);g.fillStyle='rgba(0,0,0,.16)';for(let i=0;i<128;i+=32){g.fillRect(i,0,1.5,128);g.fillRect(0,i,128,1.5);}});
 const roof=canvasTexture(256,256,g=>{g.fillStyle='#5a5e64';g.fillRect(0,0,256,256);speckle(g,256,256,6000,['#50545a','#686c72','#474a50'],r,2);});
 const plaster=canvasTexture(256,256,g=>{g.fillStyle='#ede6da';g.fillRect(0,0,256,256);speckle(g,256,256,1800,['rgba(0,0,0,.04)','rgba(255,255,255,.12)'],r,4);g.fillStyle='rgba(0,0,0,.12)';g.fillRect(0,236,256,20);});
 // Primero un fondo de madera: las tablas de cada fila arrancan corridas y antes dejaban huecos sin pintar (se veían negros).
 const wood=canvasTexture(256,256,g=>{g.fillStyle='#a87d52';g.fillRect(0,0,256,256);for(let y=0;y<8;y++){const off=r()*256;for(let x=-1;x<2;x++){g.fillStyle=`hsl(30,${38+r()*10}%,${42+r()*10}%)`;g.fillRect(off+x*256*.7,y*32,256*.7,32);}g.fillStyle='rgba(0,0,0,.35)';g.fillRect(0,y*32,256,1.5);}speckle(g,256,256,2500,['rgba(0,0,0,.06)','rgba(255,255,255,.04)'],r,3);});
 const tile=canvasTexture(256,256,g=>{for(let y=0;y<4;y++)for(let x=0;x<4;x++){g.fillStyle=(x+y)%2?'#d8d1c1':'#efe9dd';g.fillRect(x*64,y*64,64,64);}g.fillStyle='rgba(0,0,0,.12)';for(let i=0;i<256;i+=64){g.fillRect(i,0,1.5,256);g.fillRect(0,i,256,1.5);}});
 const vault=canvasTexture(256,256,g=>{g.fillStyle='#8f8a7d';g.fillRect(0,0,256,256);for(let y=0;y<4;y++)for(let x=0;x<4;x++){g.fillStyle=`hsl(45,${10+r()*8}%,${50+r()*8}%)`;g.fillRect(x*64+2,y*64+2,60,60);g.fillStyle='rgba(0,0,0,.35)';for(const [a,b] of [[8,8],[54,8],[8,54],[54,54]])g.fillRect(x*64+a,y*64+b,3,3);}});
 const ceiling=canvasTexture(128,128,g=>{g.fillStyle='#f3f0ea';g.fillRect(0,0,128,128);speckle(g,128,128,400,['rgba(0,0,0,.04)'],r,3);});
 const awning=canvasTexture(128,64,g=>{for(let i=0;i<4;i++){g.fillStyle=i%2?'#ffffff':'#e8e2d6';g.fillRect(i*32,0,32,64);}g.fillStyle='rgba(0,0,0,.12)';g.fillRect(0,52,128,12);});
 const pool=canvasTexture(128,128,g=>{const gr=g.createRadialGradient(64,64,0,64,64,64);gr.addColorStop(0,'rgba(255,214,150,.85)');gr.addColorStop(.5,'rgba(255,200,120,.3)');gr.addColorStop(1,'rgba(255,190,110,0)');g.fillStyle=gr;g.fillRect(0,0,128,128);});
 const T=(tex,color,o={})=>LOWPOLY.on?{color,flatShading:true,...o}:{map:tex,...o};
 shared={
  // (LOWPOLY, 2026-10-16: el suelo y lo de la grilla vieja, en colores planos con caras planas; sin las texturas con ruido)
  asphalt:std(T(asphalt,'#5d6266',{vertexColors:true})),paving:std(T(paving,'#dccfb4')),grass:std(T(grass,'#86b85a',{roughness:1})),court:std(T(court,'#a8b87c')),sidewalk:std(T(sidewalk,'#d6d1c6')),
  roof:std(T(roof,'#9b958d')),plaster:std(T(plaster,'#efe8dc',{vertexColors:true,emissive:'#6f6a61',emissiveIntensity:.35})),wood:std(T(wood,'#b08a5e',{roughness:.7})),tile:std(T(tile,'#e9e4da',{roughness:.5,vertexColors:true})),
  vault:std(T(vault,'#9aa0a4',{roughness:.45,metalness:.4})),ceiling:std(T(ceiling,'#f3efe7',{emissive:'#d8d2c6',emissiveIntensity:.55})),marking:std({vertexColors:true,roughness:.7}),
  pool:new THREE.MeshBasicMaterial({map:pool,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}),
  trim:std({vertexColors:true,roughness:.8}),awning:std(T(awning,'#f2ede2',{vertexColors:true,roughness:.8})),
  facade:new Map(),store:new Map(),
 };
 // Una fachada y una planta baja por color: el color va pintado en la textura, así los vidrios no se tiñen.
 [...TINTS,SITE_TINT,STATION_TINT].forEach((t,i)=>{
  const f=facadePair(t,11+i),s=storefrontPair(t,51+i);
  shared.facade.set(t,std({map:f.day,emissiveMap:f.night,emissive:0x000000}));
  shared.store.set(t,std({map:s.day,emissiveMap:s.night,emissive:0x000000}));
 });
 return shared;
}

// ---------- Geometría: cuadriláteros juntados por material ----------
class Quads{
 constructor(){this.p=[];this.n=[];this.uv=[];this.c=[];this.i=[];}
 // (un triángulo solo —las puntas de la vereda, en abanico—: como add, sin la cuarta punta)
 tri(a,b,c,n,uv,col=[1,1,1]){const k=this.p.length/3;for(const v of [a,b,c]){this.p.push(v[0],v[1],v[2]);this.n.push(n[0],n[1],n[2]);this.c.push(col[0],col[1],col[2]);}this.uv.push(...uv.slice(0,6));this.i.push(k,k+1,k+2);}
 add(a,b,c,d,n,uv,col=[1,1,1]){const k=this.p.length/3;for(const v of [a,b,c,d]){this.p.push(v[0],v[1],v[2]);this.n.push(n[0],n[1],n[2]);this.c.push(col[0],col[1],col[2]);}this.uv.push(...uv);this.i.push(k,k+1,k+2,k,k+2,k+3);}
 // Pared vertical de (x0,z0) a (x1,z1), mirando hacia n (en el plano). u en metros a lo largo, v en metros de alto.
 wall(x0,z0,x1,z1,y0,y1,nx,nz,{us=1,vs=1,uo=0,vo=0,col}={}){
  const tx=nz,tz=-nx;if((x1-x0)*tx+(z1-z0)*tz<0){[x0,x1]=[x1,x0];[z0,z1]=[z1,z0];}
  const u0=(x0*tx+z0*tz)*us+uo,u1=(x1*tx+z1*tz)*us+uo;
  this.add([x0,y0,z0],[x1,y0,z1],[x1,y1,z1],[x0,y1,z0],[nx,0,nz],[u0,y0*vs+vo,u1,y0*vs+vo,u1,y1*vs+vo,u0,y1*vs+vo],col);
 }
 // Piso (hacia arriba) o techo (hacia abajo) de un rectángulo.
 flat(x0,z0,x1,z1,y,up,{us=1,col}={}){
  const uv=[x0*us,z0*us,x0*us,z1*us,x1*us,z1*us,x1*us,z0*us];
  if(up)this.add([x0,y,z0],[x0,y,z1],[x1,y,z1],[x1,y,z0],[0,1,0],uv,col);
  else this.add([x0,y,z0],[x1,y,z0],[x1,y,z1],[x0,y,z1],[0,-1,0],[uv[0],uv[1],uv[6],uv[7],uv[4],uv[5],uv[2],uv[3]],col);
 }
 mesh(material,{cast=true,receive=true}={}){
  if(!this.p.length)return null;const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(this.n,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));g.setIndex(this.i);
  g.computeBoundingSphere();const m=new THREE.Mesh(g,material);m.castShadow=cast;m.receiveShadow=receive;return m;
 }
}

function instanced(group,geo,mat,items,{cast=true}={}){
 if(!items.length)return null;
 const m=new THREE.InstancedMesh(geo,mat,items.length),o=new THREE.Object3D(),c=new THREE.Color();
 // (giro YXZ: primero la inclinación de la pieza y después hacia dónde mira el objeto)
 items.forEach((it,i)=>{o.position.set(it.x,it.y||0,it.z);o.rotation.set(it.rx||0,it.ry||0,it.rz||0,'YXZ');o.scale.set(it.sx??1,it.sy??1,it.sz??1);o.updateMatrix();m.setMatrixAt(i,o.matrix);if(it.color)m.setColorAt(i,c.set(it.color));});
 m.castShadow=cast;m.receiveShadow=true;group.add(m);return m;
}
const base=(geo)=>{geo.computeBoundingBox();geo.translate(0,-geo.boundingBox.min.y,0);return geo;};
// EN BALDOSAS (2026-11-24, Miguel: «debería usarse la menor cantidad de polígonos para dibujar el mapa y la ciudad»): una malla que
// cubre toda la ciudad —los andenes, las escaleras de las azoteas— se dibuja ENTERA en cada cuadro aunque se vea un pedazo: su esfera
// envolvente es la ciudad y el motor nunca la descarta. Medido desde la calle (ciudad 1): 29 mil triángulos de andén y 44 mil de
// escaleras de azotea en cada cuadro, mirando a donde fuera. partirEnBaldosas la corta en mallas de BALDOSA m por lado (cada triángulo,
// a la de su centro) y cada una se descarta sola; mismo material, mismo nombre.
const BALDOSA=48;
function partirEnBaldosas(mesh,lado=BALDOSA){const g=mesh.geometry,P=g.attributes.position,idx=g.index?g.index.array:null,nt=(idx?idx.length:P.count)/3,por=new Map();
 const v=(t,k)=>idx?idx[t*3+k]:t*3+k;
 for(let t=0;t<nt;t++){const a=v(t,0),b=v(t,1),c=v(t,2),x=(P.getX(a)+P.getX(b)+P.getX(c))/3,z=(P.getZ(a)+P.getZ(b)+P.getZ(c))/3,k=Math.floor(x/lado)+','+Math.floor(z/lado);(por.get(k)||por.set(k,[]).get(k)).push(a,b,c);}
 if(por.size<2)return [mesh];
 return [...por.values()].map(ids=>{const s=new THREE.BufferGeometry();for(const [n,at] of Object.entries(g.attributes)){const k=at.itemSize,arr=new at.array.constructor(ids.length*k);ids.forEach((i,j)=>{for(let q=0;q<k;q++)arr[j*k+q]=at.array[i*k+q];});s.setAttribute(n,new THREE.BufferAttribute(arr,k,at.normalized));}
  s.computeBoundingSphere();s.computeBoundingBox();const m=new THREE.Mesh(s,mesh.material);m.name=mesh.name;m.castShadow=mesh.castShadow;m.receiveShadow=mesh.receiveShadow;m.renderOrder=mesh.renderOrder;return m;});}
// (y unas cajas sueltas por toda la ciudad, en una malla por lotes: three.js descarta cada caja por cámara)
function cajasPorLotes(group,geo,mat,items,{cast=true}={}){if(!items.length)return null;geo.computeBoundingBox();const bm=new THREE.BatchedMesh(items.length,geo.attributes.position.count,geo.index?geo.index.count:0,mat),gid=bm.addGeometry(geo),o=new THREE.Object3D(),c=new THREE.Color();
 for(const it of items){const i=bm.addInstance(gid);o.position.set(it.x,it.y||0,it.z);o.rotation.set(it.rx||0,it.ry||0,it.rz||0,'YXZ');o.scale.set(it.sx??1,it.sy??1,it.sz??1);o.updateMatrix();bm.setMatrixAt(i,o.matrix);if(it.color)bm.setColorAt(i,c.set(it.color));}
 bm.castShadow=cast;bm.receiveShadow=true;group.add(bm);return bm;}

function signTexture(text,bg,fg){
 return canvasTexture(512,128,g=>{g.fillStyle=bg;g.fillRect(0,0,512,128);g.strokeStyle='rgba(255,255,255,.6)';g.lineWidth=6;g.strokeRect(8,8,496,112);
  g.fillStyle=fg;g.font='700 64px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(text.toUpperCase(),256,68,470);});
}

// ---------- La ciudad ----------
// plan: el plano por etapas (engine/blueprint.js). Con él, los edificios salen del plano (town3d.js) y no de la grilla.
// vacio (opcional, Uint8Array W×H): casillas donde no se dibuja nada (ni piso ni mobiliario). Lo usan los barrios de
// la isla (barrios3d.js), que se arman con este mismo código en un marco local que cubre también calles y otros escalones.
// barrio (los barrios residenciales de la isla): los parques son jardines (pasto entero, sin senderos ni fuente, con
// árboles, arbustos y faroles) y las fachadas van sin publicidad.
// (tiempos de armado por sección, para revisar desde la consola; cuestan nada)
export const WORLD_TIMES={t:0,p:0,s:{},runs:[],start(){this.s={};this.runs.push(this.s);this.cur=null;this.t=this.p=performance.now();},lap(n){const t=performance.now();this.s[this.cur||'inicio']=(this.s[this.cur||'inicio']||0)+Math.round(t-this.p);this.cur=n;this.p=t;}};
// arboles: false deja la ciudad sin árboles ni arbustos (2026-10-15: la ciudad limpia, sólo calles y edificios).
// mobiliario: false deja afuera lo que esta función ponía por su cuenta —faroles, bancas, papeleras, hidrantes, mupis,
// kioscos, árboles y las cebras pintadas—: con el plano lo pone su equipamiento y su vegetación (plano3d.js, el contrato).
// solo (opcional, Set de lotes): se arman sólo esos edificios; los demás siguen en el plano —sus medianeras, sus alturas— pero no se
// dibujan. Lo usa el estudio de DemoView (2026-11-24, Miguel: «un editor limpio donde se está trabajando solo ese edificio»).
export function buildWorld(map,{downtown=null,nature=null,furniture=null,vehicle=null,plan=null,vacio=null,barrio=false,arboles=true,mobiliario=true,solo=null}={}){
 WORLD_TIMES.start();
 const M=sharedMaterials(),S=CELL,{W,H}=map,group=new THREE.Group(),own=[];
 // (las capas —capas3d.js, 2026-11-26: «poder desarmar la ciudad»—: lo que se agrega al mundo lleva la capa del tramo del armado)
 const capa=conCapa(group);capa('edificios:estructura');
 // En 3D las avenidas van sin kioscos (en el motor siguen: cortan la vista y son parte del equilibrio medido).
 // Con ellos un carril quedaba cortado y el tráfico, al esquivarlos por el carril contrario, se trancaba.
 // Sólo los de las avenidas: los de las plazas siguen (y en un parque son arboledas).
 const onAvenue=i=>{const x=i%W,y=(i-x)/W;return DIRS.some(([dx,dy])=>{const nx=x+dx,ny=y+dy;return nx>=0&&ny>=0&&nx<W&&ny<H&&map.kind[ny*W+nx]===K.avenue;});};
 const kind=map.kind.map((k,i)=>k===K.kiosk&&onAvenue(i)?K.avenue:k);
 // Con el plano: lo construido son las casillas de sus lotes y los patios de manzana quedan abiertos (los cuartos y las
 // puertas del motor no se dibujan: adentro manda el plano).
 if(plan){for(const L of plan.lots)for(const p of L.parts)for(let y=p.y/CELL;y<(p.y+p.h)/CELL;y++)for(let x=p.x/CELL;x<(p.x+p.w)/CELL;x++)kind[y*W+x]=K.building;
  for(const c of plan.courts)for(let y=c.y0;y<=c.y1;y++)for(let x=c.x0;x<=c.x1;x++)kind[y*W+x]=K.courtyard;}
 // Las salidas de la isla (etapa 9): la casilla del muro por donde sale una avenida es calle, así la carrera sigue sin
 // un andén atravesado; afuera de esa casilla no hay nada construido (la vereda no la cierra). exits va al tráfico.
 const exits=[],exitOut=new Set();
 for(const r of plan?.isla?.carreteras||[]){if(!r.desde||!r.puntos)continue;const g=plan.isla.gates.find(q=>q.x===r.desde[0]&&q.y===r.desde[1]&&q.dir)||plan.isla.gates.find(q=>q.x===r.desde[0]&&q.y===r.desde[1]);if(!g?.dir)continue;// (2026-10-16, medido sin pantalla: una casilla del muro puede tener dos salidas —la de a pie, sin dirección, y la de la calle—; con la primera, la ciudad 2 no se armaba)
  // Una avenida (ancho 12 m) abre las dos casillas del muro; desde 2026-10-15 la salida trae sus casillas (g.cells: 2 en
  // una calle de 12 m, 3 en una avenida de 18).
  const av=g.cells?g.ancho>=3:r.ancho===12,cells=g.cells||(av?[[g.x,g.y],g.dir[0]?[g.x,g.y+1]:[g.x+1,g.y]]:[[g.x,g.y]]);
  for(const [cx,cy] of cells){kind[cy*W+cx]=av?K.avenue:K.street;exitOut.add((cx+g.dir[0])+','+(cy+g.dir[1]));}
  exits.push({gate:[g.x,g.y],cells,dir:g.dir,ancho:r.ancho||6,P:r.puntos.map(p=>[p.x,p.z]),H:r.puntos.map(p=>p.h),rot:r.rotonda||null});}
 // Parques (opción del generador): pasto con senderos por el borde y por el medio, arboledas, fuente, bancas y faroles.
 const parkOf=new Int16Array(W*H).fill(-1);(map.parks||[]).forEach((b,i)=>{for(let y=b.y0;y<=b.y1;y++)for(let x=b.x0;x<=b.x1;x++)parkOf[y*W+x]=i;});
 const pathCell=barrio?()=>false:(x,y)=>{const b=map.parks[parkOf[y*W+x]],mx=Math.floor((b.x0+b.x1)/2),my=Math.floor((b.y0+b.y1)/2);return x===b.x0||x===b.x1||y===b.y0||y===b.y1||x===mx||y===my;};
 const at=(x,y)=>x<0||y<0||x>=W||y>=H?K.border:kind[y*W+x];
 const same=(a,b)=>a.x0===b.x0&&a.y0===b.y0&&a.x1===b.x1&&a.y1===b.y1;

 // Qué es cada manzana: un objetivo, la comisaría, una casa con cuartos o un edificio. De eso salen su alto y su color.
 const owner=new Int16Array(W*H).fill(-1);
 const blocks=map.blocks.map((b,i)=>{
  for(let y=b.y0;y<=b.y1;y++)for(let x=b.x0;x<=b.x1;x++)owner[y*W+x]=i;
  const site=map.sites.find(s=>same(s.block,b)),station=map.station&&same(map.station.block,b)?map.station:null,house=map.houses.find(h=>same(h,b));
  const r=hash(b.x0,b.y0,map.seed);
  const floors=site?2:station?3:house?{chico:2,mediano:3,alargado:3,grande:4}[house.type]+Math.floor(r*3):3+Math.floor(r*6);
  return {site,station,house,h:floors*FLOOR+.4,tint:site?SITE_TINT:station?STATION_TINT:TINTS[Math.floor(hash(b.x1,b.y1,map.seed)*TINTS.length)],uo:Math.floor(r*4)/4,vo:Math.floor(hash(b.y0,b.x1,7)*4)/4};
 });
 const borderInfo=(x,y)=>{const a=Math.floor(x/3),b=Math.floor(y/3),r=hash(a,b,map.seed+5),tint=TINTS[Math.floor(hash(b,a,3)*TINTS.length)];return {h:(3+Math.floor(r*5))*FLOOR+.4,tint,trim:lighten(tint),uo:Math.floor(r*4)/4,vo:0};};
 for(const b of blocks)b.trim=lighten(b.tint);
 const DEFAULT_INFO={h:FLOOR+.4,tint:TINTS[0],trim:lighten(TINTS[0]),uo:0,vo:0};
 // Lotes: cada manzana se ve como varios edificios, como en el pack de referencia. El borde de la manzana se corta en
 // tramos de 1 a 3 casillas de frente (cada uno con su color, su altura y sus molduras) y el interior se reparte entre
 // los lotes vecinos. Es sólo de fachada y techo: los cuartos y las puertas del juego no cambian. Los objetivos y la
 // comisaría siguen siendo un solo edificio. Todo sale de la semilla.
 const lotOf=new Int32Array(W*H).fill(-1),lots=[];
 // Con el plano: un lote por edificio del plano, con su estilo de fachada, su color, sus pisos y su nombre.
 if(plan)plan.lots.forEach((B,i)=>{const NAMES_=['ladrillo','claro','piedra','metal'],civ=CIVIC[B.type];
  // La fachada (engine/fachada.js): la que trae el plano (B.fachada: variedad por barrio, 2026-10-12; antes era ladrillo
  // en todos, 2026-10-10). Sin ella, ladrillo con una pintura sin repetir la del vecino. Los públicos, la suya.
  const fs=B.fachada&&!civ&&B.type!=='comisaria'&&B.type!=='objetivo'?facadeStyle(B.fachada):null;
  const style='ladrillo',pal=[null,null,null,...PAINTS.ladrillo.filter(Boolean)];
  let pi=Math.floor(hash(i,5,map.seed+61)*pal.length);if(pal[pi]&&lots[i-1]?.paint===pal[pi])pi=(pi+1)%pal.length;
  const tint=TINTS[Math.floor(hash(i,3,map.seed)*TINTS.length)];
  lots.push({type:B.type,floors:B.floors,h:B.floors*FLOOR,style,fs,raise:fs?.raise||0,paint:B.type==='comisaria'?'#3d6fb8':civ?(civ.tint||null):B.type==='objetivo'?'#f4e9d4':fs?fs.paint:pal[pi],upper:0,bname:B.name,
   tint,trim:lighten(tint),uo:0,vo:0,site:B.type==='objetivo'?{name:B.name}:null,station:B.type==='comisaria'?{}:null,civic:civ&&B.type!=='comisaria'?B.type:null});
  for(const p of B.parts)for(let y=p.y/S;y<(p.y+p.h)/S;y++)for(let x=p.x/S;x<(p.x+p.w)/S;x++)lotOf[y*W+x]=i;});
 else map.blocks.forEach((b,i)=>{
  const B=blocks[i],cells=[];for(let y=b.y0;y<=b.y1;y++)for(let x=b.x0;x<=b.x1;x++)cells.push([x,y]);
  if(B.site||B.station){const id=lots.push(B)-1;for(const [x,y] of cells)lotOf[y*W+x]=id;return;}
  const ring=[];for(let x=b.x0;x<=b.x1;x++)ring.push([x,b.y0]);for(let y=b.y0+1;y<=b.y1;y++)ring.push([b.x1,y]);
  if(b.y1>b.y0)for(let x=b.x1-1;x>=b.x0;x--)ring.push([x,b.y1]);if(b.x1>b.x0)for(let y=b.y1-1;y>b.y0;y--)ring.push([b.x0,y]);
  const n=ring.length,start=Math.floor(hash(b.x0,b.y1,map.seed+3)*n);let k=0,prevTint=null;
  while(k<n){
   const [cx,cy]=ring[(start+k)%n],r=hash(cx,cy,map.seed+17),len=1+Math.floor(hash(cy,cx,map.seed+19)*3);
   const base=B.house?{chico:2,mediano:3,alargado:3,grande:4}[B.house.type]-1:2,floors=Math.max(2,base+Math.floor(B.house?r*3:Math.pow(r,1.3)*7));
   let t=Math.floor(hash(cx,cy,map.seed+23)*TINTS.length);if(TINTS[t]===prevTint)t=(t+1)%TINTS.length;prevTint=TINTS[t];
   const id=lots.push({...B,h:floors*FLOOR+.4,tint:TINTS[t],trim:lighten(TINTS[t]),uo:Math.floor(hash(cx,cy,29)*4)/4,vo:Math.floor(hash(cy,cx,31)*4)/4})-1;
   for(let j=0;j<len&&k<n;j++,k++){const [x,y]=ring[(start+k)%n];lotOf[y*W+x]=id;}
  }
  // El interior, al lote del borde más cercano.
  const q=ring.map(([x,y])=>y*W+x);
  for(let h=0;h<q.length;h++){const c=q[h],x=c%W,y=(c-x)/W;for(const [dx,dy] of DIRS){const nx=x+dx,ny=y+dy;if(nx<b.x0||nx>b.x1||ny<b.y0||ny>b.y1||lotOf[ny*W+nx]>=0)continue;lotOf[ny*W+nx]=lotOf[c];q.push(ny*W+nx);}}
 });
 // Con las piezas del MegaKit: cada lote recibe un estilo de fachada y una altura en pisos enteros, y sus casillas
 // (menos las abiertas, como patios) son el interior hueco del edificio. Los objetivos van en piedra blanca y la
 // comisaría en metal, para que se distingan.
 const hollow=new Uint8Array(W*H);
 if(downtown&&plan){for(let i=0;i<W*H;i++)if(lotOf[i]>=0)hollow[i]=1;}
 else if(downtown){const NAMES_=['ladrillo','claro','piedra','metal'];
  // Todos los lotes de una manzana (casas, objetivos, comisaría y los edificios que el mapa no lista como casa).
  lots.forEach((L,i)=>{
   L.style=L.site?'piedra':L.station?'claro':NAMES_[Math.floor(hash(i,7,map.seed+57)*4)];
   L.floors=Math.max(2,Math.round((L.h-.4)/FLOOR));L.h=L.floors*FLOOR;L.upper=Math.floor(hash(i,3,map.seed+59)*STYLES[L.style].upper.length);
   // Un color por edificio (null = el natural del material). Al vecino de al lado (el lote anterior) no le toca el mismo.
   const pal=PAINTS[L.style];let pi=Math.floor(hash(i,5,map.seed+61)*pal.length);if(pal[pi]&&lots[i-1]?.paint===pal[pi])pi=(pi+1)%pal.length;
   // La comisaría, azul (ladrillo pintado, molduras blancas).
   L.paint=L.site?null:L.station?'#3d6fb8':pal[pi];});
  for(let i=0;i<W*H;i++)if(lotOf[i]>=0&&lots[lotOf[i]].style&&!OPEN.has(kind[i])&&kind[i]!==K.border)hollow[i]=1;}
 const info=(x,y)=>{const o=x<0||y<0||x>=W||y>=H?-1:lotOf[y*W+x];return o>=0?lots[o]:at(x,y)===K.border?borderInfo(x,y):DEFAULT_INFO;};

 const Q={};const q=key=>Q[key]||(Q[key]=new Quads());
 // Relieve de las fachadas (cajas con instancias): molduras claras y zócalo oscuro.
 const trims=[],plinths=[],TRIM='#f1eee6',TRIM_ON_LIGHT='#d6d0c2';
 const trimOf=inf=>['#e6d9bb','#ecebe6',SITE_TINT].includes(inf.tint)?TRIM_ON_LIGHT:TRIM;
 const darker=hex=>'#'+new THREE.Color(hex).multiplyScalar(.62).getHexString();
 const piece=(list,x0,z0,x1,z1,nx,nz,f,y,w,h,d,p,color)=>list.push({x:x0+(x1-x0)*f+nx*p,y,z:z0+(z1-z0)*f+nz*p,ry:Math.atan2(nx,nz),sx:w,sy:h,sz:d,color});
 const facade=(inf,x0,z0,x1,z1,y0,y1,nx,nz,store)=>{
  const fo={us:1/S/4,vs:1/FLOOR/4,uo:inf.uo,vo:inf.vo},from=y0,tc=trimOf(inf);
  if(store&&y1>FLOOR&&y0<FLOOR){q('store:'+inf.tint).wall(x0,z0,x1,z1,y0,FLOOR,nx,nz,{us:1/S/4,vs:1/FLOOR,uo:inf.uo});y0=FLOOR;}
  // Ventanas en relieve: alféizar y dintel en cada ventana de cada piso entero de la fachada.
  for(let f=Math.ceil(y0/FLOOR-1e-6);(f+1)*FLOOR<=y1+1e-6;f++){const yb=f*FLOOR;if(yb<y0-1e-6)continue;
   for(const c of WIN.at){piece(trims,x0,z0,x1,z1,nx,nz,c,yb+WIN.bottom-.05,1.05,.1,.22,.1,tc);piece(trims,x0,z0,x1,z1,nx,nz,c,yb+WIN.top+.08,.98,.14,.12,.06,tc);}}
  // Franja entre pisos, y zócalo oscuro abajo.
  for(let yb=FLOOR;yb<y1-.5;yb+=FLOOR)if(yb>from+.01)piece(trims,x0,z0,x1,z1,nx,nz,.5,yb,S+.02,.16,.14,.06,tc);
  if(from===0)piece(plinths,x0,z0,x1,z1,nx,nz,.5,.21,S+.02,.42,.16,.07,darker(inf.tint));
  if(y1>y0)q('fac:'+inf.tint).wall(x0,z0,x1,z1,y0,y1,nx,nz,fo);
  // Cornisa: el borde de la azotea sube medio metro, con un remate más claro que la fachada.
  if(y1===inf.h){piece(trims,x0,z0,x1,z1,nx,nz,.5,y1+.59,S+.6,.2,.66,.08,tc);piece(trims,x0,z0,x1,z1,nx,nz,.5,y1-.18,S+.2,.32,.22,.1,tc);}
  if(y1===inf.h){const P=.5,T=.28,ix0=x0-nx*T,iz0=z0-nz*T,ix1=x1-nx*T,iz1=z1-nz*T,col=inf.trim,t=q('trim');
   t.wall(x0,z0,x1,z1,y1,y1+P,nx,nz,{col});t.wall(ix0,iz0,ix1,iz1,y1,y1+P,-nx,-nz,{col});
   t.flat(Math.min(x0,x1,ix0,ix1),Math.min(z0,z1,iz0,iz1),Math.max(x0,x1,ix0,ix1),Math.max(z0,z1,iz0,iz1),y1+P,true,{col});}
 };
 // Borde de una casilla hacia la dirección (dx,dy).
 const edge=(x,y,dx,dy)=>{const cx=(x+.5+dx*.5)*S,cz=(y+.5+dy*.5)*S,tx=dy,tz=-dx;return [cx-tx*S/2,cz-tz*S/2,cx+tx*S/2,cz+tz*S/2];};
 const jail=new Set((map.station?.jail||[]).map(p=>Math.floor(p.y)*W+Math.floor(p.x)));
 const streetFaces=[],seawall=[]; // seawall: el anillo del borde, que en la isla es el paseo que da a la playa
 const streetFaces_=null; // fachadas de muro que dan a una calle, avenida o plaza: ahí van toldos y vallas

 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  if(vacio&&vacio[y*W+x])continue;
  const k=kind[y*W+x],x0=x*S,z0=y*S,x1=x0+S,z1=z0+S;
  if(OPEN.has(k)){
   const gk=k===K.kiosk?(at(x-1,y)===K.plaza||at(x+1,y)===K.plaza?K.plaza:K.avenue):k;
   if(gk===K.plaza&&parkOf[y*W+x]>=0&&!(k===K.plaza&&pathCell(x,y)))q('grass').flat(x0,z0,x1,z1,0,true,{us:1/(2*S)});
   else if(gk===K.plaza)q('paving').flat(x0,z0,x1,z1,0,true,{us:1/(2*S)});
   else if(gk===K.courtyard)q('court').flat(x0,z0,x1,z1,0,true,{us:1/(2*S)});
   else q('asphalt').flat(x0,z0,x1,z1,0,true,{us:1/(2*S),col:gk===K.alley?[.86,.84,.8]:[1,1,1]});
   continue;
  }
  // El borde de la ciudad es un paseo de piedra que da a la playa. En 3D se camina (en el juego sigue siendo pared).
  if(k===K.border){seawall.push([x,y]);q('paving').flat(x0,z0,x1,z1,0,true,{us:1/(2*S)});continue;}
  // Los edificios armados con piezas se dibujan aparte; acá sólo se anotan sus fachadas a la calle (toldos, letreros, vallas).
  if(hollow[y*W+x]){const inf=info(x,y);for(const [dx,dy] of DIRS){const nk=at(x+dx,y+dy);if(nk===K.street||nk===K.avenue||nk===K.plaza)streetFaces.push({x,y,dx,dy,inf,nk,o:lotOf[y*W+x],e:edge(x,y,dx,dy)});}continue;}
  const inf=info(x,y),h=inf.h;
  q('roof').flat(x0,z0,x1,z1,h,true,{us:1/(2*S)});
  // Esquinas marcadas: una pilastra clara en cada esquina que da a la calle por los dos lados.
  if(isSolid(k)&&k!==K.border)for(const dx of [-1,1])for(const dy of [-1,1])if(OPEN.has(at(x+dx,y))&&OPEN.has(at(x,y+dy)))trims.push({x:(x+.5+dx*.5)*S+dx*.08,y:h/2,z:(y+.5+dy*.5)*S+dy*.08,sx:.5,sy:h,sz:.5,color:trimOf(inf)});
  // Donde termina un lote y empieza otro, una pilastra angosta en la fachada marca la medianera.
  if(isSolid(k)&&lotOf[y*W+x]>=0)for(const [dx,dy] of DIRS){if(!OPEN.has(at(x+dx,y+dy)))continue;const ax2=x+dy,ay2=y-dx;if(ax2<0||ay2<0||ax2>=W||ay2>=H)continue;
   const o2=lotOf[ay2*W+ax2];if(o2<0||o2===lotOf[y*W+x]||!isSolid(at(ax2,ay2))||!OPEN.has(at(ax2+dx,ay2+dy)))continue;
   trims.push({x:(x+.5+dx*.5+dy*.5)*S+dx*.07,y:Math.max(h,lots[o2].h)/2,z:(y+.5+dy*.5-dx*.5)*S+dy*.07,sx:.3,sy:Math.max(h,lots[o2].h),sz:.3,color:trimOf(inf)});}
  if(ROOF.has(k)){
   const fk=k===K.vault?'vault':k===K.floor||k===K.door&&(inf.site||inf.station)?'tile':'wood';
   q(fk).flat(x0,z0,x1,z1,0,true,{us:1/S,col:jail.has(y*W+x)?[.75,.85,.95]:[1,1,1]});
   q('ceiling').flat(x0,z0,x1,z1,CEIL,false,{us:1/S});
  }
  for(const [dx,dy] of DIRS){
   const nk=at(x+dx,y+dy),[ax,az,bx,bz]=edge(x,y,dx,dy);
   if(OPEN.has(nk)){
    // Hacia la calle: fachada entera desde un muro; desde un interior (una puerta), sólo el dintel sobre el vano.
    if(isSolid(k))facade(inf,ax,az,bx,bz,0,h,dx,dy,!inf.site&&!inf.station&&nk!==K.courtyard);
    if(isSolid(k)&&(nk===K.street||nk===K.avenue||nk===K.plaza))streetFaces.push({x,y,dx,dy,inf,nk,o:lotOf[y*W+x],e:[ax,az,bx,bz]});
    else facade(inf,ax,az,bx,bz,CEIL,h,dx,dy,false);
   }else if(ROOF.has(nk)&&isSolid(k)){
    q('plaster').wall(ax,az,bx,bz,0,CEIL,dx,dy,{us:1/S,vs:1/CEIL,col:jail.has((y+dy)*W+x+dx)?[.82,.88,.95]:[1,1,1]});
   }
   // Donde un edificio es más alto que el vecino, la fachada sigue por encima.
   if(!OPEN.has(nk)&&x+dx>=0&&y+dy>=0&&x+dx<W&&y+dy<H){const hn=info(x+dx,y+dy).h;if(hn<h)facade(inf,ax,az,bx,bz,Math.max(hn,ROOF.has(k)?CEIL:0),h,dx,dy,false);}
  }
 }

  WORLD_TIMES.lap('edificios');
 // LOS EDIFICIOS ARMADOS CON PIEZAS (mundo/edificios.js): el armado le presta lo suyo y recibe lo que usa.
 const EDIFICIOS_=crearEdificios({get streetFaces(){return streetFaces;},get FLOOR(){return FLOOR;},get hash(){return hash;},get S(){return S;},get at(){return at;},get OPEN(){return OPEN;},get K(){return K;},get info(){return info;},get downtown(){return downtown;},get plan(){return plan;},get barrio(){return barrio;},get W(){return W;},get CEIL(){return CEIL;},get H(){return H;},get lots(){return lots;},get lotOf(){return lotOf;},get map(){return map;},get furniture(){return furniture;},get group(){return group;},get own(){return own;},get instanced(){return instanced;},get base(){return base;},get PAINT_ON(){return PAINT_ON;},get solo(){return solo;},get cajasPorLotes(){return cajasPorLotes;},get capa(){return capa;},get WORLD_TIMES(){return WORLD_TIMES;},get vehicle(){return vehicle;},get hollow(){return hollow;},get DIRS(){return DIRS;},get kind(){return kind;},get rng(){return rng;},get BUILDING_NAMES(){return BUILDING_NAMES;},get owner(){return owner;}});
 const {pintarVidrios,stoopsByCell,doorFronts,walls,planFacadeAds,clearance,vidrioDe,marcaVidrio,surfByCell,balconiesByCell,panios,lotFurniture}=EDIFICIOS_;
 // LAS VEREDAS (mundo/veredas.js): el armado le presta lo suyo y recibe lo que usa.
 const VEREDAS_=crearVeredas({get SW(){return SW;},get W(){return W;},get SUB(){return SUB;},get H(){return H;},get exitOut(){return exitOut;},get at(){return at;},get isSolid(){return isSolid;},get ROOF(){return ROOF;},get kind(){return kind;},get K(){return K;},get S(){return S;},get q(){return q;},get CURB(){return CURB;},get DIRS(){return DIRS;},get OPEN(){return OPEN;},get WORLD_TIMES(){return WORLD_TIMES;}});
 const {puntas,RP,built,SWW,curbAt,curb,enPunta}=VEREDAS_;
 // LA PINTURA DE LA CALLE (mundo/pintura.js): el armado le presta lo suyo y recibe lo que usa.
 const PINTURA_=crearPintura({get capa(){return capa;},get q(){return q;},get puntas(){return puntas;},get RP(){return RP;},get S(){return S;},get CURB(){return CURB;},get at(){return at;},get K(){return K;},get W(){return W;},get H(){return H;},get kind(){return kind;},get built(){return built;},get SW(){return SW;},get mobiliario(){return mobiliario;},get WORLD_TIMES(){return WORLD_TIMES;}});
 const {road,junction,hRun,vRun}=PINTURA_;
 // POR DÓNDE CAMINA UN PEATÓN (mundo/peatones.js): el armado le presta lo suyo y recibe lo que usa.
 const PEATONES_=crearPeatones({get H(){return H;},get SUB(){return SUB;},get SWW(){return SWW;},get W(){return W;},get kind(){return kind;},get K(){return K;},get road(){return road;},get curbAt(){return curbAt;},get junction(){return junction;},get hRun(){return hRun;},get vRun(){return vRun;},get owner(){return owner;},get blocks(){return blocks;},get stoopsByCell(){return stoopsByCell;},get SW(){return SW;},get WORLD_TIMES(){return WORLD_TIMES;}});
 const {SH,ped}=PEATONES_;
 // LOS TOLDOS (mundo/toldos.js): el armado le presta lo suyo y recibe lo que usa.
 const TOLDOS_=crearToldos({get plan(){return plan;},get streetFaces(){return streetFaces;},get K(){return K;},get at(){return at;},get hash(){return hash;},get q(){return q;},get WORLD_TIMES(){return WORLD_TIMES;}});
 // LOS LETREROS DE LOS LOCALES (mundo/letreros.js): el armado le presta lo suyo y recibe lo que usa.
 const LETREROS_=crearLetreros({get streetFaces(){return streetFaces;},get K(){return K;},get hash(){return hash;},get SHOPS(){return SHOPS;},get shopMaterials(){return shopMaterials;},get capa(){return capa;},get instanced(){return instanced;},get group(){return group;},get shopPlane(){return shopPlane;},get Q(){return Q;},get M(){return M;},get partirEnBaldosas(){return partirEnBaldosas;},get WORLD_TIMES(){return WORLD_TIMES;}});
 // EL MOBILIARIO DE LA CALLE (mundo/mobiliario.js): el armado le presta lo suyo y recibe lo que usa.
 const MOBILIARIO_=crearMobiliario({get S(){return S;},get W(){return W;},get capa(){return capa;},get arboles(){return arboles;},get nature(){return nature;},get hash(){return hash;},get doorFronts(){return doorFronts;},get built(){return built;},get at(){return at;},get K(){return K;},get mobiliario(){return mobiliario;},get H(){return H;},get vacio(){return vacio;},get kind(){return kind;},get junction(){return junction;},get SW(){return SW;},get map(){return map;},get parkOf(){return parkOf;},get barrio(){return barrio;},get pathCell(){return pathCell;},get plan(){return plan;},get walls(){return walls;},get OPEN(){return OPEN;},get own(){return own;},get instanced(){return instanced;},get group(){return group;},get trims(){return trims;},get plinths(){return plinths;},get seawall(){return seawall;},get M(){return M;},get base(){return base;},get DIRS(){return DIRS;},get signTexture(){return signTexture;},get CEIL(){return CEIL;},get WORLD_TIMES(){return WORLD_TIMES;}});
 const {signs,geo,inDoor,addCollider,mat,mupis,metal,colliders,headMat,poolMesh,benches,heads,globes}=MOBILIARIO_;
 // LOS NOMBRES A LA VISTA (mundo/nombres.js): el armado le presta lo suyo y recibe lo que usa.
 const NOMBRES_=crearNombres({get map(){return map;},get signTexture(){return signTexture;},get own(){return own;},get signs(){return signs;},get geo(){return geo;},get group(){return group;},get capa(){return capa;},get H(){return H;},get W(){return W;},get junction(){return junction;},get DIRS(){return DIRS;},get SUB(){return SUB;},get curbAt(){return curbAt;},get SW(){return SW;},get inDoor(){return inDoor;},get addCollider(){return addCollider;},get instanced(){return instanced;},get base(){return base;},get mat(){return mat;},get blocks(){return blocks;},get downtown(){return downtown;},get kind(){return kind;},get K(){return K;},get OPEN(){return OPEN;},get at(){return at;},get CEIL(){return CEIL;},get streetFaces(){return streetFaces;},get FLOOR(){return FLOOR;},get S(){return S;},get road(){return road;},get WORLD_TIMES(){return WORLD_TIMES;}});
 const {plate}=NOMBRES_;
 // LA PUBLICIDAD (mundo/publicidad.js): el armado le presta lo suyo y recibe lo que usa.
 const PUBLICIDAD_=crearPublicidad({get hash(){return hash;},get own(){return own;},get mat(){return mat;},get capa(){return capa;},get lotPlaques(){return EDIFICIOS_.lotPlaques;},get plate(){return plate;},get geo(){return geo;},get group(){return group;},get stairsByLot(){return EDIFICIOS_.stairsByLot;},get adPlan(){return EDIFICIOS_.adPlan;},get planFacadeAds(){return planFacadeAds;},get streetFaces(){return streetFaces;},get owner(){return owner;},get W(){return W;},get K(){return K;},get clearance(){return clearance;},get mupis(){return mupis;},get CURB(){return CURB;},get WORLD_TIMES(){return WORLD_TIMES;}});
 const {updateAds,roofBoards}=PUBLICIDAD_;
 // LO DE LOS TECHOS (mundo/techos.js): el armado le presta lo suyo y recibe lo que usa.
 const TECHOS_=crearTechos({get H(){return H;},get W(){return W;},get kind(){return kind;},get OPEN(){return OPEN;},get K(){return K;},get hollow(){return hollow;},get DIRS(){return DIRS;},get at(){return at;},get info(){return info;},get hash(){return hash;},get map(){return map;},get S(){return S;},get capa(){return capa;},get instanced(){return instanced;},get group(){return group;},get geo(){return geo;},get base(){return base;},get mat(){return mat;},get metal(){return metal;},get WORLD_TIMES(){return WORLD_TIMES;}});
 // LO QUE LA VISTA CONSULTA (mundo/consultas.js): el armado le presta lo suyo y recibe lo que usa.
 const CONSULTAS_=crearConsultas({get pintarVidrios(){return pintarVidrios;},get W(){return W;},get H(){return H;},get isSolid(){return isSolid;},get kind(){return kind;},get K(){return K;},get hollow(){return hollow;},get S(){return S;},get walls(){return walls;},get colliders(){return colliders;},get EDIFICIOS_(){return EDIFICIOS_;},get vidrioDe(){return vidrioDe;},get marcaVidrio(){return marcaVidrio;},get SW(){return SW;},get SWW(){return SWW;},get SUB(){return SUB;},get curb(){return curb;},get enPunta(){return enPunta;},get CURB(){return CURB;},get curbAt(){return curbAt;},get lotOf(){return lotOf;},get lots(){return lots;},get FLOOR(){return FLOOR;},get surfByCell(){return surfByCell;},get balconiesByCell(){return balconiesByCell;},get stoopsByCell(){return stoopsByCell;},get at(){return at;},get owner(){return owner;},get blocks(){return blocks;},get map(){return map;},get OPEN(){return OPEN;},get jail(){return jail;},get M(){return M;},get signs(){return signs;},get headMat(){return headMat;},get poolMesh(){return poolMesh;},get shopMaterials(){return shopMaterials;},get DIRS(){return DIRS;},get group(){return group;},get own(){return own;},get plan(){return plan;},get panios(){return panios;},get lotFurniture(){return lotFurniture;},get furniture(){return furniture;},get CUARTOS(){return CUARTOS;},get instanced(){return instanced;},get base(){return base;},get WORLD_TIMES(){return WORLD_TIMES;}});
 const {updateInteriors,cuartosDeLote,pisoJuego,armarInterior,floorAt,elevatorAt,updateElevators,updateLeaves,spawn,collide,groundAt,where,setNight,dispose,fronts}=CONSULTAS_;
 // (EL CATÁLOGO —lib/piezas3d.js, 2026-11-28—: las piezas del mundo como una tabla que se consulta; por ahora, las de los edificios)
 const catalogo=crearCatalogo();if(EDIFICIOS_.town?.piezas)catalogo.agregar(EDIFICIOS_.town.piezas,EDIFICIOS_.town.refrescarPiezas);
 return {group,piezas:catalogo,doorFronts,station:EDIFICIOS_.stationInfo,updateAds,updateInteriors,lots:lotFurniture,duplexes:EDIFICIOS_.duplexByLot,get mansardaArmada(){return EDIFICIOS_.mansardaArmada_;},get cascarones(){return EDIFICIOS_.cascarones_;},fachadaArmada:EDIFICIOS_.fachadaArmada_,
  // Las bancas de parques y plazas: dos puestos por banca, para la gente de la calle (se sientan mirando hacia ry).
  setInspeccion:v=>CONSULTAS_.setInspeccion(v),cuartosDeLote,pisoJuego,armarInterior,setOcultos:fn=>{CONSULTAS_.ocultoFn=fn;CONSULTAS_.activeKey=null;CONSULTAS_.clock=0;},setCerrados:fn=>{CONSULTAS_.cerradoFn=fn;CONSULTAS_.activeKey=null;CONSULTAS_.clock=0;},setTrancadas:fn=>{CONSULTAS_.trancadaFn=fn;},refrescarInteriores:()=>{CONSULTAS_.activeKey=null;CONSULTAS_.clock=0;},get lotFurniture(){return lotFurniture;},
  benchSeats:benches.flatMap(b=>[-.42,.42].map(o=>({x:b.x+Math.cos(b.ry||0)*o,y:0,z:b.z-Math.sin(b.ry||0)*o,yaw:b.ry||0,lift:.24,ap:.45,by:null}))),roofBoards,clearance,floorAt,curbAt:(x,z)=>curbAt(Math.floor(x/SW),Math.floor(z/SW)),kindAt:(x,z)=>at(Math.floor(x/S),Math.floor(z/S)),elevatorAt,updateElevators,buildings:EDIFICIOS_.town,// las puertas cerca de (x, z) a la altura y —las de los cuartos y las de calle—: para abrirlas y cerrarlas con E y para
  // que la cerrada frene al jugador. Cada una: {cx, cz, cy, seg: [ax, az, bx, bz], a, abierta, alternar(), trancada()}
  puertasCerca:(x,z,y,r=1.5)=>{const out=[];for(const L of lotFurniture.values()){if(Math.hypot(L.x-x,L.z-z)>L.r+r+2)continue;
    for(const lf of L.leaves||[]){if(lf.fija||Math.abs(lf.cy-y)>1.6||Math.hypot(lf.cx-x,lf.cz-z)>r)continue;
     out.push({cx:lf.cx,cz:lf.cz,cy:lf.cy,seg:[lf.x,lf.z,2*lf.cx-lf.x,2*lf.cz-lf.z],get a(){return lf.a;},get abierta(){return !!lf.mano;},alternar(){lf.mano=!lf.mano;},trancada:()=>!!CONSULTAS_.trancadaFn?.(lf.cx,lf.cz,lf.cy)});}}
   return [...out,...(EDIFICIOS_.town?.puertasCerca?.(x,z,y,r,CONSULTAS_.trancadaFn)||[])];},
  updateDoors:(dt,people)=>{EDIFICIOS_.town?.updateDoors(dt,people,CONSULTAS_.trancadaFn);updateLeaves(dt,people);},spawn,collide,groundAt,where,setNight,dispose,size:{w:W*S,h:H*S},ped:{W:SWW,H:SH,size:SW,cells:ped},fronts,
  lights:[...heads.map(h=>({x:h.x,y:h.y-.15,z:h.z})),...globes.map(g=>({x:g.x,y:g.y-.3,z:g.z}))],roads:{W,H,at,road,junction,hRun,vRun,K,exits},
  // Si un punto está adentro de un edificio (en una casilla de lote hueco y por debajo de su techo): el demo prende ahí los
  // contornos de las paredes interiores, que desde afuera no se ven.
  // La losa sólida que hay en (x, z) entre las alturas y0 e y1 (o null): los pisos de cada nivel, la planta baja y el
  // techo, menos el hueco de la escalera. Para la cámara de tercera persona, que no debe pasar de un piso a otro
  // (2026-10-15). Cada losa ocupa de Y−.2 a Y+.1 (con lo que la cámara necesita para no recortarla con su plano cercano).
  slabAt:(x,z,y0,y1)=>{const cx=Math.floor(x/S),cy=Math.floor(z/S);if(cx<0||cy<0||cx>=W||cy>=H||!hollow[cy*W+cx])return null;const id=lotOf[cy*W+cx];if(id<0)return null;
   const L=lots[id],R=L.raise||0,st=EDIFICIOS_.stairsByLot.get(id),lo=Math.min(y0,y1),hi=Math.max(y0,y1);
   for(let k=0;k<=L.floors;k++){const Y=R+(k<L.floors?k*FLOOR:L.h);if(Y+.1<lo||Y-.2>hi)continue;if(k>0&&k<L.floors&&st?.inHole(x,z,k))continue;return Y;}
   // (y los tramos de la escalera: el de arriba se ve por debajo)
   if(st)for(const [y0,y1] of st.solids(x,z))if(R+y0-.1<hi&&R+y1+.1>lo)return R+y0;return null;},
  // Las cortinas (las acciones, 2026-10-16): ¿está cerrada la de la ventana key (lote:piso:ventana)? y cerrarla o abrirla.
  // (las cortinas de los lotes que se ven —set, como downtown3d setVisibles; null: todas—)
  setVista:fn=>{CONSULTAS_.vistaFn=fn;CONSULTAS_.activeKey='';CONSULTAS_.clock=0;},
  vidriosSueltos:()=>EDIFICIOS_.town?.vidriosSueltos?.()||{},piezasQueFaltan:()=>EDIFICIOS_.town?.piezasQueFaltan?.()||{},vidriosConClave:()=>EDIFICIOS_.town?.vidrios?.().size||0,
  portales:on=>{CONSULTAS_.verPortales=on??!CONSULTAS_.verPortales;CONSULTAS_.activeKey='';CONSULTAS_.clock=0;if(!CONSULTAS_.verPortales&&CONSULTAS_.portalesMesh)CONSULTAS_.portalesMesh.rojo.count=CONSULTAS_.portalesMesh.azul.count=CONSULTAS_.portalesMesh.amarillo.count=0;return CONSULTAS_.verPortales;},
  cortinaCerrada:key=>!!panios.get(key)?.cerrada,cortinaK:key=>panios.get(key)?.k,
  // (2026-11-22: la cortina es la película del vidrio —engine/cortinas.js peliculaCerrada—: cambia de una vez, como la de verdad)
  cortina:(key,cerrar)=>{const p=panios.get(key);if(!p)return false;p.cerrada=cerrar??!p.cerrada;p.k=p.cerrada?1:0;pintarVidrios(p.vidrios);CONSULTAS_.activeKey='';CONSULTAS_.clock=0;return p.cerrada;},// (al abrir o cerrar, los interiores se vuelven a mirar ya)
  // El techo sobre (x, z) por encima de la altura y: lo más bajo que haya arriba —la losa del piso siguiente (menos el hueco
  // de la escalera) o un tramo de escalera—, o null. Para la cámara de tercera persona, que se queda debajo en vez de
  // chocar y acercarse de un salto (2026-10-16).
  techoEn:(x,z,y)=>{const cx=Math.floor(x/S),cy=Math.floor(z/S);if(cx<0||cy<0||cx>=W||cy>=H||!hollow[cy*W+cx])return null;const id=lotOf[cy*W+cx];if(id<0)return null;
   const L=lots[id],R=L.raise||0,st=EDIFICIOS_.stairsByLot.get(id);let t=null;
   for(let k=1;k<=L.floors;k++){const Y=R+(k<L.floors?k*FLOOR:L.h)-.2;if(Y<=y)continue;if(k<L.floors&&st?.inHole(x,z,k))continue;t=Y;break;}
   if(st)for(const [y0] of st.solids(x,z)){const Y=R+y0;if(Y>y&&(t==null||Y<t))t=Y;}return t;},
  // El lote (edificio hueco) de un punto, o −1.
  lotAt:(x,z)=>{const cx=Math.floor(x/S),cy=Math.floor(z/S);if(cx<0||cy<0||cx>=W||cy>=H||!hollow[cy*W+cx])return -1;return lotOf[cy*W+cx];},
  dentro:(x,z,y)=>{const cx=Math.floor(x/S),cy=Math.floor(z/S);if(cx<0||cy<0||cx>=W||cy>=H)return false;const o=lotOf[cy*W+cx];return o>=0&&!!hollow[cy*W+cx]&&y<(lots[o].h||0)+(lots[o].raise||0)+1;}};
}
