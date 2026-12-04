import Modal from './Modal';
import SupportChat from './SupportChat';
import {LanguageSelect} from '../i18n';
import {displayedPieceCount} from '../domain/project/editorRules';
import type {Document} from '../model';
import type {DisplayUnit} from '../units';

export type WorkspaceInfo = 'admin'|'about'|'contact'|'help';

export default function WorkspaceInfoDialog({info,doc,unit,length,setUnit,onClose}: {
  info: WorkspaceInfo;
  doc: Document;
  unit: DisplayUnit;
  length: (mm:number)=>string;
  setUnit: (unit:DisplayUnit)=>void;
  onClose: ()=>void;
}) {
  return <Modal title={info==='admin'?'Yönetim Paneli':info==='about'?'Serula Nesting Hakkında':info==='contact'?'İletişim':'Kısayollar ve formatlar'} onClose={onClose}>
      {info==='admin'?<><p>Serula Nesting yönetim alanı.</p><div className="admin-panel"><h2>Sistem durumu</h2><p><strong>Proje:</strong> {doc.name}</p><p><strong>Parça türü:</strong> {doc.parts.length}</p><p><strong>Toplam parça:</strong> {displayedPieceCount(doc.parts)}</p><p><strong>Malzeme:</strong> {(doc.settings.materialType??'roll')==='sheet'?'Plaka':'Rulo'}</p><h2>Etkin yerleşim ayarları</h2><p><strong>Genişlik:</strong> {length(doc.settings.materialWidthMm)} {unit}</p>{(doc.settings.materialType??'roll')==='sheet'&&<p><strong>Plaka uzunluğu:</strong> {length(doc.settings.materialLengthMm??0)} {unit}</p>}<p><strong>Parça aralığı:</strong> {length(doc.settings.clearanceMm)} {unit}</p><p className="muted">Kullanıcı/rol yetkilendirmesi için sunucu tarafı kimlik doğrulama ve kalıcı kullanıcı veritabanı gerekir. Bu statik istemcide güvenli kullanıcı yetkisi taklit edilmez.</p></div></>:info==='about'?<div className="about-layout">
        <section className="about-overview">
          <div className="about-kicker">SERULA · NESTING STUDIO</div>
          <h2>Serula Nesting Pro</h2>
          <p>DXF parçalarını rulo veya plaka malzeme üzerine verimli biçimde yerleştirmek için geliştirilen web tabanlı 2B yerleştirme uygulaması.</p>
          <p>Ayakkabı üretimi, suni deri, tekstil, lazer kesim ve CNC süreçlerinde malzeme kaybını azaltmaya yardımcı olur. İçe aktarılan parçaların gerçek ölçüleri korunur; ebatlar otomatik olarak değiştirilmez.</p>
          <p className="muted">Yerleştirme motoru düzensiz şekilleri değerlendirerek kullanılabilir alanı daha verimli kullanmaya çalışır. Proje aktif olarak geliştirilmektedir.</p>
          <p className="about-developer"><strong>Geliştirici</strong><span>Muhammet Hasanoğlu</span></p>
          <p className="muted"><a href="https://serula.site/privacy-policy" target="_blank" rel="noopener noreferrer">Gizlilik Politikası</a> · <a href="https://serula.site/terms-of-service" target="_blank" rel="noopener noreferrer">Kullanım Koşulları</a></p>
        </section>
        <section className="about-card about-preferences">
          <h3>Tercihler</h3>
          <label>Görüntü birimleri<select value={unit} onChange={e=>setUnit(e.target.value as DisplayUnit)}><option value="mm">Milimetre</option><option value="in">İnç</option></select></label>

          <LanguageSelect/>
        </section>
        <section className="about-card about-download">
          <div className="about-card-heading"><span className="about-icon" aria-hidden="true">↓</span><div><h3>Windows PC sürümü</h3><p>Windows 10/11 x64 · İnternet ve Microsoft Edge gerekir</p></div></div>
          <a className="button download-button pc-installer-download" href="https://github.com/M93hasan/nesting/releases/download/pc-v0.1.19/Serula-Windows-x64.zip" download="Serula-Windows-x64.zip" aria-label="Serula Nesting Pro PC 0.1.19 Windows kurulum paketini indir">İndir <span aria-hidden="true">↗</span></a>
          <p className="muted about-file-note">Serula-Windows-x64.zip · v0.1.19</p><p className="muted">ZIP dosyasını çıkarıp Serula-Kur.cmd ile kurabilir veya Serula.exe dosyasını doğrudan açabilirsiniz. İndirme için Serula veya GitHub hesabı gerekmez. İmzalanmamış paket Windows güvenlik uyarısı gösterebilir.</p>
        </section>
        <section className="about-card about-bridge">
          <div className="about-card-heading"><span className="about-icon" aria-hidden="true">↔</span><div><h3>Serula Bridge 1.10 – Otomatik Aktarım Köprüsü</h3><p>CorelDRAW aktarımı için Windows yardımcı aracı</p></div></div>
          <p>CorelDRAW aktarım düzeltmesi için Serula Bridge 1.10 kurulum dosyasını indirip çalıştırın. Eski sürüm varsa güncelleyin. Köprü Windows açılışında çalışır. Aktarım sonrasında DXF ölçülerini kontrol edin.</p>
          <a className="serula-bridge-download" href={`${import.meta.env.BASE_URL}downloads/Serula-Kur.cmd?v=1.10`} download="Serula-Kur.cmd"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg><span>Serula Bridge 1.10 kurulum dosyasını indir</span></a>
        </section>
      </div>:info==='contact'?<><h2>İletişim</h2><p>Serula Nesting ile ilgili destek, öneri ve iş birliği için bize ulaşabilirsiniz.</p><div className="contact-links"><a href="mailto:m93hasan@gmail.com"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m3 6 9 7 9-7"/></svg>m93hasan@gmail.com</a><a href="tel:+905393480622">☎ +90 539 348 06 22</a></div><SupportChat/></>:<><h2>Hazırlık kısayolları</h2><p><kbd>R</kbd> izin verilen yönler arasında geçiş yapar. <kbd>⌘/Ctrl+D</kbd> seçimin bir kopyasını ekler. <kbd>⌫</kbd> seçili kopyayı kaldırır. <kbd>+</kbd> veya <kbd>=</kbd> adedi artırır; <kbd>−</kbd> veya <kbd>_</kbd> azaltır.</p><p>Kısayollar çalışma alanı veya düzenlenebilir olmayan bir kontrol odaktayken çalışır. Adet değişiklikleri 500 kopyalık proje sınırı içinde tutulur.</p><p>SVG, DXF ve PLT/HP-GL dosyalarındaki desteklenen kapalı konturlar içe aktarılır. Açık veya geçersiz konturlar içe aktarma sırasında bildirilir.</p><p>DXF dosyalarında çizgi, yay, daire, elips, çoklu çizgi ve desteklenen eğri konturları işlenir. PLT/HP-GL dosyalarında PU/PD/PA/PR çizimleri, yaylar ve daireler gerçek çizici ölçüsüyle içe aktarılır. Katmanlar DXF önizlemesinde seçilebilir.</p><p>İç boşluklar korunur. Parça aralığı parçalar arasındaki boşluktur; kesim kerfi değildir.</p></>}
      <div className="modal-actions"><button onClick={onClose}>Kapat</button></div></Modal>;
}
