import {expect,it,vi} from 'vitest';
import {GET} from './route';
it('reports local capability without leaking deployment secrets',async()=>{
 vi.stubEnv('MAP_SPEC_PROVIDER_KEY','private-provider-value');
 const response=await GET(),text=await response.text();
 expect(response.status).toBe(200);expect(text).not.toContain('private-provider-value');
 expect(JSON.parse(text).capabilities.localEditor).toBe(true);vi.unstubAllEnvs();
});
