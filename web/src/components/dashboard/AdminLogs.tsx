import {useMemo,useState} from 'react';
import Empty from './AdminEmpty';
import {localeTag,type Locale} from '../../i18n';
import {auditActionLabel,filterAuditLogs,formatAdminDateTime,type AuditLogEntry,type AuditStatusFilter} from '../../adminControls';

export type AuditLog = AuditLogEntry;

export default function AdminLogs({logs,logsLoading=false,usersError,loadLogs,locale}: {
  logs: AuditLog[];
  logsLoading?: boolean;
  usersError: string;
  loadLogs: ()=>Promise<void>;
  locale: Locale;
}) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<AuditStatusFilter>('all');
  const filtered = useMemo(() => filterAuditLogs(logs, search, status), [logs, search, status]);
  const errorCount = useMemo(() => logs.filter((log) => !log.success).length, [logs]);
  const filtersActive = !!search.trim() || status !== 'all';
  const tag = localeTag(locale);

  return (
    <section className="admin-card">
      <div className="admin-card-head">
        <div>
          <h2>Sistem Logları</h2>
          <p>Son 10 günün giriş, yerleştirme, dışa aktarma ve yönetim işlemleri.</p>
        </div>
        <button type="button" onClick={() => void loadLogs()} disabled={logsLoading}>
          {logsLoading ? 'Yükleniyor…' : '↻ Yenile'}
        </button>
      </div>
      <div className="admin-toolbar">
        <div className="sd-search-field">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
          <input
            type="search"
            aria-label="Loglarda ara"
            placeholder="İşlem, e-posta veya detay ara…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') setSearch(''); }}
          />
        </div>
        <select aria-label="Log durumu" value={status} onChange={(e) => setStatus(e.target.value as AuditStatusFilter)}>
          <option value="all">Tüm durumlar</option>
          <option value="success">Başarılı</option>
          <option value="error">Hatalı ({errorCount})</option>
        </select>
      </div>
      <div className="sd-user-summary" aria-live="polite">
        <span><strong>{filtered.length}</strong> / {logs.length} kayıt</span>
        {errorCount > 0 && <span className="admin-pill-stat is-danger">{errorCount} hata</span>}
        <button type="button" disabled={!filtersActive} onClick={() => { setSearch(''); setStatus('all'); }}>
          Filtreleri temizle
        </button>
      </div>
      {usersError && <p className="field-error" role="alert">{usersError}</p>}
      <div className="admin-log-window">
        {logsLoading && !logs.length ? (
          <Empty title="Loglar yükleniyor">Denetim kayıtları sunucudan alınıyor.</Empty>
        ) : filtered.length ? (
          filtered.map((log) => {
            const label = auditActionLabel(log.action);
            return (
              <div className="admin-log-row" key={log.id}>
                <time dateTime={log.createdAt}>{formatAdminDateTime(log.createdAt, tag)}</time>
                <strong title={log.action}>{label}</strong>
                <span>{log.actorEmail || log.actorType}{log.targetEmail ? ' → ' + log.targetEmail : ''}</span>
                <b className={'admin-log-badge ' + (log.success ? 'is-success' : 'is-error')}>
                  {log.success ? 'Başarılı' : 'Hata'}
                </b>
                {(log.detail || label !== log.action) && (
                  <small>
                    {log.detail}
                    {log.detail && label !== log.action ? ' · ' : ''}
                    {label !== log.action ? log.action : ''}
                  </small>
                )}
              </div>
            );
          })
        ) : (
          <Empty title={filtersActive ? 'Eşleşen log bulunamadı' : 'Henüz sistem logu yok'}>
            {filtersActive ? 'Arama veya durum filtresini değiştirerek tekrar deneyin.' : 'Yönetim ve kullanıcı olayları kaydedildikçe burada görünecek.'}
          </Empty>
        )}
      </div>
    </section>
  );
}
