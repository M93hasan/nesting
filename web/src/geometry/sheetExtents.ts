import type {Document,Result} from '../model';
import {bounds} from './normalize';
import {collisionWorldRings} from './validate';

export type SheetExtent={sheetIndex:number;widthMm:number;lengthMm:number};
/** Actual axis-aligned occupied envelope, including attached DXF contours.
 * Each physical plate has its own coordinate system; never add empty plate length. */
export function sheetExtents(doc:Document,result:Pick<Result,'placements'>):SheetExtent[]{
  if(!result.placements.length)return [];
  const groups=new Map<number,number[]>();
  const rings=collisionWorldRings(doc,result);
  for(const [i,ring] of rings.entries()){
    const index=result.placements[i].sheetIndex??0,b=bounds(ring);
    if(!b.every(Number.isFinite))continue;
    const prev=groups.get(index);
    groups.set(index,prev?[Math.min(prev[0],b[0]),Math.min(prev[1],b[1]),Math.max(prev[2],b[2]),Math.max(prev[3],b[3])]:b);
  }
  return [...groups].sort(([a],[b])=>a-b).map(([sheetIndex,b])=>({sheetIndex,widthMm:b[2]-b[0],lengthMm:b[3]-b[1]}));
}
