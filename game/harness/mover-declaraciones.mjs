// MOVER DECLARACIONES DE UN MÓDULO A OTRO (2026-11-28, Miguel: «ordenar el proyecto y el código»). Un archivo como engine/blueprint.js no es
// una función enorme —eso lo corta harness/cortar-bloque.mjs— sino cien funciones y tablas sueltas. Partirlo es mover un grupo a su archivo
// con sus importaciones, y eso se mide con el árbol del código (acorn):
//  · el GRUPO: las declaraciones de primer nivel que se nombran (--nombres a,b,c); con --exclusivos se suman las que sólo usa el grupo;
//  · lo que el grupo USA del archivo de origen → el archivo nuevo lo importa de él (y el origen lo exporta si no lo hacía);
//  · lo que el origen USA del grupo → lo importa del archivo nuevo; lo que el origen exportaba y se fue, lo sigue exportando (re-exporta):
//    nadie de afuera cambia su import;
//  · ✗ lo que NO se puede: una tabla (const) del grupo que, al cargarse, lee una tabla del origen —el origen todavía no cargó: los dos
//    archivos se importan en círculo y el nuevo carga primero—. Las funciones no tienen ese problema: leen al llamarse.
// Sin --aplicar sólo informa. Sin --nombres, lista las declaraciones con su tamaño y quién las usa.
// Uso: node harness/mover-declaraciones.mjs --archivo src/engine/blueprint.js --nombres islaStage --exclusivos --destino src/engine/plano/isla.js [--aplicar]
import fs from 'node:fs';import path from 'node:path';
import {parse} from 'acorn';import {walk} from 'estree-walker';
const arg=k=>{const i=process.argv.indexOf('--'+k);return i<0?null:process.argv[i+1];},APLICAR=process.argv.includes('--aplicar'),EXCL=process.argv.includes('--exclusivos');
const ARCHIVO=arg('archivo'),DESTINO=arg('destino'),NOMBRES=(arg('nombres')||'').split(',').filter(Boolean),TITULO=arg('titulo')||'';
if(!ARCHIVO){console.error('falta --archivo');process.exit(2);}
const js=fs.readFileSync(ARCHIVO,'utf8'),ast=parse(js,{ecmaVersion:'latest',sourceType:'module'});
const ata=(p,out=[])=>{if(!p)return out;if(p.type==='Identifier')out.push(p);else if(p.type==='ObjectPattern')for(const q of p.properties)ata(q.type==='RestElement'?q.argument:q.value,out);
 else if(p.type==='ArrayPattern')for(const q of p.elements)ata(q,out);else if(p.type==='AssignmentPattern')ata(p.left,out);else if(p.type==='RestElement')ata(p.argument,out);return out;};
// ---- las sentencias de primer nivel: qué declara cada una ----
const sent=[],dueno=new Map(),imports=new Map();// sent: {nodo, decl (la declaración, sin el export), nombres, exporta, clase}; dueno: nombre → sentencia
for(const n of ast.body){if(n.type==='ImportDeclaration'){for(const sp of n.specifiers)imports.set(sp.local.name,{nodo:n,sp});continue;}
 const d=(n.type==='ExportNamedDeclaration'||n.type==='ExportDefaultDeclaration')&&n.declaration?n.declaration:n,nombres=d.type==='FunctionDeclaration'||d.type==='ClassDeclaration'?[d.id.name]:d.type==='VariableDeclaration'?d.declarations.flatMap(q=>ata(q.id).map(i=>i.name)):[];
 const s={nodo:n,decl:d,nombres,exporta:n.type==='ExportNamedDeclaration'&&!!n.declaration,clase:d.type==='FunctionDeclaration'?'function':d.type==='VariableDeclaration'?d.kind:'otra',usa:new Map()};sent.push(s);for(const k of nombres)dueno.set(k,s);}
// ---- las referencias de cada sentencia a nombres de primer nivel (con su alcance) ----
const esAlcance=n=>/^(Program|BlockStatement|FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ForStatement|ForInStatement|ForOfStatement|CatchClause|SwitchStatement|StaticBlock)$/.test(n.type);
const declaraciones=n=>{const N=new Set(),decl=st=>{if(!st)return;if(st.type==='ExportNamedDeclaration'&&st.declaration)st=st.declaration;if(st.type==='VariableDeclaration')for(const d of st.declarations)for(const id of ata(d.id))N.add(id.name);else if((st.type==='FunctionDeclaration'||st.type==='ClassDeclaration')&&st.id)N.add(st.id.name);};
 if(n.type==='Program'){for(const st of n.body)if(st.type==='ImportDeclaration')for(const sp of st.specifiers)N.add(sp.local.name);n.body.forEach(decl);}else if(n.type==='BlockStatement'||n.type==='StaticBlock')n.body.forEach(decl);else if(n.type==='SwitchStatement')n.cases.forEach(c=>c.consequent.forEach(decl));
 else if(/^Function|^Arrow/.test(n.type)){for(const p of n.params)for(const id of ata(p))N.add(id.name);if(n.type==='FunctionExpression'&&n.id)N.add(n.id.name);}
 else if(n.type==='ForStatement')decl(n.init);else if(n.type==='ForInStatement'||n.type==='ForOfStatement')decl(n.left);else if(n.type==='CatchClause')for(const id of ata(n.param))N.add(id.name);return N;};
const atados=new WeakSet();walk(ast,{enter(n){if(n.type==='VariableDeclarator')for(const id of ata(n.id))atados.add(id);if(/^Function|^Arrow/.test(n.type)){for(const p of n.params)for(const id of ata(p))atados.add(id);if(n.id)atados.add(n.id);}
  if(n.type==='ClassDeclaration'&&n.id)atados.add(n.id);if(n.type==='CatchClause')for(const id of ata(n.param))atados.add(id);}});
{const pila=[];let actual=null,hondo=0;walk(ast,{enter(n,parent,prop){if(parent===ast)actual=sent.find(s=>s.nodo===n)||null;if(esAlcance(n))pila.push(declaraciones(n));if(/^Function|^Arrow/.test(n.type))hondo++;
   if(n.type!=='Identifier'||atados.has(n)||!actual)return;
   if(parent){const t=parent.type;if(t==='MemberExpression'&&prop==='property'&&!parent.computed)return;if((t==='Property'||t==='MethodDefinition'||t==='PropertyDefinition')&&prop==='key'&&!parent.computed)return;
    if(/^Import|^Export/.test(t)&&t!=='ExportDefaultDeclaration'&&t!=='ImportExpression')return;if(t==='LabeledStatement'||t==='BreakStatement'||t==='ContinueStatement'||t==='MetaProperty')return;}
   let donde=-1;for(let i=pila.length-1;i>=0;i--)if(pila[i].has(n.name)){donde=i;break;}if(donde!==0)return;
   // (ya: se lee al cargar el archivo —fuera de toda función—; si no, al llamarse)
   const u=actual.usa.get(n.name)||actual.usa.set(n.name,{ya:false}).get(n.name);if(hondo===0)u.ya=true;},
  leave(n){if(esAlcance(n))pila.pop();if(/^Function|^Arrow/.test(n.type))hondo--;}});}
const kb=n=>((n.end-n.start)/1024).toFixed(1);
if(!NOMBRES.length){// (el listado: cada declaración, su tamaño y cuántas otras la usan)
 const usadaPor=new Map();for(const s of sent)for(const k of s.usa.keys()){const d=dueno.get(k);if(d&&d!==s)(usadaPor.get(d)||usadaPor.set(d,new Set()).get(d)).add(s);}
 for(const s of [...sent].sort((a,b)=>(b.nodo.end-b.nodo.start)-(a.nodo.end-a.nodo.start)).slice(0,+(arg('cuantas')||40)))console.log(`${kb(s.nodo).padStart(6)} KB  ${s.exporta?'export ':'       '}${s.clase.padEnd(8)} ${s.nombres.join(',').slice(0,40).padEnd(40)} usada por ${(usadaPor.get(s)?.size||0)}`);
 process.exit(0);}
// ---- el grupo ----
const grupo=new Set();for(const k of NOMBRES){const s=dueno.get(k);if(!s)throw new Error('no hay una declaración '+k);grupo.add(s);}
if(EXCL){let cambio=true;while(cambio){cambio=false;for(const s of sent){if(grupo.has(s)||!s.nombres.length||s.exporta)continue;
   const usan=sent.filter(o=>o!==s&&s.nombres.some(k=>o.usa.has(k)));if(usan.length&&usan.every(o=>grupo.has(o))){grupo.add(s);cambio=true;}}}}
const delGrupo=new Set([...grupo].flatMap(s=>s.nombres)),resto=sent.filter(s=>!grupo.has(s));
const necesita=new Map(),externos=new Set();// necesita: nombre del origen que usa el grupo → {ya}
for(const s of grupo)for(const [k,u] of s.usa){if(delGrupo.has(k))continue;if(imports.has(k))externos.add(k);else if(dueno.has(k)){const e=necesita.get(k)||necesita.set(k,{ya:false}).get(k);e.ya=e.ya||u.ya;}}
const vuelve=new Set();for(const s of resto)for(const k of s.usa.keys())if(delGrupo.has(k))vuelve.add(k);
const reexporta=[...grupo].filter(s=>s.exporta).flatMap(s=>s.nombres);
// (✗ el círculo: una tabla del grupo que al cargarse lee una tabla —const/let/class— del origen)
const circulo=[...necesita].filter(([k,u])=>u.ya&&dueno.get(k).clase!=='function').map(([k])=>k);
// (y al revés no hay problema: el nuevo carga antes que el origen)
const tam=[...grupo].reduce((a,s)=>a+s.nodo.end-s.nodo.start,0);
console.log(`grupo: ${grupo.size} declaraciones, ${(tam/1024).toFixed(1)} KB — ${[...grupo].sort((a,b)=>a.nodo.start-b.nodo.start).flatMap(s=>s.nombres).join(', ')}`);
console.log(`  usa del origen: ${[...necesita.keys()].map(k=>k+(dueno.get(k).exporta?'':'⁺')).join(', ')||'—'}   (⁺: el origen lo va a exportar)`);
console.log(`  importa de afuera: ${[...externos].join(', ')||'—'}`);
console.log(`  el origen sigue usando: ${[...vuelve].join(', ')||'—'}`);
console.log(`  el origen re-exporta: ${reexporta.join(', ')||'—'}`);
if(circulo.length)console.log(`  ✗ tablas del origen que el grupo lee al cargarse (círculo): ${circulo.join(', ')} — hay que moverlas con el grupo o dejar acá quien las lee`);
if(!APLICAR||circulo.length)process.exit(circulo.length?1:0);
if(!DESTINO)throw new Error('falta --destino');if(fs.existsSync(DESTINO))throw new Error('ya existe '+DESTINO);
// ---- el archivo nuevo ----
const rel=(desde,hacia)=>{const r=path.relative(path.dirname(desde),hacia).split(path.sep).join('/');return r.startsWith('.')?r:'./'+r;};
const rutaExt=f=>f.startsWith('.')?rel(DESTINO,path.join(path.dirname(ARCHIVO),f)):f;
const porFuente=new Map();for(const k of externos){const {nodo,sp}=imports.get(k),f=rutaExt(nodo.source.value),e=porFuente.get(f)||porFuente.set(f,{def:null,ns:null,nom:[]}).get(f);
 if(sp.type==='ImportDefaultSpecifier')e.def=k;else if(sp.type==='ImportNamespaceSpecifier')e.ns=k;else e.nom.push(sp.imported.name===k?k:`${sp.imported.name} as ${k}`);}
const lineasImp=[...porFuente].map(([f,e])=>e.ns?`import * as ${e.ns} from '${f}';`:`import ${[e.def,e.nom.length?`{${e.nom.join(',')}}`:null].filter(Boolean).join(',')} from '${f}';`);
if(necesita.size)lineasImp.push(`import {${[...necesita.keys()].join(',')}} from '${rel(DESTINO,ARCHIVO)}';`);
// (cada sentencia con lo que la antecede —sus comentarios—: desde el fin de la sentencia anterior)
const orden=[...grupo].sort((a,b)=>a.nodo.start-b.nodo.start),idx=new Map(sent.map((s,i)=>[s,i])),finAnterior=s=>{const i=ast.body.indexOf(s.nodo);return i>0?ast.body[i-1].end:0;};
const tramo=s=>{let a=finAnterior(s);/* (desde el comienzo de la línea siguiente al fin de la anterior) */const nl=js.indexOf('\n',a);a=nl>=0&&nl<s.nodo.start?nl+1:a;return [a,s.nodo.end];};
const exportar=s=>s.exporta||s.nombres.some(k=>vuelve.has(k));
const cuerpo=orden.map(s=>{const [a,b]=tramo(s),antes=js.slice(a,s.nodo.start),txt=js.slice(s.nodo.start,b);return antes+(exportar(s)&&!s.exporta?'export ':'')+txt;}).join('\n');
const cabeza=`// ${TITULO||path.basename(DESTINO)} — movido de ${path.basename(ARCHIVO)} con harness/mover-declaraciones.mjs (${new Date().toISOString().slice(0,10)}).\n`;
fs.mkdirSync(path.dirname(DESTINO),{recursive:true});fs.writeFileSync(DESTINO,cabeza+lineasImp.join('\n')+'\n\n'+cuerpo+'\n');
// ---- el origen: sin el grupo, con sus imports y re-exports, y exportando lo que el nuevo necesita ----
const cortes=[];for(const s of orden){const [a,b]=tramo(s);let fin=b;if(js[fin]===';')fin++;if(js[fin]==='\n')fin++;cortes.push({a,b:fin,t:''});}
for(const k of necesita.keys()){const s=dueno.get(k);if(!s.exporta&&!cortes.some(c=>c.exp===s)){cortes.push({a:s.nodo.start,b:s.nodo.start,t:'export ',exp:s});s.exporta=true;}}
const ultImp=[...ast.body].filter(n=>n.type==='ImportDeclaration').pop(),soloLocal=[...vuelve].filter(k=>!reexporta.includes(k)),ambos=[...vuelve].filter(k=>reexporta.includes(k));
const r=rel(ARCHIVO,DESTINO),extra=[...(vuelve.size?[`import {${[...vuelve].join(',')}} from '${r}';`]:[]),...(reexporta.length?[`export {${reexporta.join(',')}} from '${r}';`]:[])].join('\n');
cortes.push({a:ultImp?ultImp.end:0,b:ultImp?ultImp.end:0,t:(ultImp?'\n':'')+extra+(ultImp?'':'\n')});
let nuevo=js;for(const c of cortes.sort((p,q)=>q.a-p.a||q.b-p.b))nuevo=nuevo.slice(0,c.a)+c.t+nuevo.slice(c.b);
fs.writeFileSync(ARCHIVO,nuevo);
console.log(`  movido → ${DESTINO} (${(fs.statSync(DESTINO).size/1024).toFixed(1)} KB); ${path.basename(ARCHIVO)} queda en ${(nuevo.length/1024).toFixed(0)} KB`);
