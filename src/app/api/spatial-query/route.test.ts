import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';
import { authorizeAI } from '../../../lib/ai/access';
import { CloudError } from '../../../lib/cloud/server';
const state = vi.hoisted(() => ({ output: {} as unknown, fail: false }));
vi.mock('../../../lib/ai/access', () => ({ authorizeAI: vi.fn(async () => undefined) }));
vi.mock('../../../lib/ai/provider', () => ({ createMapSpecProvider: () => ({ generateSpec: async (question: string) => {
  expect(question).toBe('Count all features');
  if (state.fail) throw new Error('secret-provider-detail');
  return state.output;
} }) }));
afterEach(() => { state.fail = false; vi.clearAllMocks(); });
const request = (body: unknown) => new Request('http://localhost/api/spatial-query', { method: 'POST', body: JSON.stringify(body) });
describe('bounded spatial query planner', () => {
  it('returns a strictly validated AST without receiving document data', async () => {
    state.output = { version: 1, op: 'count' };
    expect(await (await POST(request({ question: 'Count all features' }))).json()).toEqual({ command: state.output });
    expect(authorizeAI).toHaveBeenCalledOnce();
    expect((await POST(request({ question: 'Count all features', document: {} }))).status).toBe(400);
  });
  it('rejects unsupported/executable results and masks provider failure details', async () => {
    state.output = { version: 1, op: 'count', sql: 'SELECT *' };
    expect((await POST(request({ question: 'Count all features' }))).status).toBe(422);
    state.output = { error: 'UNSUPPORTED_QUERY' };
    expect((await POST(request({ question: 'Count all features' }))).status).toBe(422);
    state.fail = true;
    const response = await POST(request({ question: 'Count all features' }));
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain('secret-provider-detail');
  });
  it('preserves rate-limit failures and rejects oversized input', async () => {
    vi.mocked(authorizeAI).mockRejectedValueOnce(new CloudError(429, 'AI_LIMIT', 'Budget exhausted.'));
    expect((await POST(request({ question: 'Count all features' }))).status).toBe(429);
    expect((await POST(request({ question: 'x'.repeat(5000) }))).status).toBe(413);
  });
});
