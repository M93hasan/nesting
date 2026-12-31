import type {Document,Placement} from '../model';
import {bounds} from './normalize';
import {collisionWorldRings} from './validate';

export const BOTTOM_LINE_LAYER='SERULA_BOTTOM_LINE';
export type BottomLayoutLine={sheetIndex:number;x1:number;x2:number;y:number};
/** One horizontal line per occupied sheet, in the same millimetre coordinates as parts.
 * A zero gap is the requested flush lower edge. */
export function bottomLayoutLines(doc:Document,placements:Placement[],gapMm:number):BottomLayoutLine[]{
  if(!Number.isFinite(gapMm)||gapMm<0)throw Error('Invalid bottom line gap.');
  const groups=new Map<number,[number,number,number]>();
  const rings=collisionWorldRings(doc,{placements});
  for(const [i,ring] of rings.entries()){
    const [x0,y0,x1]=bounds(ring);
    if(![x0,y0,x1].every(Number.isFinite))throw Error('Invalid bottom line bounds.');
    const sheetIndex=doc.settings.materialType==='sheet'?(placements[i].sheetIndex??0):0;
    const old=groups.get(sheetIndex);
    groups.set(sheetIndex,old?[Math.min(old[0],x0),Math.min(old[1],y0),Math.max(old[2],x1)]:[x0,y0,x1]);
  }
  return [...groups].sort(([a],[b])=>a-b).filter(([,b])=>b[2]>b[0]).map(([sheetIndex,b])=>({sheetIndex,x1:b[0],x2:b[2],y:b[1]-gapMm}));
}
