import {afterEach,expect,it,vi} from 'vitest';
import {measuredHandler,workflowEvent} from './events';
afterEach(()=>vi.restoreAllMocks());
it('logs only bounded workflow metadata and redacts unknown sensitive fields',()=>{
 const log=vi.spyOn(console,'info').mockImplementation(()=>{});
 const input={workflow:'provider' as const,status:502,durationMs:12,inputTokens:20,outputTokens:4,estimatedCostMicro:8,prompt:'secret prompt',cookie:'secret cookie',apiKey:'secret key'};
 workflowEvent(input);
 const output=String(log.mock.calls[0][0]);expect(output).not.toContain('secret');
 expect(JSON.parse(output)).toMatchObject({workflow:'provider',status:502,inputTokens:20});
});
it('records failures as well as successful workflow latency',async()=>{
 const log=vi.spyOn(console,'info').mockImplementation(()=>{});
 const response=await measuredHandler('cloud',async()=>new Response(null,{status:401}))();
 expect(response.headers.get('x-request-id')).toMatch(/^[\da-f-]{36}$/);
 expect(JSON.parse(String(log.mock.calls[0][0]))).toMatchObject({status:401,workflow:'cloud'});
});
