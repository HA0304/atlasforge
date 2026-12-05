import { afterEach, describe, expect, it, vi } from 'vitest';
import { authorizeAI } from './access';

vi.mock('../cloud/server', async importOriginal => {
  const actual = await importOriginal<typeof import('../cloud/server')>();
  return { ...actual, cloudContext: vi.fn(async () => ({
    user: { id: 'owner' }, csrfToken: 'session-token', config: { origin: 'https://atlas.test' },
  })) };
});
const request = (origin = 'https://atlas.test', token = 'session-token') => new Request('https://atlas.test/api/generate-map', {
  method: 'POST', headers: { origin, 'x-csrf-token': token },
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('paid AI trust boundary', () => {
  it('rejects foreign origins and missing CSRF before contacting a budget service', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    await expect(authorizeAI(request('https://attacker.test'))).rejects.toMatchObject({ status: 403 });
    await expect(authorizeAI(request('https://atlas.test', ''))).rejects.toMatchObject({ status: 403 });
    expect(fetch).not.toHaveBeenCalled();
  });
  it('fails closed without shared budget configuration', async () => {
    vi.stubEnv('MAP_SPEC_BUDGET_URL', '');
    await expect(authorizeAI(request())).rejects.toMatchObject({ status: 503 });
  });
  it('requires a bounded explicit allowance and sends no prompt or map data', async () => {
    vi.stubEnv('MAP_SPEC_BUDGET_URL', 'https://budget.test/reserve');
    vi.stubEnv('MAP_SPEC_BUDGET_TOKEN', 'server-secret');
    const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body))).toEqual({ userId: 'owner', requestId: expect.any(String), operation: 'map-planning' });
      return Response.json({ allowed: true });
    }); vi.stubGlobal('fetch', fetch);
    await expect(authorizeAI(request())).resolves.toBeUndefined();
    fetch.mockResolvedValueOnce(Response.json({ allowed: false }));
    await expect(authorizeAI(request())).rejects.toMatchObject({ status: 429 });
    fetch.mockResolvedValueOnce(new Response('x'.repeat(1025)));
    await expect(authorizeAI(request())).rejects.toMatchObject({ status: 413 });
  });
});
