import { afterEach, describe, expect, it, vi } from "vitest";

import { createMapSpecProvider, MAP_SPEC_LIMITS } from "./provider";

afterEach(() => {
  vi.useRealTimers();
});

describe("server map specification provider", () => {
  it("rejects provider output beyond the configured byte limit", async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new Uint8Array(MAP_SPEC_LIMITS.providerResponseBytes + 1),
        );
        controller.close();
      },
    });
    const provider = createMapSpecProvider(
      { url: "https://provider.invalid", apiKey: "test-key" },
      vi.fn<typeof fetch>(async () => new Response(body)),
    );
    if (!provider) {
      throw new Error("Provider configuration was not accepted.");
    }

    await expect(provider.generateSpec("A map")).rejects.toThrow(
      /size limit/,
    );
  });

  it("aborts provider requests at the configured timeout", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn<typeof fetch>(
      async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new Error("aborted")),
            { once: true },
          );
        }),
    );
    const provider = createMapSpecProvider(
      { url: "https://provider.invalid", apiKey: "test-key" },
      fetcher,
    );
    if (!provider) {
      throw new Error("Provider configuration was not accepted.");
    }
    const pending = provider.generateSpec("A map");
    const rejection = expect(pending).rejects.toThrow(/aborted/);
    await vi.advanceTimersByTimeAsync(MAP_SPEC_LIMITS.timeoutMs);
    await rejection;
  });
});

it('supports the Gemini OpenAI-compatible base URL and records genuine upstream usage',async()=>{
 const onUsage=vi.fn();
 const fetcher=vi.fn<typeof fetch>(async(url,init)=>{
  expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
  expect(new Headers(init?.headers).get('authorization')).toBe('Bearer unit-test-key');
  expect(JSON.parse(String(init?.body))).toMatchObject({model:'gemini-2.5-flash-lite',max_tokens:1200,response_format:{type:'json_object'}});
  return Response.json({choices:[{message:{content:'{"version":1,"op":"count"}'}}],usage:{prompt_tokens:21,completion_tokens:9}});
 });
 const provider=createMapSpecProvider({url:'https://generativelanguage.googleapis.com/v1beta/openai/',apiKey:'unit-test-key',model:'gemini-2.5-flash-lite',onUsage},fetcher)!;
 expect(await provider.generateSpec('Count all features')).toEqual({version:1,op:'count'});
 expect(onUsage).toHaveBeenCalledWith({inputTokens:21,outputTokens:9});
});
it('preserves existing full compatible endpoints and rejects insecure remote endpoints',()=>{
 expect(createMapSpecProvider({url:'http://untrusted.invalid/chat',apiKey:'test'})).toBeNull();
 expect(createMapSpecProvider({url:'https://provider.invalid/chat/completions',apiKey:'test'})).not.toBeNull();
});
