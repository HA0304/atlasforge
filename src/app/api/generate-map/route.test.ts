import { afterEach, describe, expect, it, vi } from "vitest";

import { VALID_PROMPT_TO_MAP_EXAMPLES } from "../../../lib/ai/mapSpec";
import { POST } from "./route";

vi.mock('../../../lib/ai/access', () => ({ authorizeAI: vi.fn(async () => undefined) }));

const originalEnvironment = {
  url: process.env.MAP_SPEC_PROVIDER_URL,
  key: process.env.MAP_SPEC_PROVIDER_KEY,
  model: process.env.MAP_SPEC_PROVIDER_MODEL,
};

function request(body: string): Request {
  return new Request("http://localhost/api/generate-map", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  for (const [key, value] of [
    ["MAP_SPEC_PROVIDER_URL", originalEnvironment.url],
    ["MAP_SPEC_PROVIDER_KEY", originalEnvironment.key],
    ["MAP_SPEC_PROVIDER_MODEL", originalEnvironment.model],
  ] as const) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe("POST /api/generate-map", () => {
  it("reports an explicit procedural fallback when no provider is configured", async () => {
    delete process.env.MAP_SPEC_PROVIDER_URL;
    delete process.env.MAP_SPEC_PROVIDER_KEY;
    const response = await POST(request(JSON.stringify({ prompt: "An island world" })));

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      code: "PROVIDER_UNAVAILABLE",
    });
  });

  it("rejects malformed, oversized, and unknown request fields", async () => {
    const malformed = await POST(request("{"));
    expect(malformed.status).toBe(400);

    const unknownField = await POST(
      request(JSON.stringify({ prompt: "A world", code: "ignored" })),
    );
    expect(unknownField.status).toBe(400);

    const oversized = await POST(
      request(JSON.stringify({ prompt: "x".repeat(4_100) })),
    );
    expect(oversized.status).toBe(400);
  });

  it("returns only a validated provider specification", async () => {
    process.env.MAP_SPEC_PROVIDER_URL = "https://provider.invalid/generate";
    process.env.MAP_SPEC_PROVIDER_KEY = "test-key";
    process.env.MAP_SPEC_PROVIDER_MODEL = "test-model";
    const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
      expect(new Headers(init?.headers).get("authorization")).toBe(
        "Bearer test-key",
      );
      return Response.json({ spec: VALID_PROMPT_TO_MAP_EXAMPLES[0] });
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(request(JSON.stringify({ prompt: "Five islands" })));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      spec: VALID_PROMPT_TO_MAP_EXAMPLES[0],
    });
  });

  it("rejects invalid provider output without returning it to the client", async () => {
    process.env.MAP_SPEC_PROVIDER_URL = "https://provider.invalid/generate";
    process.env.MAP_SPEC_PROVIDER_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        Response.json({
          spec: { ...VALID_PROMPT_TO_MAP_EXAMPLES[0], regions: 99 },
        }),
      ),
    );

    const response = await POST(request(JSON.stringify({ prompt: "A world" })));
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ code: "PROVIDER_FAILURE" });
  });
});
