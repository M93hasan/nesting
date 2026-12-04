import {describe,it,expect,vi} from 'vitest';
import {geminiLocation,safeSummary,handleAiRoutes} from '../worker/ai-routes.js';
describe('Gemini OAuth',()=>{
it('uses exact registered callbacks',()=>{expect(geminiLocation('https://serula.site')?.callback).toBe('https://serula.site/api/ai/gemini/callback');expect(geminiLocation('https://all-serula.m93hasan.workers.dev')?.callback).toBe('https://all-serula.m93hasan.workers.dev/nesting/api/ai/gemini/callback');expect(geminiLocation('https://evil.example')).toBeNull()});
it('omits proprietary files and free text from summary',()=>expect(safeSummary({materialWidthMm:1400,file:'private',error:'private'})).toEqual({materialWidthMm:1400}));
it('rejects legacy API key requests',async()=>expect((await handleAiRoutes(new Request('https://serula.site/api/ai/chat'),{},'/api/ai/chat',{}))?.status).toBe(503));
it('rejects unconfigured requests',async()=>expect((await handleAiRoutes(new Request('https://serula.site/api/ai/gemini/status'),{},'/api/ai/gemini/status',{}))?.status).toBe(503));
it('requires a Serula session',async()=>{const send=vi.fn();const env={GEMINI_CLIENT_ID:'id',GEMINI_CLIENT_SECRET:'secret',GEMINI_PROJECT_ID:'project'};expect((await handleAiRoutes(new Request('https://serula.site/api/ai/gemini/status'),env,'/api/ai/gemini/status',{sessionUser:async()=>null,cookieToken:()=>''},send))?.status).toBe(401);expect(send).not.toHaveBeenCalled()});
it('requests only cloud-platform and accepts a grant for that scope',async()=>{
 const env={GEMINI_CLIENT_ID:'id',GEMINI_CLIENT_SECRET:'secret',GEMINI_PROJECT_ID:'project'};
 const deps={sessionUser:async()=>({id:1}),cookieToken:()=> 'session'};
 const base='https://serula.site/api/ai/gemini/';
 const start=await handleAiRoutes(new Request(base+'start',{method:'POST',headers:{origin:'https://serula.site'}}),env,'/api/ai/gemini/start',deps);
 const auth=new URL((await start!.json()).url);
 expect(auth.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/cloud-platform');
 const stateCookie=start!.headers.get('set-cookie')!.split(';')[0];
 const send=vi.fn(async()=>new Response(JSON.stringify({access_token:'test-token',expires_in:3600,scope:'https://www.googleapis.com/auth/cloud-platform'}),{status:200}));
 const callback=await handleAiRoutes(new Request(base+'callback?code=test&state='+auth.searchParams.get('state'),{headers:{cookie:stateCookie}}),env,'/api/ai/gemini/callback',deps,send);
 expect(callback!.status).toBe(303);
 expect(callback!.headers.get('location')).toBe('https://serula.site/?serula_gemini=ok');
 expect(callback!.headers.get('set-cookie')).toContain('__Host-serula-gemini-token=');
});
it('returns to UI if callback has no Serula session',async()=>{
 const env={GEMINI_CLIENT_ID:'id',GEMINI_CLIENT_SECRET:'secret',GEMINI_PROJECT_ID:'project'};
 const r=await handleAiRoutes(new Request('https://serula.site/api/ai/gemini/callback'),env,'/api/ai/gemini/callback',{sessionUser:async()=>null,cookieToken:()=>''});
 expect(r!.headers.get('location')).toBe('https://serula.site/?serula_gemini=login');
});
});
