import {describe,it,expect} from 'vitest';
import {newPart,type Document,type Result} from '../src/model';
import {exportSVG} from '../src/export/svg';

describe('SVG export edge fixes',()=>{
  it('frames multiple sheet plates at material width by length with distinct sheet offsets',()=>{
    const part={...newPart([[0,0],[20,0],[20,30],[0,30]],'Plate'),id:'p',quantity:2};
    const doc:Document={name:'two sheets',parts:[part],settings:{materialType:'sheet',materialWidthMm:100,materialLengthMm:200,clearanceMm:0,timeLimitSeconds:30}};
    const result:Result={documentRevision:1,solverRevision:'test',seed:'1',elapsedSeconds:0,usedLengthMm:400,sheetCount:2,placements:[
      {partId:'p',copyIndex:0,xMm:5,yMm:10,angleDeg:0,sheetIndex:0},
      {partId:'p',copyIndex:1,xMm:5,yMm:10,angleDeg:0,sheetIndex:1}
    ],validation:{status:'passed',overlapAreaMm2:0,maxBoundaryViolationMm:0,minClearanceMm:null,errors:[]}};
    const {svg,world}=exportSVG(doc,result);
    expect(world[1].outer).toEqual(world[0].outer);
    expect(svg).toContain('width="275mm"');
    expect(svg).toContain('height="220mm"');
    expect(svg).toContain('<rect x="0" y="0" width="100" height="200"');
    expect(svg).toContain('<rect x="150" y="0" width="100" height="200"');
    expect(svg).toContain('M155,10L175,10L175,40L155,40Z');
  });

  it('exports transformed detail contours and open auxiliary paths without filling strokes',()=>{
    const part={...newPart([[0,0],[10,0],[10,10],[0,10]],'Marked'),id:'marked',quantity:1,
      source:{format:'dxf' as const,dxfDetails:[{ring:[[1,1],[4,1],[4,3],[1,3]],layer:'DETAILS'}],dxfAux:[{kind:'path' as const,points:[[2,2],[8,2],[8,7]],layer:'MARKS'}]}};
    const doc:Document={name:'marks',parts:[part],settings:{materialWidthMm:30,clearanceMm:0,timeLimitSeconds:30},placements:[{partId:'marked',copyIndex:0,xMm:20,yMm:30,angleDeg:90}]};
    const svg=exportSVG(doc).svg;
    expect(svg).toContain('id="detail-0-0" fill="none"');
    expect(svg).toContain('M19,31L19,34L17,34L17,31Z');
    expect(svg).toContain('id="mark-0-0" fill="none"');
    expect(svg).toContain('d="M18,32L18,38L13,38"');
    expect(svg).toContain('id="part-0" fill=');
    expect(svg).toContain('fill-rule="evenodd"');
    expect(svg.match(/fill="none"/g)).toHaveLength(2);
  });
});
