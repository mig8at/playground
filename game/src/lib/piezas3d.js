// EL CATÁLOGO DE PIEZAS (2026-11-28, Miguel: «buscar un orden jerárquico para poder desacoplar piezas del mundo fácilmente, de forma lógica…
// poder hacer operaciones fácilmente, como si fueran consultas SQL: desacoplar o juntar piezas»). El mundo, como una tabla: cada FILA es
// una pieza que se puede quitar y poner sola, y sus COLUMNAS dicen de quién es y qué es:
//   tipo     'edificio' (después: 'casa', 'calle', 'arbol'…)        id        su dueño: el lote del edificio
//   parte    'fachada' | 'losa' | 'techo' | 'escalera' | 'vidrio'    piso      0, 1, 2…; el techo, −1
//   material el del paquete (MI_Brick…, 'vidrio')                    tri       sus triángulos
// La jerarquía es el orden de las columnas: tipo → id → piso → parte. Una CONSULTA elige filas y opera sobre ellas:
//   piezas.donde({tipo:'edificio',id:53}).quitar()                    // el edificio 53, entero
//   piezas.donde({parte:'techo'}).quitar()                            // todos los techos
//   piezas.donde({id:53,piso:{'>=':1}}).quitar()                      // del 53, del segundo piso para arriba
//   piezas.donde('tipo=edificio parte=fachada,vidrio piso=0').poner() // lo mismo, escrito
//   piezas.donde({parte:'losa'}).agrupar('piso')                      // {0: {filas, tri}, 1: …}
//   piezas.sql('quitar donde id=53 y piso>=1') · piezas.sql('contar donde parte=techo') · piezas.sql('poner')
// Quitar no borra: marca la fila (`quitada`) y le avisa a quien la dibuja —su fuente— para que la apague; poner la devuelve. Lo quitado
// queda quitado aunque la oclusión o la distancia prendan y apaguen lo demás (lib/downtown3d.js aplicar). Puro: no sabe de three.
const OPS={'=':(a,b)=>a===b,'!=':(a,b)=>a!==b,'>':(a,b)=>a>b,'>=':(a,b)=>a>=b,'<':(a,b)=>a<b,'<=':(a,b)=>a<=b};
const valor=t=>t===''?t:isNaN(+t)?t:+t;
// (una condición escrita —'tipo=edificio piso>=1 parte=losa,techo'— a la forma de objeto; «y», «and» y las comas entre condiciones, de adorno)
export function leerCondicion(txt){const q={};for(const t of String(txt||'').trim().split(/\s+(?:y|and)\s+|\s+|;/i).filter(Boolean)){const m=/^([a-záéíóúñ_]+)(!=|>=|<=|=|>|<)(.+)$/i.exec(t);if(!m)throw new Error(`No entiendo «${t}»: va columna, operador y valor, como piso>=1`);
  const vs=m[3].split(',').map(valor);q[m[1]]=m[2]==='='?(vs.length>1?vs:vs[0]):{...(typeof q[m[1]]==='object'&&!Array.isArray(q[m[1]])?q[m[1]]:{}),[m[2]]:vs[0]};}return q;}
// (¿la fila cumple? cada columna: un valor, una lista —alguno—, una función, o {operador: valor} —todos—)
export function cumple(f,q){for(const [k,c] of Object.entries(q)){const v=f[k];if(typeof c==='function'){if(!c(v,f))return false;}else if(Array.isArray(c)){if(!c.includes(v))return false;}
  else if(c&&typeof c==='object'){for(const [op,b] of Object.entries(c)){if(!OPS[op])throw new Error(`Operador desconocido: ${op}`);if(!OPS[op](v,b))return false;}}else if(v!==c)return false;}return true;}

export function crearCatalogo(){const filas=[],fuentes=new Set();
 const refrescar=fs=>{const vistas=new Set();for(const f of fs)if(f.fuente&&!vistas.has(f.fuente)){vistas.add(f.fuente);f.fuente();}};
 const consulta=fs=>({filas:fs,contar:()=>fs.length,triangulos:()=>fs.reduce((a,f)=>a+(f.tri||0),0),
  quitar(){let n=0;for(const f of fs)if(!f.quitada){f.quitada=true;n++;}refrescar(fs);return n;},
  poner(){let n=0;for(const f of fs)if(f.quitada){f.quitada=false;n++;}refrescar(fs);return n;},
  donde:q=>consulta(fs.filter(f=>cumple(f,typeof q==='string'?leerCondicion(q):q))),
  valores:col=>[...new Set(fs.map(f=>f[col]))].sort((a,b)=>a>b?1:a<b?-1:0),
  agrupar(col){const g={};for(const f of fs){const e=g[f[col]]||(g[f[col]]={filas:0,tri:0,quitadas:0});e.filas++;e.tri+=f.tri||0;if(f.quitada)e.quitadas++;}return g;}});
 return {
  // agregar(filas, refrescar): las piezas de una fuente —quien las dibuja— y la función que aplica sus `quitada`
  agregar(lista,fuente=null){for(const f of lista){if(fuente)f.fuente=fuente;if(f.quitada==null)f.quitada=false;filas.push(f);}if(fuente)fuentes.add(fuente);return lista.length;},
  donde:q=>consulta(filas).donde(q||{}),todas:()=>consulta(filas),quitadas:()=>consulta(filas.filter(f=>f.quitada)),
  columnas:()=>['tipo','id','piso','parte','material'],
  // sql('quitar donde id=53 y piso>=1') · sql('poner') · sql('contar donde parte=techo') · sql('agrupar parte donde id=53')
  sql(txt){const m=/^\s*(quitar|poner|contar|triangulos|agrupar\s+\S+|valores\s+\S+)(?:\s+donde\s+(.+))?\s*$/i.exec(txt||'');if(!m)throw new Error('Va: quitar | poner | contar | triangulos | agrupar <columna> | valores <columna>, y después «donde …»');
   const c=consulta(filas).donde(m[2]||{}),[op,col]=m[1].toLowerCase().split(/\s+/);return op==='agrupar'?c.agrupar(col):op==='valores'?c.valores(col):c[op]();},
 };}
