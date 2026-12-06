import {generateBlueprint} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/blueprint.js';

const sueltas=[];let total=0;
for(let s=1;s<=10;s++){
  const bp=generateBlueprint({seed:s,team:3});
  for(const L of bp.lots){
    if(!L.duplex)continue;
    const top=L.levels[L.floors-1];
    for(const u of L.duplex.unidades){
      total++;
      if(u.escalera.apoyo==='centro'){
        const q=top.rooms.find(r=>r.id===u.escalera.cuarto);
        sueltas.push({ciudad:s,lote:L.id,unidad:u.n,cuarto:q?.type,largo:Math.max(u.escalera.w,u.escalera.h),penthouse:L.duplex.penthouse});
      }
    }
  }
}
console.log(`escaleras sueltas en el medio: ${sueltas.length}/${total}`);
for(const x of sueltas.slice(0,10))console.log(' ',JSON.stringify(x));
process.exit(sueltas.length?1:0);
