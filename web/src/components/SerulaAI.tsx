import {useState} from 'react';
import Modal from './Modal';
import {useI18n} from '../i18n';
import {topics,topicTitle,localAnswer,projectChecks,checkLabel} from './serula-help';
import './SerulaAI.css';
const providers=[{id:'openai',name:'ChatGPT',company:'OpenAI'},{id:'gemini',name:'Gemini',company:'Google'},{id:'claude',name:'Claude',company:'Anthropic'}] as const;
type Provider=typeof providers[number];

function Logo({id}:{id:Provider['id']}){return <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">{id==='gemini'?<path fill="#8b8cf8" d="M12 1Q13 11 23 12Q13 13 12 23Q11 13 1 12Q11 11 12 1"/>:id==='claude'?<g stroke="#d97757" strokeWidth="2.5" strokeLinecap="round">{Array.from({length:12},(_,i)=><path key={i} d="M12 3v6" transform={'rotate('+i*30+' 12 12)'}/>)}</g>:<g fill="none" stroke="#10a37f" strokeWidth="1.8">{Array.from({length:6},(_,i)=><path key={i} d="M12 3C5 0 1 8 6 12l6 4 5-3V7" transform={'rotate('+i*60+' 12 12)'}/>)}</g>}</svg>}

const labels={
tr:['Yapay zekâ asistanınızı seçin.','Hesap bağlantısı henüz etkin değil. Resmî yetkilendirme bekleniyor.','Yerel yardım ve sorun çözümü','Bu rehber hazır bilgilerle çalışır; bağlı bir yapay zekâ değildir.','Sorunuzu yazın…','Gönder','Projemi kontrol et (yalnızca bu tarayıcıda)','Canlı destek','Kapat','Yeni sohbet','Geri','Yerel proje kontrolü'],
en:['Choose your AI assistant.','Account connection is not enabled yet. Official authorization is pending.','Local help and troubleshooting','This guide uses prepared answers, not a connected AI model.','Write your question…','Send','Check my project (in this browser only)','Live support','Close','New chat','Back','Local project check'],
ar:['اختر مساعد الذكاء الاصطناعي.','ربط الحساب غير متاح بعد. ننتظر التفويض الرسمي.','المساعدة المحلية','دليل بإجابات جاهزة، وليس نموذج ذكاء اصطناعي متصل.','اكتب سؤالك…','إرسال','فحص مشروعي محليًا','الدعم المباشر','إغلاق','محادثة جديدة','رجوع','فحص المشروع المحلي'],
fa:['دستیار هوش مصنوعی را انتخاب کنید.','اتصال حساب هنوز فعال نیست. در انتظار مجوز رسمی.','راهنمای محلی و رفع مشکل','این راهنما پاسخ‌های آماده دارد و مدل هوش مصنوعی متصل نیست.','سؤال خود را بنویسید…','ارسال','بررسی پروژه در همین مرورگر','پشتیبانی زنده','بستن','گفتگوی جدید','بازگشت','بررسی محلی پروژه']
};
type Message={role:'user'|'assistant';content:string};
export default function SerulaAI({summary,onSupport}:{summary:Record<string,unknown>;onSupport:()=>void}){
 const {locale}=useI18n(),s=labels[locale];
 const [open,setOpen]=useState(false),[provider,setProvider]=useState<Provider>(),[local,setLocal]=useState(false),[draft,setDraft]=useState(''),[messages,setMessages]=useState<Message[]>([]),[checked,setChecked]=useState(false);
 function reset(){setProvider(undefined);setLocal(false);setDraft('');setMessages([]);setChecked(false)}
 function close(){reset();setOpen(false)}
 function ask(question:string){if(!question.trim())return;setMessages(old=>[...old.slice(-18),{role:'user',content:question},{role:'assistant',content:localAnswer(question,locale)}]);setDraft('')}
 return <><button type="button" className="serula-ai-trigger" aria-label="Serula AI" title="Serula AI" onClick={()=>setOpen(true)}>✦ AI</button>{open&&<Modal title="Serula AI" onClose={close}><section className="serula-ai" data-no-i18n>
 {!local&&!provider?<><p>{s[0]}</p><div className="serula-ai-providers">{providers.map(p=><button type="button" key={p.id} onClick={()=>setProvider(p)}><Logo id={p.id}/><strong>{p.name}</strong><span>{p.company}</span></button>)}</div><button type="button" onClick={()=>setLocal(true)}>{s[2]}</button></>:provider&&!local?<><div className="serula-ai-heading"><Logo id={provider.id}/><strong>{provider.name}</strong></div><p role="status">{s[1]}</p><button type="button" onClick={()=>setLocal(true)}>{s[2]}</button><button type="button" onClick={reset}>{s[10]}</button></>:<><p className="serula-ai-note">{s[3]}</p><div className="serula-ai-messages" role="log" aria-live="polite">{messages.map((m,i)=><p key={i} className={'serula-ai-message '+m.role}>{m.content}</p>)}</div><div className="serula-ai-topics">{topics.map((t,i)=><button type="button" key={i} onClick={()=>{setMessages(old=>[...old.slice(-18),{role:'user',content:topicTitle(i,locale)},{role:'assistant',content:t.answer[({tr:0,en:1,ar:2,fa:3})[locale]]}])}}>{topicTitle(i,locale)}</button>)}</div><form onSubmit={e=>{e.preventDefault();ask(draft)}}><textarea rows={3} maxLength={4000} placeholder={s[4]} aria-label={s[4]} value={draft} onChange={e=>setDraft(e.target.value)}/><button type="submit" disabled={!draft.trim()}>{s[5]}</button></form><button type="button" onClick={()=>setChecked(true)}>{s[6]}</button>{checked&&<div role="status"><strong>{s[11]}</strong><ul>{projectChecks(summary).map(k=><li key={k}>{checkLabel(k,locale)}</li>)}</ul>{typeof summary.error==='string'&&summary.error&&<p className="serula-ai-message">{summary.error}</p>}</div>}<button type="button" onClick={()=>{setMessages([]);setDraft('');setChecked(false)}}>{s[9]}</button><button type="button" onClick={reset}>{s[10]}</button></>}
 <div className="serula-ai-footer"><button type="button" onClick={()=>{close();onSupport()}}>{s[7]}</button><button type="button" onClick={close}>{s[8]}</button></div>
 </section></Modal>}</>
}
