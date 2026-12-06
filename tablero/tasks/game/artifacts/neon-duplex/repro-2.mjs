import {generateBlueprint} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/blueprint.js';
import {pendienteEn} from '/home/miguel/Workspace/Miguel/playground/game/src/engine/techos.js';

const fallas=[];
for(let s=1;s<=10;s++){
  const bp=generateBlueprint({seed:s,team:3});
  for(const L of bp.lots){
    if(!L.duplex||!L.mansarda)continue;
    for(const u of L.duplex.unidades){
      if(!u.vacios?.length)continue;
      const xs=u.rooms.flatMap(q=>[q.x,q.x+q.w]),zs=u.rooms.flatMap(q=>[q.y,q.y+q.h]);
      const U={x:Math.min(...xs),y:Math.min(...zs),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...zs)-Math.min(...zs)};
      const W=Math.round(U.w),H=Math.round(U.h),en=(r,x,z)=>x+.5>r.x&&x+.5<r.x+r.w&&z+.5>r.y&&z+.5<r.y+r.h;
      const cel=(x,y)=>{const px=U.x+x,pz=U.y+y;if(en(u.escalera,px,pz))return 'hueco';if(u.vacios.some(v=>en(v,px,pz)))return 'vacio';return u.rooms.some(q=>q.abierto&&en(q,px,pz))?'piso':'otro';};
      let apretadas=0;
      for(let y=0;y<H;y++)for(let x=0;x<W;x++){
        if(cel(x,y)!=='piso')continue;
        for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
          if(!pendienteEn(L.mansarda,U.x+x+.5+dx*.5,U.y+y+.5+dy*.5))continue;
          const nx=x-dx,ny=y-dy;
          if(nx>=0&&ny>=0&&nx<W&&ny<H&&cel(nx,ny)==='vacio'){apretadas++;break;}
        }
      }
      if(apretadas)fallas.push({ciudad:s,lote:L.id,unidad:u.n,casillas31cm:apretadas,vacios:u.vacios});
    }
  }
}
console.log(`dúplex con pasillos de 31 cm (enrase vs vacío): ${fallas.length}`);
for(const f of fallas.slice(0,10))console.log(' ',JSON.stringify(f));
process.exit(fallas.length?1:0);
