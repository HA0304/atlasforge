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
