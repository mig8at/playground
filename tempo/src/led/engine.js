// EL MOTOR DE LOS PANELES LED: la fuente de 5×7, el búfer de píxeles y las piezas de dibujo (cabecera, barras, íconos,
// confeti). Copiado del artifact del tablero (tarea #141, versión 62), sin cambios: los paneles de Tempo se ven igual.
/* eslint-disable */
// --- fuente de 5×7: cada carácter, 7 filas de 5 bits (el bit 4 es la columna izquierda) ---
const F = {
  A:[14,17,17,31,17,17,17],B:[30,17,17,30,17,17,30],C:[14,17,16,16,16,17,14],D:[30,17,17,17,17,17,30],
  E:[31,16,16,30,16,16,31],F:[31,16,16,30,16,16,16],G:[14,17,16,23,17,17,15],H:[17,17,17,31,17,17,17],
  I:[14,4,4,4,4,4,14],J:[7,2,2,2,2,18,12],K:[17,18,20,24,20,18,17],L:[16,16,16,16,16,16,31],
  M:[17,27,21,21,17,17,17],N:[17,17,25,21,19,17,17],O:[14,17,17,17,17,17,14],P:[30,17,17,30,16,16,16],
  Q:[14,17,17,17,21,18,13],R:[30,17,17,30,20,18,17],S:[15,16,16,14,1,1,30],T:[31,4,4,4,4,4,4],
  U:[17,17,17,17,17,17,14],V:[17,17,17,17,17,10,4],W:[17,17,17,21,21,21,10],X:[17,17,10,4,10,17,17],
  Y:[17,17,10,4,4,4,4],Z:[31,1,2,4,8,16,31],
  0:[14,17,19,21,25,17,14],1:[4,12,4,4,4,4,14],2:[14,17,1,2,4,8,31],3:[31,2,4,2,1,17,14],
  4:[2,6,10,18,31,2,2],5:[31,16,30,1,1,17,14],6:[6,8,16,30,17,17,14],7:[31,1,2,4,8,8,8],
  8:[14,17,17,14,17,17,14],9:[14,17,17,15,1,2,12],
  " ":[0,0,0,0,0,0,0],".":[0,0,0,0,0,12,12],",":[0,0,0,0,12,4,8],":":[0,12,12,0,12,12,0],
  "!":[4,4,4,4,4,0,4],"-":[0,0,0,31,0,0,0],"/":[1,1,2,4,8,16,16],"%":[24,25,2,4,8,19,3],
  "+":[0,4,4,31,4,4,0],"°":[12,18,18,12,0,0,0],"·":[0,0,0,12,12,0,0],"$":[4,15,20,14,5,30,4]
};
F["\u0001"] = [13,22,17,25,21,19,17];
F["▲"] = [0,4,14,31,0,0,0];               // flecha de subida
F["▼"] = [0,31,14,4,0,0,0];               // flecha de bajada
F["→"] = [0,4,2,31,2,4,0];
F["="] = [0,0,31,0,31,0,0];   // Ñ: la tilde arriba y la N en 5 filas
const norm = s => s.toUpperCase().replace(/Ñ/g, "\u0001").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const tw = (s, k) => norm(s).length * 6 * k - k;

function makeBuf(w, h) { return { w, h, d: new Uint8ClampedArray(w * h * 3) }; }
function px(b, x, y, c) {
  x |= 0; y |= 0; if (x < 0 || y < 0 || x >= b.w || y >= b.h) return;
  const i = (y * b.w + x) * 3; b.d[i] = c[0]; b.d[i + 1] = c[1]; b.d[i + 2] = c[2];
}
function rect(b, x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(b, x + i, y + j, c); }
function text(b, s, x, y, k, c) {
  for (const ch of norm(s)) {
    const g = F[ch] || F[" "];
    for (let r = 0; r < 7; r++) for (let col = 0; col < 5; col++)
      if (g[r] & (16 >> col)) rect(b, x + col * k, y + r * k, k, k, c);
    x += 6 * k;
  }
}

// Una paleta para todo el tablero: cifras en blanco cálido; el verde CreditOp como único acento (lo bueno, lo
// importante); un lavanda grisáceo para todas las etiquetas; rojo y amarillo suaves sólo para bajadas, alertas y
// récords. «amber» quedó como nombre histórico: hoy es el verde del acento.
const C = { amber:[5,213,135], white:[236,234,226], gray:[128,126,156], green:[5,213,135],
            red:[255,84,72], dred:[80,12,10], yellow:[255,206,84], teal:[40,200,175], dim:[34,34,46],
            pink:[255,110,170], blue:[90,150,255], amberDim:[22,105,74],
            hNeg:[128,126,156], hDev:[128,126,156], hCul:[128,126,156],
            // marca CreditOp, del sistema de diseño del front: morado #4C39FF, verde #05D587, violeta #252256, verde claro #AFF248
            bP:[76,57,255], bP3:[135,122,255], bG:[5,213,135], bLG:[175,242,72], bV:[37,34,86], bVd:[16,14,40],
            bLav:[155,153,177], bTrack:[30,30,42] };   // lavanda = violet-200 #9B99B1, para etiquetas

// --- utilidades de dibujo y animación ---
const clamp = v => Math.max(0, Math.min(1, v));
const ease = v => 1 - Math.pow(1 - clamp(v), 3);
const mul = (c, a) => c.map(v => v * a | 0);
const mix = (a, c, f) => a.map((v, i) => v + (c[i] - v) * clamp(f) | 0);
const hash = i => { const s = Math.sin(i * 12.9898) * 43758.5453; return s - Math.floor(s); };
const hsv = h => { const f = n => { const k = (n + h * 6) % 6; return 255 * (1 - Math.max(0, Math.min(k, 4 - k, 1))) | 0; }; return [f(5), f(3), f(1)]; };
const fmt = n => Math.round(n).toLocaleString("es-CO");
const cx = (b, s, k) => Math.floor((b.w - tw(s, k)) / 2);
const rx = (b, s, k, m = 2) => b.w - m - tw(s, k);
// la letra que se escribe sola, con el cursor mientras escribe
function typed(b, s, x, y, k, c, t, t0 = 0, cps = 24) {
  const n = Math.max(0, Math.min(s.length, Math.floor((t - t0) * cps)));
  text(b, s.slice(0, n), x, y, k, c);
  if (n < s.length && t >= t0) rect(b, x + n * 6 * k, y, k, 7 * k, c);
}
// letras que ondulan; color fijo o una función por letra
function wave(b, s, x, y, k, c, t, amp = 1) {
  [...norm(s)].forEach((ch, i) => {
    const dy = Math.round(Math.sin(t * 6 - i * 0.6) * amp);
    text(b, ch, x + i * 6 * k, y + dy, k, typeof c === "function" ? c(i) : c);
  });
}
// la cabecera de cada mensaje: categoría a la izquierda, dato a la derecha
function head(b, label, color, right, rc = C.gray, t = 9) {
  const y = b.h >= 64 ? 3 : 1;
  typed(b, label, 2, y, 1, color, t, 0, 40);
  if (right) text(b, right, rx(b, right, 1), y, 1, mul(rc, ease(t / 0.6)));
}
function art(b, rows, x, y, k, map) {
  rows.forEach((row, r) => [...row].forEach((ch, c) => { const col = map[ch]; if (col) rect(b, x + c * k, y + r * k, k, k, col); }));
}
function confetti(b, t, n, pal = [C.pink, C.yellow, C.teal, C.blue, C.green, C.amber]) {
  for (let i = 0; i < n; i++) {
    const sp = 8 + hash(i + 7) * 16, y = (hash(i + 3) * (b.h + 6) + t * sp) % (b.h + 6) - 3;
    const x = hash(i) * b.w + Math.sin(t * 2 + i) * 2;
    px(b, x, y, pal[i % pal.length]); if (b.h >= 64) px(b, x + 1, y, pal[i % pal.length]);
  }
}
function sparkles(b, t, n, c) {
  for (let i = 0; i < n; i++) {
    const x = hash(i + 11) * b.w | 0, y = hash(i + 29) * b.h | 0, s = Math.sin(t * 4 + hash(i + 5) * 6.28);
    if (s > 0.75) { px(b, x, y, c); px(b, x - 1, y, mul(c, .5)); px(b, x + 1, y, mul(c, .5)); px(b, x, y - 1, mul(c, .5)); px(b, x, y + 1, mul(c, .5)); }
    else if (s > 0.3) px(b, x, y, mul(c, .45));
  }
}
function bar(b, x, y, w, h, frac, c, t) {
  rect(b, x, y, w, h, C.dim);
  const f = Math.round(w * clamp(frac));
  rect(b, x, y, f, h, c);
  const sx = (t * 140) % (f + 60) - 30;          // brillo que recorre la barra
  for (let i = 0; i < 8; i++) if (sx + i >= 0 && sx + i < f) rect(b, x + sx + i, y, 1, h, mix(c, [200,255,225], 0.25 + 0.05 * i));   // un brillo del mismo color, más claro
}

// íconos de 12×12 al estilo emoji, para los avisos de «primero»
const ICONS = {
  rocket: [".....ww.....", "....wwww....", "....wggw....", "....wggw....", "....wwww....", "...wwwwww...",
           "..wwwwwwww..", "..ww.ww.ww..", "....aaaa....", ".....aa.....", "....a..a....", "............"],
  medal:  ["..pp....pp..", "...pp..pp...", "....pppp....", ".....pp.....", "....yyyy....", "...yyyyyy...",
           "..yyyywyyy..", "..yyywwyyy..", "..yyyywyyy..", "..yyyywyyy..", "...yyyyyy...", "....yyyy...."],
  cart:   ["............", "ww..........", ".w..........", ".wgggggggg..", ".wg......g..", ".wg......g..",
           ".wgggggggg..", "..w.........", "..wwwwwwww..", "............", "...ww...ww..", "...ww...ww.."],
  phone:  ["...wwwwww...", "...w....w...", "...wggggw...", "...wggggw...", "...wggggw...", "...wggggw...",
           "...wggggw...", "...wggggw...", "...w....w...", "...w.ww.w...", "...w....w...", "...wwwwww..."],
  siren:  ["y....rr....y", ".y..rrrr..y.", "...rrrrrr...", "..rrwrrrrr..", "y.rrwrrrrr.y", "..rrrrrrrr..",
           "..rrrrrrrr..", "..rrrrrrrr..", ".kkkkkkkkkk.", ".kkkkkkkkkk.", "............", "............"],
  balloon:["..bbb..", ".bbbbb.", ".bwbbb.", ".bbbbb.", ".bbbbb.", "..bbb..", "...b...", "...w...", "....w..",
           "...w...", "....w..", "...w..."],
  weather:["r...r.......", "..yyy..r....", ".yyyyy......", "ryyyyy.ww...", ".yyyywwwwww.", "..yywwwwwwww",
           "...wwwwwwwww", "..wwwwwwwwww", "..wwwwwwwwww", "...wwwwwwww.", "............", "............"],
  trophy: [".yyyyyyyyyy.", "yyywyyyyyyyy", "y.ywyyyyyy.y", "y.ywyyyyyy.y", ".yyyyyyyyyy.", "..yyyyyyyy..",
           "...yyyyyy...", ".....yy.....", ".....yy.....", "....aaaa....", "...aaaaaa...", "...kkkkkk..."],
  popper: ["..........p.", ".....g..p...", "..b.....y..p", "......y.....", "...ooo..g...", "..ooooo.....",
           ".ooooo..b...", ".oooo.......", "ooo.........", "oo..........", "o...........", "............"],
  hand:   ["....s.s.....", "...s.s.s....", "...s.s.s.s..", "...s.s.s.s..", "..ssssssss..", ".s.sssssss..",
           ".ssssssss...", "..sssssss...", "...ssssss...", "....ssss....", "............", "............"],
  fire:   [".....r......", "....rr......", "....rrr..r..", "...rrrr.rr..", "..rrrorrrr..", "..rroorrrr..",
           ".rrooooorrr.", ".rrooyyoorr.", ".rroyyyyorr.", "..rooyyoor..", "...rooooor..", "....rrrrr..."],
  check:  [".gggggggggg.", "gggggggggggg", "gggggggggwgg", "ggggggggwwgg", "gggggggwwggg", "ggwgggwwgggg",
           "ggwwgwwggggg", "gggwwwgggggg", "ggggwggggggg", "gggggggggggg", "gggggggggggg", ".gggggggggg."],
  heart:  [".ggg...ggg..", "ggggg.ggggg.", "gwggggggggg.", "ggggggggggg.", "ggggggggggg.", ".ggggggggg..",
           "..ggggggg...", "...ggggg....", "....ggg.....", ".....g......", "............", "............"],
  gear:   ["....kkkk....", ".kk.kkkk.kk.", ".kkkkkkkkkk.", "..kkk..kkk..", "kkkk....kkkk", "kkk......kkk",
           "kkk......kkk", "kkkk....kkkk", "..kkk..kkk..", ".kkkkkkkkkk.", ".kk.kkkk.kk.", "....kkkk...."],
  target: ["...gggggg...", "..g......g..", ".g..gggg..g.", "g..g....g..g", "g.g..ww..g.g", "g.g.wwww.g.g",
           "g.g.wwww.g.g", "g.g..ww..g.g", "g..g....g..g", ".g..gggg..g.", "..g......g..", "...gggggg..."],
  bag:    ["....kk.kk...", ".....kkk....", "....yyyy....", "...yyyyyy...", "..yyywwyyy..", ".yyywyyyyyy.",
           ".yyyywwyyyy.", ".yyyyyywyyy.", ".yyywwwyyyy.", ".yyyyyyyyyy.", "..yyyyyyyy..", "...yyyyyy..."],
  bill:   ["............", "............", "gggggggggggg", "gwggggggggwg", "ggggwwwwgggg", "gggwggggwggg",
           "gggwggggwggg", "ggggwwwwgggg", "gwggggggggwg", "gggggggggggg", "............", "............"],
  unplug: ["..w.w..", "..w.w..", ".wwwww.", ".wwwww.", "..www..", "...w...", "...w..."],
  chartDown: ["wr.....", "w.r....", "w..r.r.", "w...r.r", "w.....r", "w......", "wwwwwww"],
  hourglass: ["wwwwwww", ".w...w.", "..wyw..", "...w...", "..w.w..", ".wyyyw.", "wwwwwww"],
  arrowDown: ["...r...", "...r...", "...r...", "r..r..r", ".r.r.r.", "..rrr..", "...r..."],
  shop:   ["....wwww....", "...w....w...", "...w....w...", ".gggggggggg.", ".gggggggggg.", ".gggwggwggg.",
           ".gggggggggg.", ".gggggggggg.", ".gggggggggg.", ".gggggggggg.", ".gggggggggg.", "............"],
  paper:  ["wwwwwww.....", "w.....ww....", "w.....w.w...", "w.....wwww..", "w.gg.....w..", "w........w..",
           "w.ggggg..w..", "w........w..", "w.gggg...w..", "w........w..", "wwwwwwwwww..", "............"]
};
const BAG = { y: [215,150,55], w: [255,240,210], k: [140,90,45] }, BILL = { g: [40,170,90], w: [200,250,215] };
const ICON_COLORS = { w: [235,235,230], g: [5,213,135], a: [255,176,59], y: [255,205,60], p: [135,122,255] };

function attentionHead(b, icon, label, right, t) {
  const big = b.h >= 64, k = big ? 2 : 1, y = big ? 3 : 1, iy = big ? 0 : 1;
  art(b, ICONS[icon], 2, iy, k, { w: [190,190,205], r: C.red, y: C.yellow });
  if (icon === "unplug") for (let j = 0; j < 7; j++) rect(b, 2 + j * k, iy + (6 - j) * k, k, k, C.red);   // la raya de «sin uso»
  text(b, label, 2 + 7 * k + 4, y, 1, C.gray);
  if (right) text(b, right, rx(b, right, 1), y, 1, mul(C.gray, ease((t - 0.4) / 0.5)));
}
// Avisos de «primero»: cortos y para el equipo, sin explicar lo obvio. Tres piezas centradas:
//   qué pasó (verde, parpadea dos veces) · el nombre (grande, blanco) · el cierre (VAMOLA!!!)
function firstOf(b, t, o) {
  const big = b.h >= 64, blink = t < 0.9 && (t * 6 | 0) % 2 === 1;
  sparkles(b, t, big ? 12 : 6, mul(C.bG, 0.5));
  const foot = !big ? "" : o.foot === undefined ? "VAMOLA!!!" : o.foot;   // en 256×32 no cabe con aire: va sin cierre
  const k = big ? 3 : 2, ik = big ? 2 : 1, iw = 12 * ik, gap = big ? 8 : 5;
  const nw = tw(o.name, k), x = (b.w - (iw + gap + nw)) >> 1;       // ícono + nombre, centrados juntos
  const y0 = big ? (b.h - (7 + 6 + 7 * k + (foot ? 6 + 7 : 0))) >> 1 : (foot ? 1 : 4);
  const ny = big ? y0 + 13 : (foot ? 10 : 14);
  if (!blink) text(b, o.what, cx(b, o.what, 1), y0, 1, C.bG);
  if (t > 0.25) {                                                     // el ícono aparece y rebota suave
    const bob = Math.round(Math.abs(Math.sin(t * 3)) * (big ? 2 : 1));
    art(b, ICONS[o.icon], x, ny + ((7 * k - iw) >> 1) - bob, ik, ICON_COLORS);
  }
  typed(b, o.name, x + iw + gap, ny, k, C.white, t, 0.4, 14);
  if (foot) text(b, foot, cx(b, foot, 1), big ? ny + 7 * k + 6 : 25, 1, mul(C.bLav, ease((t - (big ? 1.6 : 1.4)) / 0.5)));
}

const MEDAL = [[255,205,60], [200,205,215], [205,127,50]];   // oro, plata, bronce para los puestos 1, 2 y 3

const OWL = [
  "..o..........o..", "..oo........oo..", "..oooooooooooo..", ".oooooooooooooo.",
  ".owwwwoooowwwwo.", ".owkkwoooowkkwo.", ".owkkwoooowkkwo.", ".owwwwoyyowwwwo.",
  ".ooooooyyoooooo.", ".oooooooooooooo.", "..oooyyyyyyooo..", "..oooyyyyyyooo..",
  "...oooooooooo...", "....yy....yy....", "................", "................"
];
const CAKE = [
  ".......f........", "......fyf.......", ".......c........", ".......c........",
  "..pppppppppppp..", ".pppwppppwpppwp.", ".pbbpbbbpbbbbpb.", ".bbbbbbbbbbbbbb.",
  ".wwwwwwwwwwwwww.", ".bbbbbbbbbbbbbb.", ".bbppbbbbbbppbb.", ".bbbbbbbbbbbbbb.",
  "gggggggggggggggg", "................", "................", "................"
];
const ARROW = ["...x...", "..xxx..", ".xxxxx.", "xxxxxxx", "..xxx..", "..xxx..", "..xxx.."];
const owl = (b, x, y, k, blink) => art(b, OWL, x, y, k, { o: C.teal, w: C.white, k: blink ? C.white : [10,10,12], y: C.amber });


// --- Cartera: la vida de los créditos CreditopX después del desembolso (agregado el 26-nov-2026; todo de ejemplo) ---
// Se mira como la mira el negocio en la Weekly CT: la mora AL CORTE, el recaudo y lo recuperado POR MES y las metas POR
// TRIMESTRE. Lo diario queda para las alertas técnicas: con cortes fijos, la mora sube sola días después de cada corte.
// Cada uno tiene su versión completa en 384×64 y una corta (`brief`) para 256×64 y 256×32.
ICONS.receipt = ["wwwwwww", "w.....w", "w.www.w", "w.....w", "w.ww..w", "w.....w", "w.w.w.w"];   // tirilla de 7×7
const wide = b => b.w >= 384 && b.h >= 64;
function brief(b, t, o) {                       // la versión corta: cabecera, la cifra y una línea
  const big = b.h >= 64;
  head(b, o.head, C.hNeg, o.right || null, o.rc || C.gray, t);
  if (big) {
    text(b, o.value, 2, 16, 3, o.c);
    if (o.sub) text(b, o.sub, 2, 44, 1, mul(C.gray, ease((t - 1) / 0.5)));
    if (o.foot) text(b, o.foot, 2, 54, 1, mul(o.fc || C.bLav, ease((t - 1.3) / 0.5)));
  } else {
    text(b, o.value, 2, 11, 2, o.c);
    const sx = 2 + tw(o.value, 2) + 8;                      // en 256×32 la línea va al lado, sólo si cabe
    if (o.sub && sx + tw(o.sub, 1) <= b.w - 2) text(b, o.sub, sx, 18, 1, mul(C.gray, ease((t - 1) / 0.5)));
  }
}
function spark(b, x, y, w, h, vals, c, t, lo, hi) { // una línea de tendencia con sus puntos
  const n = vals.length, dx = w / (n - 1), at = i => [Math.round(x + i * dx), Math.round(y + h - (vals[i] - lo) / (hi - lo) * h)];
  vals.forEach((v, i) => {
    if (t < 0.3 + i * 0.15) return;
    const [px0, py] = at(i);
    if (i > 0) { const [qx, qy] = at(i - 1); for (let s = 0; s <= 1; s += 1 / dx) px(b, qx + (px0 - qx) * s, qy + (py - qy) * s, mul(c, 0.55)); }
    rect(b, px0 - 1, py - 1, 3, 3, i === n - 1 ? c : mul(c, 0.55));
  });
}
export { ARROW, BAG, BILL, C, CAKE, F, ICONS, ICON_COLORS, MEDAL, OWL, art, attentionHead, bar, brief, clamp, confetti, cx, ease, firstOf, fmt, hash, head, hsv, makeBuf, mix, mul, norm, owl, px, rect, rx, spark, sparkles, text, tw, typed, wave, wide }
