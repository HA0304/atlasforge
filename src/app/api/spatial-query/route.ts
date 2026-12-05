import {SPATIAL_QUERY_SYSTEM_PROMPT} from '../../../lib/ai/queryPrompt';
import {measuredHandler,workflowEvent,type Usage} from '../../../lib/observability/events';
import {pricedUsage} from '../../../lib/ai/usage';
import { authorizeAI } from '../../../lib/ai/access';
import { createMapSpecProvider } from '../../../lib/ai/provider';
import { boundedBody, CloudError } from '../../../lib/cloud/server';
import { object } from '../../../lib/studio/dataset';
import { QueryError, validateQuery } from '../../../lib/studio/query';

async function handle(request: Request): Promise<Response> {
  const headers = { 'cache-control': 'private, no-store' };
  let question: string;
  try {
    const body = object(JSON.parse(new TextDecoder().decode(await boundedBody(request, 4096))), ['question']);
    if (typeof body.question !== 'string' || !body.question.trim() || body.question.length > 2000) throw new Error('Expected a question of 1–2000 characters.');
    question = body.question;
  } catch (error) {
    return Response.json({ error: { code: 'INVALID_QUERY', message: error instanceof Error ? error.message : 'Invalid question.' } }, { status: error instanceof CloudError ? error.status : 400, headers });
  }
  let usage:Usage|undefined;
  const provider = createMapSpecProvider({
    onUsage:value=>{usage=value;},
    url: process.env.MAP_SPEC_PROVIDER_URL, apiKey: process.env.MAP_SPEC_PROVIDER_KEY, model: process.env.MAP_SPEC_PROVIDER_MODEL,
    systemPrompt: SPATIAL_QUERY_SYSTEM_PROMPT,
  });
  if (!provider) return Response.json({ error: { code: 'PROVIDER_UNAVAILABLE', message: 'AI planner is not configured. Use structured commands locally.' } }, { status: 503, headers });
  try {
    const permit=await authorizeAI(request);
    const output = await provider.generateSpec(question);
    if (output && typeof output === 'object' && 'error' in output) throw new QueryError('UNSUPPORTED_QUERY', 'Question is unsupported or needs explicit geographic bounds.');
    const command = validateQuery(output);
    const measured=pricedUsage(usage,permit);
    if(measured)workflowEvent({kind:'ai_usage',workflow:'spatial-query',status:200,durationMs:0,inputTokens:measured.inputTokens,outputTokens:measured.outputTokens,...(measured.estimatedCostMicro===null?{}:{estimatedCostMicro:measured.estimatedCostMicro})});
    const responseHeaders=permit?.headers??new Headers(headers);responseHeaders.set('cache-control','private, no-store');
    return Response.json({ command,...(measured?{usage:measured}:{}) }, { headers:responseHeaders });
  } catch (error) {
    const status = error instanceof CloudError ? error.status : error instanceof QueryError ? 422 : 502;
    return Response.json({ error: { code: error instanceof CloudError || error instanceof QueryError ? error.code : 'PROVIDER_FAILURE',
      message: error instanceof QueryError || error instanceof CloudError ? error.message : 'Planner failed or returned invalid data.' } }, { status, headers });
  }
}

export const POST=measuredHandler('spatial-query',handle);
