import { dbError, cloudContext, requireMutation, CloudError, boundedBody } from '../cloud/server';

// A shared gateway must atomically reserve an account/global allowance before
// returning allowed:true. Fail closed; a serverless-process counter is unsafe.
export interface BudgetPermit {requestId:string;maxOutputTokens:number;reservedMicro:number;inputPriceMicroPerMillion:number;outputPriceMicroPerMillion:number;headers:Headers}
export async function authorizeAI(request: Request): Promise<BudgetPermit|void> {
  const context = await cloudContext(request);
  requireMutation(request, context);
  const endpoint = process.env.MAP_SPEC_BUDGET_URL;
  const token = process.env.MAP_SPEC_BUDGET_TOKEN;
  if(!endpoint){
    if(!context.client?.rpc)throw new CloudError(503,'AI_BUDGET_UNAVAILABLE','Database AI budget is not available.');
    const {data,error}=await context.client.rpc('reserve_ai_request',{request_id:crypto.randomUUID(),operation:new URL(request.url).pathname.endsWith('spatial-query')?'query':'generate'});
    dbError(error);
    if(!data||data.model!==process.env.MAP_SPEC_PROVIDER_MODEL)throw new CloudError(503,'AI_MODEL_MISMATCH','Configured model and approved budget pricing do not match.');
    return {...data,headers:context.headers} as BudgetPermit;
  }
  if (!token || new URL(endpoint).protocol !== 'https:') {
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
