import Empty from './AdminEmpty';
import {localeTag,type Locale} from '../../i18n';
import type {AdminHistoryRow} from '../../adminControls';

export default function AdminHistory({historyDays,historyLoading,historySearch,historyError,filteredHistory,historyCount,locale,loadHistory,exportHistory,setHistorySearch,setHistoryDays}: {
  historyDays: 7|30;
  historyLoading: boolean;
  historySearch: string;
  historyError: string;
  filteredHistory: AdminHistoryRow[];
  historyCount: number;
  locale: Locale;
  loadHistory: (days:7|30)=>Promise<void>;
  exportHistory: ()=>void;
  setHistorySearch: (value:string)=>void;
  setHistoryDays: (days:7|30)=>void;
}) {
  return <section className="admin-card">
          <div className="admin-card-head"><div><h2>İşlem Geçmişi</h2><p>Son {historyDays} günün kayıtlı yerleştirme ve dışa aktarma hareketleri.</p></div><div className="admin-save-row"><button type="button" onClick={()=>void loadHistory(historyDays)} disabled={historyLoading}>↻ Yenile</button><button type="button" onClick={exportHistory} disabled={!filteredHistory.length||historyLoading}>Dışa aktar (CSV)</button></div></div>
          <div className="admin-toolbar"><input aria-label="Geçmişte ara" placeholder="Proje veya kullanıcı ara…" value={historySearch} onChange={e=>setHistorySearch(e.target.value)}/><select aria-label="Geçmiş tarih aralığı" value={historyDays} onChange={e=>setHistoryDays(Number(e.target.value) as 7|30)}><option value={7}>Son 7 gün</option><option value={30}>Son 30 gün</option></select></div>
          {historyError&&<p role="alert" className="field-error">{historyError}</p>}
          <p className="admin-history-count" role="status">{historyLoading?'Geçmiş yükleniyor…':filteredHistory.length+' / '+historyCount+' işlem görüntüleniyor'}</p>
          {historyLoading?<Empty title="Geçmiş yükleniyor">İşlemler sunucudan alınıyor.</Empty>:filteredHistory.length?
            <div className="admin-table" role="table" aria-label="Yerleştirme geçmişi">
              <div className="admin-table-head" role="row"><span role="columnheader">Tarih</span><span role="columnheader">Kullanıcı</span><span role="columnheader">Proje</span><span role="columnheader">Kaynak</span><span role="columnheader">Hak</span></div>
              {filteredHistory.map(entry=><div className="admin-user-row" role="row" key={entry.id}>
                <span role="cell">{new Date(entry.createdAt).toLocaleString(localeTag(locale))}</span>
                <span role="cell"><strong>{entry.name||entry.email}</strong><small>{entry.email}</small></span>
                <span role="cell">{entry.projectName||'İsimsiz proje'}</span>
                <span role="cell">{entry.sourceFileName||'—'}</span>
                <span role="cell">{entry.usedCredit}</span>
              </div>)}
            </div>:<Empty title="İşlem bulunamadı">Seçilen tarih aralığında kayıtlı işlem yok.</Empty>}
        </section>;
}
