import type {Document,Part,Point,Placement} from '../model';
import {bounds,normalizeDocument} from './normalize';
import {localize} from '../import/sparrow';
import {documentPlacements,placementKey,type CopyRef,withDocumentPlacements} from './placements';

import type {GeometryEdit} from './edit-types';
export type {GeometryEdit} from './edit-types';
export function placementBounds(part:Document['parts'][number],placement:Placement):[number,number,number,number] {
  const radians=placement.angleDeg*Math.PI/180,c=Math.cos(radians),s=Math.sin(radians),mx=placement.mirrorX?-1:1,my=placement.mirrorY?-1:1;
  const points=part.outer.map(([x,y])=>{x*=mx;y*=my;return [x*c-y*s+placement.xMm,x*s+y*c+placement.yMm] as Point});
  return bounds(points) as [number,number,number,number];
}
export function selectionBounds(doc:Document,ids:string[],refs?:CopyRef[]) {
  const wanted=new Set(ids),selected=refs?.length
    ? new Set(refs.map(placementKey)) : undefined;
  const parts=new Map(doc.parts.map(p=>[p.id,p]));
  const boxes=documentPlacements(doc).filter(p=>wanted.has(p.partId)&&(!selected||selected.has(placementKey(p))))
    .map(p=>placementBounds(parts.get(p.partId)!,p));
  if(!boxes.length)return undefined;
  return boxes.reduce((a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])]);
}
export function editSelection(doc:Document,ids:string[],edit:GeometryEdit,refs?:CopyRef[]):Document {
  if(!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!doc.parts.some(p=>p.id===id)))throw Error('Select existing parts to transform.');
  if(!Array.isArray(edit.pivot)||edit.pivot.length!==2||!edit.pivot.every(Number.isFinite))throw Error('Invalid transform pivot.');
  let c:number,s:number,factor=1;
  if(edit.kind==='rotate') {
    if(!Number.isFinite(edit.degrees))throw Error('Rotation must be finite.');
    const degrees=edit.degrees%360,radians=degrees*Math.PI/180;
    c=Math.cos(radians);s=Math.sin(radians);
    if(Number.isInteger(degrees/90)){c=Math.round(c);s=Math.round(s);}
  }else {
    factor=edit.factor;if(!Number.isFinite(factor)||factor<=0)throw Error('Scale must be positive and finite.');
    c=factor;s=0;
  }
  const transform=([x,y]:Point):Point=>[x*c-y*s,x*s+y*c];
  const transformSource=(source:Part['source']):Part['source']=>{
    const mapPoint=transform;
    return {...source, ...(source.dxfSpline?{dxfSpline:{...source.dxfSpline,controlPoints:source.dxfSpline.controlPoints.map(mapPoint)}}:{}),
      ...(source.dxfDetails?{dxfDetails:source.dxfDetails.map(d=>({...d,ring:d.ring.map(mapPoint)}))}:{}),
      ...(source.dxfAux?{dxfAux:source.dxfAux.map(e=>e.kind==='path'?{...e,points:e.points.map(mapPoint)}:{...e,point:mapPoint(e.point),...(e.kind==='text'||e.kind==='mtext'?{rotationDeg:e.rotationDeg+(edit.kind==='rotate'?edit.degrees:0),heightMm:e.heightMm*factor}:{})})}:{}),
      ...(source.dxfEntities?{dxfEntities:source.dxfEntities.map(e=>e.kind==='line'?{...e,start:mapPoint(e.start),end:mapPoint(e.end)}:e.kind==='arc'?{...e,center:mapPoint(e.center),radius:e.radius*factor,...(edit.kind==='rotate'?{startAngleDeg:e.startAngleDeg+edit.degrees,endAngleDeg:e.endAngleDeg+edit.degrees}:{})}:e.kind==='circle'?{...e,center:mapPoint(e.center),radius:e.radius*factor}:e.kind==='spline'?{...e,controlPoints:e.controlPoints.map(mapPoint)}:{...e,points:e.points.map(mapPoint)})}:{})};
  };
  const selected=new Set((refs?.length?refs:documentPlacements(doc).filter(p=>ids.includes(p.partId))).map(placementKey));
  const oldPlacements=documentPlacements(doc),nextParts=doc.parts.map(part=>{
    if(!ids.includes(part.id))return part;
    const outer=part.outer.map(transform),holes=part.holes.map(r=>r.map(transform));
    return localize({...part,source:transformSource(part.source),outer,holes,approximationToleranceMm:part.approximationToleranceMm*factor});
  });
  const nextPlacements=oldPlacements.map(placement=>{
    if(!ids.includes(placement.partId)||!selected.has(placementKey(placement)))return placement;
    const offset=transform([placement.xMm-edit.pivot[0],placement.yMm-edit.pivot[1]]);
    const part=doc.parts.find(p=>p.id===placement.partId)!;
    const transformed=part.outer.map(transform),b=bounds(transformed);
    const radians=placement.angleDeg*Math.PI/180,cos=Math.cos(radians),sin=Math.sin(radians);
    const rebased:[number,number]=[b[0]*cos-b[1]*sin,b[0]*sin+b[1]*cos];
    return {...placement,xMm:edit.pivot[0]+offset[0]+rebased[0],yMm:edit.pivot[1]+offset[1]+rebased[1],...(edit.kind==='rotate'?{angleDeg:placement.angleDeg+edit.degrees*((!!placement.mirrorX)!=(!!placement.mirrorY)?2:0)}:{})};
  });
  return withDocumentPlacements(normalizeDocument({...doc,parts:nextParts}),nextPlacements);
}
