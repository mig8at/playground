// EL INSPECTOR (2026-12-11, Miguel: «desde el harness podamos hacer todas las pruebas pesadas… también eso de ver la ciudad en pisos, eso debe
// ser más del harness que del juego»). Lo que sirve para mirar y medir la ciudad —no para jugar— salió del juego y vive acá: lo agrega el
// servidor de desarrollo encima del juego SÓLO con ?inspector en la dirección (vite.config.js, «el inspector»); el juego compilado no lo trae.
// Usa los ganchos del juego en desarrollo (window.__demo):
//  · RENDIMIENTO: cuadros por segundo, lo que tarda un cuadro y el peor, dibujos, triángulos, resolución y tarjeta (__demo.rinde, lo que mide
//    views/demo/graficos.js para bajar la resolución sola);
//  · VER POR DENTRO: la ciudad entera o sólo un piso, destapado (?piso=N: lib/capas3d.js planoSoloPiso), y hasta qué piso se arma (?pisos=N);
//  · LAS CAPAS: desarmar la ciudad —cada capa con sus mallas y sus triángulos, quitar y poner— (__demo.capasCiudad: lib/capas3d.js);
//  · LOS PORTALES de la oclusión, para depurarla (__demo.world.portales).
// Alt+I lo esconde y lo muestra. Sin dependencias: DOM y estilos propios.
const q=new URLSearchParams(location.search),irA=(k,v)=>{const u=new URL(location.href);if(v)u.searchParams.set(k,v);else u.searchParams.delete(k);u.searchParams.set('inspector','1');location.href=u.toString();};
const d=()=>window.__demo;
const css=`#inspector{position:fixed;left:16px;top:96px;z-index:50;width:280px;max-height:calc(100vh - 120px);overflow:auto;font:12px system-ui;color:#e8edf2;background:rgba(10,14,22,.88);border:1px solid rgba(255,255,255,.16);border-radius:12px;backdrop-filter:blur(10px);box-shadow:0 10px 30px rgba(0,0,0,.4)}
#inspector header{display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-bottom:1px solid rgba(255,255,255,.1);font-weight:700;letter-spacing:.3px}#inspector header small{color:#9aa6b2;font-weight:400}
#inspector section{padding:9px 12px;border-bottom:1px solid rgba(255,255,255,.07)}#inspector h3{margin:0 0 6px;font:700 11px system-ui;text-transform:uppercase;letter-spacing:.6px;color:#9aa6b2;cursor:pointer}
#inspector .fps{font:700 26px system-ui;color:#2ee88a}#inspector .fps.lento{color:#f2c230}#inspector .fps.malo{color:#ff6b6b}#inspector dl{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;margin:4px 0 0}#inspector dt{color:#9aa6b2}#inspector dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}
#inspector button{border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.07);color:#e8edf2;border-radius:6px;padding:3px 8px;font:600 12px system-ui;cursor:pointer;margin:2px 2px 0 0}#inspector button.on{border-color:#2ee88a;background:rgba(46,232,138,.2)}
#inspector ul{list-style:none;margin:0;padding:0;display:grid;gap:2px}#inspector li{display:flex;justify-content:space-between;gap:6px}#inspector li.sub{padding-left:14px}#inspector li.mal{color:#ffb3b3}#inspector li small{color:#9aa6b2;white-space:nowrap}#inspector .cerrada>:not(h3){display:none}`;
function armar(){const s=document.createElement('style');s.textContent=css;document.head.appendChild(s);
 const el=document.createElement('aside');el.id='inspector';el.setAttribute('aria-label','Inspector de la ciudad');
 el.innerHTML=`<header>Inspector <small>Alt+I</small></header>
  <section data-s="rinde"><h3>Rendimiento</h3><div class="fps">—</div><dl></dl></section>
  <section data-s="pisos"><h3>Ver por dentro</h3><div class="ver"></div><div style="margin-top:6px;color:#9aa6b2">Armar hasta el piso</div><div class="hasta"></div></section>
  <section data-s="capas" class="cerrada"><h3>Capas · desarmar la ciudad</h3><ul></ul></section>
  <section data-s="portales"><h3>Oclusión</h3><button class="portales">Ver los portales</button></section>`;
 document.body.appendChild(el);
 for(const h of el.querySelectorAll('h3'))h.onclick=()=>{h.parentElement.classList.toggle('cerrada');if(h.parentElement.dataset.s==='capas')capas();};
 addEventListener('keydown',e=>{if(e.altKey&&e.code==='KeyI'){el.style.display=el.style.display==='none'?'':'none';e.preventDefault();}});
 // (ver por dentro: Todo y cada piso —recarga con ?piso=N—; y hasta qué piso se arma —?pisos=N—)
 const piso=+(q.get('piso')||0),pisos=+(q.get('pisos')||0),N=Math.max(1,d().pisosMax||1),ver=el.querySelector('.ver'),hasta=el.querySelector('.hasta');
 for(let n=0;n<=N;n++){const b=document.createElement('button');b.textContent=n?String(n):'Todo';b.className=(n===piso?'on':'');b.title=n?`Sólo el piso ${n} de toda la ciudad, destapado`:'La ciudad entera';b.onclick=()=>irA('piso',n||null);ver.appendChild(b);}
 for(const n of [0,1,2,3,4]){const b=document.createElement('button');b.textContent=n?String(n):'todos';b.className=(n===pisos?'on':'');b.onclick=()=>irA('pisos',n||null);hasta.appendChild(b);}
 // (los portales)
 const bp=el.querySelector('.portales');let pOn=false;bp.onclick=()=>{pOn=!pOn;d().world?.portales?.(pOn);d().barrios?.portales?.(pOn);bp.classList.toggle('on',pOn);};
 // (las capas: en árbol, con sus mallas y triángulos; marcadas, se ven)
 function capas(){const C=d().capasCiudad,ul=el.querySelector('[data-s=capas] ul');if(!C)return;const inv=new Map(C.inventario().map(e=>[e.capa,e])),quitadas=C.quitadas,filas=[];
  for(const [k,t] of Object.entries(C.lista)){const hijos=[...inv.values()].filter(e=>e.capa===k||e.capa.startsWith(k+':'));const mallas=hijos.reduce((a,e)=>a+e.mallas,0),tri=hijos.reduce((a,e)=>a+e.tri,0);if(!mallas)continue;
   filas.push({k,t,sub:k.includes(':'),mallas,tri,quitada:quitadas.some(q=>k===q||k.startsWith(q+':'))});}
  const sin=inv.get('sin capa');ul.innerHTML='';
  for(const f of filas){const li=document.createElement('li');li.className=f.sub?'sub':'';li.innerHTML=`<label><input type="checkbox" ${f.quitada?'':'checked'}> ${f.t}</label><small>${f.mallas} · ${Math.round(f.tri/1000)} mil tri</small>`;
   li.querySelector('input').onchange=()=>{if(C.quitadas.some(q=>f.k===q||f.k.startsWith(q+':')))C.poner(f.k);else C.quitar(f.k);capas();};ul.appendChild(li);}
  if(sin){const li=document.createElement('li');li.className='mal';li.innerHTML=`<span>Sin capa (quedaría flotando)</span><small>${sin.mallas} · ${Math.round(sin.tri/1000)} mil tri</small>`;ul.appendChild(li);}}
 // (el rendimiento, dos veces por segundo)
 const fps=el.querySelector('.fps'),dl=el.querySelector('[data-s=rinde] dl');
 setInterval(()=>{const r=d()?.rinde;if(!r)return;fps.textContent=`${r.fps} cuadros/s`;fps.className='fps'+(r.fps<25?' malo':r.fps<40?' lento':'');
  dl.innerHTML=`<dt>cuadro</dt><dd>${r.ms} ms</dd><dt>el peor</dt><dd>${r.peor} ms</dd><dt>dibujos</dt><dd>${r.llamadas.toLocaleString('es-CO')}</dd><dt>triángulos</dt><dd>${r.tris} mil</dd><dt>resolución</dt><dd>${r.res} · ${r.escala} %</dd><dt>tarjeta</dt><dd>${r.tarjeta}</dd>`;},500);
 window.__inspector={capas,el};}
// (espera a que la ciudad esté lista: los ganchos del juego)
(function esperar(){if(d()?.recuadro&&d()?.capasCiudad)armar();else setTimeout(esperar,300);})();
