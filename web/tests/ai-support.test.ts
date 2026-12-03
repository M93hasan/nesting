import {describe,it,expect,vi} from 'vitest';
import {handleAiRoutes,sanitizeSummary} from '../worker/ai-routes.js';
const json=(d:unknown,status=200)=>Response.json(d,{status});
const req=(data:unknown)=>new Request('https://serula.site/api/ai/chat',{method:'POST',headers:{origin:'https://serula.site','content-type':'application/json'},body:JSON.stringify(data)});
const body={provider:'openai',apiKey:'test_key_123456',model:'test-model',messages:[{role:'user',content:'How to nest?'}],summary:{materialWidthMm:1400,file:'SECRET-DRAWING'}};
const auth={json,sessionUser:async()=>({id:1})};
describe('Serula AI support',()=>{
it('only shares allowed summary data',()=>{expect(sanitizeSummary(body.summary)).toEqual({materialWidthMm:1400})});
it('requires sign-in',async()=>{const send=vi.fn();const response=await handleAiRoutes(req(body),{},'/api/ai/chat',{json,sessionUser:async()=>null},send);expect(response?.status).toBe(401);expect(send).not.toHaveBeenCalled()});
it.each(['openai','gemini','claude'])('routes %s to its fixed provider and omits project data by default',async provider=>{
 const answer=provider==='openai'?{output:[{type:'message',content:[{type:'output_text',text:'OK'}]}]}:provider==='gemini'?{candidates:[{content:{parts:[{text:'OK'}]}}]}:{content:[{type:'text',text:'OK'}]};
 const send=vi.fn(async (_url:string,_options:RequestInit)=>Response.json(answer));
 const res=await handleAiRoutes(req({...body,provider}),{},'/api/ai/chat',auth,send);
 expect(await res?.json()).toEqual({answer:'OK'});const payload=String(send.mock.calls[0][1].body);
 expect(payload).not.toContain('SECRET-DRAWING');expect(payload).not.toContain('materialWidthMm');expect(payload).not.toContain(body.apiKey);
});
it('does not expose provider errors or credentials',async()=>{const send=vi.fn(async()=>new Response(body.apiKey,{status:401}));const res=await handleAiRoutes(req(body),{},'/api/ai/chat',auth,send);expect(await res?.json()).toEqual({error:'credentials'})});
it('rejects arbitrary provider names',async()=>{const send=vi.fn();const res=await handleAiRoutes(req({...body,provider:'__proto__'}),{},'/api/ai/chat',auth,send);expect(res?.status).toBe(400);expect(send).not.toHaveBeenCalled()});
});