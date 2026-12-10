import {generateBlueprint} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/blueprint.js';
import {propiedadesDe} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/propiedades.js';
import {razonParaNoTomar} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/duenos.js';

const gratis=[];
for(let s=1;s<=5;s++){
  const bp=generateBlueprint({seed:s,team:3});
  for(const p of propiedadesDe(bp)){
    if(!p.duplex)continue;
    if(razonParaNoTomar(p.id,null,'jugador',0,p.duplex)===null)
      gratis.push({ciudad:s,id:p.id,nombre:p.nombre,area:p.area,precio:p.precio});
  }
}
console.log(`dúplex reclamables gratis con mias=0: ${gratis.length}`);
for(const g of gratis.slice(0,10))console.log(' ',JSON.stringify(g));
process.exit(gratis.length?1:0);
