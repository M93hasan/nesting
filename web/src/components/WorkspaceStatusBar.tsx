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
  const trState=(s:string)=>({Idle:'Hazır',Ready:'Hazır',Initializing:'Hazırlanıyor',Running:'Yerleştiriliyor',Complete:'Tamamlandı',Stopped:'Durduruldu',Error:'Hata',Exploration:'Keşif',Compression:'Sıkıştırma'}[s]??s);
  const maxWidth=Math.max(0,...occupiedSheets.map(s=>s.widthMm)),maxLength=Math.max(0,...occupiedSheets.map(s=>s.lengthMm));
  return <footer className="statusbar"><DesignBlocks region="actions" blocks={blocks}/><div className="run-controls"><span id="compression-tooltip" role="tooltip" className="compression-tooltip"><strong>Sıkıştırmaya geç</strong>Keşfi bitir ve en iyi yerleşimi sıkıştır.</span>{running&&<><button className="run-button stop-button" onClick={solver.stop}>Durdur</button>{solver.canSkip&&(solver.state==='Initializing'||solver.state==='Running'&&solver.phase==='Exploration')&&<button className="run-button skip-compression" aria-label="Sıkıştırmaya geç" disabled={solver.state!=='Running'||solver.skipping||!solver.result} aria-describedby="compression-tooltip" onClick={solver.skipToCompression}><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M3 5v14l9-7zM12 5v14l9-7z"/></svg></button>}</>}
      <button className="run-button reference-launch" onClick={requestPlacement}><svg className="launch-rocket" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M6 4v16l13-8z"/></svg><span>{editableHeadings?.runButton?.text??(result?'Yeniden yerleştir':'Parçaları yerleştir')}</span></button></div>
      <div className="run-status"><span className="status-symbol" aria-hidden="true"><i className={running||busy?'active':undefined}/></span><span role="status" className="run-state"><span>{busy?'Kontrol ediliyor':loadingExample?'Örnek yükleniyor…':solver.state==='Running'&&solver.phase?(solver.skipping?'Geçiliyor…':trState(solver.phase)):trState(solver.state)}</span>{(running||solver.state==='Complete'||solver.state==='Stopped')&&<span className="run-elapsed">{solver.elapsed.toFixed(1)} sn</span>}</span>{solver.workers&&<small className="worker-status" title={solver.workers.reason} data-worker-count={solver.workers.actual}>{`${solver.workers.actual} çözücü işçisi`}{solver.workers.requested?` / ${solver.workers.requested} istendi`:' · otomatik'}{solver.workers.reason&&' · yedek'}</small>}</div>
      <div className="metrics"><span>{materialType==='sheet'?'Plaka':showingLive?'En iyi boy':'Kullanılan boy'} <strong>{result?(materialType==='sheet'?String(result.sheetCount??1):`${length(result.usedLengthMm)} ${unit}`):'—'}</strong></span>{materialType==='sheet'&&result&&occupiedSheets.length>0&&<><span>{occupiedSheets.length>1?'Maks. genişlik':'Genişlik'} <strong>{cm(maxWidth)} cm</strong></span><span>{occupiedSheets.length>1?'Maks. uzunluk':'Uzunluk'} <strong>{cm(maxLength)} cm</strong></span>{occupiedSheets.length>1&&<details><summary>Plaka ölçüleri</summary><div style={{maxHeight:180,overflowY:'auto'}}>{occupiedSheets.map(s=><div key={s.sheetIndex}>Plaka {s.sheetIndex+1}: {cm(s.widthMm)} × {cm(s.lengthMm)} cm</div>)}</div></details>}</>}<span>Verimlilik <strong>{result?`%${utilization.toFixed(1)}`:'—'}</strong></span><span>Fire <strong>{result?`%${waste.toFixed(1)}`:'—'}</strong></span>{improvement&&materialType!=='sheet'&&<span title="Keşif: ilk geçerli uzunluktan azalma. Sıkıştırma: en iyi keşif uzunluğundan ek azalma.">İyileşme <strong>%{improvement.explore.toFixed(1)} / %{improvement.compress.toFixed(1)}</strong></span>}</div>
      <div className="export-actions"><div className="corel-transfer-control">
          <button type="button" disabled={busy} className="download-button corel-transfer-button" title="CorelDRAW'a dosya indirmeden aktar; Windows Serula Bridge gerekir" onClick={()=>onTransfer('corel')}>
            <img className="corel-transfer-logo" src={`${import.meta.env.BASE_URL}corel-button-logo.svg`} width="18" height="18" alt="" aria-hidden="true"/>
            <span>{editableHeadings?.corelButton?.text??'CorelDRAW'}</span>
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
          <img className="rdworks-button-logo" src={`${import.meta.env.BASE_URL}rdworks-logo.webp`} width="18" height="18" alt="" />
          <span>RDWorks</span>
        </button>
        <span className="download-control" tabIndex={exportBlockedReason?0:undefined} aria-describedby={exportBlockedReason?'download-tooltip':undefined}><button disabled={!!exportBlockedReason} className="download-button" onClick={onExport}><svg className="download-button__icon" aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M12 3v11m0 0 4-4m-4 4-4-4M5 17v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg><span>{editableHeadings?.downloadButton?.text??'DXF İndir'}</span></button>{exportBlockedReason&&<span id="download-tooltip" role="tooltip" className="compression-tooltip">{exportBlockedReason}</span>}</span></div>

    </footer>;
}
