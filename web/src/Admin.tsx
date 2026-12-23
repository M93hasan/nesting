import Empty from './components/dashboard/AdminEmpty';
import AdminConfirmDialog,{type AdminConfirmRequest} from './components/dashboard/AdminConfirmDialog';
import AdminHistory from './components/dashboard/AdminHistory';
import AdminLogs,{type AuditLog} from './components/dashboard/AdminLogs';
import AdminSystem,{type Health} from './components/dashboard/AdminSystem';
import {nav,settingsSearchItems,normalizeSearch,type SearchItem,type Section} from './components/dashboard/admin-navigation';
import './admin-compact-controls.css';
import AppearanceControl from './components/AppearanceControl';
import DesignStudio from './components/DesignStudio';
import {useEffect,useMemo,useRef,useState} from 'react';
import packageInfo from '../package.json';
import {DashboardIcon} from './components/dashboard/DashboardIcon';
import {RegistrationChart} from './components/dashboard/RegistrationChart';
import {LanguageSelect,localeTag,useI18n} from './i18n';
import {
  auditActionLabel,
  filterHistory,
  formatAdminDate,
  formatAdminDateTime,
  historyCsv,
  parseAdminTimestamp,
  parseCredits,
  parseLicenseDays,
  validAdminSettings,
  type AdminHistoryRow,
} from './adminControls';

type UserStatusFilter='all'|'online'|'offline';
type UserQuickFilter='all'|'unlimited'|'expired'|'unverified';
type UserSort='name'|'credits'|'recent';

function Metric({label,value,detail,icon}:{label:string;value:string;detail:string;icon:string}){
  return <article className="admin-metric"><span className="admin-metric-icon" aria-hidden="true">{icon}</span><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}

function FeedbackBanner({error,notice,onClearError,onClearNotice}:{error:string;notice:string;onClearError:()=>void;onClearNotice:()=>void}){
  return <>
    {error&&<div className="field-error admin-feedback-banner" role="alert"><span>{error}</span><button type="button" className="admin-dismiss-btn" aria-label="Hatayı kapat" onClick={onClearError}>×</button></div>}
    {notice&&<div className="admin-notice admin-feedback-banner" role="status"><span>{notice}</span><button type="button" className="admin-dismiss-btn" aria-label="Bildirimi kapat" onClick={onClearNotice}>×</button></div>}
  </>;
}

type AdminUser={id:number;email:string;name:string;role:string;credits:number;unlimited:boolean;testDxfEnabled?:boolean;corelTransferEnabled?:boolean;authProvider?:string;emailVerified?:boolean;suspended?:boolean;licenseStartedAt?:string|null;licenseExpiresAt?:string|null;licenseExpired?:boolean;createdAt?:string;lastLoginAt?:string;lastSeen?:string|null;online?:boolean};
type AdminSettings={startCorner?:'right-top'|'right-bottom';materialWidthMm:number;clearanceMm:number;marginMm:number;rotation:'fixed'|'half'|'free';materialType:'roll'|'sheet';solverPreset:'standard'|'fast'};
type SupportSession={id:number;status:'pending'|'approved'|'declined'|'ended'|'expired';mode?:'settings'|'screen';expiresAt?:string;createdAt?:string;approvedAt?:string;endedAt?:string;offer?:RTCSessionDescriptionInit|null;answer?:RTCSessionDescriptionInit|null};
type ChatSummary={userId:number;email:string;name:string;lastMessageAt?:string|null;unread:number;lastSeen?:string|null;online:boolean};
type ChatMessage={id:number;sender:'user'|'admin';body:string;createdAt:string;readAt?:string|null};
type ChatUser={id:number;email:string;name:string;online:boolean;lastSeen?:string|null};
const FALLBACK_SETTINGS:AdminSettings={materialWidthMm:1400,clearanceMm:0,marginMm:0,rotation:'half',materialType:'roll',solverPreset:'standard',startCorner:'right-bottom'};

type GoogleCredentialResponse={credential?:string};
type GoogleAccounts={id:{initialize:(options:{client_id:string;callback:(response:GoogleCredentialResponse)=>void;auto_select?:boolean})=>void;renderButton:(parent:HTMLElement,options:Record<string,unknown>)=>void;disableAutoSelect:()=>void}};
declare global { interface Window { google?:{accounts:GoogleAccounts} } }

function decodeGoogleEmail(credential:string){
  try{
    const payload=credential.split('.')[1];
    if(!payload)return '';
    const normalized=payload.replace(/-/g,'+').replace(/_/g,'/');
    const json=decodeURIComponent(Array.from(atob(normalized),c=>'%'+c.charCodeAt(0).toString(16).padStart(2,'0')).join(''));
    const claims=JSON.parse(json) as {email?:string;email_verified?:boolean;aud?:string};
    return claims.email_verified?claims.email??'':'';
  }catch{return '';}
}

const settingsEqual=(a:AdminSettings,b:AdminSettings)=>
  a.materialWidthMm===b.materialWidthMm&&
  a.clearanceMm===b.clearanceMm&&
  a.marginMm===b.marginMm&&
  a.rotation===b.rotation&&
  a.materialType===b.materialType&&
  (a.startCorner??'right-bottom')===(b.startCorner??'right-bottom')&&
  a.solverPreset===b.solverPreset;

export default function Admin({allowedEmail,clientId,skipAuth=false,mobileMode=false}:{allowedEmail:string;clientId:string;skipAuth?:boolean;mobileMode?:boolean}){
  const {locale}=useI18n();
  const tag=localeTag(locale);
  const localDevelopment=import.meta.env.DEV&&(location.hostname==='127.0.0.1'||location.hostname==='localhost');
  const bypassAuth=skipAuth||localDevelopment;
  const adminPath=mobileMode?'/admin2':'/admin';
  const adminPageClass='admin-page shadcn-dashboard'+(mobileMode?' admin-mobile-page':'');
  const [auth,setAuth]=useState<'loading'|'signed-out'|'allowed'|'denied'>(bypassAuth?'allowed':'loading');
  const [signedEmail,setSignedEmail]=useState('');
  const googleButton=useRef<HTMLDivElement>(null);
  const [designOpen,setDesignOpen]=useState(false);
  const [section,setSection]=useState<Section>('overview');
  const [globalSearch,setGlobalSearch]=useState('');
  const [settingsUserSearch,setSettingsUserSearch]=useState('');
  const [focusSetting,setFocusSetting]=useState<{section:Section;field:string}|null>(null);
  const [query,setQuery]=useState('');
  const [role,setRole]=useState<'all'|'admin'|'operator'>('all');
  const [userStatus,setUserStatus]=useState<UserStatusFilter>('all');
  const [userQuickFilter,setUserQuickFilter]=useState<UserQuickFilter>('all');
  const [userSort,setUserSort]=useState<UserSort>('name');
  const [users,setUsers]=useState<AdminUser[]>([]);
  const [usersLoading,setUsersLoading]=useState(false);
  const [usersLoaded,setUsersLoaded]=useState(false);
  const [usersError,setUsersError]=useState('');
  const [savingUserId,setSavingUserId]=useState<number>();
  const [resettingUserId,setResettingUserId]=useState<number>();
  const [userNotice,setUserNotice]=useState('');
  const [confirmRequest,setConfirmRequest]=useState<AdminConfirmRequest|null>(null);
  const [confirmBusy,setConfirmBusy]=useState(false);
  const [selectedUserId,setSelectedUserId]=useState<number>();
  const [userSettings,setUserSettings]=useState<AdminSettings>(FALLBACK_SETTINGS);
  const [savedUserSettings,setSavedUserSettings]=useState<AdminSettings>(FALLBACK_SETTINGS);
  const [customSettings,setCustomSettings]=useState(false);
  const [systemSettings,setSystemSettings]=useState<AdminSettings>(FALLBACK_SETTINGS);
  const [savedSystemSettings,setSavedSystemSettings]=useState<AdminSettings>(FALLBACK_SETTINGS);
  const [logs,setLogs]=useState<AuditLog[]>([]);
  const [logsLoading,setLogsLoading]=useState(false);
  const [historyRows,setHistoryRows]=useState<AdminHistoryRow[]>([]);
  const [historyDays,setHistoryDays]=useState<7|30>(30);
  const [historySearch,setHistorySearch]=useState('');
  const [historyLoading,setHistoryLoading]=useState(false);
  const [historyError,setHistoryError]=useState('');
  const [health,setHealth]=useState<Health>();
  const [healthLoading,setHealthLoading]=useState(false);
  const [healthCheckedAt,setHealthCheckedAt]=useState<Date|null>(null);
  const [adminBusy,setAdminBusy]=useState('');
  const [loggingOut,setLoggingOut]=useState(false);
  const [support,setSupport]=useState<SupportSession|null>(null);
  const screenVideo=useRef<HTMLVideoElement>(null);
  const screenStage=useRef<HTMLDivElement>(null);
  const screenPeer=useRef<RTCPeerConnection|null>(null);
  const screenOfferKey=useRef('');
  const [screenStream,setScreenStream]=useState<MediaStream|null>(null);
  const [screenFrame,setScreenFrame]=useState('');
  const [screenConnection,setScreenConnection]=useState<'idle'|'waiting'|'connecting'|'connected'|'failed'>('idle');
  const [onlineCount,setOnlineCount]=useState(0);
  const [conversations,setConversations]=useState<ChatSummary[]>([]);
  const [chatSearch,setChatSearch]=useState('');
  const [chatUnreadOnly,setChatUnreadOnly]=useState(false);
  const [selectedChatUserId,setSelectedChatUserId]=useState<number>();
  const [chatUser,setChatUser]=useState<ChatUser>();
  const [chatMessages,setChatMessages]=useState<ChatMessage[]>([]);
  const [chatReply,setChatReply]=useState('');
  const [chatBusy,setChatBusy]=useState(false);
  const chatScrollRef=useRef<HTMLDivElement>(null);
  const usersInFlight=useRef(false);
  const chatRequestSeq=useRef(0);

  const title=useMemo(()=>nav.find(item=>item.id===section)?.label??'Yönetim',[section]);

  useEffect(()=>{
    const prev=document.title;
    document.title=`${title} · Serula Yönetim`;
    return()=>{document.title=prev};
  },[title]);

  useEffect(()=>()=>resetScreenView(),[]);

  const totalUnread=useMemo(()=>conversations.reduce((sum,chat)=>sum+chat.unread,0),[conversations]);
  const userStats=useMemo(()=>{
    let admins=0,unlimited=0,expired=0,unverified=0,corel=0,testDxf=0;
    for(const u of users){
      if(u.role==='admin')admins++;
      if(u.unlimited)unlimited++;
      if(u.licenseExpired)expired++;
      if(u.emailVerified===false)unverified++;
      if(u.corelTransferEnabled)corel++;
      if(u.testDxfEnabled)testDxf++;
    }
    return {admins,regular:users.length-admins,unlimited,expired,unverified,corel,testDxf};
  },[users]);

  const adminUsers=useMemo(()=>users.filter(u=>u.role==='admin'),[users]);
  const selectedUser=useMemo(()=>users.find(u=>u.id===selectedUserId),[users,selectedUserId]);
  const userSettingsDirty=useMemo(()=>!settingsEqual(userSettings,savedUserSettings),[userSettings,savedUserSettings]);
  const systemSettingsDirty=useMemo(()=>!settingsEqual(systemSettings,savedSystemSettings),[systemSettings,savedSystemSettings]);

  const searchMatches=useMemo(()=>{
    const term=normalizeSearch(globalSearch);
    return term?settingsSearchItems.filter(item=>normalizeSearch(item.label+' '+(item.keywords??'')+' '+(nav.find(n=>n.id===item.section)?.label??'')).includes(term)).slice(0,10):[];
  },[globalSearch]);
  const userSettingsMatches=useMemo(()=>{
    const term=normalizeSearch(settingsUserSearch);
    return term?users.filter(user=>normalizeSearch(user.name+' '+user.email).includes(term)).sort((a,b)=>(a.name||a.email).localeCompare(b.name||b.email,'tr')):[];
  },[users,settingsUserSearch]);

  function navigateTo(next:Section,keepFeedback=false){
    setSection(next);
    if(!keepFeedback){setUsersError('');setUserNotice('');}
  }
  function jumpToSetting(item:SearchItem){
    navigateTo(item.section);
    setGlobalSearch('');
    setFocusSetting(item.field?{section:item.section,field:item.field}:null);
  }
  useEffect(()=>{
    if(!focusSetting||focusSetting.section!==section)return;
    const control=document.querySelector<HTMLElement>('[data-admin-search="'+focusSetting.field+'"] input, [data-admin-search="'+focusSetting.field+'"] select');
    if(control){control.focus();control.scrollIntoView({block:'center'});setFocusSetting(null);}
  },[section,focusSetting,selectedUserId]);

  const filteredUsers=useMemo(()=>{
    const search=query.trim().toLocaleLowerCase('tr');
    const filtered=users.filter(user=>{
      if(search&&!(user.email+' '+user.name).toLocaleLowerCase('tr').includes(search))return false;
      if(role!=='all'&&(role==='admin'?user.role!=='admin':user.role==='admin'))return false;
      if(userStatus!=='all'&&(userStatus==='online'?!user.online:!!user.online))return false;
      if(userQuickFilter==='unlimited'&&!user.unlimited)return false;
      if(userQuickFilter==='expired'&&!user.licenseExpired)return false;
      if(userQuickFilter==='unverified'&&user.emailVerified!==false)return false;
      return true;
    });
    return filtered.sort((a,b)=>{
      if(userSort==='credits')return b.credits-a.credits||a.id-b.id;
      if(userSort==='recent'){
        const latest=(u:AdminUser)=>parseAdminTimestamp(u.lastLoginAt||u.createdAt)?.getTime()||0;
        return latest(b)-latest(a)||a.id-b.id;
      }
      return (a.name||a.email).localeCompare(b.name||b.email,'tr',{sensitivity:'base'})||a.id-b.id;
    });
  },[users,query,role,userStatus,userQuickFilter,userSort]);
  const userFiltersActive=!!query.trim()||role!=='all'||userStatus!=='all'||userQuickFilter!=='all'||userSort!=='name';

  const filteredConversations=useMemo(()=>{
    const term=chatSearch.trim().toLocaleLowerCase('tr');
    return conversations.filter(chat=>{
      if(chatUnreadOnly&&chat.unread<=0)return false;
      if(!term)return true;
      return (chat.name+' '+chat.email).toLocaleLowerCase('tr').includes(term);
    });
  },[conversations,chatSearch,chatUnreadOnly]);

  const filteredHistory=useMemo(()=>filterHistory(historyRows,historySearch),[historyRows,historySearch]);
  const screenConnectionLabel=screenStream?'Canlı':screenFrame?'Canlı · yedek bağlantı':({idle:'Hazır',waiting:'Kullanıcı onayı bekleniyor',connecting:'Bağlanıyor…',connected:'Canlı',failed:'Bağlantı kurulamadı'}[screenConnection]);

  function resetScreenView(){
    screenPeer.current?.close();screenPeer.current=null;screenOfferKey.current='';
    setScreenStream(null);setScreenFrame('');setScreenConnection('idle');
    if(screenVideo.current)screenVideo.current.srcObject=null;
  }
  useEffect(()=>{
    const video=screenVideo.current;
    if(!video)return;
    video.srcObject=screenStream;
    if(screenStream)void video.play().catch(()=>{});
  },[screenStream]);

  useEffect(()=>{
    const box=chatScrollRef.current;
    if(!box)return;
    box.scrollTop=box.scrollHeight;
  },[selectedChatUserId,chatMessages.length]);

  useEffect(()=>{
    if(!selectedUserId||support?.status!=='approved'||support.mode!=='screen'||!support.id||screenStream){if(screenStream)setScreenFrame('');return;}
    let cancelled=false;
    const poll=async()=>{
      if(document.hidden)return;
      try{
        const response=await fetch(`/api/admin/users/${selectedUserId}/support/frame?id=${support.id}`,{credentials:'same-origin',cache:'no-store'});
        if(!response.ok)return;
        const data=await response.json().catch(()=>({}));
        if(!cancelled&&typeof data.frame==='string'&&data.frame.startsWith('data:image/jpeg;base64,')){
          setScreenFrame(data.frame);
        }
      }catch{}
    };
    void poll();const timer=window.setInterval(()=>void poll(),1000);
    return()=>{cancelled=true;clearInterval(timer)};
  },[selectedUserId,support?.id,support?.status,support?.mode,screenStream]);

  useEffect(()=>{
    if(bypassAuth)return;
    let cancelled=false;
    const onCredential=(response:GoogleCredentialResponse)=>{
      const email=response.credential?decodeGoogleEmail(response.credential):'';
      if(cancelled)return;
      setSignedEmail(email);
      setAuth(email.toLowerCase()===allowedEmail.toLowerCase()?'allowed':'denied');
    };
    const setup=()=>{
      if(!window.google?.accounts.id||!googleButton.current)return;
      window.google.accounts.id.initialize({client_id:clientId,callback:onCredential,auto_select:false});
      googleButton.current.replaceChildren();
      window.google.accounts.id.renderButton(googleButton.current,{theme:'outline',size:'large',text:'signin_with',shape:'pill'});
      setAuth('signed-out');
    };
    if(window.google?.accounts.id){setup();return()=>{cancelled=true};}
    const script=document.createElement('script');
    script.src='https://accounts.google.com/gsi/client';
    script.async=true;script.defer=true;script.onload=setup;
    script.onerror=()=>!cancelled&&setAuth('signed-out');
    document.head.appendChild(script);
    return()=>{cancelled=true};
  },[allowedEmail,clientId,bypassAuth]);

  async function loadUsers(options:{silent?:boolean}={}){
    const silent=!!options.silent;
    if(silent&&usersInFlight.current)return;
    usersInFlight.current=true;
    if(!silent){setUsersLoading(true);setUsersError('');}
    try{
      const response=await fetch('/api/admin/users',{credentials:'same-origin',cache:'no-store'});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw Error(data.error||'Kullanıcılar alınamadı.');
      setUsers(data.users??[]);setOnlineCount(Number(data.onlineCount||0));setUsersLoaded(true);
    }catch(e){if(!silent)setUsersError(e instanceof Error?e.message:String(e))}
    finally{usersInFlight.current=false;if(!silent)setUsersLoading(false)}
  }
  useEffect(()=>{if(auth==='allowed'){void loadUsers();void loadHealth();void loadSystemSettings();void loadChats()}},[auth]);
  useEffect(()=>{if(auth!=='allowed')return;if(section==='logs'||section==='overview')void loadLogs();if(section==='system')void loadHealth();if(section==='messages')void loadChats();if(section==='history')void loadHistory(historyDays)},[section,auth,historyDays]);
  useEffect(()=>{
    if(auth!=='allowed')return;
    const tick=()=>{
      if(document.hidden)return;
      void loadUsers({silent:true});
      if(section==='overview'||(section==='messages'&&!selectedChatUserId))void loadChats();
    };
    const timer=window.setInterval(tick,6000);
    const onVisible=()=>{if(!document.hidden)tick()};
    document.addEventListener('visibilitychange',onVisible);
    return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',onVisible)};
  },[auth,section,selectedChatUserId]);
  useEffect(()=>{
    if(section!=='messages'||!selectedChatUserId)return;
    void loadChat(selectedChatUserId);
    const timer=window.setInterval(()=>{if(document.hidden)return;void loadChats();void loadChat(selectedChatUserId,{silent:true})},3500);
    return()=>clearInterval(timer);
  },[section,selectedChatUserId]);
  useEffect(()=>{
    if(section!=='user-settings'||!selectedUserId)return;
    const timer=window.setInterval(()=>{if(!document.hidden)void loadSupport(selectedUserId)},2500);
    return()=>clearInterval(timer);
  },[section,selectedUserId]);
  useEffect(()=>{
    if(!selectedUserId||support?.status!=='approved'||support.mode!=='screen'||!support.offer)return;
    const key=JSON.stringify(support.offer);
    if(screenOfferKey.current===key)return;
    screenOfferKey.current=key;setScreenConnection('connecting');setScreenStream(null);
    let cancelled=false;
    void (async()=>{
      try{
        screenPeer.current?.close();
        const pc=new RTCPeerConnection({iceServers:[{urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302']}]});
        screenPeer.current=pc;
        const updateState=()=>{
          if(cancelled)return;
          if(pc.connectionState==='connected')setScreenConnection('connected');
          else if(pc.connectionState==='failed'||pc.connectionState==='closed')setScreenConnection('failed');
          else if(pc.connectionState==='connecting'||pc.connectionState==='new'||pc.connectionState==='disconnected')setScreenConnection('connecting');
        };
        pc.onconnectionstatechange=updateState;
        pc.oniceconnectionstatechange=()=>{if(pc.iceConnectionState==='failed'&&!cancelled)setScreenConnection('failed')};
        pc.ontrack=event=>{
          if(cancelled)return;
          const stream=event.streams[0]??new MediaStream();
          if(!event.streams[0])stream.addTrack(event.track);
          setScreenFrame('');setScreenStream(stream);
        };
        await pc.setRemoteDescription(support.offer!);
        const answer=await pc.createAnswer();await pc.setLocalDescription(answer);
        if(pc.iceGatheringState!=='complete')await new Promise<void>(resolve=>{const done=()=>{if(pc.iceGatheringState==='complete'){pc.removeEventListener('icegatheringstatechange',done);resolve()}};pc.addEventListener('icegatheringstatechange',done);setTimeout(()=>{pc.removeEventListener('icegatheringstatechange',done);resolve()},7000)});
        await getJson(`/api/admin/users/${selectedUserId}/support/signal`,{method:'POST',body:JSON.stringify({id:support.id,answer:pc.localDescription})});
        if(!cancelled)setUserNotice('Ekran bağlantısı yanıtlandı. Canlı görüntü bekleniyor.');
      }catch(e){
        if(!cancelled){setScreenConnection('failed');setUsersError(e instanceof Error?e.message:String(e))}
      }
    })();
    return()=>{cancelled=true};
  },[support,selectedUserId]);

  async function getJson(path:string,options?:RequestInit){
    const response=await fetch(path,{credentials:'same-origin',...options,headers:{'content-type':'application/json',...(options?.headers||{})}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw Error(data.error||'İşlem başarısız.');
    return data;
  }
  async function signOutAdmin(){
    if(loggingOut)return;
    setLoggingOut(true);
    try{
      resetScreenView();
      await fetch('/api/auth/admin-logout',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:'{}'});
      window.dispatchEvent(new Event('serula-admin-logout'));
      if(!bypassAuth){window.google?.accounts.id.disableAutoSelect();setSignedEmail('');setAuth('signed-out');}
    }catch(e){setUsersError(e instanceof Error?e.message:String(e))}
    finally{setLoggingOut(false)}
  }
  async function loadChats(){
    try{
      const data=await getJson('/api/admin/chats');
      setConversations(data.conversations??[]);
      setOnlineCount(Number(data.onlineCount||0));
    }catch(e){if(section==='messages')setUsersError(e instanceof Error?e.message:String(e))}
  }
  async function loadChat(id:number,options:{silent?:boolean}={}){
    const seq=++chatRequestSeq.current;
    try{
      const data=await getJson(`/api/admin/chats/${id}`);
      if(seq!==chatRequestSeq.current)return;
      setSelectedChatUserId(id);setChatUser(data.user);setChatMessages(data.messages??[]);
      setConversations(prev=>prev.map(c=>c.userId===id&&c.unread>0?{...c,unread:0}:c));
    }catch(e){if(!options.silent&&seq===chatRequestSeq.current)setUsersError(e instanceof Error?e.message:String(e))}
  }
  async function sendChatReply(){
    if(!selectedChatUserId||!chatReply.trim()||chatBusy)return;
    setChatBusy(true);setUsersError('');
    try{
      await getJson(`/api/admin/chats/${selectedChatUserId}`,{method:'POST',body:JSON.stringify({message:chatReply.trim()})});
      setChatReply('');await loadChat(selectedChatUserId);await loadChats();
    }catch(e){setUsersError(e instanceof Error?e.message:String(e))}
    finally{setChatBusy(false)}
  }
  function requestDeleteUser(user:AdminUser){
    const adminWarning=user.role==='admin'?' Uyarı: Bu hesap yönetici yetkisine sahiptir.':'';
    setConfirmRequest({
      title:'Kullanıcıyı kalıcı olarak sil',
      description:`${user.email} hesabı ve bu hesaba bağlı tüm projeler, dışa aktarma dosyaları, geçmiş ve destek mesajları tamamen silinecek. Bu işlem geri alınamaz.${adminWarning}`,
      detail:`${user.name||'İsimsiz'} · ${user.email}`,
      confirmLabel:'Evet, kalıcı olarak sil',
      tone:'danger',
      onConfirm:async()=>{
        setConfirmBusy(true);setSavingUserId(user.id);setUsersError('');setUserNotice('');
        try{
          await getJson(`/api/admin/users/${user.id}`,{method:'DELETE',body:'{}'});
          if(selectedUserId===user.id){resetScreenView();setSelectedUserId(undefined);}
          if(selectedChatUserId===user.id){setSelectedChatUserId(undefined);setChatUser(undefined);setChatMessages([])}
          setUserNotice(user.email+' kullanıcısı tamamen silindi.');
          setConfirmRequest(null);
          await loadUsers({silent:true});await loadChats();
        }catch(e){setUsersError(e instanceof Error?e.message:String(e));setConfirmRequest(null);}
        finally{setSavingUserId(undefined);setConfirmBusy(false)}
      }
    });
  }
  async function loadHealth(){
    setHealthLoading(true);
    try{const data=await getJson('/api/admin/health');setHealth(data)}
    catch{setHealth({adminApi:false,auth:false,userStore:false})}
    finally{setHealthCheckedAt(new Date());setHealthLoading(false)}
  }
  async function loadSystemSettings(){
    try{
      const data=await getJson('/api/admin/settings');
      const next:AdminSettings={...FALLBACK_SETTINGS,...(data.settings??{})};
      setSystemSettings(next);setSavedSystemSettings(next);
    }catch(e){setUsersError(e instanceof Error?e.message:String(e))}
  }
  async function loadLogs(){
    setLogsLoading(true);
    try{const data=await getJson('/api/admin/logs');setLogs(data.logs??[])}
    catch(e){setUsersError(e instanceof Error?e.message:String(e))}
    finally{setLogsLoading(false)}
  }
  async function loadHistory(days:7|30){
    setHistoryLoading(true);setHistoryError('');
    try{
      const data=await getJson('/api/admin/history?days='+days);
      setHistoryRows(Array.isArray(data.items)?data.items:[]);
    }catch(error){
      setHistoryRows([]);
      setHistoryError(error instanceof Error?error.message:String(error));
    }finally{setHistoryLoading(false)}
  }
  function exportHistory(){
    if(!filteredHistory.length||historyLoading)return;
    const blob=new Blob([historyCsv(filteredHistory)],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob),anchor=document.createElement('a');
    anchor.href=url;anchor.download='serula-islem-gecmisi-'+historyDays+'-gun.csv';
    document.body.appendChild(anchor);anchor.click();anchor.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function loadUserSettings(id:number):Promise<boolean>{
    if(selectedUserId!==id)resetScreenView();
    setSelectedUserId(id);setAdminBusy('user-settings');setUsersError('');setSupport(null);
    try{
      const data=await getJson(`/api/admin/users/${id}/settings`);
      const next:AdminSettings={...FALLBACK_SETTINGS,...systemSettings,...(data.settings??{})};
      setUserSettings(next);setSavedUserSettings(next);setCustomSettings(!!data.custom);
      await loadSupport(id);return true;
    }
    catch(e){setUsersError(e instanceof Error?e.message:String(e));return false;}
    finally{setAdminBusy('')}
  }
  async function saveUserSettings(){
    if(!selectedUserId)return;
    if(!validAdminSettings(userSettings)){setUsersError('Geçerli malzeme genişliği (1–100000 mm) ve parça aralığı (0–1000 mm) girin.');return;}
    setAdminBusy('user-settings');setUsersError('');
    try{
      const data=await getJson(`/api/admin/users/${selectedUserId}/settings`,{method:'POST',body:JSON.stringify({settings:{...userSettings,startCorner:userSettings.startCorner??'right-bottom'}})});
      const next:AdminSettings={...FALLBACK_SETTINGS,...(data.settings??{})};
      setUserSettings(next);setSavedUserSettings(next);setCustomSettings(true);
      setUserNotice(support?.status==='approved'?'Ayarlar kaydedildi ve kullanıcının açık Serula oturumuna uygulanıyor.':'Kullanıcıya özel varsayılanlar kaydedildi.');
    }
    catch(e){setUsersError(e instanceof Error?e.message:String(e))}
    finally{setAdminBusy('')}
  }
  async function resetUserSettings(){
    if(!selectedUserId)return;setAdminBusy('user-settings');setUsersError('');
    try{
      const data=await getJson(`/api/admin/users/${selectedUserId}/settings`,{method:'DELETE',body:'{}'});
      const next:AdminSettings={...FALLBACK_SETTINGS,...(data.settings??{})};
      setUserSettings(next);setSavedUserSettings(next);setCustomSettings(false);
      setUserNotice('Kullanıcı sistem varsayılanlarına döndürüldü.');
    }
    catch(e){setUsersError(e instanceof Error?e.message:String(e))}
    finally{setAdminBusy('')}
  }
  async function loadSupport(id:number){
    try{
      const data=await getJson(`/api/admin/users/${id}/support`),next=data.support??null;
      setSupport(next);
      if(next?.mode==='screen'&&next.status==='pending')setScreenConnection('waiting');
      if(!next||next.mode!=='screen'||!['pending','approved'].includes(next.status))resetScreenView();
    }catch{setSupport(null);resetScreenView()}
  }
  async function requestSupport(mode:'settings'|'screen'='settings',userId=selectedUserId){
    if(!userId)return;setSelectedUserId(userId);setAdminBusy('support');setUsersError('');setUserNotice('');
    if(mode==='screen'){resetScreenView();setScreenConnection('waiting')}
    try{const data=await getJson(`/api/admin/users/${userId}/support`,{method:'POST',body:JSON.stringify({mode})});setSupport(data.support);setUserNotice(mode==='screen'?'Ekran paylaşımı isteği kullanıcıya gönderildi. Onay bekleniyor.':'Uzaktan destek isteği kullanıcıya gönderildi. Kullanıcının onayı bekleniyor.')}
    catch(e){setUsersError(e instanceof Error?e.message:String(e))}
    finally{setAdminBusy('')}
  }
  async function endSupport(){
    if(!selectedUserId)return;setAdminBusy('support');setUsersError('');
    try{await getJson(`/api/admin/users/${selectedUserId}/support`,{method:'DELETE',body:'{}'});resetScreenView();setSupport(null);setUserNotice('Uzaktan destek oturumu kapatıldı.')}
    catch(e){setUsersError(e instanceof Error?e.message:String(e))}
    finally{setAdminBusy('')}
  }
  async function saveSystemSettings(){
    if(!validAdminSettings(systemSettings)){setUsersError('Geçerli malzeme genişliği (1–100000 mm) ve parça aralığı (0–1000 mm) girin.');return;}
    setAdminBusy('system-settings');setUsersError('');setUserNotice('');
    try{
      const data=await getJson('/api/admin/settings',{method:'POST',body:JSON.stringify({settings:{...systemSettings,startCorner:systemSettings.startCorner??'right-bottom'}})});
      const next:AdminSettings={...FALLBACK_SETTINGS,...(data.settings??{})};
      setSystemSettings(next);setSavedSystemSettings(next);setUserNotice('Sistem varsayılanları kaydedildi.');
    }
    catch(e){setUsersError(e instanceof Error?e.message:String(e))}
    finally{setAdminBusy('')}
  }
  async function setUnlimited(user:AdminUser,unlimited:boolean){
    setSavingUserId(user.id);setUsersError('');setUserNotice('');
    try{
      await getJson(`/api/admin/users/${user.id}/unlimited`,{method:'POST',body:JSON.stringify({unlimited})});
      setUserNotice(`${user.email} için sınırsız kullanım ${unlimited?'açıldı':'kapatıldı'}.`);
      await loadUsers({silent:true});
    }
    catch(e){setUsersError(e instanceof Error?e.message:String(e))}
    finally{setSavingUserId(undefined)}
  }
  async function setCorelPermission(user:AdminUser,enabled:boolean){
    if(savingUserId!==undefined)return;
    setSavingUserId(user.id);setUsersError('');setUserNotice('');
    try{
      await getJson(`/api/admin/users/${user.id}/transfer`,{method:'POST',body:JSON.stringify({target:'corel',enabled})});
      setUserNotice(`${user.email} için CorelDRAW aktarımı ${enabled?'açıldı':'kapatıldı'}.`);
      await loadUsers({silent:true});
    }catch(e){setUsersError(e instanceof Error?e.message:String(e))}
    finally{setSavingUserId(undefined)}
  }
  async function setTestDxf(user:AdminUser,enabled:boolean){
    setSavingUserId(user.id);setUsersError('');setUserNotice('');
    try{
      await getJson(`/api/admin/users/${user.id}/test-dxf`,{method:'POST',body:JSON.stringify({enabled})});
      setUserNotice(user.email+' için Test DXF '+(enabled?'açıldı.':'kapatıldı.'));
      await loadUsers({silent:true});
    }catch(e){setUsersError(e instanceof Error?e.message:String(e))}
    finally{setSavingUserId(undefined)}
  }
  async function setLicenseDays(user:AdminUser,days:number|null){
    setSavingUserId(user.id);setUsersError('');setUserNotice('');
    try{
      await getJson(`/api/admin/users/${user.id}/license`,{method:'POST',body:JSON.stringify({days})});
      setUserNotice(user.email+' lisansı '+(days===null?'süresiz yapıldı.':days+' gün olarak tanımlandı.'));
      await loadUsers({silent:true});
    }catch(e){setUsersError(e instanceof Error?e.message:String(e))}
    finally{setSavingUserId(undefined)}
  }
  async function saveCredits(user:AdminUser,credits:number){
    setSavingUserId(user.id);setUsersError('');setUserNotice('');
    try{
      const response=await fetch(`/api/admin/users/${user.id}/credits`,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({credits})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw Error(data.error||'Hak güncellenemedi.');
      setUserNotice(`${user.email} yerleştirme hakkı ${credits} olarak güncellendi.`);
      await loadUsers({silent:true});
    }catch(e){setUsersError(e instanceof Error?e.message:String(e))}
    finally{setSavingUserId(undefined)}
  }

  function requestPasswordReset(user:AdminUser){
    setConfirmRequest({
      title:'Şifre sıfırlama bağlantısı gönder',
      description:`${user.email} adresine 1 saat geçerli tek kullanımlık şifre sıfırlama bağlantısı e-posta ile gönderilecek.`,
      detail:`${user.name||'İsimsiz'} · ${user.email}`,
      confirmLabel:'Bağlantı gönder',
      tone:'primary',
      onConfirm:async()=>{
        setConfirmBusy(true);setResettingUserId(user.id);setUsersError('');setUserNotice('');
        try{
          const response=await fetch(`/api/admin/users/${user.id}/password-reset`,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:'{}'});
          const data=await response.json().catch(()=>({}));
          if(!response.ok)throw Error(data.error||'Şifre sıfırlama e-postası gönderilemedi.');
          setUserNotice(user.email+' adresine şifre sıfırlama bağlantısı gönderildi.');
          setConfirmRequest(null);
        }catch(e){setUsersError(e instanceof Error?e.message:String(e));setConfirmRequest(null);}
        finally{setResettingUserId(undefined);setConfirmBusy(false)}
      }
    });
  }

  if(auth!=='allowed'){
    return <div className={adminPageClass}><main className="admin-main" style={{maxWidth:560,margin:'10vh auto'}}>
      <section className="admin-card">
        <h1>Serula Yönetim</h1>
        <p>{auth==='denied'?signedEmail+' hesabının yönetici yetkisi yok.':'Yönetim paneline yalnızca yetkili Google hesabı ile giriş yapılabilir.'}</p>
        <div ref={googleButton} style={{marginTop:20}} />
        {auth==='denied'&&<button type="button" style={{marginTop:16}} onClick={()=>{window.google?.accounts.id.disableAutoSelect();setSignedEmail('');setAuth('signed-out')}}>Başka hesapla giriş yap</button>}
      </section>
    </main></div>;
  }
  if(designOpen)return <DesignStudio onClose={()=>setDesignOpen(false)}/>;

  const feedback=<FeedbackBanner error={usersError} notice={userNotice} onClearError={()=>setUsersError('')} onClearNotice={()=>setUserNotice('')}/>;
  const numVal=(n:number)=>Number.isFinite(n)?n:'';

  return <div className={adminPageClass}>
    <header className="admin-topbar">
      <div className="admin-brand"><img src={import.meta.env.BASE_URL+'serula-logo.svg'} alt="" /><div><strong>Serula</strong><span>Yönetim Paneli</span></div></div>
      <div className="sd-breadcrumb" aria-label="Gezinme yolu"><span>Yönetim</span><span aria-hidden="true">/</span><strong>{title}</strong></div>
      <div className="admin-top-actions">
        <AppearanceControl/>
        <button type="button" onClick={()=>setDesignOpen(true)}>Tasarım Editörünü Aç</button>
        <LanguageSelect compact/>
        {localDevelopment&&<span className="admin-badge">Yerel test</span>}
        <span className="admin-version">v{packageInfo.version}</span>
        <a className="admin-workspace-link" href={import.meta.env.BASE_URL}>Çalışma alanına dön</a>
        <button type="button" className="admin-logout-button" disabled={loggingOut} onClick={()=>void signOutAdmin()}>{loggingOut?'Çıkılıyor…':'Çıkış yap'}</button>
      </div>
    </header>

    <div className="admin-shell">
      <aside className="admin-sidebar" aria-label="Yönetim menüsü">
        <div className="sd-sidebar-caption">ÇALIŞMA ALANI</div>
        <div className="admin-global-search" role="search" aria-label="Yönetim arama">
          <div className="sd-search-field">
            <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
            <input type="search" aria-label="Tüm ayarlarda ara" placeholder="Ayar veya bölüm ara…" value={globalSearch} onChange={e=>setGlobalSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')setGlobalSearch('');if(e.key==='Enter'&&searchMatches[0])jumpToSetting(searchMatches[0]);}}/>
          </div>
          {globalSearch.trim()&&<div className="admin-global-search-results" role="group" aria-label="Ayar arama sonuçları">
            {searchMatches.length?searchMatches.map((item,index)=><button type="button" key={item.section+'-'+index} onClick={()=>jumpToSetting(item)}><span>{item.label}</span><small>{nav.find(n=>n.id===item.section)?.label}</small></button>):<p role="status">Eşleşen ayar bulunamadı.</p>}
          </div>}
        </div>
        <nav aria-label="Bölümler">{nav.map(item=><button key={item.id} type="button" className={section===item.id?'sd-nav-button active':'sd-nav-button'} aria-current={section===item.id?'page':undefined} onClick={()=>navigateTo(item.id)}><span className="sd-nav-icon"><DashboardIcon name={item.id}/></span><span className="sd-nav-label">{item.label}</span>{item.id==='messages'&&totalUnread>0&&<span className="sd-nav-badge" aria-hidden="true">{totalUnread}</span>}</button>)}</nav>
        <div className="admin-security-note"><strong>Güvenli yönetim</strong><small>Kullanıcı ve yetki değişiklikleri sunucu kimlik doğrulaması olmadan uygulanmaz.</small></div>
      </aside>

      <main className="admin-main">
        <div className="admin-heading"><div className="admin-heading-copy"><p>YÖNETİM MERKEZİ</p><h1>{title}</h1><small>{({overview:'Serula sistemini, kullanıcı hareketlerini ve servis sağlığını tek ekrandan takip edin.',users:'Hesapları, kullanım haklarını ve lisans sürelerini yönetin.',messages:'Kullanıcı destek taleplerini ve mesajlaşmaları takip edin.',roles:'Yönetim yetkilerinin kapsamını ve sınırlarını inceleyin.','user-settings':'Seçilen kullanıcı için üretim varsayılanlarını ve destek bağlantısını yönetin.',defaults:'Yeni projelerde kullanılacak üretim başlangıç değerlerini belirleyin.',history:'Yönetim ve üretim işlemlerinin kayıtlarını inceleyin.',logs:'Servis olaylarını ve başarısız işlemleri kontrol edin.',system:'API, kimlik doğrulama ve veri katmanı durumunu kontrol edin.'} as Record<Section,string>)[section]}</small></div><span className="admin-connection" data-status={health?.adminApi?'ok':health?'error':'checking'}><i aria-hidden="true"/>{health?.adminApi?'Sunucu bağlı':health?'Sunucu hatası':'Kontrol ediliyor…'}</span></div>

        {section==='overview'&&<>
          <section className="admin-metrics">
            <Metric label="Toplam kullanıcı" value={String(users.length)} detail={users.length?`${userStats.unlimited} sınırsız · ${userStats.expired} süresi dolmuş`:'D1 kullanıcı veritabanı'} icon="♙"/>
            <Metric label="Çevrim içi" value={String(onlineCount)} detail="Son 15 saniyede aktif" icon="●"/>
            <Metric label="Destek konuşması" value={String(conversations.length)} detail={totalUnread>0?`${totalUnread} okunmamış mesaj`:'Kalıcı mesajlaşma'} icon="✉"/>
            <Metric label="Sistem durumu" value={health?.adminApi?'Aktif':health?'Kontrol et':'Hazır'} detail={(localDevelopment?'Yerel geliştirme':'Serula servisleri')+' · v'+packageInfo.version} icon="⌁"/>
          </section>
          <RegistrationChart registrations={users.map(user=>user.createdAt)} locale={locale}/>
          <section className="admin-grid-two">
            <article className="admin-card"><div className="admin-card-head"><h2>Hızlı Durum</h2><span className="admin-badge">Canlı</span></div>
              <dl className="admin-status-list">
                <div><dt>Uygulama</dt><dd>Çalışıyor</dd></div>
                <div><dt>Yönetici yolu</dt><dd>{adminPath}</dd></div>
                <div><dt>Kimlik doğrulama</dt><dd>{localDevelopment?'Yerel test modu':'E-posta + parola'}</dd></div>
                <div><dt>Kalıcı veritabanı</dt><dd className={health?.userStore?'status-ok':health?'status-error':''}>{health?.userStore?'Bağlı':health?'Bağlantı hatası':'Kontrol ediliyor'}</dd></div>
                {userStats.expired>0&&<div><dt>Süresi dolmuş lisans</dt><dd className="status-error">{userStats.expired} hesap</dd></div>}
                {userStats.unverified>0&&<div><dt>E-posta onayı bekleyen</dt><dd>{userStats.unverified} hesap</dd></div>}
              </dl>
              <div className="admin-quick-links">
                <button type="button" onClick={()=>navigateTo('users')}>Hesap listesi</button>
                <button type="button" onClick={()=>navigateTo('messages')}>Destek mesajları{totalUnread>0?` (${totalUnread})`:''}</button>
                <button type="button" onClick={()=>navigateTo('defaults')}>Üretim başlangıçları</button>
                <button type="button" onClick={()=>navigateTo('history')}>Son dışa aktarmalar</button>
              </div>
            </article>
            <article className="admin-card sd-activity-card"><div className="admin-card-head"><h2>Son İşlemler</h2><button type="button" onClick={()=>navigateTo('logs')}>Tüm loglar</button></div>
              {logs.length?<ol className="sd-activity-list">{logs.slice(0,5).map(log=><li key={log.id}>
                <span className={'sd-activity-marker '+(log.success?'is-success':'is-error')} aria-hidden="true"/>
                <div><strong>{auditActionLabel(log.action)}</strong><small>{log.actorEmail||log.actorType}{log.targetEmail?' → '+log.targetEmail:''}</small></div>
                <time dateTime={log.createdAt}>{formatAdminDateTime(log.createdAt,tag)}</time>
              </li>)}</ol>:<Empty title="Henüz işlem kaydı yok">Yönetim işlemleri kaydedildikçe burada son olaylar görünecek.</Empty>}
            </article>
          </section>
        </>}

        {section==='users'&&<section className="admin-card admin-users">
          <div className="admin-card-head"><div><h2>Kullanıcı Yönetimi</h2><p>E-posta veya Google ile giriş yapan kullanıcıların hesap, kota ve lisans sürelerini yönetin.</p></div><button type="button" onClick={()=>void loadUsers()} disabled={usersLoading}>{usersLoading?'Yenileniyor…':'↻ Yenile'}</button></div>
          <div className="admin-toolbar sd-user-toolbar">
            <div className="sd-search-field">
              <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
              <input value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')setQuery('')}} placeholder="İsim veya e-posta ara…" aria-label="Kullanıcı ara"/>
            </div>
            <label className="sd-select-field"><span>Rol</span><select aria-label="Kullanıcı rolü" value={role} onChange={e=>setRole(e.target.value as 'all'|'admin'|'operator')}><option value="all">Tüm roller</option><option value="admin">Yönetici</option><option value="operator">Normal kullanıcı</option></select></label>
            <label className="sd-select-field"><span>Durum</span><select aria-label="Kullanıcı durumu" value={userStatus} onChange={e=>setUserStatus(e.target.value as UserStatusFilter)}><option value="all">Tüm durumlar</option><option value="online">Çevrim içi</option><option value="offline">Çevrim dışı</option></select></label>
            <label className="sd-select-field"><span>Sırala</span><select aria-label="Kullanıcı sıralaması" value={userSort} onChange={e=>setUserSort(e.target.value as UserSort)}><option value="name">İsme göre</option><option value="recent">Son girişe göre</option><option value="credits">Hak sayısına göre</option></select></label>
          </div>
          <div className="admin-quick-filters" role="group" aria-label="Hızlı kullanıcı filtreleri">
            <button type="button" aria-pressed={userQuickFilter==='all'} onClick={()=>setUserQuickFilter('all')}>Tümü ({users.length})</button>
            <button type="button" aria-pressed={userQuickFilter==='unlimited'} onClick={()=>setUserQuickFilter(userQuickFilter==='unlimited'?'all':'unlimited')}>Sınırsız ({userStats.unlimited})</button>
            <button type="button" aria-pressed={userQuickFilter==='expired'} onClick={()=>setUserQuickFilter(userQuickFilter==='expired'?'all':'expired')}>Süresi dolmuş ({userStats.expired})</button>
            <button type="button" aria-pressed={userQuickFilter==='unverified'} onClick={()=>setUserQuickFilter(userQuickFilter==='unverified'?'all':'unverified')}>Onay bekleyen ({userStats.unverified})</button>
          </div>
          <div className="sd-user-summary" aria-live="polite">
            <span><strong>{filteredUsers.length}</strong> / {users.length} kullanıcı</span>
            <span className="sd-user-online"><i aria-hidden="true"/>{users.filter(user=>user.online).length} çevrim içi</span>
            <button type="button" disabled={!userFiltersActive} onClick={()=>{setQuery('');setRole('all');setUserStatus('all');setUserQuickFilter('all');setUserSort('name')}}>Filtreleri temizle</button>
          </div>
          {feedback}
          <div className="admin-table admin-users-table" role="table" aria-label="Kullanıcı listesi"><div className="admin-table-head" role="row"><span role="columnheader">Kullanıcı</span><span role="columnheader">Rol / Giriş</span><span role="columnheader">Yerleştirme hakkı</span><span role="columnheader">Lisans</span><span role="columnheader">İşlemler</span></div>
            {usersLoading&&!usersLoaded?<Empty title="Yükleniyor">Kullanıcı bilgileri D1 veritabanından alınıyor.</Empty>:filteredUsers.length?filteredUsers.map(user=><div className="admin-user-row" role="row" key={user.id}>
              <span role="cell" className="admin-user-identity"><strong>{user.online&&<i className="admin-presence-tick" aria-label="Çevrim içi">✓</i>}{user.name||'İsimsiz'}</strong><small>{user.email}</small><span className={'sd-user-status '+(user.online?'sd-user-status-online':'sd-user-status-offline')}>{user.online?'Çevrim içi':'Çevrim dışı'}</span><small>{user.online?'Şu anda çevrim içi':user.lastLoginAt?'Son giriş: '+formatAdminDateTime(user.lastLoginAt,tag):'Henüz giriş yok'}</small></span>
              <span role="cell"><strong>{user.role==='admin'?'Yönetici':'Kullanıcı'}</strong><small className={user.emailVerified===false?'admin-unverified-label':''}>{user.emailVerified===false?'E-posta onayı bekleniyor':user.authProvider==='google'?'Google / Gmail':'E-posta'}</small></span>
              <span role="cell" className="admin-user-quota"><div className="admin-switch-row"><label className="switch"><input type="checkbox" aria-label={user.email+' kotasız kullanım'} checked={user.unlimited} disabled={savingUserId===user.id} onChange={e=>void setUnlimited(user,e.target.checked)}/><span className="slider"><span className="glow"/><span className="icon-on" aria-hidden="true">✓</span><span className="icon-off" aria-hidden="true">○</span></span></label><span>Kotasız / Sınırsız</span></div>{!user.unlimited&&<label>Hak<input aria-label={user.email+' yerleştirme hakkı'} type="number" min="0" max="100000" defaultValue={user.credits} key={user.id+'-'+user.credits} disabled={savingUserId===user.id} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){e.currentTarget.value=String(user.credits);e.currentTarget.blur();}}} onBlur={e=>{const value=parseCredits(e.currentTarget.value);if(value===null){setUsersError('Hak sayısı 0–100000 arasında tam sayı olmalıdır.');e.currentTarget.value=String(user.credits)}else if(value!==user.credits)void saveCredits(user,value)}}/></label>}</span>
              <span role="cell" className="admin-user-license"><strong className={user.licenseExpired?'admin-license-expired':''}>{user.licenseExpiresAt?(user.licenseExpired?'Süresi doldu · ':'Bitiş · ')+formatAdminDate(user.licenseExpiresAt,tag):'Süresiz'}</strong><small>{user.licenseStartedAt?'Başlangıç: '+formatAdminDate(user.licenseStartedAt,tag):'Lisans süresi sınırlandırılmamış'}</small><div className="admin-license-controls"><select aria-label={user.email+' hızlı lisans süresi'} defaultValue="" disabled={savingUserId===user.id} onChange={e=>{const days=Number(e.currentTarget.value);if(days>0)void setLicenseDays(user,days);e.currentTarget.value=''}}><option value="">Süre ver…</option><option value="7">7 gün</option><option value="30">30 gün</option><option value="90">90 gün</option><option value="180">180 gün</option><option value="365">1 yıl</option></select><input key={user.id+'-'+String(user.licenseExpiresAt)} aria-label={user.email+' özel lisans günü'} type="number" min="1" max="36500" placeholder="Özel gün" disabled={savingUserId===user.id} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){e.currentTarget.value='';e.currentTarget.blur();}}} onBlur={e=>{const raw=e.currentTarget.value.trim();if(!raw)return;const days=parseLicenseDays(raw);if(days===null){setUsersError('Lisans süresi 1–36500 arasında tam sayı olmalıdır.');e.currentTarget.value=''}else void setLicenseDays(user,days)}}/><button type="button" disabled={savingUserId===user.id||!user.licenseExpiresAt} onClick={()=>void setLicenseDays(user,null)}>Süresiz</button></div></span>
              <span role="cell" className="admin-user-actions"><button type="button" className={user.corelTransferEnabled?'primary corel-transfer-toggle':'corel-transfer-toggle'} aria-pressed={!!user.corelTransferEnabled} aria-label={user.email+' CorelDRAW aktarımını '+(user.corelTransferEnabled?'kapat':'aç')} title="CorelDRAW aktarım yetkisi" disabled={savingUserId===user.id} onClick={()=>void setCorelPermission(user,!user.corelTransferEnabled)}>CorelDRAW {user.corelTransferEnabled?'Kapat':'Aç'}</button><button type="button" className={user.testDxfEnabled?'primary':''} onClick={()=>void setTestDxf(user,!user.testDxfEnabled)} disabled={savingUserId===user.id}>{user.testDxfEnabled?'Test DXF Kapat':'Test DXF Aç'}</button><button type="button" onClick={()=>{navigateTo('user-settings');void loadUserSettings(user.id)}}>Ayarlar</button><button type="button" onClick={()=>{navigateTo('messages');void loadChat(user.id)}}>Mesajlar</button><button type="button" className="screen-support-button" onClick={()=>{navigateTo('user-settings',true);void loadUserSettings(user.id).then(ok=>{if(ok)return requestSupport('screen',user.id)})}}>Ekrana bağlan</button><button type="button" onClick={()=>requestPasswordReset(user)} disabled={resettingUserId===user.id}>{resettingUserId===user.id?'Gönderiliyor…':'Şifre sıfırla'}</button><button type="button" className="danger-button" onClick={()=>requestDeleteUser(user)} disabled={savingUserId===user.id}>{savingUserId===user.id?'Siliniyor…':'Kullanıcıyı sil'}</button></span>
            </div>):<Empty title="Kullanıcı bulunamadı">Filtreye uyan kullanıcı yok.</Empty>}
          </div>
        </section>}

        {section==='messages'&&<section className="admin-card admin-chat-card">
          <div className="admin-card-head"><div><h2>Canlı Destek Mesajları</h2><p>Kullanıcıların İletişim bölümünden yazdığı mesajlar kalıcı olarak burada tutulur.</p></div><div className="admin-online-count"><i className="admin-presence-tick" aria-hidden="true">✓</i><strong>{onlineCount}</strong> çevrim içi</div></div>
          {feedback}
          <div className="admin-chat-layout">
            <aside className="admin-conversation-list" aria-label="Destek konuşmaları">
              <div className="admin-conversation-head">
                <strong>Konuşmalar ({filteredConversations.length})</strong>
                <div className="admin-conversation-tools">
                  <button type="button" aria-pressed={chatUnreadOnly} onClick={()=>setChatUnreadOnly(v=>!v)} title="Yalnızca okunmamış konuşmalar">Okunmamış{totalUnread>0?` (${totalUnread})`:''}</button>
                  <button type="button" aria-label="Konuşmaları yenile" onClick={()=>void loadChats()}>↻</button>
                </div>
              </div>
              <div className="admin-conversation-search">
                <input type="search" aria-label="Konuşmalarda ara" placeholder="Konuşma ara…" value={chatSearch} onChange={e=>setChatSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')setChatSearch('')}}/>
              </div>
              {filteredConversations.length?filteredConversations.map(chat=><button type="button" key={chat.userId} className={selectedChatUserId===chat.userId?'active':''} onClick={()=>void loadChat(chat.userId)}>
                <span className="admin-conversation-name">{chat.online&&<i className="admin-presence-tick" aria-label="Çevrim içi">✓</i>}<strong>{chat.name||chat.email}</strong>{chat.unread>0&&<b>{chat.unread}</b>}</span>
                <small>{chat.email}</small>
                <time>{chat.lastMessageAt?formatAdminDateTime(chat.lastMessageAt,tag):''}</time>
              </button>):<Empty title={chatSearch.trim()||chatUnreadOnly?'Eşleşen konuşma yok':'Henüz konuşma yok'}>{chatSearch.trim()||chatUnreadOnly?'Arama veya okunmamış filtresini temizleyin.':'Kullanıcı mesaj gönderdiğinde burada görünecek.'}</Empty>}
            </aside>
            <div className="admin-chat-thread">
              {selectedChatUserId&&chatUser?<><div className="admin-chat-user">
                <div><strong>{chatUser.online&&<i className="admin-presence-tick" aria-label="Çevrim içi">✓</i>}{chatUser.name||chatUser.email}</strong><small>{chatUser.email}</small></div>
                <div className="admin-chat-user-actions">
                  <span className={'sd-user-status '+(chatUser.online?'sd-user-status-online':'sd-user-status-offline')}>{chatUser.online?'Çevrim içi':'Çevrim dışı'}</span>
                  <button type="button" onClick={()=>{navigateTo('user-settings');void loadUserSettings(chatUser.id)}}>Ayarlar</button>
                  <button type="button" onClick={()=>{navigateTo('user-settings',true);void loadUserSettings(chatUser.id).then(ok=>{if(ok)return requestSupport('screen',chatUser.id)})}}>Ekrana bağlan</button>
                </div>
              </div>
                <div className="admin-chat-messages" ref={chatScrollRef}>{chatMessages.length?chatMessages.map(message=><div key={message.id} className={'admin-chat-message '+(message.sender==='admin'?'from-admin':'from-user')}><span>{message.sender==='admin'?'Yönetici':'Kullanıcı'}</span><p>{message.body}</p><time>{formatAdminDateTime(message.createdAt,tag)}</time></div>):<p className="admin-chat-empty">Bu kullanıcıyla henüz mesaj yok.</p>}</div>
                <form className="admin-chat-compose" onSubmit={e=>{e.preventDefault();void sendChatReply()}}>
                  <div className="admin-chat-input-wrap">
                    <textarea aria-label="Destek cevabı" rows={3} maxLength={2000} value={chatReply} onChange={e=>setChatReply(e.target.value)} onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();void sendChatReply();}}} placeholder="Cevabınızı yazın… (Göndermek için Ctrl+Enter)"/>
                    <small className="admin-chat-counter">{chatReply.length} / 2000</small>
                  </div>
                  <button type="submit" className="primary" disabled={chatBusy||!chatReply.trim()}>{chatBusy?'Gönderiliyor…':'Cevapla'}</button>
                </form>
              </>:<Empty title="Konuşma seçin">Soldaki listeden bir kullanıcı seçin.</Empty>}
            </div>
          </div>
        </section>}

        {section==='roles'&&<section className="admin-grid-two">
          <article className="admin-card"><div className="admin-card-head"><div><h2>Yönetici</h2><p>{userStats.admins} aktif yönetici hesabı</p></div><span className="admin-badge">Tam erişim</span></div><ul className="admin-check-list"><li>✓ Kullanıcı yönetimi, kota ve lisans düzenleme</li><li>✓ Sistem varsayılanları ve kullanıcı ayarları</li><li>✓ Canlı destek, ekran bağlantısı ve log inceleme</li><li>✓ Tasarım Editörü sürüm ve yayın kontrolü</li></ul></article>
          <article className="admin-card"><div className="admin-card-head"><div><h2>Normal kullanıcı</h2><p>{userStats.regular} standart kullanıcı hesabı</p></div><span className="admin-badge muted">Sınırlı</span></div><ul className="admin-check-list"><li>✓ DXF / SVG / PLT içe aktarma</li><li>✓ Yerleştirme çalıştırma ve proje kaydetme</li><li>✓ DXF dışa aktarma (hak ve lisansa bağlı)</li><li>— Yönetici paneline erişim yok</li></ul></article>
          <article className="admin-card admin-span-two">
            <div className="admin-card-head"><div><h2>Yetki Dağılımı ve Güvenlik Politikası</h2><p>Hesap yetkilerinin canlı özeti. Rol yükseltme işlemleri yalnızca sunucu/D1 üzerinden yapılır.</p></div><button type="button" onClick={()=>navigateTo('users')}>Kullanıcılarda düzenle</button></div>
            <div className="admin-permission-summary">
              <div><span>CorelDRAW aktarımı açık</span><strong>{userStats.corel} / {users.length}</strong></div>
              <div><span>Test DXF erişimi açık</span><strong>{userStats.testDxf} / {users.length}</strong></div>
              <div><span>Kotasız / sınırsız hesap</span><strong>{userStats.unlimited} / {users.length}</strong></div>
              <div><span>Süresi dolmuş lisans</span><strong>{userStats.expired}</strong></div>
            </div>
            {adminUsers.length>0&&<div className="admin-role-list"><h3>Tanımlı yöneticiler</h3><ul>{adminUsers.map(u=><li key={u.id}><strong>{u.name||'Yönetici'}</strong><small>{u.email}</small></li>)}</ul></div>}
          </article>
        </section>}

        {section==='user-settings'&&<section className="admin-card">
          <div className="admin-card-head"><div><h2>Kullanıcıya Özel Varsayılanlar</h2><p>Seçilen kullanıcı için sistem varsayılanlarının üzerine uygulanır.</p></div><select aria-label="Kullanıcı seç" value={selectedUserId??''} onChange={e=>{const id=Number(e.target.value);if(id)void loadUserSettings(id);else{resetScreenView();setSelectedUserId(undefined)}}}><option value="">Kullanıcı seç…</option>{users.map(user=><option key={user.id} value={user.id}>{user.name||user.email} · {user.email}</option>)}</select></div>
          <div className="admin-user-settings-lookup" data-admin-search="user-lookup">
            <div className="sd-search-field">
              <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
              <input type="search" aria-label="Kullanıcı ayarlarında kullanıcı ara" placeholder="İsim veya e-posta ile kullanıcı ara…" value={settingsUserSearch} onChange={e=>setSettingsUserSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')setSettingsUserSearch('');if(e.key==='Enter'&&userSettingsMatches[0]){void loadUserSettings(userSettingsMatches[0].id);setSettingsUserSearch('');}}}/>
            </div>
            {settingsUserSearch.trim()&&<div className="admin-user-settings-results" role="group" aria-label="Kullanıcı arama sonuçları">
              <p role="status">{userSettingsMatches.length} kullanıcı bulundu</p>
              {userSettingsMatches.slice(0,12).map(user=><button type="button" key={user.id} onClick={()=>{void loadUserSettings(user.id);setSettingsUserSearch('');}}><strong>{user.name||user.email}</strong><small>{user.email}</small></button>)}
              {userSettingsMatches.length>12&&<small>İlk 12 sonuç gösteriliyor; aramayı daraltın.</small>}
            </div>}
          </div>
          {feedback}
          {selectedUserId?<><div className="admin-selected-user">
            <div className="admin-selected-user-info">
              <strong>{selectedUser?.name||selectedUser?.email||`Kullanıcı #${selectedUserId}`}</strong>
              {selectedUser?.email&&<small>{selectedUser.email}</small>}
              <div className="admin-selected-user-meta">
                <span>{customSettings?'Özel varsayılanlar aktif':'Sistem varsayılanları kullanılıyor'}</span>
                {selectedUser&&<span>{selectedUser.unlimited?'Kotasız':`${selectedUser.credits} hak`}</span>}
                {selectedUser&&<span>{selectedUser.licenseExpiresAt?(selectedUser.licenseExpired?'Lisans süresi doldu':'Lisans: '+formatAdminDate(selectedUser.licenseExpiresAt,tag)):'Süresiz lisans'}</span>}
              </div>
            </div>
            <div className="admin-selected-user-actions">
              {selectedUser&&<span className={'sd-user-status '+(selectedUser.online?'sd-user-status-online':'sd-user-status-offline')}>{selectedUser.online?'Çevrim içi':'Çevrim dışı'}</span>}
              <button type="button" onClick={()=>{navigateTo('messages');void loadChat(selectedUserId)}}>Mesajlar</button>
            </div>
          </div>
          <div className="admin-support-box"><div><strong>{support?.mode==='screen'?'Ekran bağlantısı':'Uzaktan destek'}</strong><small>{support?.mode==='screen'&&support?.status!=='ended'?screenConnectionLabel:support?.status==='approved'?'Aktif · kullanıcı onayladı':support?.status==='pending'?'Kullanıcı onayı bekleniyor':'Kapalı'}</small><p>{support?.mode==='screen'?'Kullanıcı onayladığında seçtiği ekranı canlı görebilirsiniz. Kullanıcı istediği an paylaşımı durdurabilir.':'Bu özellik yalnızca Serula içindeki ayarları canlı uygular. Kullanıcının onayı olmadan aktif olmaz.'}</p></div><div className="admin-support-actions">{support?.status==='approved'||support?.status==='pending'?<button type="button" className="danger-button" onClick={()=>void endSupport()} disabled={adminBusy==='support'}>Desteği bitir</button>:<><button type="button" onClick={()=>void requestSupport('screen')} disabled={adminBusy==='support'}>Ekrana bağlan</button><button type="button" className="primary" onClick={()=>void requestSupport('settings')} disabled={adminBusy==='support'}>{adminBusy==='support'?'Gönderiliyor…':'Ayar desteği iste'}</button></>}</div></div>
          {support?.mode==='screen'&&support.status==='approved'&&<div className={'admin-screen-view screen-'+screenConnection}>
            <div className="admin-screen-toolbar"><strong>Canlı ekran</strong><span>{screenConnectionLabel}</span><button type="button" onClick={()=>{const stage=screenStage.current;if(stage?.requestFullscreen)void stage.requestFullscreen()}}>Tam ekran</button></div>
            <div className="admin-screen-stage" ref={screenStage}>
              {screenStream?<video ref={screenVideo} autoPlay playsInline muted/>:screenFrame?<img className="admin-screen-fallback" src={screenFrame} alt="Kullanıcının paylaştığı ekran"/>:<video ref={screenVideo} autoPlay playsInline muted/>}
              {!screenStream&&!screenFrame&&<div className="admin-screen-overlay">{screenConnection==='failed'?'Doğrudan görüntü bağlantısı kurulamadı. Yedek görüntü aktarımı başlatılıyor…':'Karşı tarafın ekran görüntüsü bekleniyor…'}</div>}
            </div>
            <small>{screenFrame&&!screenStream?'Yedek bağlantı üzerinden ekran görüntüsü · yaklaşık 1–2 saniye gecikmeli':'Kullanıcının paylaştığı ekran · “Tam ekran” ile büyütebilirsiniz.'}</small>
          </div>}
          <div className="admin-settings-grid" role="group" aria-label="Kullanıcı varsayılanları">
            <label data-admin-search="user-width">Malzeme genişliği (mm)<input type="number" min="1" max="100000" value={numVal(userSettings.materialWidthMm)} onChange={e=>setUserSettings({...userSettings,materialWidthMm:e.target.value===''?NaN:e.target.valueAsNumber})}/></label>
            <label data-admin-search="user-clearance">Parça aralığı (mm)<input type="number" min="0" max="1000" step="0.1" value={numVal(userSettings.clearanceMm)} onChange={e=>setUserSettings({...userSettings,clearanceMm:e.target.value===''?NaN:e.target.valueAsNumber})}/></label>
            <label data-admin-search="user-rotation">Rotasyon<select value={userSettings.rotation} onChange={e=>setUserSettings({...userSettings,rotation:e.target.value as AdminSettings['rotation']})}><option value="fixed">0°</option><option value="half">0° / 180°</option><option value="free">Her yöne</option></select></label>
            <label data-admin-search="user-material">Malzeme tipi<select value={userSettings.materialType} onChange={e=>setUserSettings({...userSettings,materialType:e.target.value as AdminSettings['materialType']})}><option value="roll">Rulo</option><option value="sheet">Plaka</option></select></label>
            <label data-admin-search="user-corner">Başlangıç yönü<select value={userSettings.startCorner??'right-bottom'} onChange={e=>setUserSettings({...userSettings,startCorner:e.target.value as AdminSettings['startCorner']})}><option value="right-bottom">Sağ alt ↘</option><option value="right-top">Sağ üst ↗</option></select></label>
            <label data-admin-search="user-solver">Solver profili<select value={userSettings.solverPreset} onChange={e=>setUserSettings({...userSettings,solverPreset:e.target.value as AdminSettings['solverPreset']})}><option value="standard">Standart</option><option value="fast">Hızlı</option></select></label>
          </div><div className="admin-save-row"><small>{userSettingsDirty?'Kaydedilmemiş değişiklikler var.':'Ayarlar güncel.'}</small><div className="admin-save-buttons"><button type="button" onClick={()=>void resetUserSettings()} disabled={adminBusy==='user-settings'}>Sistem varsayılanlarına dön</button><button type="button" className="primary" onClick={()=>void saveUserSettings()} disabled={adminBusy==='user-settings'}>{adminBusy==='user-settings'?'Kaydediliyor…':'Kullanıcı ayarlarını kaydet'}</button></div></div></>:<Empty title="Kullanıcı seçin">Yukarıdaki listeden bir kullanıcı seçerek ona özel varsayılanları düzenleyebilirsiniz.</Empty>}
        </section>}

        {section==='defaults'&&<section className="admin-card">
          <div className="admin-card-head"><div><h2>Sistem Varsayılanları</h2><p>Yeni kullanıcı ve projeler için başlangıç ayarları. Ana uygulamadaki gerçek kullanıcı seçenekleriyle senkron çalışır.</p></div><span className="admin-badge">{systemSettingsDirty?'Düzenlendi':'Aktif'}</span></div>
          {feedback}
          <div className="admin-settings-grid" role="group" aria-label="Sistem varsayılanları">
            <label data-admin-search="system-width">Varsayılan malzeme genişliği (mm)<input type="number" min="1" max="100000" value={numVal(systemSettings.materialWidthMm)} onChange={e=>setSystemSettings({...systemSettings,materialWidthMm:e.target.value===''?NaN:e.target.valueAsNumber})}/></label>
            <label data-admin-search="system-clearance">Parça aralığı (mm)<input type="number" min="0" max="1000" step="0.1" value={numVal(systemSettings.clearanceMm)} onChange={e=>setSystemSettings({...systemSettings,clearanceMm:e.target.value===''?NaN:e.target.valueAsNumber})}/></label>
            <label data-admin-search="system-rotation">Varsayılan rotasyon<select value={systemSettings.rotation} onChange={e=>setSystemSettings({...systemSettings,rotation:e.target.value as AdminSettings['rotation']})}><option value="fixed">0°</option><option value="half">0° / 180°</option><option value="free">Her yöne</option></select></label>
            <label data-admin-search="system-material">Varsayılan malzeme<select value={systemSettings.materialType} onChange={e=>setSystemSettings({...systemSettings,materialType:e.target.value as AdminSettings['materialType']})}><option value="roll">Rulo</option><option value="sheet">Plaka</option></select></label>
            <label data-admin-search="system-corner">Başlangıç yönü<select value={systemSettings.startCorner??'right-bottom'} onChange={e=>setSystemSettings({...systemSettings,startCorner:e.target.value as AdminSettings['startCorner']})}><option value="right-bottom">Sağ alt ↘</option><option value="right-top">Sağ üst ↗</option></select></label>
            <label data-admin-search="system-solver">Solver profili<select value={systemSettings.solverPreset} onChange={e=>setSystemSettings({...systemSettings,solverPreset:e.target.value as AdminSettings['solverPreset']})}><option value="standard">Standart</option><option value="fast">Hızlı</option></select></label>
          </div>
          <div className="admin-save-row"><small>{systemSettingsDirty?'Kaydedilmemiş değişiklikler var.':'Kullanıcıya özel ayar yoksa bu değerler kullanılır.'}</small><button type="button" className="primary" onClick={()=>void saveSystemSettings()} disabled={adminBusy==='system-settings'}>{adminBusy==='system-settings'?'Kaydediliyor…':'Kaydet'}</button></div>
        </section>}

        {section==='history'&&<AdminHistory historyDays={historyDays} historyLoading={historyLoading} historySearch={historySearch} historyError={historyError} filteredHistory={filteredHistory} historyCount={historyRows.length} locale={locale} loadHistory={loadHistory} exportHistory={exportHistory} setHistorySearch={setHistorySearch} setHistoryDays={setHistoryDays}/>}

        {section==='logs'&&<AdminLogs logs={logs} logsLoading={logsLoading} usersError={usersError} loadLogs={loadLogs} locale={locale}/>}

        {section==='system'&&<AdminSystem adminPath={adminPath} health={health} healthLoading={healthLoading} healthCheckedAt={healthCheckedAt} locale={locale} loadHealth={loadHealth}/>}
        <footer className="sd-attribution"><span>Serula Yönetim</span><a href="https://shadcndashboard.dev/" target="_blank" rel="noopener noreferrer">Shadcn Dashboard</a></footer>
      </main>
    </div>
    <AdminConfirmDialog request={confirmRequest} busy={confirmBusy} onClose={()=>setConfirmRequest(null)}/>
  </div>;
}
