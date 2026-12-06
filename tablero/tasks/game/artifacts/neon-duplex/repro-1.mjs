import '/home/miguel/Workspace/Miguel/playground/game/harness/pruebas/sin-pantalla.mjs';
import {generateBlueprint} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/blueprint.js';
import {duplexDeLote,DUPLEX3D} from '/home/miguel/Workspace/Miguel/playground/game/src/lib/duplex3d.js';
import {pendienteEn,alturaMansarda} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/techos.js';

const fallas=[];
for(let s=1;s<=10;s++){
  const bp=generateBlueprint({seed:s,team:3});
  for(const L of bp.lots){
    if(!L.duplex||!L.mansarda)continue;
    const y0=L.floors*3,muros=[],enrases=[];
    duplexDeLote(L,{h:y0,floors:L.floors},{
      box:(x,y,z,sx,sy,sz,c,f)=>{if(f===L.floors&&Math.abs(y-(y0-DUPLEX3D.solape))<.02)muros.push({x,y,z,sx,sy,sz});},
      wallAny:(x0,z0,x1,z1,yA,yB)=>{if(Math.abs(yA-y0)<1e-6&&Math.abs(yB-(y0+3))<1e-6)enrases.push({x0,z0,x1,z1});}
    });
    for(const m of muros){
      const h=m.sx>m.sz,a0=(h?m.x-m.sx/2:m.z-m.sz/2)+.3,a1=(h?m.x+m.sx/2:m.z+m.sz/2)-.3,fija=h?m.z:m.x;
      for(let a=a0;a<=a1;a+=.5){
        const px=h?a:fija,pz=h?fija:a;
        if(pendienteEn(L.mansarda,px,pz)){fallas.push({ciudad:s,lote:L.id,error:'muro de 3m atraviesa tejado',x:+px.toFixed(1),z:+pz.toFixed(1)});break;}
      }
    }
    for(const e of enrases){
      const h=(e.x1-e.x0)>(e.z1-e.z0),a0=(h?e.x0:e.z0)+1,a1=(h?e.x1:e.z1)-1,fija=h?(e.z0+e.z1)/2:(e.x0+e.x1)/2;
      for(let a=a0;a<=a1;a+=.5){
        const px=h?a:fija,pz=h?fija:a;
        if(alturaMansarda(L.mansarda,px,pz)>2.5){fallas.push({ciudad:s,lote:L.id,error:'choque enrase fantasma sobre medianera',x:+px.toFixed(1),z:+pz.toFixed(1)});break;}
      }
    }
  }
}
console.log(`fallas enBorde (duplex3d): ${fallas.length}`);
for(const f of fallas.slice(0,10))console.log(' ',JSON.stringify(f));
process.exit(fallas.length?1:0);
