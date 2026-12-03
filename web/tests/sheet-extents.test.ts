import {describe,it,expect} from 'vitest';
import {sheetExtents} from '../src/geometry/sheetExtents';
import type {Document,Part,Placement} from '../src/model';
const part:Part={id:'a',name:'A',source:{format:'drawn'},outer:[[0,0],[100,0],[100,200],[0,200]],holes:[],approximationToleranceMm:0,quantity:3,rotations:{kind:'continuous'},preparationPosition:[0,0]};
const doc:Document={name:'test',parts:[part],settings:{materialType:'sheet',materialWidthMm:1000,materialLengthMm:2000,clearanceMm:0,timeLimitSeconds:30}};
const p=(copyIndex:number,xMm:number,yMm:number,angleDeg=0,sheetIndex=0):Placement=>({partId:'a',copyIndex,xMm,yMm,angleDeg,sheetIndex});
describe('occupied plate dimensions',()=>{
 it('measures the part envelope rather than the full plate or its origin',()=>expect(sheetExtents(doc,{placements:[p(0,900,1800)]})).toEqual([{sheetIndex:0,widthMm:100,lengthMm:200}]));
 it('includes the gap between placed pieces',()=>expect(sheetExtents(doc,{placements:[p(0,600,100),p(1,900,400)]})).toEqual([{sheetIndex:0,widthMm:400,lengthMm:500}]));
 it('handles rotation and separate plates',()=>{const result=sheetExtents(doc,{placements:[p(0,900,100),p(1,900,100,90,1)]});expect(result[0].widthMm).toBe(100);expect(result[1].widthMm).toBeCloseTo(200);expect(result[1].lengthMm).toBeCloseTo(100)});
 it('has no dimensions for an empty layout',()=>expect(sheetExtents(doc,{placements:[]})).toEqual([]));
});
