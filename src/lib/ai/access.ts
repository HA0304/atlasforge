import { cloudContext, requireMutation, CloudError, boundedBody } from '../cloud/server';

// A shared gateway must atomically reserve an account/global allowance before
// returning allowed:true. Fail closed; a serverless-process counter is unsafe.
export async function authorizeAI(request: Request): Promise<void> {
  const context = await cloudContext(request);
  requireMutation(request, context);
  const endpoint = process.env.MAP_SPEC_BUDGET_URL;
  const token = process.env.MAP_SPEC_BUDGET_TOKEN;
  if (!endpoint || !token || new URL(endpoint).protocol !== 'https:') {
    throw new CloudError(503, 'AI_BUDGET_UNAVAILABLE', 'Shared AI budget control is not configured.');
  }
  const response = await fetch(endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3000),
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ userId: context.user!.id, requestId: crypto.randomUUID(), operation: 'map-planning' }),
  });
  if (response.status === 429) throw new CloudError(429, 'AI_LIMIT', 'AI request allowance exceeded.');
  if (!response.ok) throw new CloudError(503, 'AI_BUDGET_UNAVAILABLE', 'AI budget service is unavailable.');
  const value: unknown = JSON.parse(new TextDecoder().decode(await boundedBody(response, 1024)));
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).join() !== 'allowed' || (value as {allowed: unknown}).allowed !== true) {
    throw new CloudError(429, 'AI_LIMIT', 'AI request allowance was not granted.');
  }
}
