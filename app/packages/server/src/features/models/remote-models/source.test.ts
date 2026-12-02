import { describe, expect, it, vi } from "vitest";
import type {
  AgentClient,
  AgentRunResult,
  AgentSession,
  AgentSessionConfig,
  AgentStreamEvent,
} from "../../../server/agent/agent-sdk-types.js";
import {
  completeSourceInference,
  SOURCE_MAX_TEXT,
  SOURCE_TIMEOUT_MS,
  SourceInferenceError,
} from "./source.js";
import {
  CompatibleInferenceError,
  completeCompatibleRemoteInference,
  LOCAL_OVERALL_TIMEOUT_MS,
} from "../../../integrations/openai-compatible/index.js";

const model = { provider: "opencode", id: "deepseek-local", label: "DeepSeek Local" };

function fakeSession(
  finalText: string,
  options: {
    permission?: boolean;
    hold?: boolean;
    provider?: string;
    usage?: { inputTokens?: number; outputTokens?: number };
  } = {},
) {
  let resolveRun: (() => void) | undefined;
  const runPromise = options.hold
    ? new Promise<{
        sessionId: string;
        finalText: string;
        timeline: never[];
        usage?: { inputTokens?: number; outputTokens?: number };
      }>((resolve) => {
        resolveRun = () =>
          resolve({ sessionId: "scratch", finalText, timeline: [], usage: options.usage });
      })
    : Promise.resolve({ sessionId: "scratch", finalText, timeline: [], usage: options.usage });
  const subscribers = new Set<(event: AgentStreamEvent) => void>();
  const session = {
    provider: options.provider ?? "opencode",
    id: "scratch",
    capabilities: {
      supportsStreaming: false,
      supportsSessionPersistence: false,
      supportsDynamicModes: false,
      supportsMcpServers: false,
      supportsReasoningStream: false,
      supportsToolInvocations: false,
    },
    run: vi.fn(async () => {
      if (options.permission) {
        for (const callback of subscribers)
          callback({
            type: "permission_requested",
            provider: options.provider ?? "opencode",
            request: {
              id: "native",
              provider: options.provider ?? "opencode",
              name: "shell",
              kind: "tool",
            },
          });
      }
      return await runPromise;
    }),
    subscribe: vi.fn((callback: (event: AgentStreamEvent) => void) => {
      subscribers.add(callback);
      return () => subscribers.delete(callback);
    }),
    respondToPermission: vi.fn(async () => undefined),
    interrupt: vi.fn(async () => {
      resolveRun?.();
    }),
    close: vi.fn(async () => {
      resolveRun?.();
    }),
  } as unknown as AgentSession;
  return { session, resolveRun: () => resolveRun?.() };
}

function dependencies(
  session: AgentSession,
  overrides: Partial<Parameters<typeof completeSourceInference>[1]> = {},
) {
  const client = {
    provider: "opencode",
    capabilities: session.capabilities,
    createSession: vi.fn(async (_config: AgentSessionConfig) => session),
  } as unknown as AgentClient;
  return {
    getClient: () => client,
    getCatalog: async () => [model],
    getInferenceConfig: () => ({
      isolation: "opencode" as const,
      providerOptions: { permission: "deny" },
    }),
    assertAuthorized: () => undefined,
    ...overrides,
  };
}

describe("remote source inference", () => {
  it("routes a saved local profile directly without creating an OpenCode session", async () => {
    const { session } = fakeSession("{}");
    const deps = dependencies(session, {
      getCatalog: async () => [{ provider: "opencode", id: "local/qwen", label: "Qwen" }],
      getInferenceConfig: () => ({
        isolation: "openai-compatible",
        localModel: {
          baseUrl: "http://127.0.0.1:11434/v1",
          modelId: "qwen",
          provider: "ollama",
          apiKey: "secret-key",
          contextLength: 8192,
        },
      }),
      completeLocalInference: vi.fn(async () => '{"text":"ok","toolCalls":[]}'),
    });
    const result = await completeSourceInference(
      {
        provider: "opencode",
        model: "local/qwen",
        input: { messages: [{ role: "user", content: "hello" }] },
      },
      deps,
    );
    expect(result).toEqual({ text: "ok", toolCalls: [] });
    expect(deps.completeLocalInference).toHaveBeenCalledOnce();
    expect(deps.completeLocalInference).toHaveBeenCalledWith(
      expect.objectContaining({ maxContentCharacters: SOURCE_MAX_TEXT * 2 }),
    );
    expect(deps.getClient("opencode")?.createSession).not.toHaveBeenCalled();
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: "local/other",
          input: { messages: [{ role: "user", content: "hello" }] },
        },
        {
          ...deps,
          getCatalog: async () => [{ provider: "opencode", id: "local/other", label: "Other" }],
        },
      ),
    ).rejects.toMatchObject({ code: "SOURCE_DENIED" });
  });

  it("maps direct stream timeout and parse errors to sanitized source diagnostics", async () => {
    const { session } = fakeSession("{}");
    const base = dependencies(session, {
      getCatalog: async () => [{ provider: "opencode", id: "local/qwen", label: "Qwen" }],
      getInferenceConfig: () => ({
        isolation: "openai-compatible",
        localModel: {
          baseUrl: "http://127.0.0.1:11434/v1",
          modelId: "qwen",
          provider: "ollama",
          contextLength: 8192,
        },
      }),
    });
    for (const [output, reason] of [
      ["invalid", "invalid-json"],
      [JSON.stringify({ text: 17 }), "invalid-schema"],
    ] as const) {
      await expect(
        completeSourceInference(
          {
            provider: "opencode",
            model: "local/qwen",
            input: { messages: [{ role: "user", content: "hi" }] },
          },
          { ...base, completeLocalInference: async () => output },
        ),
      ).rejects.toMatchObject({ code: "SOURCE_FAILED", stage: "output_parse", reason });
    }
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: "local/qwen",
          input: { messages: [{ role: "user", content: "hi" }] },
        },
        {
          ...base,
          completeLocalInference: async () => {
            throw new CompatibleInferenceError("timeout");
          },
        },
      ),
    ).rejects.toMatchObject({ code: "SOURCE_FAILED", stage: "model_turn", reason: "timeout" });
  });

  it.each(["overall", "idle"] as const)(
    "records a %s direct stream timeout at the source boundary",
    async (kind) => {
      vi.useFakeTimers();
      try {
        const { session } = fakeSession("{}");
        let started!: () => void;
        const httpStarted = new Promise<void>((resolve) => {
          started = resolve;
        });
        let push!: (chunk: string) => void;
        const fetcher: typeof fetch = async () => {
          started();
          if (kind === "overall") return new Promise<Response>(() => undefined);
          return new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                push = (chunk) => controller.enqueue(new TextEncoder().encode(chunk));
              },
            }),
          );
        };
        const deps = dependencies(session, {
          getCatalog: async () => [{ provider: "opencode", id: "local/qwen", label: "Qwen" }],
          getInferenceConfig: () => ({
            isolation: "openai-compatible",
            localModel: {
              baseUrl: "http://127.0.0.1:11434/v1",
              modelId: "qwen",
              provider: "ollama",
              contextLength: 8192,
            },
          }),
          completeLocalInference: (input) =>
            completeCompatibleRemoteInference({ ...input, fetcher }),
        });
        const pending = completeSourceInference(
          {
            provider: "opencode",
            model: "local/qwen",
            input: { messages: [{ role: "user", content: "hi" }] },
          },
          deps,
        );
        await httpStarted;
        if (kind === "idle") {
          push(`data: ${JSON.stringify({ choices: [{ delta: { content: "{" } }] })}\n\n`);
          await vi.advanceTimersByTimeAsync(1);
        }
        const rejected = expect(pending).rejects.toMatchObject({
          code: "SOURCE_FAILED",
          stage: "model_turn",
          reason: "timeout",
          message: "SOURCE_FAILED",
        });
        await vi.advanceTimersByTimeAsync(kind === "overall" ? LOCAL_OVERALL_TIMEOUT_MS : 30_000);
        await rejected;
        expect(deps.getClient("opencode")?.createSession).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("uses tool-free Responses for an admitted OpenAI key without starting a Codex agent", async () => {
    const { session } = fakeSession("{}");
    const createSession = vi.fn(async () => session);
    const client = {
      provider: "direct-key-work",
      capabilities: session.capabilities,
      createSession,
    } as unknown as AgentClient;
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            output_text: JSON.stringify({
              text: "",
              toolCalls: [{ id: "call-1", name: "readFile", arguments: '{"path":"x"}' }],
            }),
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", fetcher);
    try {
      const result = await completeSourceInference(
        {
          provider: "direct-key-work",
          model: "gpt",
          input: {
            messages: [{ role: "user", content: "read x" }],
            tools: [{ name: "readFile", description: "Read a file", parameters: {} }],
          },
        },
        dependencies(session, {
          getClient: () => client,
          getCatalog: async () => [{ provider: "direct-key-work", id: "gpt", label: "GPT" }],
          getInferenceConfig: () => ({ isolation: "openai-api", apiKey: "private" }),
        }),
      );
      expect(result.toolCalls?.[0]?.name).toBe("readFile");
      expect(createSession).not.toHaveBeenCalled();
      const request = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body));
      expect(request.tools).toEqual([]);
      expect(request.tool_choice).toBe("none");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("rejects an OpenAI response when host authorization is revoked during inference", async () => {
    const { session } = fakeSession("{}");
    const client = {
      provider: "direct-key-work",
      capabilities: session.capabilities,
      createSession: vi.fn(),
    } as unknown as AgentClient;
    let authorized = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        authorized = false;
        return new Response(
          JSON.stringify({ output_text: JSON.stringify({ text: "late", toolCalls: [] }) }),
          { status: 200 },
        );
      }),
    );
    try {
      await expect(
        completeSourceInference(
          {
            provider: "direct-key-work",
            model: "gpt",
            input: { messages: [{ role: "user", content: "hello" }], tools: [] },
          },
          dependencies(session, {
            getClient: () => client,
            getCatalog: async () => [{ provider: "direct-key-work", id: "gpt", label: "GPT" }],
            getInferenceConfig: () => ({ isolation: "openai-api", apiKey: "private" }),
            assertAuthorized: () => {
              if (!authorized) throw new Error("revoked");
            },
          }),
        ),
      ).rejects.toMatchObject({ code: "SOURCE_DENIED" });
      expect(client.createSession).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it.each(["claude", "codex"] as const)(
    "marks admitted %s source sessions for remote inference",
    async (provider) => {
      const { session } = fakeSession(JSON.stringify({ text: "done", toolCalls: [] }));
      const createSession = vi.fn(async (_config: AgentSessionConfig) => session);
      const client = {
        provider,
        capabilities: session.capabilities,
        createSession,
      } as unknown as AgentClient;
      const deps = dependencies(session, {
        getClient: () => client,
        getCatalog: async () => [{ provider, id: "source-model", label: "Source model" }],
        getInferenceConfig: () => ({ isolation: provider, providerOptions: {} }),
      });
      await expect(
        completeSourceInference(
          {
            provider,
            model: "source-model",
            input: { messages: [{ role: "user", content: "hello" }], tools: [] },
          },
          deps,
        ),
      ).resolves.toEqual({ text: "done", toolCalls: [] });
      expect(createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          provider,
          remoteInference: true,
          mcpServers: {},
          toolPolicy: { preapproved: [] },
        }),
        undefined,
        { persistSession: false },
      );
    },
  );

  it.each(["claude", "codex"] as const)(
    "rejects %s source options that could widen access",
    async (provider) => {
      const { session } = fakeSession("{}");
      const deps = dependencies(session, {
        getClient: () =>
          ({
            provider,
            capabilities: session.capabilities,
            createSession: vi.fn(),
          }) as unknown as AgentClient,
        getCatalog: async () => [{ provider, id: "source-model", label: "Source model" }],
        getInferenceConfig: () => ({
          isolation: provider,
          providerOptions: { allowedTools: ["Bash"] },
        }),
      });
      await expect(
        completeSourceInference(
          {
            provider,
            model: "source-model",
            input: { messages: [{ role: "user", content: "hello" }], tools: [] },
          },
          deps,
        ),
      ).rejects.toMatchObject({ code: "SOURCE_DENIED" });
    },
  );

  it("denies and interrupts any unexpected Claude native tool request", async () => {
    const { session } = fakeSession(JSON.stringify({ text: "late", toolCalls: [] }), {
      provider: "claude",
      permission: true,
      hold: true,
    });
    const client = {
      provider: "claude",
      capabilities: session.capabilities,
      createSession: vi.fn(async () => session),
    } as unknown as AgentClient;
    const deps = dependencies(session, {
      getClient: () => client,
      getCatalog: async () => [{ provider: "claude", id: "sonnet", label: "Sonnet" }],
      getInferenceConfig: () => ({ isolation: "claude", providerOptions: {} }),
    });
    await expect(
      completeSourceInference(
        {
          provider: "claude",
          model: "sonnet",
          input: { messages: [{ role: "user", content: "hello" }], tools: [] },
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: "SOURCE_DENIED" });
    expect(session.respondToPermission).toHaveBeenCalledWith("native", {
      behavior: "deny",
      interrupt: true,
    });
    expect(session.interrupt).toHaveBeenCalledOnce();
    expect(session.close).toHaveBeenCalledOnce();
    expect(session.run).toHaveBeenCalledOnce();
  });

  it("reports native provider usage only when returned by the session", async () => {
    const withUsage = fakeSession(JSON.stringify({ text: "done" }), {
      usage: { inputTokens: 12, outputTokens: 4 },
    });
    const reported: { inputTokens?: number; outputTokens?: number }[] = [];
    const request = {
      provider: "opencode",
      model: "deepseek-local",
      input: { messages: [{ role: "user" as const, content: "hello" }] },
    };
    await completeSourceInference(
      request,
      dependencies(withUsage.session, {
        reportUsage: (usage) => reported.push(usage),
      }),
    );
    expect(reported).toEqual([{ inputTokens: 12, outputTokens: 4 }]);
    const withoutUsage = fakeSession(JSON.stringify({ text: "done" }));
    await completeSourceInference(
      request,
      dependencies(withoutUsage.session, {
        reportUsage: (usage) => reported.push(usage),
      }),
    );
    expect(reported).toHaveLength(1);
  });

  it("does not retry a valid output when usage reporting fails", async () => {
    const { session } = fakeSession(JSON.stringify({ text: "done" }), {
      usage: { inputTokens: 2 },
    });
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "hi" }] },
        },
        dependencies(session, {
          reportUsage: () => {
            throw new SourceInferenceError("SOURCE_FAILED", "output_parse", "invalid-json");
          },
        }),
      ),
    ).rejects.toMatchObject({ code: "SOURCE_FAILED", reason: "invalid-json" });
    expect(session.run).toHaveBeenCalledOnce();
  });

  it.each(["rejected private response", '{"text":17}'])(
    "corrects one malformed OpenCode answer in the same confined session (%s)",
    async (rejectedText) => {
      const { session } = fakeSession("unused");
      const run = vi.mocked(session.run);
      run.mockResolvedValueOnce({
        sessionId: "scratch",
        finalText: rejectedText,
        timeline: [],
        usage: { inputTokens: 12, outputTokens: 4 },
      });
      run.mockResolvedValueOnce({
        sessionId: "scratch",
        finalText: JSON.stringify({ text: "answer", toolCalls: [] }),
        timeline: [],
        usage: { inputTokens: 5, outputTokens: 6 },
      });
      const reported: { inputTokens?: number; outputTokens?: number }[] = [];
      const deps = dependencies(session, { reportUsage: (usage) => reported.push(usage) });
      await expect(
        completeSourceInference(
          {
            provider: "opencode",
            model: model.id,
            input: { messages: [{ role: "user", content: "answer this" }], tools: [] },
          },
          deps,
        ),
      ).resolves.toEqual({ text: "answer", toolCalls: [] });
      expect(deps.getClient("opencode")?.createSession).toHaveBeenCalledOnce();
      expect(session.close).toHaveBeenCalledOnce();
      expect(run).toHaveBeenCalledTimes(2);
      const [initialPrompt, initialOptions] = run.mock.calls[0]!;
      const [correctionPrompt, correctionOptions] = run.mock.calls[1]!;
      expect(initialPrompt).toContain("answer this");
      expect(correctionPrompt).toContain("same response shape described in the Request envelope");
      expect(correctionPrompt).not.toContain(rejectedText);
      expect(correctionOptions?.outputSchema).toBe(initialOptions?.outputSchema);
      expect(correctionOptions?.assertCanRun).toBe(initialOptions?.assertCanRun);
      expect(reported).toEqual([{ inputTokens: 17, outputTokens: 10 }]);
    },
  );

  it("keeps absent and overflowing corrected usage fields absent", async () => {
    const { session } = fakeSession("unused");
    const run = vi.mocked(session.run);
    run.mockResolvedValueOnce({
      sessionId: "scratch",
      finalText: "not JSON",
      timeline: [],
      usage: { inputTokens: Number.MAX_SAFE_INTEGER, outputTokens: 4 },
    });
    run.mockResolvedValueOnce({
      sessionId: "scratch",
      finalText: JSON.stringify({ text: "done" }),
      timeline: [],
      usage: { inputTokens: 1 },
    });
    const reported = vi.fn();
    await completeSourceInference(
      {
        provider: "opencode",
        model: model.id,
        input: { messages: [{ role: "user", content: "hi" }] },
      },
      dependencies(session, { reportUsage: reported }),
    );
    expect(reported).not.toHaveBeenCalled();
  });

  it.each(["invalid-json", "invalid-schema"] as const)(
    "fails honestly after one unsuccessful %s correction",
    async (reason) => {
      const { session } = fakeSession(reason === "invalid-json" ? "not JSON" : '{"text":17}');
      await expect(
        completeSourceInference(
          {
            provider: "opencode",
            model: model.id,
            input: { messages: [{ role: "user", content: "hi" }] },
          },
          dependencies(session),
        ),
      ).rejects.toMatchObject({ code: "SOURCE_FAILED", stage: "output_parse", reason });
      expect(session.run).toHaveBeenCalledTimes(2);
      expect(session.close).toHaveBeenCalledOnce();
    },
  );

  it("does not correct a malformed response from another native adapter", async () => {
    const { session } = fakeSession("not JSON");
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "hi" }] },
        },
        dependencies(session, {
          getInferenceConfig: () => ({ isolation: "claude", providerOptions: {} }),
        }),
      ),
    ).rejects.toMatchObject({ reason: "invalid-json" });
    expect(session.run).toHaveBeenCalledOnce();
  });

  it("does not correct after the source grant is revoked", async () => {
    const { session } = fakeSession("not JSON");
    let revoked = false;
    vi.mocked(session.run).mockImplementationOnce(async () => {
      revoked = true;
      return { sessionId: "scratch", finalText: "not JSON", timeline: [] };
    });
    const deps = dependencies(session, {
      assertAuthorized: () => {
        if (revoked) throw new Error("revoked");
      },
    });
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "hi" }] },
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: "SOURCE_DENIED" });
    expect(session.run).toHaveBeenCalledOnce();
  });

  it("cancels during the correction without accepting its late output", async () => {
    const { session } = fakeSession("unused");
    const controller = new AbortController();
    const reported = vi.fn();
    const run = vi.mocked(session.run);
    run.mockResolvedValueOnce({ sessionId: "scratch", finalText: "not JSON", timeline: [] });
    let resolveSecond!: (result: AgentRunResult) => void;
    run.mockImplementationOnce(
      () =>
        new Promise<AgentRunResult>((resolve) => {
          resolveSecond = resolve;
        }),
    );
    const pending = completeSourceInference(
      {
        provider: "opencode",
        model: model.id,
        input: { messages: [{ role: "user", content: "hi" }] },
        signal: controller.signal,
      },
      dependencies(session, { reportUsage: reported }),
    );
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: "SOURCE_CANCELED" });
    resolveSecond({
      sessionId: "scratch",
      finalText: JSON.stringify({ text: "late", toolCalls: [] }),
      timeline: [],
      usage: { inputTokens: 1, outputTokens: 1 },
    });
    await Promise.resolve();
    expect(reported).not.toHaveBeenCalled();
    expect(session.interrupt).toHaveBeenCalled();
    expect(session.close).toHaveBeenCalledOnce();
  });

  it("shares the original 120-second model deadline with the correction", async () => {
    vi.useFakeTimers();
    try {
      const { session } = fakeSession("unused");
      const run = vi.mocked(session.run);
      const firstResult = { sessionId: "scratch", finalText: "not JSON", timeline: [] };
      run.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            setTimeout(resolve, SOURCE_TIMEOUT_MS - 1_000, firstResult);
          }),
      );
      run.mockImplementationOnce(() => new Promise(() => undefined));
      const pending = completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "hi" }] },
        },
        dependencies(session),
      );
      await vi.waitFor(() => expect(run).toHaveBeenCalledOnce());
      await vi.advanceTimersByTimeAsync(SOURCE_TIMEOUT_MS - 1_000);
      expect(run).toHaveBeenCalledTimes(2);
      const rejected = expect(pending).rejects.toMatchObject({
        code: "SOURCE_FAILED",
        stage: "model_turn",
      });
      await vi.advanceTimersByTimeAsync(1_000);
      await rejected;
      expect(session.interrupt).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not correct a timed-out first turn", async () => {
    vi.useFakeTimers();
    try {
      const { session } = fakeSession("unused");
      vi.mocked(session.run).mockImplementationOnce(() => new Promise(() => undefined));
      const pending = completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "hi" }] },
        },
        dependencies(session),
      );
      await vi.waitFor(() => expect(session.run).toHaveBeenCalledOnce());
      const rejected = expect(pending).rejects.toMatchObject({
        code: "SOURCE_FAILED",
        stage: "model_turn",
      });
      await vi.advanceTimersByTimeAsync(SOURCE_TIMEOUT_MS);
      await rejected;
      expect(session.run).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("returns only bounded structured text and tool calls from a fresh session", async () => {
    const { session } = fakeSession(
      JSON.stringify({
        text: "ok",
        toolCalls: [{ id: "1", name: "search", arguments: '{"q":"x"}' }],
      }),
    );
    const result = await completeSourceInference(
      {
        provider: "opencode",
        model: model.id,
        input: { messages: [{ role: "user", content: "hello" }], tools: [] },
      },
      dependencies(session),
    );
    expect(result).toEqual({
      text: "ok",
      toolCalls: [{ id: "1", name: "search", arguments: '{"q":"x"}' }],
    });
    expect(session.close).toHaveBeenCalledOnce();
    expect(session.run).toHaveBeenCalledOnce();
  });

  it("continues an embedded tool-result conversation with OpenCode's inline JSON contract", async () => {
    const marker = "fixture-marker-value";
    const messages = [
      { role: "user" as const, content: "Reply with only the file's marker." },
      {
        role: "assistant" as const,
        content: "Reading the file.",
        toolCalls: [{ id: "call-1", name: "read_file", arguments: '{"path":"marker.txt"}' }],
      },
      { role: "tool" as const, content: `${marker}\n`, toolCallId: "call-1" },
    ];
    const tools = [
      {
        name: "read_file",
        description: "Read a permitted file.",
        parameters: { type: "object", properties: { path: { type: "string" } } },
      },
      {
        name: "grep",
        description: "Search permitted files.",
        parameters: { type: "object" },
      },
      {
        name: "read_file",
        description: "Read a permitted file.",
        parameters: { type: "object" },
      },
    ];
    const { session } = fakeSession(JSON.stringify({ text: marker, toolCalls: [] }));
    const deps = dependencies(session);
    const result = await completeSourceInference(
      {
        provider: "opencode",
        model: model.id,
        input: { messages, tools },
      },
      deps,
    );
    expect(result).toEqual({ text: marker, toolCalls: [] });
    const [prompt, options] = vi.mocked(session.run).mock.calls[0] as [
      string,
      { outputSchema?: unknown },
    ];
    // A native JSON schema makes OpenCode force a tool choice, which thinking
    // models reject. The borrowed OpenCode path uses the inline contract instead.
    expect(options.outputSchema).toBeUndefined();
    expect(prompt).toContain(
      "Return exactly one JSON object matching the response schema. Do not call tools.",
    );
    expect(prompt).toMatch(/"response"\s*:\s*\{/);
    const envelope = JSON.parse(prompt.slice(prompt.indexOf("{")));
    expect(envelope.messages).toEqual(messages);
    expect(envelope.tools).toEqual(tools);
    expect(envelope.response).toMatchObject({ text: "string" });
    // The OpenCode adapter keys its fixed deny-all isolation off this flag, so the
    // source must set it here; without it a caller's grants would apply.
    const client = deps.getClient("opencode") as unknown as {
      createSession: ReturnType<typeof vi.fn>;
    };
    expect(client.createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "opencode",
        remoteInference: true,
        mcpServers: {},
        toolPolicy: { preapproved: [] },
      }),
      undefined,
      { persistSession: false },
    );
  });

  it("sends no native schema to OpenCode when no tools were advertised", async () => {
    const { session } = fakeSession(JSON.stringify({ text: "done", toolCalls: [] }));
    await completeSourceInference(
      {
        provider: "opencode",
        model: model.id,
        input: { messages: [{ role: "user", content: "answer" }], tools: [] },
      },
      dependencies(session),
    );
    const [prompt, options] = vi.mocked(session.run).mock.calls[0] as [
      string,
      { outputSchema?: unknown },
    ];
    expect(options.outputSchema).toBeUndefined();
    expect(prompt).toContain("Do not call tools.");
  });

  it("keeps the prose response shape for adapters with no native schema", async () => {
    // Claude has no outputSchema handling, so its only shape instruction is the
    // inline response object and the original wording.
    const { session } = fakeSession(JSON.stringify({ text: "ok", toolCalls: [] }), {
      provider: "claude",
    });
    const base = dependencies(session, {
      getCatalog: async () => [{ provider: "claude", id: "sonnet", label: "Sonnet" }],
      getInferenceConfig: () => ({ isolation: "claude", providerOptions: {} }),
    });
    const claudeClient = {
      provider: "claude",
      capabilities: session.capabilities,
      createSession: vi.fn(async (_config: AgentSessionConfig) => session),
    } as unknown as AgentClient;
    await completeSourceInference(
      {
        provider: "claude",
        model: "sonnet",
        input: { messages: [{ role: "user", content: "hello" }], tools: [] },
      },
      { ...base, getClient: () => claudeClient },
    );
    const [prompt, options] = vi.mocked(session.run).mock.calls[0] as [
      string,
      { outputSchema?: unknown },
    ];
    expect(options.outputSchema).toBeUndefined();
    expect(prompt).toMatch(/matching the response schema/);
    expect(prompt).toMatch(/"response"\s*:\s*\{/);
  });

  it("denies a native tool request rather than dispatching it", async () => {
    const { session } = fakeSession(
      JSON.stringify({
        text: "",
        toolCalls: [{ id: "1", name: "read_file", arguments: '{"path":"amble-acceptance.txt"}' }],
      }),
      { permission: true },
    );
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "read it" }], tools: [] },
        },
        dependencies(session),
      ),
    ).rejects.toMatchObject({ code: "SOURCE_DENIED", stage: "model_turn" });
    // Isolation is unchanged: a native request is denied, never dispatched.
    expect(session.respondToPermission).toHaveBeenCalledWith(
      "native",
      expect.objectContaining({ behavior: "deny" }),
    );
  });

  it("passes source-owned local model limits only to the ephemeral source session", async () => {
    const { session } = fakeSession(JSON.stringify({ text: "ok", toolCalls: [] }));
    const launchEnv = { OPENCODE_CONFIG_CONTENT: '{"model":"local/qwen"}' };
    const deps = dependencies(session, {
      getInferenceConfig: () => ({
        isolation: "opencode",
        providerOptions: { permission: "deny" },
        launchEnv,
      }),
    });
    await completeSourceInference(
      {
        provider: "opencode",
        model: model.id,
        input: { messages: [{ role: "user", content: "hello" }], tools: [] },
      },
      deps,
    );
    expect(deps.getClient("opencode")?.createSession).toHaveBeenCalledWith(
      expect.objectContaining({ providerOptions: { permission: "deny" }, internal: true }),
      { env: launchEnv },
      { persistSession: false },
    );
  });

  it("rejects recursive providers and models absent from the catalog without creating a session", async () => {
    const { session } = fakeSession("{}");
    const deps = dependencies(session);
    await expect(
      completeSourceInference(
        {
          provider: "remote-provider",
          model: model.id,
          input: { messages: [{ role: "user", content: "" }], tools: [] },
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: "SOURCE_DENIED" });
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: "unlisted",
          input: { messages: [{ role: "user", content: "" }], tools: [] },
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: "SOURCE_DENIED" });
    expect(session.run).not.toHaveBeenCalled();
  });

  it("fails closed when provider native tool confinement cannot be proven", async () => {
    const { session } = fakeSession("{}");
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "" }], tools: [] },
        },
        dependencies(session, { getInferenceConfig: () => null }),
      ),
    ).rejects.toMatchObject({ code: "SOURCE_DENIED" });
    expect(session.close).not.toHaveBeenCalled();
  });

  it("denies native permission requests, interrupts, and closes the scratch session", async () => {
    const { session } = fakeSession(JSON.stringify({ text: "late", toolCalls: [] }), {
      permission: true,
      hold: true,
    });
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "" }], tools: [] },
        },
        dependencies(session),
      ),
    ).rejects.toMatchObject({ code: "SOURCE_DENIED" });
    expect(session.respondToPermission).toHaveBeenCalledWith("native", {
      behavior: "deny",
      interrupt: true,
    });
    expect(session.interrupt).toHaveBeenCalledOnce();
    expect(session.close).toHaveBeenCalledOnce();
  });

  it("closes on caller cancellation and never leaks the provider error", async () => {
    const { session } = fakeSession("{}", { hold: true });
    const controller = new AbortController();
    const promise = completeSourceInference(
      {
        provider: "opencode",
        model: model.id,
        input: { messages: [{ role: "user", content: "" }], tools: [] },
        signal: controller.signal,
      },
      dependencies(session),
    );
    await vi.waitFor(() => expect(session.run).toHaveBeenCalledOnce());
    controller.abort();
    await expect(promise).rejects.toBeInstanceOf(SourceInferenceError);
    await expect(promise).rejects.toMatchObject({
      code: "SOURCE_CANCELED",
      message: "SOURCE_CANCELED",
    });
    expect(session.close).toHaveBeenCalledOnce();
  });

  it("does not create a session when already canceled before admission", async () => {
    const { session } = fakeSession("{}");
    const controller = new AbortController();
    controller.abort();
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "" }], tools: [] },
          signal: controller.signal,
        },
        dependencies(session),
      ),
    ).rejects.toMatchObject({ code: "SOURCE_CANCELED" });
    expect(session.run).not.toHaveBeenCalled();
    expect(session.close).not.toHaveBeenCalled();
  });

  it("does not allocate after cancellation between admission and session creation", async () => {
    const { session } = fakeSession("{}");
    const controller = new AbortController();
    let authorizationChecks = 0;
    const deps = dependencies(session, {
      assertAuthorized: () => {
        authorizationChecks += 1;
        if (authorizationChecks === 2) controller.abort();
      },
    });
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "" }], tools: [] },
          signal: controller.signal,
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: "SOURCE_CANCELED" });
    expect(deps.getClient("opencode")?.createSession).not.toHaveBeenCalled();
    expect(session.run).not.toHaveBeenCalled();
  });

  it("rechecks authorization immediately before allocating the source session", async () => {
    const { session } = fakeSession("{}");
    let checks = 0;
    const deps = dependencies(session, {
      assertAuthorized: () => {
        if (++checks === 3) throw new Error("revoked");
      },
    });
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "" }] },
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: "SOURCE_DENIED" });
    expect(deps.getClient("opencode")?.createSession).not.toHaveBeenCalled();
  });

  it("closes a session that arrives after cancellation during creation", async () => {
    const { session } = fakeSession("{}");
    let resolveCreate!: (value: AgentSession) => void;
    const create = vi.fn(
      () =>
        new Promise<AgentSession>((resolve) => {
          resolveCreate = resolve;
        }),
    );
    const client = {
      provider: "opencode",
      capabilities: session.capabilities,
      createSession: create,
    } as unknown as AgentClient;
    const controller = new AbortController();
    const promise = completeSourceInference(
      {
        provider: "opencode",
        model: model.id,
        input: { messages: [{ role: "user", content: "" }], tools: [] },
        signal: controller.signal,
      },
      dependencies(session, { getClient: () => client }),
    );
    await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
    controller.abort();
    resolveCreate(session);
    await expect(promise).rejects.toMatchObject({ code: "SOURCE_CANCELED" });
    await vi.waitFor(() => expect(session.close).toHaveBeenCalledOnce());
  });

  it("shares source startup errors with credentials redacted", async () => {
    const client = {
      provider: "opencode",
      capabilities: {},
      createSession: vi.fn(async () => {
        throw new Error("token=secret");
      }),
    } as unknown as AgentClient;
    const deps = dependencies(fakeSession("{}").session, { getClient: () => client });
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "" }], tools: [] },
        },
        deps,
      ),
    ).rejects.toMatchObject({
      code: "SOURCE_FAILED",
      stage: "session_start",
      message: "SOURCE_FAILED",
      details: { message: "token=[redacted]" },
    });
  });

  it("keeps the provider's actual limit message for the borrower", async () => {
    const { session } = fakeSession("");
    const message = "You've hit your limit · resets 4am (America/Chicago).";
    vi.mocked(session.run).mockImplementation(async () => {
      vi.mocked(session.subscribe).mock.calls[0]![0]({
        type: "turn_failed",
        provider: "opencode",
        error: message,
        diagnostic: "HTTP 429\nAuthorization: Bearer sensitive",
      });
      throw new Error(message);
    });
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "hi" }] },
        },
        dependencies(session),
      ),
    ).rejects.toMatchObject({
      code: "SOURCE_FAILED",
      stage: "model_turn",
      details: { message, diagnostic: "HTTP 429\nAuthorization: [redacted]" },
    });
    expect(session.run).toHaveBeenCalledOnce();
    expect(session.close).toHaveBeenCalledOnce();
  });

  it("marks invalid model output without recording response text", async () => {
    const session = fakeSession("token=secret and not JSON").session;
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "" }], tools: [] },
        },
        dependencies(session),
      ),
    ).rejects.toMatchObject({
      code: "SOURCE_FAILED",
      stage: "output_parse",
      reason: "invalid-json",
      message: "SOURCE_FAILED",
    });
  });

  it.each([
    { label: "leading inline thought", output: '<think>private reasoning</think>\n{"text":"ok"}' },
    { label: "prose around JSON", output: 'Here is the result: {"text":"ok"}. Done.' },
    { label: "fenced JSON with prose", output: '```json\n{"text":"ok"}\n```' },
  ])("parses bounded structured output with $label", async ({ output }) => {
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "hi" }] },
        },
        dependencies(fakeSession(output).session),
      ),
    ).resolves.toEqual({ text: "ok", toolCalls: [] });
  });

  it.each([
    { label: "empty text", output: "", reason: "empty-output" },
    { label: "empty code fence", output: "```json\n```", reason: "empty-output" },
    { label: "dangling thought", output: "<think>unfinished reasoning", reason: "empty-output" },
    { label: "prose without an object", output: "Here is my answer.", reason: "invalid-json" },
    { label: "oversize text", output: "{" + "x".repeat(262_145) + "}", reason: "output-too-large" },
    { label: "wrong field type", output: '{"text":17}', reason: "invalid-schema" },
    {
      label: "extra sensitive field",
      output: '{"text":"ok","unexpected":"token=secret"}',
      reason: "invalid-schema",
    },
  ] as const)(
    "classifies rejected output without logging content ($label)",
    async ({ output, reason }) => {
      const session = fakeSession(output).session;
      await expect(
        completeSourceInference(
          {
            provider: "opencode",
            model: model.id,
            input: { messages: [{ role: "user", content: "" }], tools: [] },
          },
          dependencies(session),
        ),
      ).rejects.toMatchObject({
        code: "SOURCE_FAILED",
        stage: "output_parse",
        reason,
        message: "SOURCE_FAILED",
      });
      expect(session.run).toHaveBeenCalledTimes(
        reason === "invalid-json" || reason === "invalid-schema" ? 2 : 1,
      );
    },
  );

  it("marks a provider turn failure without recording its raw error", async () => {
    const session = fakeSession("{}").session;
    vi.mocked(session.run).mockRejectedValue(new Error("token=secret"));
    await expect(
      completeSourceInference(
        {
          provider: "opencode",
          model: model.id,
          input: { messages: [{ role: "user", content: "" }], tools: [] },
        },
        dependencies(session),
      ),
    ).rejects.toMatchObject({
      code: "SOURCE_FAILED",
      stage: "model_turn",
      message: "SOURCE_FAILED",
    });
    expect(session.run).toHaveBeenCalledOnce();
  });
});
