import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({getUser:vi.fn(),getSession:vi.fn(),rpc:vi.fn()}));
vi.mock('@supabase/ssr',async original=>{
 const actual=await original<typeof import('@supabase/ssr')>();
 return {...actual,createServerClient:()=>({auth:{getUser:mocks.getUser,getSession:mocks.getSession},rpc:mocks.rpc})};
});
import {GET,POST} from '@/app/api/maps/[[...path]]/route';
import {boundedBody,cloudContext,equalToken} from './server';

const origin='https://editor.test';
const context={params:Promise.resolve({path:[]})};
const token=Buffer.from(JSON.stringify({session_id:'session-1'})).toString('base64url');
beforeEach(()=>{
 vi.stubEnv('SUPABASE_URL','https://test.supabase.co');vi.stubEnv('SUPABASE_PUBLISHABLE_KEY','test-public-key');
 vi.stubEnv('APP_ORIGIN',origin);vi.stubEnv('ASSET_VERIFICATION_SECRET','test-only-secret-with-at-least-32-bytes');
 mocks.getUser.mockResolvedValue({data:{user:{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'}},error:null});
 mocks.getSession.mockResolvedValue({data:{session:{access_token:`header.${token}.signature`}}});mocks.rpc.mockReset();
});
afterEach(()=>{vi.unstubAllEnvs();});
describe('authenticated HTTP boundary',()=>{
 it('does not trust a forged session cookie or access the database without getUser verification',async()=>{
  mocks.getUser.mockResolvedValue({data:{user:null},error:new Error('Invalid signature')});
  const response=await GET(new Request(origin+'/api/maps',{headers:{cookie:'sb-auth-token=forged'}}),context);
  expect(response.status).toBe(401);expect(mocks.getSession).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled();
 });
 it('requires allowlisted origin and session-bound CSRF before mutations',async()=>{
  const csrf=(await cloudContext(new Request(origin))).csrfToken!;
  for(const headers of [{origin:'https://attacker.test','x-csrf-token':csrf},{origin,'x-csrf-token':'forged'}]){
   const response=await POST(new Request(origin+'/api/maps',{method:'POST',headers,body:'{}'}),context);
   expect(response.status).toBe(403);
  }
  expect(mocks.rpc).not.toHaveBeenCalled();expect(equalToken(csrf,csrf)).toBe(true);expect(equalToken(csrf,'' )).toBe(false);
 });
 it('rejects unknown request keys and unsupported JSON without attempting RPC',async()=>{
  const csrf=(await cloudContext(new Request(origin))).csrfToken!;
  const response=await POST(new Request(origin+'/api/maps',{method:'POST',headers:{origin,'x-csrf-token':csrf},body:JSON.stringify({requestId:crypto.randomUUID(),document:{},owner_id:'attacker'})}),context);
  expect(response.status).toBe(400);expect(mocks.rpc).not.toHaveBeenCalled();
 });
 it('bounds streamed bytes before parsing',async()=>{
  await expect(boundedBody(new Request(origin,{method:'POST',body:'x'.repeat(100)}),10)).rejects.toMatchObject({status:413});
 });
 it('fails closed when the cloud environment is absent',async()=>{
  vi.stubEnv('SUPABASE_URL','');const response=await GET(new Request(origin+'/api/maps'),context);
  expect(response.status).toBe(503);
 });
});
