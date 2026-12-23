export type Section='overview'|'users'|'messages'|'roles'|'user-settings'|'defaults'|'history'|'logs'|'system';
export const nav:{id:Section;label:string;icon:string}[]=[
  {id:'overview',label:'Genel Bakış',icon:'⌂'},
  {id:'users',label:'Kullanıcılar',icon:'◎'},
  {id:'messages',label:'Canlı Destek',icon:'✉'},
  {id:'roles',label:'Roller ve Yetkiler',icon:'◆'},
  {id:'user-settings',label:'Kullanıcı Ayarları',icon:'⚙'},
  {id:'defaults',label:'Sistem Varsayılanları',icon:'◫'},
  {id:'history',label:'İşlem Geçmişi',icon:'↺'},
  {id:'logs',label:'Sistem Logları',icon:'≡'},
  {id:'system',label:'Sistem Bilgisi',icon:'ⓘ'},
];

export type SearchItem={section:Section;label:string;keywords?:string;field?:string};
export const settingsSearchItems:SearchItem[]=[
  ...nav.map(({id,label})=>({section:id,label})),
  {section:'users',label:'Kullanıcı arama ve filtreler',keywords:'isim e-posta rol çevrim içi'},
  {section:'users',label:'Lisans ve kullanım hakları',keywords:'kota süre sınırsız'},
  {section:'users',label:'CorelDRAW, Test DXF ve şifre sıfırlama',keywords:'yetki parola'},
  {section:'user-settings',label:'Kullanıcı seçimi',keywords:'kullanıcı ara isim e-posta',field:'user-lookup'},
  {section:'user-settings',label:'Malzeme genişliği – kullanıcı',keywords:'mm',field:'user-width'},
  {section:'user-settings',label:'Parça aralığı – kullanıcı',keywords:'mesafe clearance mm',field:'user-clearance'},
  {section:'user-settings',label:'Rotasyon – kullanıcı',keywords:'döndürme açı',field:'user-rotation'},
  {section:'user-settings',label:'Malzeme tipi – kullanıcı',keywords:'rulo plaka',field:'user-material'},
  {section:'user-settings',label:'Başlangıç yönü – kullanıcı',keywords:'sağ alt sağ üst köşe',field:'user-corner'},
  {section:'user-settings',label:'Solver profili – kullanıcı',keywords:'çözüm hızlı standart',field:'user-solver'},
  {section:'user-settings',label:'Uzaktan destek ve ekran bağlantısı',keywords:'ekrana bağlan'},
  {section:'defaults',label:'Malzeme genişliği – sistem',keywords:'varsayılan mm',field:'system-width'},
  {section:'defaults',label:'Parça aralığı – sistem',keywords:'varsayılan mesafe clearance',field:'system-clearance'},
  {section:'defaults',label:'Rotasyon – sistem',keywords:'varsayılan döndürme',field:'system-rotation'},
  {section:'defaults',label:'Malzeme tipi – sistem',keywords:'varsayılan rulo plaka',field:'system-material'},
  {section:'defaults',label:'Başlangıç yönü – sistem',keywords:'varsayılan sağ alt sağ üst köşe',field:'system-corner'},
  {section:'defaults',label:'Solver profili – sistem',keywords:'varsayılan hızlı',field:'system-solver'},
  {section:'history',label:'Proje veya kullanıcı geçmişi arama',keywords:'işlem csv'},
  {section:'logs',label:'Sistem işlem logları',keywords:'hata denetim'}
];
export const normalizeSearch=(value:string)=>value.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').trim();
