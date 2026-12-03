import {describe,it,expect,vi} from 'vitest';
import {localAnswer,projectChecks,topics,topicTitle} from '../src/components/serula-help';
import {handleAiRoutes} from '../worker/ai-routes.js';
describe('local Serula help',()=>{
it('answers sheet questions',()=>expect(localAnswer('plaka modu','tr')).toContain('Genişlik'));
it('does not invent unknown answers',()=>expect(localAnswer('xyz123','en')).toContain('not covered'));
it('covers all supported languages',()=>{for(const l of ['tr','en','ar','fa'] as const)for(let i=0;i<topics.length;i++)expect(topicTitle(i,l)).toBeTruthy()});
it('reports invalid sheet settings and errors',()=>expect(projectChecks({partTypes:0,materialWidthMm:0,materialType:'sheet',materialLengthMm:0,validation:'failed',error:'test'})).toEqual(['empty','width','length','failed','error']));
it('does not claim geometry passed',()=>expect(projectChecks({partTypes:1,pieceCount:1,materialWidthMm:1400})).toEqual(['noKnownIssue']));
it('fails closed for legacy API key requests',async()=>{const send=vi.fn();const r=await handleAiRoutes(new Request('https://serula.site/api/ai/chat',{method:'POST'}),{},'/api/ai/chat',{json:(d:unknown,s:number)=>Response.json(d,{status:s})});expect(r?.status).toBe(503);expect(send).not.toHaveBeenCalled()});
});