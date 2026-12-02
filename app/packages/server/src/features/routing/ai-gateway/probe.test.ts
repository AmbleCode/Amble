import { expect, test, vi } from "vitest";
import { AiGatewayProbeResponseSchema } from "@getpaseo/protocol/ai-gateway";
import {
  AI_GATEWAY_MAX_MODELS,
  probeAiGateway,
  resolveAiGatewayBaseUrl,
  type AiGatewayEnvironment,
  type AiGatewayProbeHttpResponse,
} from "./index.js";

interface CapturedRequest {
  url: string;
  headers: Record<string, string>;
  timeoutMs: number;
  maxBytes: number;
}

function fakeEnvironment(respond: (request: CapturedRequest) => AiGatewayProbeHttpResponse): {
  environment: AiGatewayEnvironment;
  requests: CapturedRequest[];
} {
  const requests: CapturedRequest[] = [];
  return {
    requests,
    environment: {
      async request(request) {
        requests.push(request);
        return respond(request);
      },
    },
  };
}

function openAiBody(ids: string[]): string {
  return JSON.stringify({ object: "list", data: ids.map((id) => ({ id, owned_by: "gateway" })) });
}

test("normalizes a gateway root to its /v1 models endpoint", () => {
  expect(resolveAiGatewayBaseUrl("http://127.0.0.1:20128")).toEqual({
    baseUrl: "http://127.0.0.1:20128/v1",
  });
});

test("keeps an explicit /v1 and strips trailing slashes and query", () => {
  expect(resolveAiGatewayBaseUrl("https://gateway.example.com/gateway/v1/?token=x#top")).toEqual({
    baseUrl: "https://gateway.example.com/gateway/v1",
  });
});

test("rejects addresses without an http scheme", () => {
  const result = resolveAiGatewayBaseUrl("ftp://gateway.example.com");
  expect(result).toEqual({
    error: "The gateway address must start with http:// or https://.",
  });
});

test("lists models and omits the auth header when no key is given", async () => {
  const { environment, requests } = fakeEnvironment(() => ({
    status: 200,
    body: openAiBody(["auto", "auto/coding", "oc/kimi-k2"]),
  }));

  const result = await probeAiGateway(environment, { baseUrl: "http://127.0.0.1:20128" });

  expect(result).toEqual({
    status: "reachable",
    resolvedBaseUrl: "http://127.0.0.1:20128/v1",
    models: [
      { id: "auto", ownedBy: "gateway" },
      { id: "auto/coding", ownedBy: "gateway" },
      { id: "oc/kimi-k2", ownedBy: "gateway" },
    ],
    modelsTruncated: false,
    error: null,
  });
  expect(requests[0]?.url).toBe("http://127.0.0.1:20128/v1/models");
  expect(requests[0]?.headers.authorization).toBeUndefined();
});

test("sends the key as a bearer token and de-duplicates model ids", async () => {
  const { environment, requests } = fakeEnvironment(() => ({
    status: 200,
    body: openAiBody(["auto", "auto", "glm/glm-5.2"]),
  }));

  const result = await probeAiGateway(environment, {
    baseUrl: "http://127.0.0.1:20128/v1",
    apiKey: "  secret-key  ",
  });

  expect(result.status).toBe("reachable");
  expect(result.models.map((model) => model.id)).toEqual(["auto", "glm/glm-5.2"]);
  expect(requests[0]?.headers.authorization).toBe("Bearer secret-key");
});

test("reports an unauthorized gateway instead of a generic failure", async () => {
  const { environment } = fakeEnvironment(() => ({ status: 401, body: "" }));
  const result = await probeAiGateway(environment, { baseUrl: "http://127.0.0.1:20128" });
  expect(result.status).toBe("unauthorized");
  expect(result.models).toEqual([]);
  expect(result.error).toContain("rejected the key");
});

test("reports an unreachable gateway when the request fails", async () => {
  const environment: AiGatewayEnvironment = {
    request: vi.fn(async () => {
      throw new Error("connect ECONNREFUSED 127.0.0.1:20128");
    }),
  };
  const result = await probeAiGateway(environment, { baseUrl: "http://127.0.0.1:20128" });
  expect(result.status).toBe("unreachable");
  expect(result.error).toContain("ECONNREFUSED");
});

test("reports an unreachable gateway when the address is not a model list", async () => {
  const { environment } = fakeEnvironment(() => ({ status: 200, body: "<html>hello</html>" }));
  const result = await probeAiGateway(environment, { baseUrl: "http://127.0.0.1:20128" });
  expect(result.status).toBe("unreachable");
  expect(result.error).toContain("OpenAI-compatible model list");
});

test("reports an empty catalog as reachable", async () => {
  const { environment } = fakeEnvironment(() => ({ status: 200, body: openAiBody([]) }));
  const result = await probeAiGateway(environment, { baseUrl: "http://127.0.0.1:20128" });
  expect(result).toEqual({
    status: "reachable",
    resolvedBaseUrl: "http://127.0.0.1:20128/v1",
    models: [],
    modelsTruncated: false,
    error: null,
  });
});

test("caps a huge catalog and flags the truncation", async () => {
  const ids = Array.from({ length: AI_GATEWAY_MAX_MODELS + 5 }, (_value, index) => `m${index}`);
  const { environment } = fakeEnvironment(() => ({ status: 200, body: openAiBody(ids) }));
  const result = await probeAiGateway(environment, { baseUrl: "http://127.0.0.1:20128" });
  expect(result.status).toBe("reachable");
  expect(result.models).toHaveLength(AI_GATEWAY_MAX_MODELS);
  expect(result.modelsTruncated).toBe(true);
});

test("rejects a key that cannot be sent as a header without echoing it", async () => {
  const { environment, requests } = fakeEnvironment(() => ({
    status: 200,
    body: openAiBody(["auto"]),
  }));
  const result = await probeAiGateway(environment, {
    baseUrl: "http://127.0.0.1:20128",
    apiKey: "review-placeholder\nsecond-line",
  });

  expect(result.status).toBe("unreachable");
  expect(result.error).toContain("cannot be sent in a request header");
  expect(result.error).not.toContain("review-placeholder");
  expect(result.error).not.toContain("second-line");
  expect(requests).toHaveLength(0);
});

test("redacts the supplied key from a transport exception", async () => {
  const key = "super-secret-review-key";
  const environment: AiGatewayEnvironment = {
    request: vi.fn(async () => {
      throw new Error(`Headers.append: "Bearer ${key}" is an invalid header value`);
    }),
  };
  const result = await probeAiGateway(environment, {
    baseUrl: "http://127.0.0.1:20128",
    apiKey: key,
  });

  expect(result.status).toBe("unreachable");
  expect(result.error).not.toContain(key);
  expect(result.error).toContain("[redacted]");
});

test("drops model entries that cannot fit the response contract", async () => {
  const { environment } = fakeEnvironment(() => ({
    status: 200,
    body: JSON.stringify({
      data: [
        { id: "x".repeat(501) },
        { id: "auto", owned_by: "o".repeat(201) },
        { id: "auto/fast", owned_by: "combo" },
      ],
    }),
  }));

  const result = await probeAiGateway(environment, { baseUrl: "http://127.0.0.1:20128" });

  expect(result.status).toBe("reachable");
  expect(result.models).toEqual([{ id: "auto/fast", ownedBy: "combo" }]);
});

test("every reply satisfies the shared probe response schema", async () => {
  const { environment } = fakeEnvironment(() => ({
    status: 200,
    body: JSON.stringify({
      data: [{ id: "x".repeat(501) }, { id: "auto", owned_by: "o".repeat(201) }, { id: "auto" }],
    }),
  }));

  const result = await probeAiGateway(environment, { baseUrl: "http://127.0.0.1:20128" });
  const parsed = AiGatewayProbeResponseSchema.safeParse({
    type: "aigateway.probe.response",
    payload: { ...result, requestId: "r-schema" },
  });

  expect(parsed.success).toBe(true);
  expect(result.models).toEqual([{ id: "auto" }]);
});

test("rejects a normalized address that exceeds the response bound", async () => {
  const { environment, requests } = fakeEnvironment(() => ({
    status: 200,
    body: openAiBody(["auto"]),
  }));
  const raw = `http://127.0.0.1:20128/${"a".repeat(1990)}`;

  const result = await probeAiGateway(environment, { baseUrl: raw });

  expect(result.status).toBe("unreachable");
  expect(result.error).toContain("too long");
  expect(requests).toHaveLength(0);
});

test("carries gateway context and capability metadata for the provider", async () => {
  const { environment } = fakeEnvironment(() => ({
    status: 200,
    body: JSON.stringify({
      data: [
        {
          id: "auto/best-vision",
          owned_by: "combo",
          context_length: 1048576,
          max_input_tokens: 1048576,
          max_output_tokens: 384000,
          capabilities: {
            tool_calling: true,
            reasoning: true,
            thinking: true,
            temperature: true,
          },
        },
        { id: "broken-metadata", context_length: -1, max_output_tokens: "many" },
      ],
    }),
  }));

  const result = await probeAiGateway(environment, { baseUrl: "http://127.0.0.1:20128" });

  expect(result.models).toEqual([
    {
      id: "auto/best-vision",
      ownedBy: "combo",
      contextLength: 1048576,
      maxInputTokens: 1048576,
      maxOutputTokens: 384000,
      capabilities: { toolCalling: true, reasoning: true, thinking: true },
    },
    { id: "broken-metadata" },
  ]);
});
