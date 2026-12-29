export type AdminHistoryRow={id:number;userId:number;email:string;name:string;projectName:string;sourceFileName:string;usedCredit:number;createdAt:string};
export type AdminInputSettings={materialWidthMm:number;clearanceMm:number;marginMm:number;rotation:string;materialType:string;solverPreset:string;startCorner?:string};
export type AuditStatusFilter='all'|'success'|'error';
export type AuditLogEntry={id:number;actorType:string;actorEmail:string;targetEmail:string;action:string;detail:string;success:boolean;createdAt:string};

export function validAdminSettings(s:AdminInputSettings):boolean{
  return Number.isFinite(s.materialWidthMm)&&s.materialWidthMm>0&&s.materialWidthMm<=100000
    &&Number.isFinite(s.clearanceMm)&&s.clearanceMm>=0&&s.clearanceMm<=1000
    &&Number.isFinite(s.marginMm)&&s.marginMm>=0&&s.marginMm<=1000
    &&['fixed','half','free'].includes(s.rotation)
    &&['roll','sheet'].includes(s.materialType)
    &&['standard','fast'].includes(s.solverPreset)
    &&(s.startCorner===undefined||['right-bottom','right-top'].includes(s.startCorner));
}

export function parseCredits(value:string):number|null{
  const trimmed=value.trim();
  if(!/^\d{1,6}$/.test(trimmed))return null;
  const parsed=Number(trimmed);
  return Number.isSafeInteger(parsed)&&parsed<=100000?parsed:null;
}

export function parseLicenseDays(value:string):number|null{
  const trimmed=value.trim();
  if(!/^\d{1,5}$/.test(trimmed))return null;
  const parsed=Number(trimmed);
  return Number.isSafeInteger(parsed)&&parsed>=1&&parsed<=36500?parsed:null;
}

const SQLITE_UTC_PATTERN=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/;

export function parseAdminTimestamp(raw?:string|null):Date|null{
  if(!raw)return null;
  const trimmed=raw.trim();
  if(!trimmed)return null;
  const normalized=SQLITE_UTC_PATTERN.test(trimmed)?trimmed.replace(' ','T')+'Z':trimmed;
  const parsed=new Date(normalized);
  return Number.isFinite(parsed.getTime())?parsed:null;
}

export function formatAdminDateTime(raw:string|null|undefined,tag:string):string{
  const date=parseAdminTimestamp(raw);
  return date?date.toLocaleString(tag):'—';
}

export function formatAdminDate(raw:string|null|undefined,tag:string):string{
  const date=parseAdminTimestamp(raw);
  return date?date.toLocaleDateString(tag):'—';
}

const AUDIT_ACTION_LABELS:Record<string,string>={
  login:'Kullanıcı girişi',
  login_failed:'Başarısız giriş',
  logout:'Kullanıcı çıkışı',
  admin_logout:'Yönetici çıkışı',
  export_saved:'DXF dışa aktarma',
  credits_changed:'Hak güncellendi',
  unlimited_changed:'Sınırsız kullanım değişti',
  license_changed:'Lisans güncellendi',
  test_dxf_changed:'Test DXF yetkisi değişti',
  corel_transfer_permission_changed:'CorelDRAW yetkisi değişti',
  user_settings_changed:'Kullanıcı ayarları kaydedildi',
  user_settings_reset:'Kullanıcı ayarları sıfırlandı',
  system_defaults_changed:'Sistem varsayılanları kaydedildi',
  password_reset_sent:'Şifre sıfırlama gönderildi',
  password_changed:'Parola güncellendi',
  user_deleted:'Kullanıcı silindi',
  remote_support_requested:'Ayar desteği istendi',
  screen_support_requested:'Ekran paylaşımı istendi',
  remote_support_approved:'Uzaktan destek onaylandı',
  remote_support_declined:'Uzaktan destek reddedildi',
  remote_support_ended_by_user:'Destek kullanıcı tarafından bitirildi',
  remote_support_ended_by_admin:'Destek yönetici tarafından bitirildi',
  screen_share_offer:'Ekran bağlantısı teklifi',
  screen_share_answer:'Ekran bağlantısı yanıtlandı',
  design_published:'Tasarım yayınlandı',
  design_rolled_back:'Tasarım geri alındı',
  design_draft_saved:'Tasarım taslağı kaydedildi',
  design_draft_restored:'Tasarım taslağı geri yüklendi',
  verification_sent:'Doğrulama kodu gönderildi',
  verification_resent:'Doğrulama kodu tekrar gönderildi',
  email_verified:'E-posta doğrulandı',
  language_changed:'Dil tercihi değişti',
};

export function auditActionLabel(action:string):string{
  return AUDIT_ACTION_LABELS[action]??action;
}

export function filterAuditLogs(logs:AuditLogEntry[],query:string,status:AuditStatusFilter):AuditLogEntry[]{
  const search=query.trim().toLocaleLowerCase('tr');
  return logs.filter(log=>{
    if(status==='success'&&!log.success)return false;
    if(status==='error'&&log.success)return false;
    if(!search)return true;
    const haystack=[auditActionLabel(log.action),log.action,log.actorEmail,log.actorType,log.targetEmail,log.detail].join(' ').toLocaleLowerCase('tr');
    return haystack.includes(search);
  });
}

export function filterHistory(rows:AdminHistoryRow[],query:string):AdminHistoryRow[]{
  const search=query.trim().toLowerCase();
  if(!search)return rows;
  return rows.filter(row=>(row.email+' '+row.name+' '+row.projectName+' '+row.sourceFileName).toLowerCase().includes(search));
}

function csvCell(value:string|number):string{
  let text=String(value);
  if(/^[\s]*[=+\-@]/.test(text)||/^[\t\r]/.test(text))text="'"+text;
  return '"'+text.replace(/"/g,'""')+'"';
}

export function historyCsv(rows:AdminHistoryRow[]):string{
  const lines:[string,...string[]][]=[['Tarih','Kullanıcı','E-posta','Proje','Kaynak dosya','Kullanılan hak'],...rows.map(r=>[r.createdAt,r.name,r.email,r.projectName,r.sourceFileName,String(r.usedCredit)] as [string,...string[]])];
  return '\ufeff'+lines.map(line=>line.map(csvCell).join(',')).join('\r\n')+'\r\n';
}