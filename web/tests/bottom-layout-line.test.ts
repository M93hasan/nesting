import {describe,it,expect} from 'vitest';
import parseString from 'dxf/lib/parseString';
import type {Document,Part,Placement,Result} from '../src/model';
import {bottomLayoutLines,BOTTOM_LINE_LAYER} from '../src/geometry/bottomLayoutLine';
import {exportSVG} from '../src/export/svg';

const part:Part={id:'a',name:'A',source:{format:'drawn'},outer:[[0,0],[40,0],[40,20],[0,20]],holes:[],approximationToleranceMm:0,quantity:2,rotations:{kind:'continuous'},preparationPosition:[0,0]};
const doc:Document={name:'Test',parts:[part],settings:{materialType:'roll',materialWidthMm:200,clearanceMm:0,timeLimitSeconds:10}};
const p=(copyIndex:number,xMm:number,yMm:number,angleDeg=0,sheetIndex?:number):Placement=>({partId:'a',copyIndex,xMm,yMm,angleDeg,...(sheetIndex===undefined?{}:{sheetIndex})});
const result=(placements:Placement[],sheetCount?:number):Result=>({documentRevision:1,solverRevision:'test',seed:'1',elapsedSeconds:1,usedLengthMm:sheetCount?100*sheetCount:90,sheetCount,placements,validation:{status:'passed',overlapAreaMm2:0,maxBoundaryViolationMm:0,minClearanceMm:0,errors:[]}});
const lines=(dxf:string)=>(parseString(dxf) as {entities:{type:string;layer:string;start?:{x:number;y:number};end?:{x:number;y:number}}[]}).entities.filter(e=>e.layer===BOTTOM_LINE_LAYER);
describe('optional flush bottom cut line',()=>{
  it('spans the actual occupied width, including the gap between parts, at the minimum world Y',()=>{
    expect(bottomLayoutLines(doc,[p(0,30,10),p(1,100,40)],0)).toEqual([{sheetIndex:0,x1:30,x2:140,y:10}]);
  });
  it('handles rotation, reflection, and attached contours',()=>{
    const detail:Part={...part,source:{...part.source,dxfDetails:[{ring:[[-5,0],[0,0],[0,20],[-5,20]],layer:'DETAIL'}]}};
    const r=bottomLayoutLines({...doc,parts:[detail]},[{...p(0,100,40,90),mirrorX:true}],0)[0];
    expect(r.x1).toBeCloseTo(80);expect(r.x2).toBeCloseTo(100);expect(r.y).toBeCloseTo(0);
  });
  it('keeps the original DXF unless enabled, then appends exactly one native LINE with unchanged parts',()=>{
    const r=result([p(0,30,10),p(1,100,40)]);
    const off=exportSVG(doc,r),on=exportSVG(doc,r,0);
    expect(lines(off.dxf)).toHaveLength(0);
    expect(lines(on.dxf)).toMatchObject([{type:'LINE',layer:BOTTOM_LINE_LAYER,start:{x:30,y:10},end:{x:140,y:10}}]);
    expect(on.world).toEqual(off.world);
    expect(on.svg).toContain('data-bottom-layout-line="true"');
    const entities=(dxf:string)=>(parseString(dxf) as {entities:{handle?:string}[]}).entities.map(({handle,...geometry})=>geometry);
    expect(entities(on.dxf).slice(0,-1)).toEqual(entities(off.dxf));
  });
  it('uses one line for each occupied plate and applies existing DXF sheet offsets',()=>{
    const sheet:Document={...doc,settings:{...doc.settings,materialType:'sheet',materialLengthMm:100}};
    const r=result([p(0,10,10,0,0),p(1,20,30,0,1)],2);
    expect(lines(exportSVG(sheet,r,0).dxf)).toMatchObject([{start:{x:10,y:10},end:{x:50,y:10}},{start:{x:270,y:30},end:{x:310,y:30}}]);
  });
  it('produces no line for empty placements',()=>expect(bottomLayoutLines(doc,[],0)).toEqual([]));
});
