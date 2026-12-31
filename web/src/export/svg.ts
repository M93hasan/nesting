import { documentPlacements } from '../geometry/placements';
import type { Document, Result, Ring, Point } from '../model';
import { worldParts, netArea, type WorldPart, transform } from '../geometry/validate';
import { STUDIO_CREDIT, SHEET_EXPORT_GAP_MM } from './dxf';
import { NativeDxfExporter } from '../infrastructure/cad/NativeDxfExporter';
import {DOMParser} from '@xmldom/xmldom';
import {pathData} from '../geometry/path';
import {colors} from '../colors';
import {bottomLayoutLines} from '../geometry/bottomLayoutLine';
const xmlText=(text:string)=>text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
export type ExportBundle = { svg: string; dxf:string; world: WorldPart[] };
export function exportSVG(doc: Document,result?: Result,bottomLineGapMm?:number): ExportBundle {
  if(result&&result.validation.status!=='passed') throw Error('Only a checked result can be exported.');
  // JS's shortest round-trip decimal preserves each f64 exactly. Both formats
  // consume these same numbers, including every hole, without display rounding.
  const placements=result?.placements??documentPlacements(doc);
  const world=JSON.parse(JSON.stringify(worldParts(doc,{placements}))) as WorldPart[];
  if(world.some(part=>[part.outer,...part.holes].some(ring=>ring.some(point=>point.some(value=>!Number.isFinite(value))))))throw Error('Canvas contains invalid coordinates.');
  const sheetMode=!!result&&doc.settings.materialType==='sheet';
  const materialWidth=doc.settings.materialWidthMm, materialLength=doc.settings.materialLengthMm??result?.usedLengthMm??materialWidth;
  const sheetCount=sheetMode?Math.max(result?.sheetCount??1,...placements.map(p=>(p.sheetIndex??0)+1)):1;
  const pitch=materialWidth+SHEET_EXPORT_GAP_MM;
  const width=sheetMode?sheetCount*materialWidth+(sheetCount-1)*SHEET_EXPORT_GAP_MM:(result?.usedLengthMm??world.reduce((m,p)=>Math.max(m,...p.outer.map(q=>q[0])),0));
  const height=sheetMode?materialLength:materialWidth;
  const shiftX=(placementIndex:number)=>sheetMode?(placements[placementIndex]?.sheetIndex??0)*pitch:0;
  const extent=world.reduce((box,part,i)=>part.outer.reduce((b,[x,y])=>[Math.min(b[0],x+shiftX(i)),Math.min(b[1],y),Math.max(b[2],x+shiftX(i)),Math.max(b[3],y)],box),[0,0,1,height]);
  const bottomLines=bottomLineGapMm===undefined?[]:bottomLayoutLines(doc,placements,bottomLineGapMm);
  const baseLeft=result?0:extent[0],baseTop=result?0:height-extent[3];
  const baseWidth=result?width:extent[2]-extent[0],baseHeight=result?height:extent[3]-extent[1];
  const left=Math.min(baseLeft,...bottomLines.map(line=>line.x1+(sheetMode?line.sheetIndex*pitch:0)));
  const top=Math.min(baseTop,...bottomLines.map(line=>height-line.y));
  const frameWidth=Math.max(baseLeft+baseWidth,...bottomLines.map(line=>line.x2+(sheetMode?line.sheetIndex*pitch:0)))-left;
  const frameHeight=Math.max(baseTop+baseHeight,...bottomLines.map(line=>height-line.y))-top;
  const padX=frameWidth*.05,padY=frameHeight*.05,pageWidth=frameWidth+2*padX,pageHeight=frameHeight+2*padY;
  const viewBox=`${left-padX} ${top-padY} ${pageWidth} ${pageHeight}`;
  const utilization=doc.parts.reduce((sum,part)=>sum+netArea(part)*part.quantity,0)/(width*height)*100;
  const summary=`${doc.name} · ${Number(width.toFixed(2))} × ${Number(height.toFixed(2))} mm · ${result?`${utilization.toFixed(2)}% used`:'Canvas layout'}`;
  const fontSize=Math.min(padY*.3,frameWidth/(summary.length*.65));
  const creditFontSize=Math.min(padY*.3,frameWidth/(STUDIO_CREDIT.length*.65));
  const partIndex=new Map(doc.parts.map((part,i)=>[part.id,i]));
  const moved=(point:Point,index:number):Point=>[point[0]+shiftX(index),point[1]];
  const lineSvg=bottomLines.map(({sheetIndex,x1,x2,y})=>{const dx=sheetMode?sheetIndex*pitch:0;return `<line data-bottom-layout-line="true" x1="${x1+dx}" x2="${x2+dx}" y1="${y}" y2="${y}" stroke="#c2410c" fill="none"/>`;}).join('\n');
  const paths=world.map((p,i)=>{
    const index=partIndex.get(p.partId)!,part=doc.parts[index];
    const rings=[p.outer,...p.holes].map(ring=>ring.map(point=>moved(point,i)));
    return `<path id="part-${i}" fill="${colors[index%colors.length]}" fill-rule="evenodd" d="${pathData(rings)}"><title>${xmlText(part.name)} · copy ${p.copyIndex+1}</title></path>`;
  }).join('\n');
  const details=world.map((w,i)=>{const part=doc.parts[partIndex.get(w.partId)!],placement=placements[i];return (part.source.dxfDetails??[]).map((detail,j)=>`<path id="detail-${i}-${j}" fill="none" stroke="#0f766e" stroke-width="${Math.min(width,height)*.0015}" d="${pathData([transform(detail.ring,placement).map(point=>moved(point,i))])}"/>`).join('\n')}).join('\n');
  const marks=world.map((w,i)=>{const part=doc.parts[partIndex.get(w.partId)!],placement=placements[i];return (part.source.dxfAux??[]).filter(entity=>entity.kind==='path').map((entity,j)=>{const points=transform(entity.points,placement).map(point=>moved(point,i));return `<path id="mark-${i}-${j}" fill="none" stroke="#b45309" stroke-width="${Math.min(width,height)*.0015}" d="M${points.map(point=>point.join(',')).join('L')}"/>`}).join('\n')}).join('\n');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${pageWidth}mm" height="${pageHeight}mm" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet" style="width:100%;height:100%" role="img" aria-labelledby="layout-title layout-description">
<title id="layout-title">${xmlText(doc.name)} — Serula Nesting</title>
<desc id="layout-description">${xmlText(summary)}. ${result?'Checked nesting layout':'Canvas layout (not checked for nesting)'}; geometry is in millimetres.</desc>
<g data-serula-decoration="true" aria-hidden="true">
<rect x="${left-padX}" y="${top-padY}" width="${pageWidth}" height="${pageHeight}" fill="#ffffff"/>
${sheetMode?Array.from({length:sheetCount},(_,i)=>`<rect x="${i*pitch}" y="0" width="${materialWidth}" height="${materialLength}" fill="#f1f5f9" stroke="#64748b" stroke-width="${Math.min(width,height)*.0025}"/>`).join('\n'):`<rect x="0" y="0" width="${width}" height="${height}" fill="#f1f5f9" stroke="#64748b" stroke-width="${Math.min(width,height)*.0025}"/>`}
<text x="${left}" y="${top-padY*.6}" font-family="monospace" font-size="${fontSize}" fill="#334155">${xmlText(summary)}</text>
<text x="${left}" y="${top-padY*.15}" font-family="monospace" font-size="${creditFontSize}" fill="#334155"><a href="https://serula.site" target="_blank">${xmlText(STUDIO_CREDIT)}</a></text>
</g>
<g id="parts" transform="translate(0 ${height}) scale(1 -1)" stroke="#334155" stroke-width="${Math.min(width,height)*.0015}" stroke-linejoin="round">
${paths}
${details}
${marks}
${lineSvg}
</g>
</svg>
`;
  const xml=new DOMParser({onError:(_level,message)=>{throw Error(message);}}).parseFromString(svg,'image/svg+xml');
  const root=xml.documentElement!,group=Array.from(root.getElementsByTagName('g')).find(g=>g.getAttribute('id')==='parts'),elements=Array.from(root.getElementsByTagName('path')).filter(path=>path.getAttribute('id')?.startsWith('part-'));
  if(root.getAttribute('width')!==`${pageWidth}mm`||root.getAttribute('height')!==`${pageHeight}mm`||root.getAttribute('viewBox')!==viewBox||!group||group.getAttribute('transform')!==`translate(0 ${height}) scale(1 -1)`||elements.length!==world.length)throw Error('Serialized SVG dimensions, axes or copy count changed.');
  const reparsed=elements.map((element,i)=>{
    const d=element.getAttribute('d')??'',commands=d.match(/M[^MZ]+Z/g)??[];
    if(commands.join('')!==d||element.getAttribute('fill-rule')!=='evenodd')throw Error('Serialized SVG lost its closed contour structure.');
    const rings=commands.map(command=>command.slice(1,-1).split('L').map(point=>point.split(',').map(Number)) as Ring);
    const original=world[i];return {...original,outer:rings[0],holes:rings.slice(1)};
  });
  // Compare in serialized sheet coordinates: subtracting the sheet offset can lose f64 precision.
  const expected=world.map((part,i)=>({...part,outer:part.outer.map(point=>moved(point,i)),holes:part.holes.map(ring=>ring.map(point=>moved(point,i)))}));
  if(JSON.stringify(reparsed)!==JSON.stringify(expected))throw Error('Serialized SVG changed canvas coordinates.');
  if(details||marks){for(const p of Array.from(root.getElementsByTagName('path')).filter(path=>path.getAttribute('id')?.startsWith('detail-')||path.getAttribute('id')?.startsWith('mark-')))if(p.getAttribute('fill')!=='none')throw Error('Serialized SVG filled an open detail stroke.');}
  return {world,dxf:new NativeDxfExporter().serialize(doc,world,placements,true,bottomLineGapMm),svg};
}
