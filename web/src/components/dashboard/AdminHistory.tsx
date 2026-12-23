import Empty from './AdminEmpty';
import {localeTag,type Locale} from '../../i18n';
import {formatAdminDateTime,type AdminHistoryRow} from '../../adminControls';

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
  const totalCredits = filteredHistory.reduce((sum, row) => sum + row.usedCredit, 0);
  const uniqueUsers = new Set(filteredHistory.map((row) => row.userId)).size;
  const tag = localeTag(locale);

  return (
    <section className="admin-card">
      <div className="admin-card-head">
        <div>
          <h2>İşlem Geçmişi</h2>
          <p>Son {historyDays} günün kayıtlı yerleştirme ve dışa aktarma hareketleri.</p>
        </div>
        <div className="admin-save-row">
          <button type="button" onClick={() => void loadHistory(historyDays)} disabled={historyLoading}>
            {historyLoading ? 'Yükleniyor…' : '↻ Yenile'}
          </button>
          <button type="button" onClick={exportHistory} disabled={!filteredHistory.length || historyLoading}>
            Dışa aktar (CSV)
          </button>
        </div>
      </div>
      <div className="admin-toolbar">
        <div className="sd-search-field">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
          <input
            aria-label="Geçmişte ara"
            placeholder="Proje, dosya veya kullanıcı ara…"
            value={historySearch}
            onChange={(e) => setHistorySearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') setHistorySearch(''); }}
          />
        </div>
        <select aria-label="Geçmiş tarih aralığı" value={historyDays} onChange={(e) => setHistoryDays(Number(e.target.value) as 7|30)}>
          <option value={7}>Son 7 gün</option>
          <option value={30}>Son 30 gün</option>
        </select>
      </div>
      {historyError && <p role="alert" className="field-error">{historyError}</p>}
      <div className="sd-user-summary admin-history-summary" aria-live="polite">
        <span className="admin-history-count" role="status">
          {historyLoading ? 'Geçmiş yükleniyor…' : `${filteredHistory.length} / ${historyCount} işlem görüntüleniyor`}
        </span>
        {!historyLoading && filteredHistory.length > 0 && (
          <>
            <span className="admin-pill-stat">Toplam hak: <strong>{totalCredits}</strong></span>
            <span className="admin-pill-stat">Kullanıcı: <strong>{uniqueUsers}</strong></span>
          </>
        )}
        {historySearch.trim() && (
          <button type="button" onClick={() => setHistorySearch('')}>Aramayı temizle</button>
        )}
      </div>
      {historyLoading ? (
        <Empty title="Geçmiş yükleniyor">İşlemler sunucudan alınıyor.</Empty>
      ) : filteredHistory.length ? (
        <div className="admin-table admin-history-table" role="table" aria-label="Yerleştirme geçmişi">
          <div className="admin-table-head" role="row">
            <span role="columnheader">Tarih</span>
            <span role="columnheader">Kullanıcı</span>
            <span role="columnheader">Proje</span>
            <span role="columnheader">Kaynak</span>
            <span role="columnheader">Hak</span>
          </div>
          {filteredHistory.map((entry) => (
            <div className="admin-user-row" role="row" key={entry.id}>
              <span role="cell">{formatAdminDateTime(entry.createdAt, tag)}</span>
              <span role="cell">
                <strong>{entry.name || entry.email}</strong>
                <small>{entry.email}</small>
              </span>
              <span role="cell">{entry.projectName || 'İsimsiz proje'}</span>
              <span role="cell">{entry.sourceFileName || '—'}</span>
              <span role="cell">
                <span className={'admin-credit-badge' + (entry.usedCredit === 0 ? ' is-free' : '')}>{entry.usedCredit}</span>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <Empty title="İşlem bulunamadı">
          {historySearch.trim() ? 'Arama kriterine uyan işlem bulunamadı.' : 'Seçilen tarih aralığında kayıtlı işlem yok.'}
        </Empty>
      )}
    </section>
  );
}
