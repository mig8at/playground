// CORTAR UN BLOQUE DE UNA VISTA A SU MÓDULO (2026-11-28, Miguel: «ordenar el proyecto y el código… desacoplar piezas»). Una vista grande
// —views/DemoView.vue— es una sola función con cientos de nombres compartidos; sacar un bloque a mano es adivinar qué usa. Esto lo mide
// con el árbol del código (acorn) y hace el corte:
//  · el BLOQUE: las sentencias de primer nivel entre dos líneas de la vista (--de y --hasta: el comienzo de cada una);
//  · lo que el bloque USA de la vista → le llega por X (crearAlgo(X)): X.nombre, leído al usarlo; lo que además CAMBIA lleva su `set`;
//    lo que la vista importa, el módulo lo importa él;
//  · lo que el bloque ENTREGA —lo suyo que usa el resto de la vista o la plantilla—: lo fijo (funciones, const) vuelve desestructurado;
//    lo que cambia (let) queda en el módulo y la vista lo lee como INST.nombre.
// No cambia el orden en que corre nada: el módulo se crea donde estaba el bloque. Sin --aplicar sólo informa.
// También corta DENTRO de una función de un archivo normal (--archivo lib/x.js --dentro buildX --carpeta mundo): lo del módulo de afuera y lo
// de la función se prestan igual por X.
// Uso: node harness/cortar-bloque.mjs --vista src/views/DemoView.vue --de '// SUBIRSE A UN BUS' --hasta '// LA HERRAMIENTA' --nombre bus [--aplicar]
import fs from 'node:fs';import path from 'node:path';
import {parse} from 'acorn';import {walk} from 'estree-walker';
const arg=k=>{const i=process.argv.indexOf('--'+k);return i<0?null:process.argv[i+1];},APLICAR=process.argv.includes('--aplicar');
const VISTA=arg('vista')||arg('archivo')||'src/views/DemoView.vue',DE=arg('de'),HASTA=arg('hasta'),NOMBRE=arg('nombre'),TITULO=arg('titulo')||NOMBRE,DENTRO=arg('dentro'),CARPETA=arg('carpeta')||'demo',ES_VUE=VISTA.endsWith('.vue');
if(!DE||!HASTA||!NOMBRE){console.error('faltan --de, --hasta o --nombre');process.exit(2);}
const mayus=s=>s[0].toUpperCase()+s.slice(1),FABRICA='crear'+mayus(NOMBRE),INST=NOMBRE.toUpperCase()+'_';
const sfc=fs.readFileSync(VISTA,'utf8'),s0=ES_VUE?sfc.indexOf('<script setup>')+'<script setup>'.length:0,s1=ES_VUE?sfc.indexOf('</script>',s0):sfc.length,js=sfc.slice(s0,s1),plantilla=ES_VUE?sfc.slice(s1):'';
const lineaDe=marca=>{const ls=js.split('\n');let o=0;for(const l of ls){if(l.trimStart().startsWith(marca))return o;o+=l.length+1;}throw new Error('no hay una línea que empiece con: '+marca);};
const A=lineaDe(DE),B=lineaDe(HASTA);if(B<=A)throw new Error('--hasta queda antes que --de');
const ast=parse(js,{ecmaVersion:'latest',sourceType:'module',locations:false});
// ---- los nombres que ata un patrón ----
const ata=(p,out=[])=>{if(!p)return out;if(p.type==='Identifier')out.push(p);else if(p.type==='ObjectPattern')for(const q of p.properties)ata(q.type==='RestElement'?q.argument:q.value,out);
 else if(p.type==='ArrayPattern')for(const q of p.elements)ata(q,out);else if(p.type==='AssignmentPattern')ata(p.left,out);else if(p.type==='RestElement')ata(p.argument,out);return out;};
// ---- primer nivel: quién declara qué, y cómo ----
const top=new Map();// nombre → {clase: 'import'|'function'|'const'|'let', nodo (la sentencia), fuente (import)}
// (--dentro f: el bloque está en el cuerpo de la función f —un archivo que es una sola función enorme, lib/world3d.js buildWorld—: sus
// sentencias son el «primer nivel», y lo del módulo de afuera también se presta por X)
const FN=DENTRO?ast.body.map(n=>n.type==='ExportNamedDeclaration'&&n.declaration?n.declaration:n).find(n=>n.type==='FunctionDeclaration'&&n.id.name===DENTRO):null;if(DENTRO&&!FN)throw new Error('no hay una función '+DENTRO);
const SENT=FN?FN.body.body:ast.body;
for(const st0 of [...ast.body,...(FN?[...FN.body.body]:[])]){const st=st0.type==='ExportNamedDeclaration'&&st0.declaration?st0.declaration:st0;if(st.type==='ImportDeclaration')for(const sp of st.specifiers)top.set(sp.local.name,{clase:'import',nodo:st,sp});
 else if(st.type==='FunctionDeclaration')top.set(st.id.name,{clase:'function',nodo:st});else if(st.type==='ClassDeclaration')top.set(st.id.name,{clase:'const',nodo:st});
 else if(st.type==='VariableDeclaration')for(const d of st.declarations)for(const id of ata(d.id))top.set(id.name,{clase:st.kind==='const'?'const':'let',nodo:st});}
if(FN)for(const prm of FN.params)for(const id of ata(prm))top.set(id.name,{clase:'let',nodo:FN});
const enBloque=n=>n.start>=A&&n.start<B,delBloque=new Set([...top].filter(([,v])=>v.clase!=='import'&&v.nodo!==FN&&enBloque(v.nodo)).map(([k])=>k));
if(SENT.some(st=>enBloque(st)&&st.type==='ReturnStatement'))throw new Error('el bloque tiene un return de la función: no se puede cortar');
// ---- las referencias, con su alcance ----
const esAlcance=n=>/^(Program|BlockStatement|FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ForStatement|ForInStatement|ForOfStatement|CatchClause|SwitchStatement|StaticBlock)$/.test(n.type);
const declaraciones=n=>{const N=new Set(),decl=st=>{if(!st)return;if(st.type==='VariableDeclaration')for(const d of st.declarations)for(const id of ata(d.id))N.add(id.name);else if((st.type==='FunctionDeclaration'||st.type==='ClassDeclaration')&&st.id)N.add(st.id.name);};
 if(n.type==='Program')for(const st of n.body)if(st.type==='ImportDeclaration')for(const sp of st.specifiers)N.add(sp.local.name);/* (lo importado es del programa) */
 if(n.type==='Program'||n.type==='BlockStatement'||n.type==='StaticBlock')n.body.forEach(decl);else if(n.type==='SwitchStatement')n.cases.forEach(c=>c.consequent.forEach(decl));
 else if(/^Function|^Arrow/.test(n.type)){for(const p of n.params)for(const id of ata(p))N.add(id.name);if(n.type==='FunctionExpression'&&n.id)N.add(n.id.name);}
 else if(n.type==='ForStatement')decl(n.init);else if(n.type==='ForInStatement'||n.type==='ForOfStatement')decl(n.left);else if(n.type==='CatchClause')for(const id of ata(n.param))N.add(id.name);return N;};
const atados=new WeakSet(),escritos=new WeakSet();
walk(ast,{enter(n){if(n.type==='VariableDeclarator')for(const id of ata(n.id))atados.add(id);if(/^Function|^Arrow/.test(n.type)){for(const p of n.params)for(const id of ata(p))atados.add(id);if(n.id)atados.add(n.id);}
  if(n.type==='ClassDeclaration'&&n.id)atados.add(n.id);if(n.type==='CatchClause')for(const id of ata(n.param))atados.add(id);
  if(n.type==='AssignmentExpression')for(const id of ata(n.left))escritos.add(id);if(n.type==='UpdateExpression'&&n.argument.type==='Identifier')escritos.add(n.argument);
  if((n.type==='ForInStatement'||n.type==='ForOfStatement')&&n.left.type!=='VariableDeclaration')for(const id of ata(n.left))escritos.add(id);}});
const refs=[];// {nombre, nodo, escribe, corta (propiedad abreviada {a})}
const raices=new Set();
{const pila=[];walk(ast,{enter(n,parent,prop){if(esAlcance(n)){const D=declaraciones(n);if(n===ast||(FN&&(n===FN||n===FN.body))){if(n===ast&&FN)for(const st of n.body)if(st.type==='ExportNamedDeclaration'&&st.declaration){const d=st.declaration;if(d.id)D.add(d.id.name);else for(const q of d.declarations||[])for(const id of ata(q.id))D.add(id.name);}raices.add(D);}pila.push(D);}
   if(n.type!=='Identifier'||atados.has(n))return;
   if(parent){const t=parent.type;if(t==='MemberExpression'&&prop==='property'&&!parent.computed)return;if((t==='Property'||t==='MethodDefinition'||t==='PropertyDefinition')&&prop==='key'&&!parent.computed)return;
    if(/^Import|^Export/.test(t)&&t!=='ExportDefaultDeclaration'&&t!=='ImportExpression')return;if(t==='LabeledStatement'||t==='BreakStatement'||t==='ContinueStatement'||t==='MetaProperty')return;}
   // (¿de primer nivel? el alcance más cercano que lo declara tiene que ser el del programa)
   let donde=-1;for(let i=pila.length-1;i>=0;i--)if(pila[i].has(n.name)){donde=i;break;}if(donde<0||!raices.has(pila[donde])||!top.has(n.name))return;
   refs.push({nombre:n.name,nodo:n,escribe:escritos.has(n),corta:parent?.type==='Property'&&parent.shorthand&&prop==='value'});},
  leave(n){if(esAlcance(n))pila.pop();}});}
// (en una propiedad abreviada, acorn da la clave y el valor en el mismo lugar: se cuenta una vez, como valor)
const usa=new Map(),entrega=new Map();
for(const r of refs){const dentro=r.nodo.start>=A&&r.nodo.start<B,suyo=delBloque.has(r.nombre);
 if(dentro&&!suyo){const u=usa.get(r.nombre)||usa.set(r.nombre,{n:0,escribe:false,refs:[]}).get(r.nombre);u.n++;u.escribe=u.escribe||r.escribe;u.refs.push(r);}
 if(!dentro&&suyo){const e=entrega.get(r.nombre)||entrega.set(r.nombre,{n:0,escribe:false,refs:[],plantilla:false}).get(r.nombre);e.n++;e.escribe=e.escribe||r.escribe;e.refs.push(r);}}
for(const nombre of delBloque)if(new RegExp('(?<![.\\w$])'+nombre.replace(/\$/g,'\\$')+'\\b').test(plantilla.slice(0,plantilla.indexOf('<style')>0?plantilla.indexOf('<style'):undefined))){const e=entrega.get(nombre)||entrega.set(nombre,{n:0,escribe:false,refs:[],plantilla:false}).get(nombre);e.plantilla=true;}
// ---- el informe ----
const importados=[...usa].filter(([k])=>top.get(k).clase==='import').map(([k])=>k),porX=[...usa].filter(([k])=>top.get(k).clase!=='import');
const malEscritos=porX.filter(([k,u])=>u.escribe&&top.get(k).clase!=='let').map(([k])=>k);
const vivos=[...entrega].filter(([k,e])=>top.get(k).clase==='let'||e.escribe),fijos=[...entrega].filter(([k,e])=>!(top.get(k).clase==='let'||e.escribe));
const vivosEnPlantilla=vivos.filter(([,e])=>e.plantilla).map(([k])=>k);
console.log(`bloque «${NOMBRE}»: ${js.slice(A,B).split('\n').length-1} líneas, ${(B-A/1)|0} → ${((B-A)/1024).toFixed(1)} KB · declara ${delBloque.size}`);
console.log(`  usa de la vista (por X): ${porX.length} — ${porX.map(([k,u])=>k+(u.escribe?'✎':'')).join(', ')}`);
console.log(`  importa él: ${importados.join(', ')||'—'}`);
console.log(`  entrega fijo: ${fijos.map(([k,e])=>k+(e.plantilla?'ᵖ':'')).join(', ')||'—'}`);
console.log(`  entrega vivo (${INST}.x): ${vivos.map(([k,e])=>k+(e.escribe?'✎':'')+(e.plantilla?'ᵖ':'')).join(', ')||'—'}`);
// (lo fijo que se entrega y se usa ANTES del lugar del bloque: si eso corre durante el armado —y no más tarde, dentro de una función que se llama
// después—, el módulo todavía no existe: pasó con pintarVidrios en lib/world3d.js, 2026-11-28. Aviso, no freno: hay que mirar)
{const antes=fijos.filter(([k,e])=>e.refs.some(r=>r.nodo.start<A)).map(([k])=>k);if(antes.length)console.log(`  ⚠ se usan antes del bloque (mirar que no sea durante el armado): ${antes.join(', ')}`);}
if(malEscritos.length)console.log(`  ✗ el bloque cambia algo que la vista declara fijo: ${malEscritos.join(', ')}`);
if(vivosEnPlantilla.length)console.log(`  ✗ la plantilla usa algo vivo del bloque (no se puede leer como ${INST}.x sin tocarla): ${vivosEnPlantilla.join(', ')}`);
if(!APLICAR||malEscritos.length||vivosEnPlantilla.length)process.exit(malEscritos.length||vivosEnPlantilla.length?1:0);
// (el nombre de lo que presta la vista: X, salvo que el bloque ya use ese nombre —una X local lo taparía: pasó con la linterna, 2026-11-28—)
const usados=new Set();walk(ast,{enter(n){if(n.type==='Identifier'&&n.start>=A&&n.start<B)usados.add(n.name);}});const CTX=['X','V_','VISTA_X','CTX_'].find(n=>!usados.has(n)&&!top.has(n));
// ---- el corte ----
// (los cambios de texto, de atrás para adelante, sobre el JS de la vista)
const cambios=[];
for(const [k,u] of porX)for(const r of u.refs)cambios.push({a:r.nodo.start,b:r.nodo.end,t:r.corta?`${k}:${CTX}.${k}`:`${CTX}.${k}`});
for(const [k,e] of vivos)for(const r of e.refs)cambios.push({a:r.nodo.start,b:r.nodo.end,t:r.corta?`${k}:${INST}.${k}`:`${INST}.${k}`});
// (una propiedad abreviada sale dos veces —clave y valor en el mismo lugar—: una sola)
const vistos=new Set(),limpios=cambios.filter(c=>{const k=c.a+':'+c.b;if(vistos.has(k))return false;vistos.add(k);return true;}).sort((p,q)=>q.a-p.a);
let nuevo=js;for(const c of limpios)nuevo=nuevo.slice(0,c.a)+c.t+nuevo.slice(c.b);
// (el bloque, ya cambiado: sus límites se corrieron con los cambios de antes de cada uno)
const corre=o=>o+limpios.filter(c=>c.a<o).reduce((d,c)=>d+c.t.length-(c.b-c.a),0),A2=corre(A),B2=corre(B),cuerpo=nuevo.slice(A2,B2).replace(/\n$/,'');
const dir=path.join(path.dirname(VISTA),CARPETA),archivo=path.join(dir,NOMBRE+'.js');if(fs.existsSync(archivo))throw new Error('ya existe '+archivo);
const rutaDe=f=>{if(!f.startsWith('.'))return f;const r=path.relative(dir,path.join(path.dirname(VISTA),f)).split(path.sep).join('/');return r.startsWith('.')?r:'./'+r;};
const porFuente=new Map();for(const k of importados){const {nodo,sp}=top.get(k),f=rutaDe(nodo.source.value),e=porFuente.get(f)||porFuente.set(f,{def:null,ns:null,nom:[]}).get(f);
 if(sp.type==='ImportDefaultSpecifier')e.def=k;else if(sp.type==='ImportNamespaceSpecifier')e.ns=k;else e.nom.push(sp.imported.name===k?k:`${sp.imported.name} as ${k}`);}
const imports=[...porFuente].map(([f,e])=>e.ns?`import * as ${e.ns} from '${f}';`:`import ${[e.def,e.nom.length?`{${e.nom.join(',')}}`:null].filter(Boolean).join(',')} from '${f}';`).join('\n');
const devuelve=[...fijos.map(([k])=>k),...vivos.map(([k,e])=>`get ${k}(){return ${k};}`+(e.escribe?`,set ${k}(v){${k}=v;}`:''))].join(',');
const modulo=`// ${TITULO.toUpperCase()}, fuera de la vista (cortado de ${path.basename(VISTA)} con harness/cortar-bloque.mjs, ${new Date().toISOString().slice(0,10)}).\n// ${FABRICA}(${CTX}): ${CTX} es lo que la vista le presta —cada ${CTX}.nombre se lee (y, si lleva set, se cambia) al usarlo—; devuelve lo que la vista usa de acá.\n${imports}\n\nexport function ${FABRICA}(${CTX}){\n${cuerpo}\n return {${devuelve}};}\n`;
const presta=porX.map(([k,u])=>`get ${k}(){return ${k};}`+(u.escribe?`,set ${k}(v){${k}=v;}`:'')).join(',');
const enVista=`${FN?' ':''}// ${TITULO.toUpperCase()} (${CARPETA}/${NOMBRE}.js): ${FN?'el armado':'la vista'} le presta lo suyo y recibe lo que usa.\n${FN?' ':''}const ${INST}=${FABRICA}({${presta}});\n${fijos.length?`${FN?' ':''}const {${fijos.map(([k])=>k).join(',')}}=${INST};\n`:''}`;
nuevo=nuevo.slice(0,A2)+enVista+nuevo.slice(B2);
// (el import del módulo, después del último import de la vista)
{const ult=[...ast.body].filter(n=>n.type==='ImportDeclaration').pop(),fin=corre(ult.end);nuevo=nuevo.slice(0,fin)+`\nimport {${FABRICA}} from './${CARPETA}/${NOMBRE}.js';`+nuevo.slice(fin);}
fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(archivo,modulo);fs.writeFileSync(VISTA,sfc.slice(0,s0)+nuevo+sfc.slice(s1));
console.log(`  cortado → ${archivo} (${(modulo.length/1024).toFixed(1)} KB); la vista queda en ${((sfc.length-js.length+nuevo.length)/1024).toFixed(0)} KB`);
