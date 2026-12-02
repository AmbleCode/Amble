import { afterEach, describe, expect, it, vi } from "vitest";
import {
  completeCompatibleRemoteInference,
  LOCAL_IDLE_TIMEOUT_MS,
  LOCAL_OVERALL_TIMEOUT_MS,
  MAX_STREAM_BYTES,
} from "./remote-inference.js";

const CONTENT_LIMIT = 262_144;

const request = {
  messages: [{ role: "user" as const, content: "hello" }],
  tools: [{ name: "read_file", description: "Read a file", parameters: { type: "object" } }],
};

function stream(...parts: string[]): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const part of parts) controller.enqueue(new TextEncoder().encode(part));
        controller.close();
      },
    }),
  );
}

function chunk(content: string): string {
  return `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
}

const input = {
  baseUrl: "http://127.0.0.1:11434/v1",
  modelId: "qwen3-coder:30b",
  provider: "ollama",
  apiKey: "private-key",
  contextLength: 8192,
  maxContentCharacters: CONTENT_LIMIT,
  request: { messages: request.messages },
  assertAuthorized: vi.fn(),
};

afterEach(() => vi.useRealTimers());

describe("strict JSON tool-data completion", () => {
  const jsonOutput = '{"text":"done","toolCalls":[]}';
  const strictInput = {
    ...input,
    provider: "openai",
    nativeToolCalls: false,
    requireCompleteStop: true,
  };
  const finish = (reason: string | undefined) =>
    `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: reason }] })}\n\n`;

  it("requires successful termination while preserving JSON data and usage", async () => {
    const usage = vi.fn();
    const result = await completeCompatibleRemoteInference({
      ...strictInput,
      reportUsage: usage,
      fetcher: async () =>
        stream(
          chunk(jsonOutput),
          finish("stop"),
          `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 4, completion_tokens: 2 } })}\n\n`,
          "data: [DONE]\n\n",
        ),
    });
    expect(result).toBe(jsonOutput);
    expect(usage).toHaveBeenCalledWith({ inputTokens: 4, outputTokens: 2 });
  });

  it.each([
    { name: "length termination", reason: "length", done: true },
    { name: "missing stop", reason: undefined, done: true },
    { name: "missing DONE", reason: "stop", done: false },
    { name: "native tool termination", reason: "tool_calls", done: true },
    { name: "refusal termination", reason: "content_filter", done: true },
  ])("rejects $name even with a complete JSON object", async ({ reason, done }) => {
    const usage = vi.fn();
    await expect(
      completeCompatibleRemoteInference({
        ...strictInput,
        reportUsage: usage,
        fetcher: async () =>
          stream(chunk(jsonOutput), finish(reason), ...(done ? ["data: [DONE]\n\n"] : [])),
      }),
    ).rejects.toMatchObject({ reason: "invalid-json" });
    expect(usage).not.toHaveBeenCalled();
  });

  it("rejects native tool deltas instead of ignoring them beside JSON output", async () => {
    await expect(
      completeCompatibleRemoteInference({
        ...strictInput,
        fetcher: async () =>
          stream(
            chunk(jsonOutput),
            `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: "native", function: { name: "read_file", arguments: "{}" } }] } }] })}\n\n`,
            finish("stop"),
            "data: [DONE]\n\n",
          ),
      }),
    ).rejects.toMatchObject({ reason: "invalid-json" });
  });

  it.each([
    { refusal: "I cannot comply" },
    { function_call: { name: "read_file", arguments: "{}" } },
  ])(
    "rejects explicit refusal or legacy native-call fields despite valid JSON and stop",
    async (extra) => {
      const data = { text: "", toolCalls: [{ id: "data", name: "read_file", arguments: "{}" }] };
      await expect(
        completeCompatibleRemoteInference({
          ...strictInput,
          fetcher: async () =>
            stream(
              `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(data), ...extra }, finish_reason: "stop" }] })}\n\n`,
              "data: [DONE]\n\n",
            ),
        }),
      ).rejects.toMatchObject({ reason: "invalid-json" });
    },
  );
});

describe("saved OpenAI-compatible remote inference", () => {
  it("keeps tool-free Ollama requests on the existing JSON response format", async () => {
    const fetcher = vi.fn(async () =>
      stream(chunk('{"text":"ok","toolCalls":[]}'), "data: [DONE]\n\n"),
    );
    const result = await completeCompatibleRemoteInference({ ...input, fetcher });
    expect(result).toBe('{"text":"ok","toolCalls":[]}');
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:11434/v1/chat/completions");
    expect(options.headers).toMatchObject({ Authorization: "Bearer private-key" });
    const body = JSON.parse(String(options.body));
    expect(body).toMatchObject({
      model: "qwen3-coder:30b",
      stream: true,
      stream_options: { include_usage: true },
      options: { num_ctx: 8192 },
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "remote_model_output",
          strict: true,
          schema: {
            type: "object",
            required: ["text"],
            additionalProperties: false,
            properties: {
              text: { type: "string", maxLength: 131072 },
              toolCalls: {
                type: "array",
                maxItems: 0,
                items: {
                  type: "object",
                  required: ["id", "name", "arguments"],
                  additionalProperties: false,
                },
              },
            },
          },
        },
      },
    });
    expect(body.response_format.json_schema.schema.properties.toolCalls.maxItems).toBe(0);
    expect(body).not.toHaveProperty("tools");
    expect(body).not.toHaveProperty("temperature");
    expect(body).not.toHaveProperty("max_tokens");
    expect(body.messages[1]).toEqual({ role: "user", content: "hello" });
    expect(body.messages[0].content).toContain("Available tool schemas: []");
    expect(JSON.stringify(body)).not.toContain("private-key");
  });

  it("passes explicit source generation limits including zero temperature", async () => {
    const fetcher = vi.fn(async () =>
      stream(chunk('{"text":"ok","toolCalls":[]}'), "data: [DONE]\n\n"),
    );
    await completeCompatibleRemoteInference({
      ...input,
      provider: "lmstudio",
      temperature: 0,
      maxOutputTokens: 1024,
      fetcher,
    });
    const [, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(options.body))).toMatchObject({ temperature: 0, max_tokens: 1024 });
  });

  it.each(["empty", "omitted"] as const)(
    "constrains tool-free LM Studio %s requests to the transport schema",
    async (tools) => {
      const fetcher = vi.fn(async () =>
        stream(chunk('{"text":"title","toolCalls":[]}'), "data: [DONE]\n\n"),
      );
      expect(
        await completeCompatibleRemoteInference({
          ...input,
          provider: "lmstudio",
          request: { messages: request.messages, ...(tools === "empty" ? { tools: [] } : {}) },
          fetcher,
        }),
      ).toBe('{"text":"title","toolCalls":[]}');
      const [, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
      const body = JSON.parse(String(options.body));
      expect(body.response_format).toMatchObject({
        type: "json_schema",
        json_schema: { strict: true, schema: { properties: { toolCalls: { maxItems: 0 } } } },
      });
      expect(body).not.toHaveProperty("tools");
      expect(body).not.toHaveProperty("options");
    },
  );

  it.each(["empty", "omitted"] as const)(
    "constrains Ollama to no delegated calls when tools are %s",
    async (tools) => {
      const fetcher = vi.fn(async () =>
        stream(chunk('{"text":"ok","toolCalls":[]}'), "data: [DONE]\n\n"),
      );
      await completeCompatibleRemoteInference({
        ...input,
        request: { messages: request.messages, ...(tools === "empty" ? { tools: [] } : {}) },
        fetcher,
      });
      const [, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
      const body = JSON.parse(String(options.body));
      expect(body.response_format.json_schema.schema.properties.toolCalls.maxItems).toBe(0);
      expect(
        body.response_format.json_schema.schema.properties.toolCalls.items.properties.name,
      ).toMatchObject({ minLength: 1, maxLength: 500 });
    },
  );

  it("leaves other compatible providers on the existing prompt-only request", async () => {
    const fetcher = vi.fn(async () =>
      stream(chunk('{"text":"ok","toolCalls":[]}'), "data: [DONE]\n\n"),
    );
    await completeCompatibleRemoteInference({
      ...input,
      provider: "openai",
      baseUrl: "http://127.0.0.1:1234/v1",
      apiKey: undefined,
      request,
      fetcher,
    });
    const [url, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(options.body));
    expect(url).toBe("http://127.0.0.1:1234/v1/chat/completions");
    expect(options.headers).not.toHaveProperty("Authorization");
    expect(body).not.toHaveProperty("response_format");
    expect(body).not.toHaveProperty("options");
    expect(body).not.toHaveProperty("tools");
    expect(body.messages[0].content).toContain("read_file");
  });

  it.each(["ollama", "lmstudio", "llamacpp"])(
    "sends advertised %s functions and assembles interleaved native calls",
    async (provider) => {
      const fetcher = vi.fn(async () =>
        stream(
          `data: ${JSON.stringify({ choices: [{ delta: { content: "Checking files." } }] })}\n\n`,
          `data: ${JSON.stringify({
            choices: [
              {
                delta: {
                  tool_calls: [
                    {
                      index: 1,
                      id: "call_",
                      type: "function",
                      function: { name: "list_", arguments: '{"path":' },
                    },
                    {
                      index: 0,
                      id: "call_a",
                      type: "function",
                      function: { name: "read_", arguments: '{"path":' },
                    },
                  ],
                },
              },
            ],
          })}\n\n`,
          `data: ${JSON.stringify({
            choices: [
              {
                delta: {
                  tool_calls: [
                    { index: 0, function: { name: "file", arguments: '"note.txt"}' } },
                    { index: 1, id: "b", function: { name: "files", arguments: '"."}' } },
                  ],
                },
              },
            ],
          })}\n\n`,
          `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "tool_calls" }] })}\n\n`,
          `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 12, completion_tokens: 4 } })}\n\n`,
          "data: [DONE]\n\n",
        ),
      );
      const reportUsage = vi.fn();
      const previous = {
        messages: [
          { role: "user" as const, content: "Read the first file" },
          {
            role: "assistant" as const,
            content: "",
            toolCalls: [{ id: "previous", name: "read_file", arguments: '{"path":"old.txt"}' }],
          },
          { role: "tool" as const, content: "old contents", toolCallId: "previous" },
          { role: "user" as const, content: "Check two more paths" },
        ],
        tools: [
          request.tools[0],
          { name: "list_files", description: "List files", parameters: { type: "object" } },
        ],
      };
      const result = await completeCompatibleRemoteInference({
        ...input,
        provider,
        request: previous,
        reportUsage,
        fetcher,
      });
      expect(JSON.parse(result)).toEqual({
        text: "Checking files.",
        toolCalls: [
          { id: "call_a", name: "read_file", arguments: '{"path":"note.txt"}' },
          { id: "call_b", name: "list_files", arguments: '{"path":"."}' },
        ],
      });
      expect(reportUsage).toHaveBeenCalledWith({ inputTokens: 12, outputTokens: 4 });
      const [, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
      const body = JSON.parse(String(options.body));
      expect(body).not.toHaveProperty("response_format");
      if (provider !== "ollama") expect(body).not.toHaveProperty("options");
      expect(body.tool_choice).toBe("auto");
      expect(body.tools).toEqual(
        previous.tools.map((tool) => ({ type: "function", function: tool })),
      );
      expect(body.messages).toEqual([
        { role: "user", content: "Read the first file" },
        {
          role: "assistant",
          content: "",
          tool_calls: [
            {
              id: "previous",
              type: "function",
              function: { name: "read_file", arguments: '{"path":"old.txt"}' },
            },
          ],
        },
        { role: "tool", content: "old contents", tool_call_id: "previous" },
        { role: "user", content: "Check two more paths" },
      ]);
    },
  );

  it("honors source-owned tool capability overrides for compatible endpoints", async () => {
    for (const nativeToolCalls of [true, false]) {
      const fetcher = vi.fn(async () =>
        nativeToolCalls
          ? stream(
              chunk("Done"),
              `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\n`,
              "data: [DONE]\n\n",
            )
          : stream(chunk('{"text":"Done","toolCalls":[]}'), "data: [DONE]\n\n"),
      );
      await completeCompatibleRemoteInference({
        ...input,
        provider: "openai",
        nativeToolCalls,
        request,
        fetcher,
      });
      const body = JSON.parse(
        String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body),
      );
      expect(Boolean(body.tools)).toBe(nativeToolCalls);
    }
  });

  it("wraps a native no-call answer as canonical text without inventing a tool", async () => {
    const result = await completeCompatibleRemoteInference({
      ...input,
      request,
      fetcher: async () =>
        stream(
          chunk("Final answer"),
          `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\n`,
          "data: [DONE]\n\n",
        ),
    });
    expect(JSON.parse(result)).toEqual({ text: "Final answer", toolCalls: [] });
  });

  it.each(["", null])("accepts finishing-frame content %s", async (content) => {
    const result = await completeCompatibleRemoteInference({
      ...input,
      request,
      fetcher: async () =>
        stream(
          chunk("Final answer"),
          `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: "stop" }] })}\n\n`,
          "data: [DONE]\n\n",
        ),
    });
    expect(JSON.parse(result)).toEqual({ text: "Final answer", toolCalls: [] });
  });

  it("accepts the last native call fragment in the finishing frame", async () => {
    const result = await completeCompatibleRemoteInference({
      ...input,
      request,
      fetcher: async () =>
        stream(
          `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: "call_a", type: "function", function: { name: "read_", arguments: '{"path":' } }] } }] })}\n\n`,
          `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { name: "file", arguments: '"note.txt"}' } }] }, finish_reason: "tool_calls" }] })}\n\n`,
          "data: [DONE]\n\n",
        ),
    });
    expect(JSON.parse(result)).toEqual({
      text: "",
      toolCalls: [{ id: "call_a", name: "read_file", arguments: '{"path":"note.txt"}' }],
    });
  });

  it.each([
    {
      name: "missing completion marker",
      calls: [{ index: 0, id: "call_a", function: { name: "read_file", arguments: "{}" } }],
      finish: "tool_calls",
      done: false,
    },
    {
      name: "missing finish reason",
      calls: [{ index: 0, id: "call_a", function: { name: "read_file", arguments: "{}" } }],
      finish: undefined,
      done: true,
    },
    {
      name: "truncated finish",
      calls: [{ index: 0, id: "call_a", function: { name: "read_file", arguments: "{}" } }],
      finish: "length",
      done: true,
    },
    {
      name: "duplicate index in a frame",
      calls: [
        { index: 0, id: "call_a", function: { name: "read_file", arguments: "{}" } },
        { index: 0, id: "call_b", function: { name: "read_file", arguments: "{}" } },
      ],
      finish: "tool_calls",
      done: true,
    },
    {
      name: "missing call ID",
      calls: [{ index: 0, function: { name: "read_file", arguments: "{}" } }],
      finish: "tool_calls",
      done: true,
    },
    {
      name: "invalid arguments",
      calls: [{ index: 0, id: "call_a", function: { name: "read_file", arguments: "{" } }],
      finish: "tool_calls",
      done: true,
    },
    {
      name: "invalid index",
      calls: [{ index: 32, id: "call_a", function: { name: "read_file", arguments: "{}" } }],
      finish: "tool_calls",
      done: true,
    },
  ])("rejects native $name without publishing calls", async ({ calls, finish, done }) => {
    const parts = [
      `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: calls } }] })}\n\n`,
      ...(finish
        ? [`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: finish }] })}\n\n`]
        : []),
      ...(done ? ["data: [DONE]\n\n"] : []),
    ];
    await expect(
      completeCompatibleRemoteInference({
        ...input,
        request,
        fetcher: async () => stream(...parts),
      }),
    ).rejects.toMatchObject({ reason: "invalid-json" });
  });

  it("rejects duplicate native IDs and oversized argument streams", async () => {
    const frame = (calls: unknown[]) =>
      `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: calls } }] })}\n\n`;
    const finish = `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "tool_calls" }] })}\n\n`;
    await expect(
      completeCompatibleRemoteInference({
        ...input,
        request,
        fetcher: async () =>
          stream(
            frame([
              { index: 0, id: "same", function: { name: "read_file", arguments: "{}" } },
              { index: 1, id: "same", function: { name: "read_file", arguments: "{}" } },
            ]),
            finish,
            "data: [DONE]\n\n",
          ),
      }),
    ).rejects.toMatchObject({ reason: "invalid-json" });
    await expect(
      completeCompatibleRemoteInference({
        ...input,
        request,
        fetcher: async () =>
          stream(
            frame([
              {
                index: 0,
                id: "call_a",
                function: { name: "read_file", arguments: "x".repeat(131_073) },
              },
            ]),
            finish,
            "data: [DONE]\n\n",
          ),
      }),
    ).rejects.toMatchObject({ reason: "output-too-large" });
  });

  it.each(["after-finish", "after-done"] as const)(
    "rejects native content and calls %s in the same reader chunk",
    async (position) => {
      const finish = `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "tool_calls" }] })}\n\n`;
      const call = `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: "late", function: { name: "read_file", arguments: "{}" } }] } }] })}\n\n`;
      const initial = `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: "first", function: { name: "read_file", arguments: "{}" } }] } }] })}\n\n`;
      const body =
        position === "after-finish"
          ? initial + finish + call + "data: [DONE]\n\n"
          : initial + finish + "data: [DONE]\n\n" + call;
      await expect(
        completeCompatibleRemoteInference({ ...input, request, fetcher: async () => stream(body) }),
      ).rejects.toMatchObject({ reason: "invalid-json" });
    },
  );

  it("does not downgrade or retry a rejected Ollama schema request", async () => {
    const fetcher = vi.fn(
      async () => new Response('{"error":"private provider detail"}', { status: 400 }),
    );
    await expect(completeCompatibleRemoteInference({ ...input, fetcher })).rejects.toMatchObject({
      message: "COMPATIBLE_INFERENCE_FAILED",
    });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("reports only valid provider counts from the final usage chunk", async () => {
    const reportUsage = vi.fn();
    const content = chunk('{"text":"ok","toolCalls":[]}');
    const usage = (value: unknown) => `data: ${JSON.stringify({ choices: [], usage: value })}\n\n`;
    const complete = (parts: string[]) =>
      completeCompatibleRemoteInference({
        ...input,
        reportUsage,
        fetcher: async () => stream(content, ...parts, "data: [DONE]\n\n"),
      });
    await expect(complete([usage({ prompt_tokens: 17, completion_tokens: 4 })])).resolves.toContain(
      '"text":"ok"',
    );
    expect(reportUsage).toHaveBeenLastCalledWith({ inputTokens: 17, outputTokens: 4 });
    reportUsage.mockClear();
    await complete([usage({ prompt_tokens: -1, completion_tokens: "4" })]);
    expect(reportUsage).not.toHaveBeenCalled();
    await complete([]);
    expect(reportUsage).not.toHaveBeenCalled();
  });

  it("aborts the HTTP request when the caller cancels", async () => {
    const controller = new AbortController();
    let httpSignal: AbortSignal | undefined;
    const fetcher = vi.fn((_url: string, options: RequestInit) => {
      httpSignal = options.signal as AbortSignal;
      return new Promise<Response>(() => undefined);
    });
    const pending = completeCompatibleRemoteInference({
      ...input,
      signal: controller.signal,
      fetcher,
    });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ message: "COMPATIBLE_INFERENCE_FAILED" });
    expect(httpSignal?.aborted).toBe(true);
  });

  it("bounds the whole request, including cold loading", async () => {
    vi.useFakeTimers();
    let httpSignal: AbortSignal | undefined;
    const pending = completeCompatibleRemoteInference({
      ...input,
      fetcher: async (_url, options) => {
        httpSignal = options?.signal as AbortSignal;
        return new Promise<Response>(() => undefined);
      },
    });
    const rejected = expect(pending).rejects.toMatchObject({ reason: "timeout" });
    await vi.advanceTimersByTimeAsync(LOCAL_OVERALL_TIMEOUT_MS);
    await rejected;
    expect(httpSignal?.aborted).toBe(true);
  });

  it("resets the idle bound for every chunk after output starts", async () => {
    vi.useFakeTimers();
    let push!: (part: string) => void;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        push = (part) => controller.enqueue(new TextEncoder().encode(part));
      },
    });
    const pending = completeCompatibleRemoteInference({
      ...input,
      fetcher: async () => new Response(body),
    });
    push(chunk("{"));
    await vi.advanceTimersByTimeAsync(LOCAL_IDLE_TIMEOUT_MS - 1);
    push(chunk('"text":'));
    await vi.advanceTimersByTimeAsync(LOCAL_IDLE_TIMEOUT_MS - 1);
    const rejected = expect(pending).rejects.toMatchObject({ reason: "timeout" });
    await vi.advanceTimersByTimeAsync(LOCAL_IDLE_TIMEOUT_MS);
    await rejected;
  });

  it("classifies malformed and oversized streams without exposing their content", async () => {
    await expect(
      completeCompatibleRemoteInference({
        ...input,
        fetcher: async () => stream("data: token=secret\n\n"),
      }),
    ).rejects.toMatchObject({ reason: "invalid-json", message: "COMPATIBLE_INFERENCE_FAILED" });
    await expect(
      completeCompatibleRemoteInference({
        ...input,
        fetcher: async () => stream(chunk("x".repeat(CONTENT_LIMIT + 1))),
      }),
    ).rejects.toMatchObject({ reason: "output-too-large", message: "COMPATIBLE_INFERENCE_FAILED" });
  });

  it("accepts 5,000 small content deltas despite their SSE framing exceeding 262 KB", async () => {
    const output = `{"text":"${"x".repeat(5_000)}"}`;
    const frames = [...output].map(
      (content) =>
        `data: ${JSON.stringify({ id: "chatcmpl-test", object: "chat.completion.chunk", choices: [{ index: 0, delta: { content } }] })}\n\n`,
    );
    expect(new TextEncoder().encode(frames.join("")).byteLength).toBeGreaterThan(262_144);
    await expect(
      completeCompatibleRemoteInference({
        ...input,
        fetcher: async () => stream(...frames, "data: [DONE]\n\n"),
      }),
    ).resolves.toBe(output);
  });

  it("bounds raw stream bytes independently of content", async () => {
    const reasoning = "r".repeat(MAX_STREAM_BYTES);
    const frame = `data: ${JSON.stringify({ choices: [{ delta: { reasoning } }] })}\n\n`;
    await expect(
      completeCompatibleRemoteInference({ ...input, fetcher: async () => stream(frame) }),
    ).rejects.toMatchObject({ reason: "output-too-large" });
  });

  it("ignores reasoning fields and keeps the stream alive through 25-second thinking gaps", async () => {
    vi.useFakeTimers();
    let push!: (part: string) => void;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        push = (part) => controller.enqueue(new TextEncoder().encode(part));
      },
    });
    const pending = completeCompatibleRemoteInference({
      ...input,
      fetcher: async () => new Response(body),
    });
    const delta = (value: Record<string, string>) =>
      `data: ${JSON.stringify({ choices: [{ delta: value }] })}\n\n`;
    push(delta({ reasoning: "private thought" }));
    await vi.advanceTimersByTimeAsync(25_000);
    push(delta({ reasoning_content: "more private thought" }));
    await vi.advanceTimersByTimeAsync(25_000);
    push(delta({ content: '{"text":"ok"}' }));
    push("data: [DONE]\n\n");
    await expect(pending).resolves.toBe('{"text":"ok"}');
  });

  it("stops when authorization is revoked between chunks", async () => {
    let allowed = true;
    let checks = 0;
    const assertAuthorized = () => {
      checks++;
      if (!allowed) throw new Error("secret grant detail");
    };
    let push!: (part: string) => void;
    const fetcher = vi.fn(async () => {
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            push = (part) => controller.enqueue(new TextEncoder().encode(part));
          },
        }),
      );
    });
    const pending = completeCompatibleRemoteInference({ ...input, assertAuthorized, fetcher });
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    push(chunk('{"text":'));
    await vi.waitFor(() => expect(checks).toBeGreaterThan(2));
    allowed = false;
    push(chunk('"late"}'));
    await expect(pending).rejects.toMatchObject({ message: "COMPATIBLE_INFERENCE_FAILED" });
  });
});
