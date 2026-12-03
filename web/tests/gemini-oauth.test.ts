import {describe,it,expect,vi} from 'vitest';
import {geminiLocation,safeSummary,handleAiRoutes} from '../worker/ai-routes.js';
describe('Gemini OAuth',()=>{
it('uses exact registered callbacks',()=>{expect(geminiLocation('https://serula.site')?.callback).toBe('https://serula.site/api/ai/gemini/callback');expect(geminiLocation('https://all-serula.m93hasan.workers.dev')?.callback).toBe('https://all-serula.m93hasan.workers.dev/nesting/api/ai/gemini/callback');expect(geminiLocation('https://evil.example')).toBeNull()});
it('omits proprietary files and free text from summary',()=>expect(safeSummary({materialWidthMm:1400,file:'private',error:'private'})).toEqual({materialWidthMm:1400}));
it('rejects legacy API key requests',async()=>expect((await handleAiRoutes(new Request('https://serula.site/api/ai/chat'),{},'/api/ai/chat',{}))?.status).toBe(503));
it('rejects unconfigured requests',async()=>expect((await handleAiRoutes(new Request('https://serula.site/api/ai/gemini/status'),{},'/api/ai/gemini/status',{}))?.status).toBe(503));
it('requires a Serula session',async()=>{const send=vi.fn();const env={GEMINI_CLIENT_ID:'id',GEMINI_CLIENT_SECRET:'secret',GEMINI_PROJECT_ID:'project'};expect((await handleAiRoutes(new Request('https://serula.site/api/ai/gemini/status'),env,'/api/ai/gemini/status',{sessionUser:async()=>null,cookieToken:()=>''},send))?.status).toBe(401);expect(send).not.toHaveBeenCalled()});
});
