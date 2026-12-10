// EL CÁLCULO DE LAS BALDOSAS, COMÚN (2026-12-08, Miguel: «que el editor mande sus WebP ya codificados»): lo usan el servidor
// (servidor/pieles.mjs, al repintar una pieza) y el editor en el navegador (que codifica él mismo sus baldosas en WebP y las manda), así que
// los dos sacan EXACTAMENTE las mismas baldosas del mismo original. M: el original de una pieza {cols, rows, rgba} (alfa 0, nada).
export const LADO=128;
// (una baldosa i, j del nivel f, sacada del original: a todo color —el promedio— o, si moda, con el color que más se repite —no inventa colores—)
export function baldosaDe(M,f,i,j,moda,B=LADO){const rc=Math.ceil(M.cols/f),rr=Math.ceil(M.rows/f),x0=i*B,y0=j*B,tc=Math.min(B,rc-x0),tr=Math.min(B,rr-y0),o=new Uint8Array(tc*tr*4);
 const cuenta=new Map();
 for(let F=0;F<tr;F++)for(let C=0;C<tc;C++){const mx=(x0+C)*f,my=(y0+F)*f,mx1=Math.min(M.cols,mx+f),my1=Math.min(M.rows,my+f);let total=0,n=0,r=0,g=0,b=0,mejor=-1,mc=0;cuenta.clear();
  for(let y=my;y<my1;y++)for(let x=mx;x<mx1;x++){const k=(y*M.cols+x)*4;total++;if(!M.rgba[k+3])continue;n++;
   if(moda){const c=M.rgba[k]<<16|M.rgba[k+1]<<8|M.rgba[k+2],v=(cuenta.get(c)||0)+1;cuenta.set(c,v);if(v>mc){mc=v;mejor=c;}}else{r+=M.rgba[k];g+=M.rgba[k+1];b+=M.rgba[k+2];}}
  if(!n||n*2<total)continue;const q=(F*tc+C)*4;if(moda){o[q]=mejor>>16;o[q+1]=mejor>>8&255;o[q+2]=mejor&255;}else{o[q]=r/n;o[q+1]=g/n;o[q+2]=b/n;}o[q+3]=255;}
 return {tc,tr,rgba:o};}
// (qué baldosas toca el rectángulo [x0, x1) × [y0, y1) de píxeles ×1, en cada nivel: [{f, i, j}])
export function tocadas(M,x0,y0,x1,y1,niveles,B=LADO){const out=[];
 for(const f of niveles){const i0=Math.floor(Math.floor(x0/f)/B),i1=Math.floor(Math.floor((x1-1)/f)/B),j0=Math.floor(Math.floor(y0/f)/B),j1=Math.floor(Math.floor((y1-1)/f)/B);
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)out.push({f,i,j});}
 return out;}
// (pegar un rectángulo en el original —sólo donde la máscara es 1, si hay— → el rectángulo recortado a la pieza, o null si cae fuera)
export function pegar(M,{x,y,w,h,rgba,mascara=null}){const x0=Math.max(0,x),y0=Math.max(0,y),x1=Math.min(M.cols,x+w),y1=Math.min(M.rows,y+h);if(x1<=x0||y1<=y0)return null;
 for(let yy=y0;yy<y1;yy++){if(!mascara){const s=((yy-y)*w+(x0-x))*4;M.rgba.set(rgba.subarray(s,s+(x1-x0)*4),(yy*M.cols+x0)*4);continue;}
  for(let xx=x0;xx<x1;xx++){const l=(yy-y)*w+(xx-x);if(mascara[l])M.rgba.set(rgba.subarray(l*4,l*4+4),(yy*M.cols+xx)*4);}}
 return {x0,y0,x1,y1};}
