import {DesignBlocks,type DesignBlock} from './design-blocks';
import type {ZoneStyles} from './design-zone-styles';
import type {Document,Result} from '../model';
import type {SheetExtent} from '../geometry/sheetExtents';
import type {DisplayUnit} from '../units';
import type {useSolver} from '../workers/useSolver';

export default function WorkspaceStatusBar({blocks,editableHeadings,running,busy,loadingExample,solver,requestPlacement,result,materialType,occupiedSheets,showingLive,length,unit,utilization,waste,improvement,bridgeInstallPrompt,exportBlockedReason,onTransfer,onExport,onDismissBridgePrompt}: {
  blocks: DesignBlock[] | undefined;
  editableHeadings: ZoneStyles | undefined;
  running: boolean;
  busy: boolean;
  loadingExample: boolean;
  solver: ReturnType<typeof useSolver>;
  requestPlacement: ()=>void;
  result: Result | undefined;
  materialType: Document['settings']['materialType'];
  occupiedSheets: SheetExtent[];
  showingLive: boolean;
  length: (mm:number)=>string;
  unit: DisplayUnit;
  utilization: number;
  waste: number;
  improvement: {explore:number;compress:number} | false | undefined;
  bridgeInstallPrompt: boolean;
  exportBlockedReason: string | undefined;
  onTransfer: (target:'corel'|'rdworks')=>void;
  onExport: ()=>void;
  onDismissBridgePrompt: ()=>void;
}) {
  const cm=(mm:number)=>(mm/10).toLocaleString(undefined,{maximumFractionDigits:2});
  const maxWidth=Math.max(0,...occupiedSheets.map(s=>s.widthMm)),maxLength=Math.max(0,...occupiedSheets.map(s=>s.lengthMm));
  return <footer className="statusbar"><DesignBlocks region="actions" blocks={blocks}/><div className="run-controls"><span id="compression-tooltip" role="tooltip" className="compression-tooltip"><strong>Sıkıştırmaya geç</strong>Keşfi bitir ve en iyi yerleşimi sıkıştır.</span>{running&&<><button className="run-button stop-button" onClick={solver.stop}>Durdur</button>{solver.canSkip&&(solver.state==='Initializing'||solver.state==='Running'&&solver.phase==='Exploration')&&<button className="run-button skip-compression" aria-label="Sıkıştırmaya geç" disabled={solver.state!=='Running'||solver.skipping||!solver.result} aria-describedby="compression-tooltip" onClick={solver.skipToCompression}><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M3 5v14l9-7zM12 5v14l9-7z"/></svg></button>}</>}
      <button className="run-button reference-launch" onClick={requestPlacement}><svg className="launch-rocket" aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="currentColor"><path d="M5 13c0-5.088 2.903-9.436 7-11.182C16.097 3.564 19 7.912 19 13c0 .823-.076 1.626-.22 2.403l1.94 1.832a.5.5 0 0 1 .095.603l-2.495 4.575a.5.5 0 0 1-.793.114l-2.234-2.234a1 1 0 0 0-.707-.293H9.414a1 1 0 0 0-.707.293l-2.234 2.234a.5.5 0 0 1-.793-.114l-2.495-4.575a.5.5 0 0 1 .095-.603l1.94-1.832A12.5 12.5 0 0 1 5 13Zm1.476 6.696.817-.817A3 3 0 0 1 9.414 18h5.172a3 3 0 0 1 2.121.879l.817.817.982-1.8-1.1-1.04a2 2 0 0 1-.593-1.82c.124-.664.187-1.345.187-2.036 0-3.87-1.995-7.3-5-8.96C8.995 5.7 7 9.13 7 13c0 .691.063 1.372.187 2.037a2 2 0 0 1-.593 1.82l-1.1 1.039.982 1.8ZM12 13a2 2 0 1 1 0-4 2 2 0 0 1 0 4Z"/></svg><span>{editableHeadings?.runButton?.text??(result?'Yeniden yerleştir':'Parçaları yerleştir')}</span></button></div>
      <div className="run-status"><span className="status-symbol" aria-hidden="true"><i className={running||busy?'active':undefined}/></span><span role="status" className="run-state"><span>{busy?'Girdiler kontrol ediliyor':loadingExample?'Örnek yükleniyor…':solver.state==='Running'&&solver.phase?(solver.skipping?'Geçiliyor…':solver.phase):solver.state}</span>{(running||solver.state==='Complete'||solver.state==='Stopped')&&<span className="run-elapsed">{solver.elapsed.toFixed(1)} s</span>}</span>{solver.workers&&<small className="worker-status" title={solver.workers.reason} data-worker-count={solver.workers.actual}>{`${solver.workers.actual} çözücü işçisi`}{solver.workers.requested?` / ${solver.workers.requested} istendi`:' · otomatik'}{solver.workers.reason&&' · yedek'}</small>}</div>
      <div className="metrics"><span>{materialType==='sheet'?'Kullanılan plaka':showingLive?'En iyi geçerli uzunluk':'Kullanılan uzunluk'} <strong>{result?(materialType==='sheet'?String(result.sheetCount??1):`${length(result.usedLengthMm)} ${unit}`):'—'}</strong></span>{materialType==='sheet'&&result&&occupiedSheets.length>0&&<><span>{occupiedSheets.length>1?'En büyük yerleşim genişliği':'Yerleşim genişliği'} <strong>{cm(maxWidth)} cm</strong></span><span>{occupiedSheets.length>1?'En büyük yerleşim uzunluğu':'Yerleşim uzunluğu'} <strong>{cm(maxLength)} cm</strong></span>{occupiedSheets.length>1&&<details><summary>Plaka ölçüleri</summary><div style={{maxHeight:180,overflowY:'auto'}}>{occupiedSheets.map(s=><div key={s.sheetIndex}>Plaka {s.sheetIndex+1}: {cm(s.widthMm)} × {cm(s.lengthMm)} cm</div>)}</div></details>}</>}<span>Malzeme verimliliği <strong>{result?`${utilization.toFixed(2)}%`:'—'}</strong></span><span>Fire <strong>{result?`${waste.toFixed(2)}%`:'—'}</strong></span>{improvement&&materialType!=='sheet'&&<span title="Keşif: ilk geçerli uzunluktan azalma. Sıkıştırma: en iyi keşif uzunluğundan ek azalma.">İyileştirme keşfet / sıkıştır <strong>{improvement.explore.toFixed(1)}% / {improvement.compress.toFixed(1)}%</strong></span>}</div>
      <div className="export-actions"><div className="corel-transfer-control">
          <button type="button" disabled={busy} className="download-button corel-transfer-button" title="CorelDRAW'a dosya indirmeden aktar; Windows Serula Bridge gerekir" onClick={()=>onTransfer('corel')}>
            <img className="corel-transfer-logo" src={`${import.meta.env.BASE_URL}corel-button-logo.svg`} width="24" height="24" alt="" aria-hidden="true"/>
            <span>{editableHeadings?.corelButton?.text??"CorelDRAW'a Aktar"}</span>
          </button>
          {bridgeInstallPrompt&&<div className="corel-bridge-prompt" role="alert">
            <strong>Serula Bridge bağlantısı kurulamadı</strong>
            <p>Köprü eksik veya çalışmıyor olabilir. Kurulumu çalıştırın, ardından aktarım düğmesine yeniden basın. Köprü çalışıyorsa Chrome'un yerel ağ erişim iznini kontrol edin.</p>
            <div className="corel-bridge-prompt-actions">
              <a className="button" download="Serula-Kur.cmd" href={`${import.meta.env.BASE_URL}downloads/Serula-Kur.cmd`}>Köprüyü Kur / Onar (.cmd)</a>
              <a href="http://127.0.0.1:43842/health" target="_blank" rel="noopener noreferrer">Bağlantıyı kontrol et</a>
              <button type="button" onClick={onDismissBridgePrompt}>Kapat</button>
            </div>
          </div>}
        </div>
        <button type="button" disabled={busy} className="download-button rdworks-transfer-button" title="RDWorks’e aktar; Windows Serula Bridge gerekir" onClick={()=>onTransfer('rdworks')}>
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 48 48" style={{flexShrink:0,verticalAlign:'middle',marginRight:6}}><rect width="48" height="48" rx="4" fill="#1766a5"/><ellipse cx="24" cy="19" rx="19" ry="13" fill="none" stroke="white" strokeWidth="2"/><text x="24" y="26" textAnchor="middle" fontFamily="Arial,sans-serif" fontSize="23" fontWeight="bold" fontStyle="italic" fill="white">RD</text><text x="24" y="41" textAnchor="middle" fontFamily="Arial,sans-serif" fontSize="9" fontWeight="bold" fontStyle="italic" fill="white">RDWorks</text></svg>
          <span>RDWorks’e Aktar</span>
        </button>
        <span className="download-control" tabIndex={exportBlockedReason?0:undefined} aria-describedby={exportBlockedReason?'download-tooltip':undefined}><button disabled={!!exportBlockedReason} className="download-button" onClick={onExport}><svg className="download-button__icon" aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M12 3v11m0 0 4-4m-4 4-4-4M5 17v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg><span>{editableHeadings?.downloadButton?.text??'DXF İndir'}</span></button>{exportBlockedReason&&<span id="download-tooltip" role="tooltip" className="compression-tooltip">{exportBlockedReason}</span>}</span></div>

    </footer>;
}
