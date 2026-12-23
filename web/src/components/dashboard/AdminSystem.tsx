import packageInfo from '../../../package.json';
import {localeTag,type Locale} from '../../i18n';

export type Health={adminApi:boolean;auth:boolean;userStore:boolean};

export default function AdminSystem({adminPath,health,healthLoading=false,healthCheckedAt,locale='tr',loadHealth}: {
  adminPath: string;
  health: Health | undefined;
  healthLoading?: boolean;
  healthCheckedAt?: Date | null;
  locale?: Locale;
  loadHealth: ()=>Promise<void>;
}) {
  return (
    <section className="admin-grid-two">
      <article className="admin-card">
        <div className="admin-card-head">
          <h2>Uygulama</h2>
          <span className="admin-badge">v{packageInfo.version}</span>
        </div>
        <dl className="admin-status-list">
          <div><dt>Ürün</dt><dd>Serula Nesting</dd></div>
          <div><dt>Sürüm</dt><dd>v{packageInfo.version}</dd></div>
          <div><dt>Yönetim yolu</dt><dd>{adminPath}</dd></div>
          <div><dt>Dağıtım</dt><dd>Cloudflare Workers + D1</dd></div>
          <div><dt>Veri saklama</dt><dd>Loglar 10 gün · Geçmiş 30 gün</dd></div>
        </dl>
      </article>
      <article className="admin-card">
        <div className="admin-card-head">
          <h2>Güvenlik ve Servisler</h2>
          <button type="button" onClick={() => void loadHealth()} disabled={healthLoading}>
            {healthLoading ? 'Kontrol ediliyor…' : 'Kontrol et'}
          </button>
        </div>
        <dl className="admin-status-list">
          <div>
            <dt>Yönetici API</dt>
            <dd className={health?.adminApi ? 'status-ok' : health ? 'status-error' : ''}>
              {health?.adminApi ? 'Aktif' : health ? 'Hata' : 'Kontrol ediliyor'}
            </dd>
          </div>
          <div>
            <dt>Kimlik doğrulama</dt>
            <dd className={health?.auth ? 'status-ok' : health ? 'status-error' : ''}>
              {health?.auth ? 'Aktif' : health ? 'Hata' : 'Kontrol ediliyor'}
            </dd>
          </div>
          <div>
            <dt>Kalıcı kullanıcı deposu</dt>
            <dd className={health?.userStore ? 'status-ok' : health ? 'status-error' : ''}>
              {health?.userStore ? 'Aktif' : health ? 'Hata' : 'Kontrol ediliyor'}
            </dd>
          </div>
          <div>
            <dt>Son kontrol</dt>
            <dd>{healthCheckedAt ? healthCheckedAt.toLocaleTimeString(localeTag(locale)) : '—'}</dd>
          </div>
        </dl>
      </article>
    </section>
  );
}
