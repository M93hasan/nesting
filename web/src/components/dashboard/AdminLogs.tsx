import {localeTag,type Locale} from '../../i18n';

export type AuditLog={id:number;actorType:string;actorEmail:string;targetEmail:string;action:string;detail:string;success:boolean;createdAt:string};

export default function AdminLogs({logs,usersError,loadLogs,locale}: {
  logs: AuditLog[];
  usersError: string;
  loadLogs: ()=>Promise<void>;
  locale: Locale;
}) {
  return <section className="admin-card">
          <div className="admin-card-head"><div><h2>Sistem Logları</h2><p>Giriş, yerleştirme, dışa aktarma ve yönetim işlemleri.</p></div><button onClick={()=>void loadLogs()}>↻ Yenile</button></div>
          {usersError&&<p className="field-error" role="alert">{usersError}</p>}
          <div className="admin-log-window">{logs.length?logs.map(log=><div className="admin-log-row" key={log.id}><time>{new Date(log.createdAt).toLocaleString(localeTag(locale))}</time><strong>{log.action}</strong><span>{log.actorEmail||log.actorType}{log.targetEmail?' → '+log.targetEmail:''}</span>{log.detail&&<small>{log.detail}</small>}<b>{log.success?'Başarılı':'Hata'}</b></div>):<span>Henüz sistem logu yok.</span>}</div>
        </section>;
}
