import { authorizeAI } from "../../../lib/ai/access";
import { CloudError } from "../../../lib/cloud/server";
import {
  PromptToMapSpecError,
  requestValidatedMapSpec,
} from "../../../lib/ai/mapSpec";
import { createMapSpecProvider } from "../../../lib/ai/provider";

const MAX_REQUEST_BYTES = 4_096;

async function readRequestBody(request: Request): Promise<string> {
  if (!request.body) {
    throw new PromptToMapSpecError("request body is required", "request");
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      total += value.byteLength;
      if (total > MAX_REQUEST_BYTES) {
        await reader.cancel();
        throw new PromptToMapSpecError(
          "request body exceeds 4096 bytes",
          "request",
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = JSON.parse(await readRequestBody(request));
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof PromptToMapSpecError
            ? error.message
            : "Request must contain valid JSON.",
      },
      { status: 400 },
    );
  }

  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => key !== "prompt") ||
    typeof (body as Record<string, unknown>).prompt !== "string"
  ) {
    return Response.json(
      { error: "Request must contain only a prompt string." },
      { status: 400 },
    );
  }

  const prompt = (body as { prompt: string }).prompt;
  if (prompt.trim().length === 0 || prompt.length > 2_000) {
    return Response.json(
      { error: "Prompt must contain 1 to 2000 characters." },
      { status: 400 },
    );
  }
  const provider = createMapSpecProvider({
    url: process.env.MAP_SPEC_PROVIDER_URL,
    apiKey: process.env.MAP_SPEC_PROVIDER_KEY,
    model: process.env.MAP_SPEC_PROVIDER_MODEL,
  });
  if (!provider) {
    return Response.json(
      {
        error: "AI provider is not configured. Procedural generation is available.",
        code: "PROVIDER_UNAVAILABLE",
      },
      { status: 503 },
    );
  }

  try {
    await authorizeAI(request);
    const spec = await requestValidatedMapSpec(provider, prompt);
    return Response.json({ spec });
  } catch (error) {
    if (error instanceof CloudError) return Response.json({ error: error.message, code: error.code }, { status: error.status });
    return Response.json(
      {
        error:
          error instanceof PromptToMapSpecError
            ? "Provider returned an invalid map specification."
            : "Map specification provider failed or returned invalid data.",
        code: "PROVIDER_FAILURE",
      },
      { status: 502 },
    );
  }
}
