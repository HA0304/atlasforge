import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {POST} from './route';

beforeEach(()=>{
 vi.stubEnv('SUPABASE_URL','https://example.supabase.co');
 vi.stubEnv('SUPABASE_PUBLISHABLE_KEY','test-publishable-key');
 vi.stubEnv('ASSET_VERIFICATION_SECRET','test-only-secret-with-at-least-32-bytes');
 vi.stubEnv('APP_ORIGIN','https://editor.test');
 vi.stubEnv('VERCEL_ENV','production');
});
afterEach(()=>vi.unstubAllEnvs());

it('initializes real SDK GitHub PKCE with protected server-only cookies',async()=>{
 const response=await POST(new Request('https://editor.test/api/auth',{method:'POST',headers:{origin:'https://editor.test'}}));
 expect(response.status).toBe(200);
 const url=new URL((await response.json()).url);
 expect(url.origin).toBe('https://example.supabase.co');
 expect(url.pathname).toBe('/auth/v1/authorize');
 expect(url.searchParams.get('provider')).toBe('github');
 expect(url.searchParams.get('redirect_to')).toBe('https://editor.test/auth/callback');
 expect(url.searchParams.get('code_challenge_method')).toBe('s256');
 const cookies=response.headers.getSetCookie();
 expect(cookies.length).toBeGreaterThan(0);
 for(const cookie of cookies){expect(cookie).toMatch(/HttpOnly/i);expect(cookie).toMatch(/Secure/i);expect(cookie).toMatch(/SameSite=Lax/i);}
});

it('uses the trusted preview deployment origin for the OAuth callback',async()=>{
 vi.stubEnv('VERCEL_ENV','preview');vi.stubEnv('VERCEL_URL','preview.vercel.app');
 const response=await POST(new Request('https://preview.vercel.app/api/auth',{method:'POST',headers:{origin:'https://preview.vercel.app'}}));
 expect(response.status).toBe(200);
 expect(new URL((await response.json()).url).searchParams.get('redirect_to')).toBe('https://preview.vercel.app/auth/callback');
});
