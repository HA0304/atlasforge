import type { PromptToMapSpecProvider } from "./mapSpec";

const MAX_PROVIDER_RESPONSE_BYTES = 32_768;
const PROVIDER_TIMEOUT_MS = 8_000;

async function readBoundedText(
  body: ReadableStream<Uint8Array> | null,
  limit: number,
): Promise<string> {
  if (!body) {
    throw new Error("Provider returned an empty response.");
  }

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new Error("Provider response exceeded the size limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}

function extractProviderSpec(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return value;
  }

  const response = value as Record<string, unknown>;
  if (response.spec !== undefined) {
    return response.spec;
  }

  const choices = response.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const first = choices[0];
    if (typeof first === "object" && first !== null && !Array.isArray(first)) {
      const message = (first as Record<string, unknown>).message;
      if (typeof message === "object" && message !== null && !Array.isArray(message)) {
        const content = (message as Record<string, unknown>).content;
        if (typeof content === "string") {
          return JSON.parse(content);
        }
      }
    }
  }

  return value;
}

export interface ProviderEnvironment {
  url?: string;
  apiKey?: string;
  model?: string;
  systemPrompt?: string;
}

export function createMapSpecProvider(
  environment: ProviderEnvironment,
  fetcher: typeof fetch = fetch,
): PromptToMapSpecProvider | null {
  if (!environment.url || !environment.apiKey) {
    return null;
  }
  const url = environment.url;
  const apiKey = environment.apiKey;

  return {
    async generateSpec(prompt: string): Promise<unknown> {
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        PROVIDER_TIMEOUT_MS,
      );

      try {
        const response = await fetcher(url, {
          method: "POST",
          redirect: "error",
          headers: {
            authorization: `Bearer ${apiKey}`,
            "content-type": "application/json",
            accept: "application/json",
          },
          body: JSON.stringify({
            model: environment.model,
            messages: [
              {
                role: "system",
                content: environment.systemPrompt ??
                  "Return a JSON object only for AtlasForge PromptToMapSpec version 1. Required fields: version, seed (0..4294967295), continentCount (1..12), landCoverage (0.1..0.9), coastlineComplexity (1..5), archipelagos (boolean), regions (1..40), settlements (up to 100 {name,kind: town|city|port}). Optional fields: archipelagoDensity (0..1), regionNames (up to regions unique names), namingStyle, geographicStyle. Do not return code or coordinates.",
              },
              { role: "user", content: prompt },
            ],
            response_format: { type: "json_object" },
            max_tokens: 1_200,
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Provider request failed with status ${response.status}.`);
        }

        const text = await readBoundedText(
          response.body,
          MAX_PROVIDER_RESPONSE_BYTES,
        );
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
          return extractProviderSpec(parsed);
        } catch (error) {
          throw new Error(
            error instanceof Error && error.message.includes("size limit")
              ? error.message
              : "Provider returned invalid JSON.",
          );
        }
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}

export const MAP_SPEC_LIMITS = {
  promptCharacters: 2_000,
  providerResponseBytes: MAX_PROVIDER_RESPONSE_BYTES,
  timeoutMs: PROVIDER_TIMEOUT_MS,
} as const;
