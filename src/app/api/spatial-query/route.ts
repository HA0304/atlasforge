import { authorizeAI } from '../../../lib/ai/access';
import { createMapSpecProvider } from '../../../lib/ai/provider';
import { boundedBody, CloudError } from '../../../lib/cloud/server';
import { object } from '../../../lib/studio/dataset';
import { QueryError, validateQuery } from '../../../lib/studio/query';

export async function POST(request: Request): Promise<Response> {
  const headers = { 'cache-control': 'private, no-store' };
  let question: string;
  try {
    const body = object(JSON.parse(new TextDecoder().decode(await boundedBody(request, 4096))), ['question']);
    if (typeof body.question !== 'string' || !body.question.trim() || body.question.length > 2000) throw new Error('Expected a question of 1–2000 characters.');
    question = body.question;
  } catch (error) {
    return Response.json({ error: { code: 'INVALID_QUERY', message: error instanceof Error ? error.message : 'Invalid question.' } }, { status: error instanceof CloudError ? error.status : 400, headers });
  }
  const provider = createMapSpecProvider({
    url: process.env.MAP_SPEC_PROVIDER_URL, apiKey: process.env.MAP_SPEC_PROVIDER_KEY, model: process.env.MAP_SPEC_PROVIDER_MODEL,
    systemPrompt: 'Translate the question into one read-only JSON command. Exact schema: {"version":1,"op":"select"|"count"|"validate","bbox"?:[west,south,east,north]}. CRS is OGC:CRS84 longitude/latitude degrees. select/count use feature bounding-box overlap including touching boundaries, not exact intersection. validate accepts no bbox. Do not invent a bbox, location, feature properties or data. For unsupported/ambiguous queries return {"error":"UNSUPPORTED_QUERY"}. No code, SQL, mutation, distance/area calculations or additional fields.',
  });
  if (!provider) return Response.json({ error: { code: 'PROVIDER_UNAVAILABLE', message: 'AI planner is not configured. Use structured commands locally.' } }, { status: 503, headers });
  try {
    await authorizeAI(request);
    const output = await provider.generateSpec(question);
    if (output && typeof output === 'object' && 'error' in output) throw new QueryError('UNSUPPORTED_QUERY', 'Question is unsupported or needs explicit geographic bounds.');
    const command = validateQuery(output);
    return Response.json({ command }, { headers });
  } catch (error) {
    const status = error instanceof CloudError ? error.status : error instanceof QueryError ? 422 : 502;
    return Response.json({ error: { code: error instanceof CloudError || error instanceof QueryError ? error.code : 'PROVIDER_FAILURE',
      message: error instanceof QueryError || error instanceof CloudError ? error.message : 'Planner failed or returned invalid data.' } }, { status, headers });
  }
}
