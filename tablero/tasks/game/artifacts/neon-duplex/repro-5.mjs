import {generateBlueprint} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/blueprint.js';
import {pendienteEn} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/techos.js';
import {loteEn} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/fachada-piezas.js';
import {CELL} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/veredas.js';

const medio=c=>Math.round((c-(Math.floor(c/CELL)+.5)*CELL)/2)===0;
const sinLuz=[],enLPerdidas=[];
for(let s=1;s<=10;s++){
  const bp=generateBlueprint({seed:s,team:3}),de=loteEn(bp);
  for(const L of bp.lots){
    if(!L.duplex||!L.mansarda)continue;
    const r=L.rect;
    for(const u of L.duplex.unidades){
      if(!u.windows.length)sinLuz.push({ciudad:s,lote:L.id,unidad:u.n,area:u.area,vacios:u.vacios});
      if((L.parts||[]).length<2)continue;
      // módulos del medio sobre bordes interiores de la L (fuera de L.rect) que dan a patio/calle libre y no tienen buhardilla ni vacío
      for(const b of L.mansarda.bordes){
        const enRect=b.eje==='x'?(Math.abs(b.en-r.y)<.05||Math.abs(b.en-r.y-r.h)<.05):(Math.abs(b.en-r.x)<.05||Math.abs(b.en-r.x-r.w)<.05);
        if(enRect)continue;
        for(let m=Math.ceil(b.a0/2-1e-6)*2;m+2<=b.a1+1e-6;m+=2){
          const x=b.eje==='x'?m+1:b.en,z=b.eje==='x'?b.en:m+1;
          if(!medio(b.eje==='x'?x:z))continue;
          const [nx,nz]=b.eje==='x'?[0,-b.n]:[-b.n,0],cx=Math.floor((x+nx*.5)/CELL),cy=Math.floor((z+nz*.5)/CELL);
          if(cx>=0&&cy>=0&&cx<bp.map.W&&cy<bp.map.H&&de(cx,cy)>=0)continue;// otro lote en la muesca
          const enVacio=(u.vacios||[]).some(v=>x>v.x-.05&&x<v.x+v.w+.05&&z>v.y-.05&&z<v.y+v.h+.05);
          const tiene=u.windows.some(w=>Math.hypot((w.x0+w.x1)/2-x,(w.y0+w.y1)/2-z)<.6);
          if(!enVacio&&!tiene)enLPerdidas.push({ciudad:s,lote:L.id,unidad:u.n,en:[x,z]});
        }
      }
    }
  }
}
console.log(`entrepisos sin ventanas: ${sinLuz.length} · buhardillas perdidas en fachadas interiores de L: ${enLPerdidas.length}`);
for(const x of [...sinLuz,...enLPerdidas].slice(0,10))console.log(' ',JSON.stringify(x));
process.exit(sinLuz.length||enLPerdidas.length?1:0);
