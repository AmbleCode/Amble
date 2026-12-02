import { expect, test, vi } from "vitest";
import {
  completeStoreInference,
  fetchStoreModelIds,
  isStoreEndpointAllowed,
  type StoreInferenceEndpoint,
} from "./index.js";

const endpoint: StoreInferenceEndpoint = {
  kind: "compatible",
  baseUrl: "https://api.groq.com/openai/v1",
  modelPrefix: "groq",
  apiKey: "PRIVATE_KEY",
};
const tools = [
  {
    name: "read_file",
    description: "Read",
    parameters: { type: "object", properties: { path: { type: "string" } } },
  },
];
const request = { messages: [{ role: "user" as const, content: "inspect" }], tools };

test("Store endpoint policy keeps custom local/network servers but withholds known routing and dialect recipients", () => {
  for (const url of [
    "http://localhost:11434/v1",
    "http://127.0.0.1:8080/v1",
    "http://192.168.1.20:1234/v1",
    "https://models.example/v1",
  ])
    expect(isStoreEndpointAllowed(url)).toBe(true);
  for (const url of [
    "https://OPENROUTER.AI.:443/api/v1",
    "https://ai-gateway.vercel.sh/v1",
    "https://router.huggingface.co/v1",
    "https://api.minimax.io/v1",
    "https://token-plan-cn.xiaomimimo.com/v1",
  ])
    expect(isStoreEndpointAllowed(url)).toBe(false);
});

test("a withheld compatible endpoint denies catalogue and completion before HTTP", async () => {
  const input = {
    endpoint: { ...endpoint, baseUrl: "https://openrouter.ai/api/v1", modelPrefix: "local" },
    model: "local/fixture",
    signal: new AbortController().signal,
    assertActive: async () => undefined,
    fetcher: vi.fn<typeof fetch>(),
  };
  await expect(fetchStoreModelIds(input)).rejects.toThrow("SOURCE_FAILED");
  await expect(completeStoreInference({ ...input, request })).rejects.toThrow("SOURCE_FAILED");
  expect(input.fetcher).not.toHaveBeenCalled();
});
function streamed() {
  const frames = [
    {
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id: "call-1",
                type: "function",
                function: { name: "read_", arguments: '{"path":' },
              },
            ],
          },
        },
      ],
    },
    {
      choices: [
        {
          delta: {
            tool_calls: [{ index: 0, function: { name: "file", arguments: '"main.ts"}' } }],
          },
          finish_reason: "tool_calls",
        },
      ],
    },
    { choices: [], usage: { prompt_tokens: 10, completion_tokens: 3 } },
  ];
  return new Response(
    frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join("") + "data: [DONE]\n\n",
  );
}

test("compatible transport preserves fragmented native calls, usage, saved recipient and key", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => streamed());
  const assertActive = vi.fn(async () => undefined);
  const result = await completeStoreInference({
    endpoint,
    model: "groq/fixture",
    signal: new AbortController().signal,
    assertActive,
    request,
    fetcher,
  });
  expect(result).toMatchObject({
    toolCalls: [{ id: "call-1", name: "read_file", arguments: '{"path":"main.ts"}' }],
    usage: { inputTokens: 10, outputTokens: 3 },
  });
  expect(fetcher.mock.calls[0][0]).toBe("https://api.groq.com/openai/v1/chat/completions");
  const init = fetcher.mock.calls[0][1]!;
  expect(init.redirect).toBe("error");
  expect(new Headers(init.headers).get("Authorization")).toBe("Bearer PRIVATE_KEY");
  expect(JSON.parse(String(init.body))).toMatchObject({
    model: "fixture",
    stream: true,
    tool_choice: "auto",
  });
  expect(JSON.stringify(result)).not.toContain("PRIVATE_KEY");
  expect(assertActive.mock.calls.length).toBeGreaterThanOrEqual(3);
});

test("first-party OpenAI reuses its existing no-source-tool transport without storing responses", async () => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({ output_text: JSON.stringify({ text: "answer", toolCalls: [] }) }),
  );
  await completeStoreInference({
    endpoint: {
      ...endpoint,
      kind: "openai",
      baseUrl: "https://api.openai.com/v1",
      modelPrefix: "openai",
    },
    model: "openai/fixture",
    request,
    signal: new AbortController().signal,
    assertActive: async () => undefined,
    fetcher,
  });
  expect(fetcher.mock.calls[0][0]).toBe("https://api.openai.com/v1/responses");
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toMatchObject({
    model: "fixture",
    store: false,
    tools: [],
    tool_choice: "none",
  });
  expect(fetcher.mock.calls[0][1]?.redirect).toBe("error");
});

test("Anthropic translates canonical calls and paired results without executing source tools", async () => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({
      stop_reason: "tool_use",
      content: [
        { type: "text", text: "done" },
        { type: "tool_use", id: "second", name: "read_file", input: { path: "next.ts" } },
      ],
      usage: { input_tokens: 12, output_tokens: 4 },
    }),
  );
  const result = await completeStoreInference({
    endpoint: {
      ...endpoint,
      kind: "anthropic",
      baseUrl: "https://api.anthropic.com/v1",
      modelPrefix: "anthropic",
    },
    model: "anthropic/fixture",
    signal: new AbortController().signal,
    assertActive: async () => undefined,
    fetcher,
    request: {
      tools,
      messages: [
        { role: "system", content: "project instructions" },
        { role: "user", content: "inspect" },
        {
          role: "assistant",
          content: "",
          toolCalls: [{ id: "first", name: "read_file", arguments: '{"path":"main.ts"}' }],
        },
        { role: "tool", toolCallId: "first", content: "approved file result" },
      ],
    },
  });
  const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
  expect(body).toMatchObject({
    model: "fixture",
    system: "project instructions",
    tools: [{ name: "read_file", input_schema: tools[0].parameters }],
  });
  expect(body.messages[1]).toMatchObject({
    role: "assistant",
    content: [{ type: "tool_use", id: "first", input: { path: "main.ts" } }],
  });
  expect(body.messages[2]).toMatchObject({
    role: "user",
    content: [{ type: "tool_result", tool_use_id: "first", content: "approved file result" }],
  });
  expect(new Headers(fetcher.mock.calls[0][1]?.headers).get("x-api-key")).toBe("PRIVATE_KEY");
  expect(result).toMatchObject({
    text: "done",
    toolCalls: [{ id: "second", name: "read_file", arguments: '{"path":"next.ts"}' }],
    usage: { inputTokens: 12, outputTokens: 4 },
  });
});

test("catalogue names are prefixed and checks bracket the authenticated metadata request", async () => {
  const assertActive = vi.fn(async () => undefined);
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({ data: [{ id: "model-1" }, { id: "model-1" }] }),
  );
  expect(
    await fetchStoreModelIds({
      endpoint,
      model: "*",
      signal: new AbortController().signal,
      assertActive,
      fetcher,
    }),
  ).toEqual(["groq/model-1"]);
  expect(fetcher.mock.calls[0][1]?.method).toBe("GET");
  expect(assertActive).toHaveBeenCalledTimes(2);
});

test("denial and wrong vendor reject before network; errors and bodies remain sanitized", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => {
    throw new Error("PRIVATE_KEY at https://private.invalid PRIVATE_PROMPT");
  });
  const input = {
    endpoint,
    model: "groq/fixture",
    request,
    signal: new AbortController().signal,
    assertActive: async () => undefined,
    fetcher,
  };
  await expect(completeStoreInference({ ...input, model: "wrong-vendor/model" })).rejects.toThrow(
    "SOURCE_FAILED",
  );
  await expect(
    completeStoreInference({
      ...input,
      assertActive: async () => {
        throw new Error("denied");
      },
    }),
  ).rejects.toThrow("SOURCE_FAILED");
  expect(fetcher).not.toHaveBeenCalled();
  await expect(completeStoreInference(input)).rejects.toThrow(/^SOURCE_FAILED$/);
});

test("late JSON and compatible output after withdrawal cannot be delivered", async () => {
  let allowed = true;
  const assertActive = async () => {
    if (!allowed) throw new Error("denied");
  };
  const fetcher = vi.fn<typeof fetch>(async () => {
    allowed = false;
    return streamed();
  });
  await expect(
    completeStoreInference({
      endpoint,
      model: "groq/fixture",
      request,
      signal: new AbortController().signal,
      assertActive,
      fetcher,
    }),
  ).rejects.toThrow("SOURCE_FAILED");
});

test.each([
  "max_tokens",
  "stop_sequence",
  "refusal",
  "pause_turn",
  "model_context_window_exceeded",
  undefined,
])("Anthropic %s termination never becomes a completed reply", async (stop_reason) => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({ stop_reason, content: [{ type: "text", text: "partial or refused" }] }),
  );
  await expect(
    completeStoreInference({
      endpoint: {
        ...endpoint,
        kind: "anthropic",
        modelPrefix: "anthropic",
        baseUrl: "https://api.anthropic.com/v1",
      },
      model: "anthropic/fixture",
      request,
      signal: new AbortController().signal,
      assertActive: async () => undefined,
      fetcher,
    }),
  ).rejects.toThrow("SOURCE_FAILED");
});

test.each(["tool_use", "end_turn"])(
  "Anthropic %s must match the returned tool-call shape",
  async (stop_reason) => {
    const content =
      stop_reason === "tool_use"
        ? [{ type: "text", text: "missing call" }]
        : [{ type: "tool_use", id: "call", name: "read_file", input: { path: "main.ts" } }];
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ stop_reason, content }));
    await expect(
      completeStoreInference({
        endpoint: {
          ...endpoint,
          kind: "anthropic",
          modelPrefix: "anthropic",
          baseUrl: "https://api.anthropic.com/v1",
        },
        model: "anthropic/fixture",
        request,
        signal: new AbortController().signal,
        assertActive: async () => undefined,
        fetcher,
      }),
    ).rejects.toThrow("SOURCE_FAILED");
  },
);

test.each(["google", "deepseek"])(
  "%s JSON tool data never emits native history or tool declarations",
  async (provider) => {
    const output = {
      text: "",
      toolCalls: [{ id: "data-call", name: "read_file", arguments: '{"path":"next.ts"}' }],
    };
    const fetcher = vi.fn<typeof fetch>(
      async () =>
        new Response(
          `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(output) }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`,
        ),
    );
    const canonical = {
      tools,
      messages: [
        { role: "user" as const, content: "inspect" },
        {
          role: "assistant" as const,
          content: "",
          toolCalls: [{ id: "prior", name: "read_file", arguments: '{"path":"main.ts"}' }],
        },
        { role: "tool" as const, toolCallId: "prior", content: "file result" },
      ],
    };
    const result = await completeStoreInference({
      endpoint: {
        ...endpoint,
        baseUrl:
          provider === "google"
            ? "https://generativelanguage.googleapis.com/v1beta/openai"
            : "https://api.deepseek.com",
        modelPrefix: provider,
        toolTransport: "native",
        local: {
          provider: "openai",
          modelId: "fixture",
          contextLength: 8192,
          nativeToolCalls: true,
        },
      },
      model: `${provider}/fixture`,
      request: canonical,
      signal: new AbortController().signal,
      assertActive: async () => undefined,
      fetcher,
    });
    expect(result.toolCalls).toEqual(output.toolCalls);
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(body.tools).toBeUndefined();
    expect(body.tool_choice).toBeUndefined();
    expect(body.messages.map((message: { role: string }) => message.role)).toEqual([
      "system",
      "user",
    ]);
    expect(JSON.parse(body.messages[1].content)).toEqual(canonical);
    for (const message of body.messages) {
      expect(message.tool_calls).toBeUndefined();
      expect(message.tool_call_id).toBeUndefined();
      expect(message.reasoning_content).toBeUndefined();
      expect(message.thought_signature).toBeUndefined();
    }
  },
);

test.each(["google", "deepseek"])(
  "%s JSON tool data rejects native signatures and reasoning history before network",
  async (provider) => {
    const fetcher = vi.fn<typeof fetch>();
    const withVendorHistory = {
      ...request,
      messages: request.messages.map((message) => ({
        ...message,
        reasoning_content: "PRIVATE_NATIVE_REASONING",
        thought_signature: "PRIVATE_NATIVE_SIGNATURE",
      })),
    };
    await expect(
      completeStoreInference({
        endpoint: {
          ...endpoint,
          modelPrefix: provider,
          baseUrl:
            provider === "google"
              ? "https://generativelanguage.googleapis.com/v1beta/openai"
              : "https://api.deepseek.com",
          toolTransport: "json-data",
        },
        model: `${provider}/fixture`,
        request: withVendorHistory,
        signal: new AbortController().signal,
        assertActive: async () => undefined,
        fetcher,
      }),
    ).rejects.toThrow("SOURCE_FAILED");
    expect(fetcher).not.toHaveBeenCalled();
  },
);

test.each([
  { name: "length", finish: "length", done: true },
  { name: "missing stop", finish: undefined, done: true },
  { name: "missing DONE", finish: "stop", done: false },
  { name: "refusal", finish: "content_filter", done: true },
  { name: "native tools", finish: "tool_calls", done: true },
])(
  "JSON tool data rejects $name instead of delivering a parsed partial answer",
  async ({ finish, done }) => {
    const fetcher = vi.fn<typeof fetch>(
      async () =>
        new Response(
          `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify({ text: "partial", toolCalls: [] }) }, finish_reason: finish }] })}\n\n${done ? "data: [DONE]\n\n" : ""}`,
        ),
    );
    await expect(
      completeStoreInference({
        endpoint: {
          ...endpoint,
          modelPrefix: "google",
          baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
          toolTransport: "json-data",
        },
        model: "google/fixture",
        request,
        signal: new AbortController().signal,
        assertActive: async () => undefined,
        fetcher,
      }),
    ).rejects.toThrow("SOURCE_FAILED");
  },
);
