import {describe,it,expect} from 'vitest';
import {DEFAULT_SETTINGS,newPart,type Document} from '../src/model';
import {syncQuantity} from '../src/geometry/placements';
import {resizeEdit} from '../src/geometry/gestures';
import {scalePart} from '../src/geometry/normalize';
import {arrangePreparation} from '../src/geometry/preparation';
import {liveGeometry} from '../src/geometry/live';
import {editSelection} from '../src/geometry/manipulate';
const square=()=>({...newPart([[0,0],[2,0],[2,1],[0,1]]),id:'p',quantity:2});
const doc:()=>Document=()=>({name:'test',parts:[square()],settings:{...DEFAULT_SETTINGS,materialType:'sheet',materialLengthMm:10}});
describe('geometry edge fixes',()=>{
 it('retains stored placements while quantity is blank and trims when valid',()=>{const d=doc();d.placements=[{partId:'p',copyIndex:0,xMm:3,yMm:4,angleDeg:0},{partId:'p',copyIndex:1,xMm:9,yMm:8,angleDeg:20}];d.parts[0].quantity=Number.NaN;expect(syncQuantity(d).placements).toHaveLength(2);d.parts[0].quantity=1;expect(syncQuantity(d).placements).toHaveLength(1);});
 it('keeps zero movement unchanged and permits shrinking below a grid cell',()=>{expect(resizeEdit([10,0],[10,0],[0,0],5).factor).toBe(1);const f=resizeEdit([2,0],[.5,0],[0,0],5).factor;expect(f).toBeGreaterThan(0);expect(f).toBeLessThan(1);});
 it('scales attached DXF native and auxiliary geometry',()=>{const p=square();p.source={format:'dxf',dxfDetails:[{ring:[[0,0],[1,0],[1,1]],layer:'D'}],dxfAux:[{kind:'path',points:[[1,2],[3,4]],layer:'A'}],dxfEntities:[{kind:'circle',center:[2,3],radius:4,layer:'C'},{kind:'line',start:[0,1],end:[2,3],layer:'L'}]};const q=scalePart(p,2);expect(q.source.dxfDetails?.[0].ring[1]).toEqual([2,0]);expect(q.source.dxfAux?.[0]).toMatchObject({points:[[2,4],[6,8]]});expect(q.source.dxfEntities?.[0]).toMatchObject({center:[4,6],radius:8});expect(q.source.dxfEntities?.[1]).toMatchObject({start:[0,2],end:[4,6]});});
 it('arranges placements while accounting for mirrors',()=>{const d=doc();d.parts[0].quantity=1;d.placements=[{partId:'p',copyIndex:0,xMm:20,yMm:0,angleDeg:0,mirrorX:true}];expect(arrangePreparation(d,[],true)).toBeDefined();});
 it('rotates reflected placement geometry in the requested world direction',()=>{const d=doc();d.parts[0].quantity=1;d.placements=[{partId:'p',copyIndex:0,xMm:0,yMm:0,angleDeg:0,mirrorX:true}];const out=editSelection(d,['p'],{kind:'rotate',degrees:90,pivot:[0,0]});expect(out.placements?.[0].angleDeg).toBe(180);});
 it('treats missing sheet indices as sheet zero',()=>{const d=doc();d.parts[0].quantity=2;const r:any={documentRevision:1,solverRevision:'x',seed:'x',elapsedSeconds:0,usedLengthMm:1,placements:[{partId:'p',copyIndex:0,xMm:0,yMm:0,angleDeg:0},{partId:'p',copyIndex:1,xMm:.5,yMm:0,angleDeg:0,sheetIndex:0}],validation:{status:'pending',overlapAreaMm2:0,maxBoundaryViolationMm:0,minClearanceMm:null,errors:[]}};expect(liveGeometry(d,r).overlaps.length).toBeGreaterThan(0);});
});
