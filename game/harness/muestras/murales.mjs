// MURALES DE MUESTRA (2026-11-24, Miguel: «antes de probar la parte jugable, tú crea distintos diseños de pixel art sobre lo
// permitido y me vas mostrando los resultados»). Cada diseño es una función (cols, rows) → Uint8Array con un número de la paleta por
// píxel (engine/grafiti.js GRAFITI.paleta: 0 sin pintar, 1…15 un color), de izquierda a derecha y de ARRIBA hacia abajo, como lo
// guarda el juego. pintarPared(w, diseño) lo recorta con la máscara de la pared —nada sobre una ventana, una puerta o la placa—
// y lo deja listo para guardar: {h (la huella), cols, rows, t}. Puro: sirve en node y en el navegador.
import {GRAFITI,lienzoDe,mascaraDe,aTexto,vacio} from '../../src/engine/grafiti.js';
import {huellaDePared} from '../../src/engine/grafiti.js';

// Los colores, por nombre (su lugar en GRAFITI.paleta).
export const C={negro:1,blanco:2,rojo:3,naranja:4,amarillo:5,verde:6,cian:7,azul:8,morado:9,rosa:10,cafe:11,gris:12,grafito:13,lima:14,piel:15};

const lienzo=(cols,rows)=>({cols,rows,d:new Uint8Array(cols*rows)});
const pon=(g,x,y,c)=>{x|=0;y|=0;if(x>=0&&y>=0&&x<g.cols&&y<g.rows&&c)g.d[y*g.cols+x]=c;};
const rect=(g,x0,y0,w,h,c)=>{for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++)pon(g,x,y,c);};
const disco=(g,cx,cy,r,c)=>{for(let y=Math.floor(cy-r);y<=cy+r;y++)for(let x=Math.floor(cx-r);x<=cx+r;x++)if((x-cx)**2+(y-cy)**2<=r*r)pon(g,x,y,c);};
// (un dibujo con letras: cada carácter es un color en hexadecimal —«.» vacío—; s, la escala; centrado en (cx, cy) si se pide)
function sprite(g,filas,x0,y0,s=1){filas.forEach((f,y)=>[...f].forEach((ch,x)=>{if(ch==='.'||ch===' ')return;const c=parseInt(ch,16);rect(g,x0+x*s,y0+y*s,s,s,c);}));}
const ancho=filas=>Math.max(...filas.map(f=>f.length));

// La letra de 5 × 7 (sólo las que se usan).
const LETRA={A:['.###.','#...#','#...#','#####','#...#','#...#','#...#'],B:['####.','#...#','#...#','####.','#...#','#...#','####.'],C:['.####','#....','#....','#....','#....','#....','.####'],
 D:['####.','#...#','#...#','#...#','#...#','#...#','####.'],E:['#####','#....','#....','####.','#....','#....','#####'],G:['.####','#....','#....','#.###','#...#','#...#','.###.'],
 H:['#...#','#...#','#...#','#####','#...#','#...#','#...#'],I:['#####','..#..','..#..','..#..','..#..','..#..','#####'],L:['#....','#....','#....','#....','#....','#....','#####'],
 M:['#...#','##.##','#.#.#','#.#.#','#...#','#...#','#...#'],N:['#...#','##..#','#.#.#','#..##','#...#','#...#','#...#'],O:['.###.','#...#','#...#','#...#','#...#','#...#','.###.'],
 S:['.####','#....','#....','.###.','....#','....#','####.'],T:['#####','..#..','..#..','..#..','..#..','..#..','..#..'],U:['#...#','#...#','#...#','#...#','#...#','#...#','.###.'],
 Y:['#...#','#...#','.#.#.','..#..','..#..','..#..','..#..'],P:['####.','#...#','#...#','####.','#....','#....','#....'],R:['####.','#...#','#...#','####.','#.#..','#..#.','#...#'],F:['#####','#....','#....','####.','#....','#....','#....'],
 V:['#...#','#...#','#...#','#...#','.#.#.','.#.#.','..#..'],Z:['#####','....#','...#.','..#..','.#...','#....','#####'],K:['#...#','#..#.','#.#..','##...','#.#..','#..#.','#...#'],'Á':['...#.','.###.','#...#','#####','#...#','#...#','#...#'],' ':['.....','.....','.....','.....','.....','.....','.....']};
function texto(g,t,cx,cy,s,color,borde=0){const w=t.length*6*s-s,x0=Math.round(cx-w/2),y0=Math.round(cy-3.5*s);
 const dib=(dx,dy,c)=>[...t].forEach((ch,i)=>(LETRA[ch]||LETRA[' ']).forEach((f,y)=>[...f].forEach((p,x)=>{if(p==='#')rect(g,x0+i*6*s+x*s+dx,y0+y*s+dy,s,s,c);})));
 if(borde)for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,1],[-1,1],[1,-1]])dib(dx*Math.max(1,s/2|0),dy*Math.max(1,s/2|0),borde);dib(0,0,color);}

// 1 · ATARDECER EN LOS CERROS: el cielo en franjas con un tramado entre color y color, el sol y dos filas de montañas.
function atardecer(cols,rows){const g=lienzo(cols,rows),cielo=[C.morado,C.rosa,C.rojo,C.naranja,C.amarillo];
 for(let y=0;y<rows;y++){const t=y/rows*cielo.length*1.15,i=Math.min(cielo.length-1,Math.floor(t)),f=t-i;for(let x=0;x<cols;x++){const sig=cielo[Math.min(cielo.length-1,i+1)];pon(g,x,y,f>.7&&(x+y)%2===0?sig:cielo[i]);}}
 disco(g,cols*.62,rows*.62,Math.min(cols,rows)*.2,C.amarillo);disco(g,cols*.62,rows*.62,Math.min(cols,rows)*.14,C.blanco);
 const sierra=(base,amp,per,fase,c)=>{for(let x=0;x<cols;x++){const h=base+amp*(Math.sin(x/per+fase)*.6+Math.sin(x/(per*.43)+fase*2)*.4);for(let y=Math.floor(rows-h);y<rows;y++)pon(g,x,y,c);}};
 sierra(rows*.42,rows*.12,cols*.09,1,C.morado);sierra(rows*.28,rows*.08,cols*.06,3,C.grafito);sierra(rows*.12,rows*.03,cols*.03,5,C.negro);
 return g;}

// 2 · ROMBOS: un tejido de rombos concéntricos, como el de una mochila, de RX píxeles por motivo.
function rombos(cols,rows){const g=lienzo(cols,rows),R=16,cs=[C.rojo,C.naranja,C.negro,C.blanco,C.cian,C.negro,C.amarillo,C.rojo];
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){const cx=Math.round(x/R)*R,cy=Math.round(y/R)*R,dx=Math.abs(x-cx),dy=Math.abs(y-cy),d=dx+dy;
  const k=Math.floor(d/2)%cs.length,fila=Math.round(y/R);pon(g,x,y,d>=R?C.negro:cs[(k+fila)%cs.length]);}
 for(let x=0;x<cols;x++){pon(g,x,0,C.negro);pon(g,x,rows-1,C.negro);}return g;}

// 3 · OLAS: el mar en franjas que ondulan, con espuma.
function olas(cols,rows){const g=lienzo(cols,rows);
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){const v=y/rows,o=Math.sin(x/7+y/5)*.06+Math.sin(x/19)*.04,t=v+o;pon(g,x,y,t<.2?C.cian:t<.45?C.azul:t<.7?C.morado:C.negro);
  const cresta=Math.abs(((y+Math.sin(x/6)*2.5)%10+10)%10-1)<.6;if(cresta&&v<.75)pon(g,x,y,C.blanco);}return g;}

// 4 · LA TAZA DE TINTO, con su vapor, y un letrero.
const TAZA=['....2....2....2.....','.....2....2....2....','....2....2....2.....','.....2....2....2....','....................',
 '.bbbbbbbbbbbbbbbb...','.2bbbbbbbbbbbbbb2...','.2222222222222222222','.2222222222222222..2','.3333333333333333..2','.2222222222222222..2',
 '.2222222222222222.2.','..22222222222222222.','...222222222222222..','....2222222222222...','cccccccccccccccccccc','.cccccccccccccccccc.'];
function tinto(cols,rows){const g=lienzo(cols,rows);rect(g,0,0,cols,rows,C.verde);
 for(let y=0;y<rows;y+=6)for(let x=(y/6%2)*3;x<cols;x+=6)pon(g,x,y,C.lima);
 const s=Math.max(1,Math.floor(Math.min(cols*.4/ancho(TAZA),rows*.75/TAZA.length))),w=ancho(TAZA)*s;
 sprite(g,TAZA,Math.round(cols*.3-w/2),Math.round(rows/2-TAZA.length*s/2),s);
 const st=Math.max(1,Math.floor(Math.min(cols*.5/(5*6),rows*.18/7)));texto(g,'TINTO',cols*.72,rows*.42,st,C.blanco,C.negro);texto(g,'Y PAN',cols*.72,rows*.42+9*st,Math.max(1,st-1),C.amarillo,C.negro);
 return g;}

// 5 · EL GATO, que asoma.
const GATO=['.1............1.','.11..........11.','.1f1........1f1.','.1441111111144 1','.14444444444441.','1444444444444441','1446644444466441','1446144444461441',
 '1444444444444441','1444444ff4444441','1444444444444441','.14444111144441.','..144444444441..','...1111111111...'];
function gato(cols,rows){const g=lienzo(cols,rows);rect(g,0,0,cols,rows,C.cian);for(let i=0;i<cols;i+=8)for(let y=0;y<rows;y++)if((y+i)%8<4)pon(g,i+((y/4|0)%2)*4,y,C.blanco);
 const s=Math.max(1,Math.floor(Math.min(cols*.6/16,rows*.7/14)));sprite(g,GATO.map(f=>f.replace(' ','1')),Math.round(cols/2-8*s),Math.round(rows*.55-7*s),s);
 rect(g,0,rows-Math.max(2,rows*.12|0),cols,Math.max(2,rows*.12|0),C.cafe);return g;}

// 6 · FLORES Y LETRERO: una franja de flores abajo y una palabra con borde arriba.
function letrero(cols,rows,palabra='BOGOTÁ'){const g=lienzo(cols,rows);rect(g,0,0,cols,rows,C.amarillo);
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)if((x*3+y*5)%23===0)pon(g,x,y,C.naranja);
 const st=Math.max(1,Math.floor(Math.min(cols*.85/(palabra.length*6),rows*.38/7)));texto(g,palabra,cols/2,rows*.33,st,C.rojo,C.negro);
 const base=rows-1;for(let x=4;x<cols-3;x+=9){const h=Math.round(rows*.18+((x*7)%5));for(let y=base;y>base-h;y--)pon(g,x,y,C.verde);pon(g,x+1,base-h/2|0,C.lima);
  const cs=[C.rosa,C.rojo,C.morado,C.blanco][(x/9|0)%4];disco(g,x,base-h,2.2,cs);pon(g,x,base-h,C.amarillo);}
 return g;}

export const MURALES=[{id:'atardecer',titulo:'Atardecer en los cerros',dibujar:atardecer},{id:'rombos',titulo:'Rombos',dibujar:rombos},{id:'olas',titulo:'Olas',dibujar:olas},
 {id:'tinto',titulo:'Tinto y pan',dibujar:tinto},{id:'gato',titulo:'El gato',dibujar:gato},{id:'letrero',titulo:'Bogotá con flores',dibujar:letrero}];

// La pared pintada con un diseño: recortado a lo que se puede pintar —ni ventanas, ni puertas, ni la placa—; listo para guardar.
// (el diseño se dibuja en la grilla ENTERA de la pared —lienzoDe— y la máscara lo recorta: así la ventana queda como un hueco
// en el dibujo y no lo corre)
// (en la planta baja, el zócalo no se pinta: el diseño va de su borde para arriba, para que no le corte lo de abajo)
export function pintarPared(w,diseno){const L=lienzoDe(w),M=mascaraDe(w),z=(w.huecos||[]).filter(h=>h.clase==='zocalo').reduce((a,h)=>Math.max(a,h.y1),0),
  arriba=L.rows-Math.max(0,Math.ceil((z+GRAFITI.marco-L.dy)/L.px-1e-6)),g=diseno.dibujar(L.cols,arriba),out=vacio(L.cols,L.rows);let n=0;
 for(let f=0;f<arriba;f++)for(let c=0;c<L.cols;c++){const i=f*L.cols+c,v=g.d[i];if(v&&M[i]){out.d[i]=v;n++;}}
 return {numero:w.numero,h:huellaDePared(w),cols:L.cols,rows:L.rows,t:aTexto(out),pintados:n,de:L.cols*L.rows};}
export {GRAFITI};
