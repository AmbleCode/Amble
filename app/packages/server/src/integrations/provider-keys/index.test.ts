import { expect, test, vi } from "vitest";
import { checkNativeProviderKey, checkDirectProviderKey } from "./index.js";
import { directKeySource } from "@getpaseo/protocol/direct-key-sources";
import type { AiGatewayEnvironment } from "../../features/routing/ai-gateway/index.js";

test.each(["opencode-zen", "opencode-go", "groq"])(
  "%s cannot verify an invalid key with a successful public model list",
  async (id) => {
    const source = directKeySource(id)!;
    const request = vi.fn(async () => ({
      status: 200,
      body: JSON.stringify({ data: [{ id: "public-model" }] }),
    }));
    const result = await checkDirectProviderKey(
      source,
      { [source.env]: "invalid-key" },
      { request },
    );
    expect(result.auth).toBe("unknown");
    expect(result.instructions).toContain("PROVIDER_KEY_UNVERIFIED");
    expect(request).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain("invalid-key");
  },
);

test.each([
  ["openrouter", "https://openrouter.ai/api/v1/key", { data: { label: "Work", usage: 0 } }],
  ["huggingface", "https://huggingface.co/api/whoami-v2", { name: "account", type: "user" }],
  ["deepseek", "https://api.deepseek.com/user/balance", { is_available: false, balance_infos: [] }],
  [
    "opencode-provider-openrouter",
    "https://openrouter.ai/api/v1/key",
    { data: { label: "Work", usage: 0 } },
  ],
] as const)("%s uses a protected credential-only route", async (id, url, body) => {
  const source = directKeySource(id)!;
  const request = vi.fn(async () => ({ status: 200, body: JSON.stringify(body) }));
  expect(
    (await checkDirectProviderKey(source, { [source.env]: "test-key" }, { request })).auth,
  ).toBe("authenticated");
  expect(request).toHaveBeenCalledExactlyOnceWith({
    url,
    headers: { Authorization: "Bearer test-key" },
    timeoutMs: 10000,
    maxBytes: 2097152,
  });
});

test.each(["openrouter", "huggingface", "deepseek"])(
  "%s refuses public model metadata and rejected credentials",
  async (id) => {
    const source = directKeySource(id)!;
    for (const status of [200, 401, 403, 429]) {
      const result = await checkDirectProviderKey(
        source,
        { [source.env]: "private-key" },
        { request: async () => ({ status, body: '{"data":[{"id":"public-model"}]}' }) },
      );
      expect(result.auth).toBe(status === 401 || status === 403 ? "required" : "unknown");
      expect(JSON.stringify(result)).not.toContain("private-key");
    }
  },
);

test.each(["codex", "claude"] as const)(
  "%s verifies the explicit key with a bounded model request",
  async (base) => {
    const request = vi.fn(async (_input: Parameters<AiGatewayEnvironment["request"]>[0]) => ({
      status: 200,
      body: JSON.stringify({ data: [{ id: "model" }] }),
    }));
    const result = await checkNativeProviderKey(
      base,
      { OPENAI_API_KEY: "test-key", ANTHROPIC_API_KEY: "test-key" },
      { request },
    );
    expect(result.auth).toBe("authenticated");
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        url:
          base === "codex"
            ? "https://api.openai.com/v1/models"
            : "https://api.anthropic.com/v1/models",
        timeoutMs: 10000,
        maxBytes: 2097152,
      }),
    );
    expect(request.mock.calls[0]?.[0].headers).toEqual(
      base === "codex"
        ? { Authorization: "Bearer test-key" }
        : { "x-api-key": "test-key", "anthropic-version": "2023-06-01" },
    );
  },
);

test.each([[], [{ name: "model" }]])(
  "a key with no usable models stays unverified (%j)",
  async (data) => {
    expect(
      (
        await checkNativeProviderKey(
          "codex",
          { OPENAI_API_KEY: "private-key" },
          { request: async () => ({ status: 200, body: JSON.stringify({ data }) }) },
        )
      ).auth,
    ).toBe("unknown");
  },
);

test("a custom public models endpoint cannot verify a Codex profile key", async () => {
  const request = vi.fn(async () => ({ status: 200, body: '{"data":[{"id":"public-model"}]}' }));
  const result = await checkNativeProviderKey(
    "codex",
    { OPENAI_API_KEY: "invalid-key", OPENAI_BASE_URL: "https://custom.example/v1" },
    { request },
  );
  expect(result.auth).toBe("unknown");
  expect(request).not.toHaveBeenCalled();
});

test.each([401, 403, 429, 500])(
  "%s never marks a key authenticated or exposes response content",
  async (status) => {
    const result = await checkNativeProviderKey(
      "codex",
      { OPENAI_API_KEY: "private-key" },
      { request: async () => ({ status, body: "private-key private provider output" }) },
    );
    expect(result.auth).toBe(status === 401 || status === 403 ? "required" : "unknown");
    expect(JSON.stringify(result)).not.toContain("private-key");
  },
);

test("invalid keys, malformed replies and transport errors fail without secret disclosure", async () => {
  const request = vi.fn(async () => ({ status: 200, body: "invalid" }));
  expect(
    (await checkNativeProviderKey("codex", { OPENAI_API_KEY: "private\nkey" }, { request })).auth,
  ).toBe("required");
  expect(request).not.toHaveBeenCalled();
  expect(
    (await checkNativeProviderKey("codex", { OPENAI_API_KEY: "private-key" }, { request })).auth,
  ).toBe("unknown");
  request.mockRejectedValue(new Error("private-key connection details"));
  expect(
    JSON.stringify(
      await checkNativeProviderKey("codex", { OPENAI_API_KEY: "private-key" }, { request }),
    ),
  ).not.toContain("private-key");
});
