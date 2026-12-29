import { LIMITS, type Document, type Part, type Placement, type Point } from '../model';
import { bounds } from './normalize';
import { preparationCopyOffset } from './gestures';

export type CopyRef = { partId: string; copyIndex: number };

export const placementKey = (ref: CopyRef): string => `${ref.partId}:${ref.copyIndex}`;

const copyCount = (part: Part): number => Number.isInteger(part.quantity) && part.quantity >= 0
  ? Math.min(500, part.quantity) : 1;

function fallbackPlacement(part: Part, copyIndex: number, count = copyCount(part), parent?: Placement): Placement {
  const b = bounds(part.outer) as [number, number, number, number];
  const [dx, dy] = preparationCopyOffset(copyIndex, count, b);
  return { partId: part.id, copyIndex, xMm: (parent?.xMm ?? part.preparationPosition[0]) + dx,
    yMm: (parent?.yMm ?? part.preparationPosition[1]) + dy, angleDeg: parent?.angleDeg ?? 0,
    ...(parent?.mirrorX ? {mirrorX:true} : {}), ...(parent?.mirrorY ? {mirrorY:true} : {}) };
}

function finitePlacement(value: unknown): value is Placement {
  if (!value || typeof value !== 'object') return false;
  const p = value as Placement;
  return typeof p.partId === 'string' && Number.isInteger(p.copyIndex) && p.copyIndex >= 0
    && Number.isFinite(p.xMm) && Math.abs(p.xMm) <= LIMITS.extent
    && Number.isFinite(p.yMm) && Math.abs(p.yMm) <= LIMITS.extent
    && Number.isFinite(p.angleDeg)
    && (p.mirrorX === undefined || typeof p.mirrorX === 'boolean')
    && (p.mirrorY === undefined || typeof p.mirrorY === 'boolean')
    && (p.orientationLocked === undefined || typeof p.orientationLocked === 'boolean');
}

function storedPlacements(document: Document): Map<string, Placement> {
  const stored = new Map<string, Placement>();
  const parts = new Map(document.parts.map(part => [part.id,part]));
  for (const value of document.placements ?? []) {
    if (!finitePlacement(value) || !parts.has(value.partId)) throw Error('Invalid copy placement.');
    const part = parts.get(value.partId)!;
    if (Number.isInteger(part.quantity) && part.quantity >= 0 && value.copyIndex >= copyCount(part)) throw Error('Copy placement exceeds its quantity.');
    const key = placementKey(value);
    if (stored.has(key)) throw Error('Copy placements must be unique.');
    stored.set(key, value);
  }
  return stored;
}

/** Expand a legacy per-part preparation position into one placement per copy. */
function storedForPart(stored:Map<string,Placement>,partId:string):Placement[] { return [...stored.values()].filter(p=>p.partId===partId); }

export function documentPlacements(document: Document): Placement[] {
  const stored = storedPlacements(document);
  return document.parts.flatMap(part => {
    const validQuantity=Number.isInteger(part.quantity)&&part.quantity>=0;
    const count = validQuantity ? copyCount(part) : Math.max(1,...storedForPart(stored,part.id).map(p=>p.copyIndex+1));
    const parent = stored.get(placementKey({ partId: part.id, copyIndex: 0 })) ?? fallbackPlacement(part, 0, count);
    return Array.from({ length: count }, (_, copyIndex) =>
      stored.get(placementKey({ partId: part.id, copyIndex })) ?? fallbackPlacement(part, copyIndex, count, parent));
  });
}

function mirrorPreparationPosition(parts: Part[], placements: Placement[]): Part[] {
  const first = new Map<string, Placement>();
  for (const placement of placements) if (!first.has(placement.partId)) first.set(placement.partId, placement);
  return parts.map(part => {
    const placement = first.get(part.id);
    return placement ? { ...part, preparationPosition: [placement.xMm, placement.yMm] as Point } : part;
  });
}

/** Store a complete copy layout and keep the old position field as a compatibility mirror. */
export function withDocumentPlacements(document: Document, placements?: Placement[]): Document {
  const complete=documentPlacements({...document,placements:placements ?? document.placements});
  return {...document,parts:mirrorPreparationPosition(document.parts,complete),placements:complete};
}

export function copyRefsFor(document: Document, partIds: string[]): CopyRef[] {
  const wanted = new Set(partIds);
  return documentPlacements(document).filter(p => wanted.has(p.partId))
    .map(({ partId, copyIndex }) => ({ partId, copyIndex }));
}

/** Update only the listed copies; every other copy remains byte-for-byte equivalent. */
export function updatePlacements(document: Document, updates: Placement[]): Document {
  const current = documentPlacements(document);
  const available = new Set(current.map(placementKey));
  const changes = new Map<string, Placement>();
  for (const update of updates) {
    if (!finitePlacement(update) || !available.has(placementKey(update))) throw Error('Invalid copy placement update.');
    const key = placementKey(update);
    if (changes.has(key)) throw Error('Copy placements must be unique.');
    changes.set(key, update);
  }
  return withDocumentPlacements(document, current.map(placement => changes.get(placementKey(placement)) ?? placement));
}

export function movePlacements(document: Document, refs: CopyRef[], delta: Point): Document {
  const wanted = new Set(refs.map(placementKey));
  return updatePlacements(document, documentPlacements(document).map(placement => wanted.has(placementKey(placement))
    ? { ...placement, xMm: placement.xMm + delta[0], yMm: placement.yMm + delta[1] } : placement));
}

export function rotatePlacements(document: Document, refs: CopyRef[], degrees: number, pivot?: Point): Document {
  if (!Number.isFinite(degrees)) throw Error('Rotation must be finite.');
  const wanted = new Set(refs.map(placementKey));
  const radians = degrees * Math.PI / 180, c = Math.cos(radians), s = Math.sin(radians);
  const center = pivot ?? [0, 0] as Point;
  return updatePlacements(document, documentPlacements(document).map(placement => {
    if (!wanted.has(placementKey(placement))) return placement;
    const dx = placement.xMm - center[0], dy = placement.yMm - center[1];
    return { ...placement, xMm: center[0] + dx * c - dy * s, yMm: center[1] + dx * s + dy * c,
      angleDeg: placement.angleDeg + degrees, orientationLocked:true };
  }));
}

const normalizedAngle=(degrees:number)=>((degrees%360)+360)%360;
function localCenter(part:Part):Point {
  const b=bounds(part.outer);
  return [(b[0]+b[2])/2,(b[1]+b[3])/2];
}
function transformedLocalPoint(point:Point,placement:Placement):Point {
  const x=(placement.mirrorX?-1:1)*point[0],y=(placement.mirrorY?-1:1)*point[1];
  const radians=placement.angleDeg*Math.PI/180,c=Math.cos(radians),s=Math.sin(radians);
  return [x*c-y*s,x*s+y*c];
}
function keepCopyCenter(part:Part,before:Placement,after:Placement):Placement {
  const center=localCenter(part),a=transformedLocalPoint(center,before),b=transformedLocalPoint(center,after);
  return {...after,xMm:before.xMm+a[0]-b[0],yMm:before.yMm+a[1]-b[1]};
}

/** Set an exact direction angle on only the selected copies, keeping each copy centered in place. */
export function setPlacementAngles(document:Document,refs:CopyRef[],degrees:number):Document {
  if(!Number.isFinite(degrees))throw Error('Rotation must be finite.');
  const wanted=new Set(refs.map(placementKey)),parts=new Map(document.parts.map(part=>[part.id,part]));
  return updatePlacements(document,documentPlacements(document).filter(copy=>wanted.has(placementKey(copy))).map(copy=>{
    const part=parts.get(copy.partId)!;
    return keepCopyCenter(part,copy,{...copy,angleDeg:normalizedAngle(degrees),orientationLocked:true});
  }));
}

/** Return selected copies to automatic rotation, keeping their preview orientation intact. */
export function releasePlacementAngleLocks(document:Document,refs:CopyRef[]):Document {
  const wanted=new Set(refs.map(placementKey));
  return updatePlacements(document,documentPlacements(document).filter(copy=>wanted.has(placementKey(copy))&&copy.orientationLocked).map(copy=>{
    const {orientationLocked:_locked,...unlocked}=copy;
    return unlocked;
  }));
}

/** Toggle a local horizontal/vertical reflection on only the selected copies, keeping their centers fixed. */
export function mirrorPlacements(document:Document,refs:CopyRef[],axis:'x'|'y'):Document {
  const wanted=new Set(refs.map(placementKey)),parts=new Map(document.parts.map(part=>[part.id,part]));
  return updatePlacements(document,documentPlacements(document).filter(copy=>wanted.has(placementKey(copy))).map(copy=>{
    const part=parts.get(copy.partId)!;
    const after=axis==='x'
      ? {...copy,mirrorX:copy.mirrorX?undefined:true}
      : {...copy,mirrorY:copy.mirrorY?undefined:true};
    return keepCopyCenter(part,copy,after);
  }));
}

/** Retain every old index and create only newly demanded copies using the normal stack offset. */
export function syncQuantity(document: Document): Document {
  // A quantity decrease intentionally removes trailing copies. Validate the
  // stored records first, then retain only indices still demanded; this keeps
  // malformed records rejected while allowing the normal edit path to drop
  // copies that no longer exist.
  const parts = new Map(document.parts.map(part => [part.id, part]));
  const kept: Placement[] = [];
  const seen = new Set<string>();
  for (const value of document.placements ?? []) {
    if (!finitePlacement(value) || !parts.has(value.partId)) throw Error('Invalid copy placement.');
    const key = placementKey(value);
    if (seen.has(key)) throw Error('Copy placements must be unique.');
    seen.add(key);
    const part=parts.get(value.partId)!;
    if (!Number.isInteger(part.quantity)||part.quantity<0||value.copyIndex<copyCount(part)) kept.push(value);
  }
  return withDocumentPlacements({ ...document, placements: kept }, kept);
}

/** Expand the real copy quantities for nesting, drawing and DXF. Never compound a previous series count. */
export function applySeriesMultiplier(document:Document,next:string):Document {
  if(!/^[1-9][0-9]*$/.test(next))throw Error('Seri adedi 1 veya daha büyük bir tam sayı olmalıdır.');
  const previous=document.seriesCountMode==='expanded'?BigInt(String(document.seriesMultiplier??1)):1n;
  const multiplier=BigInt(next);
  const parts=document.parts.map(part=>{
    const quantity=BigInt(part.quantity);
    if(quantity%previous!==0n)throw Error('Parça adetleri seri sayısıyla uyumsuz. Önce parça adetlerini düzeltin.');
    const count=quantity/previous*multiplier;
    if(count>BigInt(LIMITS.copies))throw Error('Üretim serisi toplamda en fazla 500 kopya içerebilir.');
    return {...part,quantity:Number(count)};
  });
  const copies=parts.reduce((sum,part)=>sum+part.quantity,0);
  const vertices=parts.reduce((sum,part)=>sum+part.quantity*(part.outer.length+part.holes.reduce((n,h)=>n+h.length,0)),0);
  if(copies>LIMITS.copies||vertices>LIMITS.verticesTotal)
    throw Error('Seri sayısı 500 kopya veya 100.000 köşe sınırını aşıyor.');
  return syncQuantity({...document,parts,seriesMultiplier:next==='1'?undefined:next,seriesCountMode:'expanded'});
}

export function samePlacement(a: Placement | undefined, b: Placement | undefined): boolean {
  return !!a && !!b && a.partId === b.partId && a.copyIndex === b.copyIndex
    && a.xMm === b.xMm && a.yMm === b.yMm && a.angleDeg === b.angleDeg
    && !!a.mirrorX === !!b.mirrorX && !!a.mirrorY === !!b.mirrorY
    && !!a.orientationLocked === !!b.orientationLocked;
}

export function placementLayoutsEqual(a: Document, b: Document): boolean {
  const aa = documentPlacements(a), bb = documentPlacements(b);
  return aa.length === bb.length && aa.every((placement, index) => samePlacement(placement, bb[index]));
}

export function removeCopies(document: Document, refs: CopyRef[]): Document {
  const removed=new Set(refs.map(placementKey)),counts=new Map<string,number>();
  const placements=documentPlacements(document).filter(copy=>!removed.has(placementKey(copy))).map(copy=>{
    const copyIndex=counts.get(copy.partId)??0;counts.set(copy.partId,copyIndex+1);
    return {...copy,copyIndex};
  });
  return withDocumentPlacements({...document,parts:document.parts.map(part=>({...part,quantity:counts.get(part.id)??0}))},placements);
}

export function duplicateCopies(document: Document, refs: CopyRef[]): Document {
  const wanted=new Set(refs.map(placementKey)),placements=documentPlacements(document),counts=new Map(document.parts.map(part=>[part.id,part.quantity]));
  const added=placements.filter(copy=>wanted.has(placementKey(copy))).map(copy=>{
    const part=document.parts.find(part=>part.id===copy.partId)!,copyIndex=counts.get(part.id)!;
    counts.set(part.id,copyIndex+1);
    const [dx,dy]=preparationCopyOffset(1,2,bounds(part.outer) as [number,number,number,number]);
    return {...copy,copyIndex,xMm:copy.xMm+dx,yMm:copy.yMm+dy};
  });
  if(placements.length+added.length>LIMITS.copies)throw Error('Project exceeds 500 copies.');
  return withDocumentPlacements({...document,parts:document.parts.map(part=>({...part,quantity:counts.get(part.id)!}))},[...placements,...added]);
}

export function rotateToNextOrientation(document: Document, refs: CopyRef[]): Document {
  const wanted=new Set(refs.map(placementKey));
  return updatePlacements(document,documentPlacements(document).filter(copy=>wanted.has(placementKey(copy))).map(copy=>{
    const part=document.parts.find(part=>part.id===copy.partId)!,current=((copy.angleDeg%360)+360)%360;
    const allowed=part.rotations.kind==='discrete'?[...new Set(part.rotations.degrees.map(angle=>((angle%360)+360)%360))].sort((a,b)=>a-b):undefined;
    const next=allowed?(allowed.find(angle=>angle>current+1e-7)??allowed[0]):current+90;
    if(Math.abs(next-current)<1e-7)return copy;
    return keepCopyCenter(part,copy,{...copy,angleDeg:next,orientationLocked:true});
  }));
}
