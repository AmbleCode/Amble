import { describe, expect, test, vi } from "vitest";
import {
  connectLocalModels,
  discoverLocalModels,
  inspectLocalModel,
  normalizeLocalModelConnection,
} from "./index.js";

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}
const route = (fn: (url: string, init?: RequestInit) => Response | Promise<Response>) =>
  vi.fn(async (input: string | URL, init?: RequestInit) => fn(String(input), init));

describe("local model discovery adapters", () => {
  test("discovers fixed loopback defaults concurrently", async () => {
    let active = 0;
    let peak = 0;
    const fetcher = route(async (url) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active--;
      if (url.endsWith(":11434/api/tags"))
        return json({ models: [{ name: "qwen2.5-coder:7b", size: 42 }] });
      if (url.endsWith(":1234/api/v1/models"))
        return json({
          models: [
            {
              key: "lm-key",
              type: "llm",
              display_name: "LM Key",
              loaded_instances: [{ id: "lm-key" }],
              capabilities: { vision: true, trained_for_tool_use: true },
            },
          ],
        });
      if (url.endsWith(":1234/v1/models")) return json({ data: [{ id: "lm-key" }] });
      if (url.endsWith(":8080/v1/models"))
        return json({ data: [{ id: "llama-id" }] }, 200, { server: "llama.cpp" });
      if (url.endsWith(":8000/v1/models")) return json({ data: [{ id: "generic-id" }] });
      return json({});
    });
    const result = await discoverLocalModels({ fetch: fetcher, timeoutMs: 1000 });
    expect(result.models.map((model) => model.modelId)).toEqual(
      expect.arrayContaining(["qwen2.5-coder:7b", "lm-key", "llama-id", "generic-id"]),
    );
    expect(peak).toBeGreaterThan(1);
  });

  test("Ollama show is selected inspection only and rejects remote metadata", async () => {
    const fetcher = route((url) => {
      if (url.endsWith("/api/tags")) return json({ models: [{ name: "local" }] });
      if (url.endsWith("/api/show"))
        return json({
          remote_host: "cloud",
          details: { quantization_level: "Q4" },
          capabilities: ["embedding"],
        });
      throw new Error(`unexpected ${url}`);
    });
    const discovered = await connectLocalModels(
      { address: "http://127.0.0.1:11434", provider: "ollama" },
      { fetch: fetcher },
    );
    expect(discovered.models[0].capabilities).toEqual({});
    expect(
      fetcher.mock.calls.filter(([input]) => String(input).endsWith("/api/show")),
    ).toHaveLength(0);
    const inspected = await inspectLocalModel(
      { address: "http://127.0.0.1:11434", provider: "ollama" },
      "local",
      { fetch: fetcher },
    );
    expect(inspected.status).toBe("error");
    expect(inspected.diagnostic?.code).toBe("LOCAL_MODEL_REMOTE_MODEL");
  });

  test("Ollama capabilities distinguish completion/tools from embedding-only", async () => {
    const fetcher = route((url) =>
      url.endsWith("/api/tags")
        ? json({ models: [{ name: "local" }] })
        : json({ capabilities: ["completion", "tools"] }),
    );
    const inspected = await inspectLocalModel(
      { address: "http://127.0.0.1:11434", provider: "ollama" },
      "local",
      { fetch: fetcher },
    );
    expect(inspected.capabilities).toMatchObject({ text: true, tools: true });
    const embedding = await inspectLocalModel(
      { address: "http://127.0.0.1:11434", provider: "ollama" },
      "local",
      {
        fetch: route((url) =>
          url.endsWith("/api/tags")
            ? json({ models: [{ name: "local" }] })
            : json({ capabilities: ["embedding"] }),
        ),
      },
    );
    expect(embedding.capabilities.text).not.toBe(true);
  });

  test("native LM Studio metadata is required; generic services stay generic", async () => {
    const lm = await connectLocalModels(
      { address: "http://127.0.0.1:1234", provider: "lmstudio" },
      {
        fetch: route((url) =>
          url.includes("/api/v1/models")
            ? json({
                models: [
                  {
                    key: "q4",
                    type: "llm",
                    display_name: "Q4",
                    loaded_instances: [{ id: "q4" }],
                    capabilities: { vision: true, trained_for_tool_use: true },
                  },
                ],
              })
            : json({ data: [{ id: "q4" }] }),
        ),
      },
    );
    expect(lm.models[0]).toMatchObject({
      modelId: "q4",
      loaded: true,
      capabilities: { vision: true, tools: true },
      baseUrl: "http://127.0.0.1:1234/v1",
    });
    const generic = await connectLocalModels(
      { address: "http://127.0.0.1:1234" },
      {
        fetch: route((url) =>
          url.endsWith("/v1/models") ? json({ data: [{ id: "generic" }] }) : json({}, 404),
        ),
      },
    );
    expect(generic.models[0]?.provider).toBe("openai");
  });

  test("llama.cpp uses exact catalog IDs", async () => {
    const result = await connectLocalModels(
      { address: "http://127.0.0.1:8080", provider: "llamacpp" },
      {
        fetch: route((url) =>
          url.endsWith("/v1/models")
            ? json({ data: [{ id: "exact-id" }] }, 200, { server: "llama.cpp" })
            : json({ model_path: "C:\\secret\\weights.gguf" }),
        ),
      },
    );
    expect(result.models[0]).toMatchObject({
      modelId: "exact-id",
      provider: "llamacpp",
      baseUrl: "http://127.0.0.1:8080/v1",
    });
  });

  test("manual no-discovery inspection validates one token, inventory misses stay missing", async () => {
    const inferred = await inspectLocalModel(
      { address: "https://models.example", provider: "openai" },
      "manual",
      {
        fetch: route((url) =>
          url.endsWith("/v1/models")
            ? json({}, 404)
            : json({ choices: [{ message: { content: "ok" } }] }),
        ),
      },
    );
    expect(inferred.status).toBe("ready");
    const missing = await inspectLocalModel(
      { address: "https://models.example", provider: "openai" },
      "missing",
      {
        fetch: route((url) =>
          url.endsWith("/v1/models")
            ? json({ data: [{ id: "other" }] })
            : json({ choices: [{ message: { content: "bad" } }] }),
        ),
      },
    );
    expect(missing.status).toBe("missing");
  });

  test("rejects malformed catalogs, auth failures, and invalid inference", async () => {
    const malformed = await connectLocalModels(
      { address: "https://models.example", provider: "openai" },
      { fetch: route(() => json({})) },
    );
    expect(malformed.servers[0].status).toBe("discovery-unavailable");
    const forbidden = await connectLocalModels(
      { address: "https://models.example", provider: "openai" },
      { fetch: route(() => json({ error: "secret" }, 403)) },
    );
    expect(forbidden.servers[0].status).toBe("authentication-required");
    expect(forbidden.servers[0].diagnostic?.details).toBe("HTTP 403");
    const invalid = await inspectLocalModel(
      { address: "https://models.example", provider: "openai" },
      "x",
      {
        inference: true,
        fetch: route((url) =>
          url.endsWith("/v1/models")
            ? json({ data: [{ id: "x" }] })
            : new Response("<html>ok</html>", { status: 200 }),
        ),
      },
    );
    expect(invalid.status).toBe("error");
  });

  test("rejects credentials and query-bearing URLs", () => {
    expect(() => normalizeLocalModelConnection({ address: "https://u:p@example.test" })).toThrow(
      /credentials/,
    );
    expect(() =>
      normalizeLocalModelConnection({ address: "https://example.test/v1?token=secret" }),
    ).toThrow(/query/);
  });
  test("classifies IPv6 loopback as computer", () => {
    expect(normalizeLocalModelConnection({ address: "http://[::1]:1234" }).location).toBe(
      "computer",
    );
  });
});
