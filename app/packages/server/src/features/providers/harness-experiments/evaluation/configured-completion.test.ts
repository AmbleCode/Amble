import { describe, expect, it, vi } from "vitest";
import type {
  AgentClient,
  AgentSession,
  AgentStreamEvent,
} from "../../../../server/agent/agent-sdk-types.js";
import {
  createConfiguredEvaluationCompletion,
  type ConfiguredEvaluationCompletionOptions,
} from "./configured-completion.js";

function fixture(text = JSON.stringify({ text: "answer", toolCalls: [] }), provider = "codex") {
  const listeners = new Set<(event: AgentStreamEvent) => void>();
  const session = {
    provider,
    id: "scratch",
    capabilities: {},
    run: vi.fn(async () => ({
      sessionId: "scratch",
      finalText: text,
      timeline: [],
      usage: { inputTokens: 20, outputTokens: 5 },
    })),
    subscribe: (listener: (event: AgentStreamEvent) => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    interrupt: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    respondToPermission: vi.fn(async () => {}),
  } as unknown as AgentSession;
  const createSession = vi.fn(async () => session);
  const client = { provider, capabilities: {}, createSession } as unknown as AgentClient;
  return { session, client, createSession, listeners };
}
const request = { messages: [{ role: "user" as const, content: "synthetic input" }], tools: [] };
const catalog = [
  {
    provider: "codex",
    id: "gpt-6.1-sol",
    label: "GPT-6.1-Sol",
    thinkingOptions: [{ id: "xhigh", label: "Extra high" }],
  },
];

function configured(
  f: ReturnType<typeof fixture>,
  options: Partial<ConfiguredEvaluationCompletionOptions> = {},
) {
  return createConfiguredEvaluationCompletion({
    client: f.client,
    model: "gpt-6.1-sol",
    thinkingOptionId: "xhigh",
    getInferenceConfig: () => ({ isolation: "codex", providerOptions: {} }),
    getCatalog: async () => catalog,
    assertCurrent: () => {},
    ...options,
  });
}

function unavailableCatalog(kind: string) {
  if (kind === "missing") return [];
  return catalog.map((model) => ({
    ...model,
    isSelectable: kind !== "disabled",
    provider: kind === "wrong-provider" ? "opencode" : model.provider,
    thinkingOptions: kind === "reasoning" ? [] : model.thinkingOptions,
  }));
}

describe("configured benchmark completion", () => {
  it("uses exactly one isolated ephemeral source turn, pinned model/reasoning and known tokens", async () => {
    const f = fixture();
    const complete = configured(f);
    const result = await complete(request, new AbortController().signal);
    expect(result).toEqual({
      text: "answer",
      toolCalls: [],
      usage: { inputTokens: 20, outputTokens: 5 },
    });
    expect(result.costUsd).toBeUndefined();
    expect(f.createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "codex",
        model: "gpt-6.1-sol",
        thinkingOptionId: "xhigh",
        internal: true,
        remoteInference: true,
        title: null,
        mcpServers: {},
        providerOptions: {},
        toolPolicy: { preapproved: [] },
      }),
      undefined,
      { persistSession: false },
    );
    expect(f.session.run).toHaveBeenCalledTimes(1);
    expect(f.session.close).toHaveBeenCalledTimes(1);
    expect(f.listeners.size).toBe(0);
  });

  it("retains delegated tools as data, with no source-side execution", async () => {
    const f = fixture(
      JSON.stringify({
        text: "",
        toolCalls: [{ id: "read1", name: "read_file", arguments: '{"path":"src/example.ts"}' }],
      }),
    );
    const complete = configured(f);
    const result = await complete(
      {
        ...request,
        tools: [{ name: "read_file", description: "Read fixture", parameters: { type: "object" } }],
      },
      new AbortController().signal,
    );
    expect(result.toolCalls?.[0]?.name).toBe("read_file");
    expect(f.session.run).toHaveBeenCalledTimes(1);
    expect(vi.mocked(f.session.run).mock.calls[0]?.[0]).toContain('"name":"read_file"');
  });

  it("rejects malformed native output without a hidden correction turn", async () => {
    const f = fixture("unstructured");
    const complete = configured(f);
    await expect(complete(request, new AbortController().signal)).rejects.toMatchObject({
      message: "HARNESS_EVALUATION_COMPLETION_FAILED",
      usage: { inputTokens: 20, outputTokens: 5, costUsd: null },
    });
    expect(f.session.run).toHaveBeenCalledTimes(1);
    expect(f.session.close).toHaveBeenCalledTimes(1);
  });

  it("marks a provider turn rejection terminal without retrying or switching models", async () => {
    const f = fixture();
    vi.mocked(f.session.run).mockRejectedValueOnce(new Error("provider denied"));
    const complete = configured(f);
    await expect(complete(request, new AbortController().signal)).rejects.toThrow(
      "HARNESS_EVALUATION_PROVIDER_BLOCKED",
    );
    expect(f.session.run).toHaveBeenCalledTimes(1);
    expect(f.session.close).toHaveBeenCalledTimes(1);
  });

  it("checks live model availability before source allocation", async () => {
    const f = fixture();
    const complete = configured(f, {
      getCatalog: async () => [],
      assertCurrent: () => {},
    });
    await expect(complete(request, new AbortController().signal)).rejects.toThrow(
      "HARNESS_EVALUATION_PROVIDER_BLOCKED",
    );
    expect(f.createSession).not.toHaveBeenCalled();
  });

  it("rechecks authority and cancellation before allocation", async () => {
    const f = fixture();
    const controller = new AbortController();
    const complete = configured(f, {
      getCatalog: async () => {
        controller.abort();
        return catalog;
      },
      assertCurrent: () => {},
    });
    await expect(complete(request, controller.signal)).rejects.toThrow(
      "HARNESS_EVALUATION_CANCELED",
    );
    expect(f.createSession).not.toHaveBeenCalled();
    const denied = configured(f, {
      getCatalog: async () => catalog,
      assertCurrent: () => {
        throw new Error("revoked");
      },
    });
    await expect(denied(request, new AbortController().signal)).rejects.toThrow("revoked");
    expect(f.createSession).not.toHaveBeenCalled();
  });

  it("selects the exact configured free OpenCode model without substituting a paid model or Sol", async () => {
    const f = fixture(undefined, "opencode");
    const model = "opencode/space-bunny-free";
    const complete = configured(f, {
      model,
      thinkingOptionId: "default",
      getInferenceConfig: (provider) =>
        provider === "opencode"
          ? { isolation: "opencode", providerOptions: { permission: "deny" } }
          : null,
      getCatalog: async () => [
        ...catalog,
        { provider: "opencode", id: "opencode-go/space-bunny", label: "Space Bunny" },
        {
          provider: "opencode",
          id: model,
          label: "Space Bunny Free",
          thinkingOptions: [{ id: "default", label: "Default" }],
        },
      ],
    });
    await complete(request, new AbortController().signal);
    expect(f.createSession).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        provider: "opencode",
        model,
        thinkingOptionId: "default",
        remoteInference: true,
        mcpServers: {},
        toolPolicy: { preapproved: [] },
      }),
      undefined,
      { persistSession: false },
    );
    expect(f.session.run).toHaveBeenCalledOnce();
  });

  it("blocks the shared OpenCode format correction before a second native turn can dispatch", async () => {
    const f = fixture("unstructured", "opencode");
    const complete = configured(f, {
      model: "opencode/space-bunny-free",
      thinkingOptionId: undefined,
      getInferenceConfig: () => ({
        isolation: "opencode",
        providerOptions: { permission: "deny" },
      }),
      getCatalog: async () => [
        { provider: "opencode", id: "opencode/space-bunny-free", label: "Space Bunny Free" },
      ],
    });
    await expect(complete(request, new AbortController().signal)).rejects.toMatchObject({
      message: "HARNESS_EVALUATION_COMPLETION_FAILED",
      usage: { inputTokens: 20, outputTokens: 5, costUsd: null },
    });
    expect(f.session.run).toHaveBeenCalledOnce();
    expect(f.session.close).toHaveBeenCalledOnce();
  });

  it.each(["missing", "disabled", "wrong-provider", "reasoning", "isolation"])(
    "%s configuration fails before allocation, without another destination",
    async (kind) => {
      const f = fixture();
      const complete = configured(f, {
        getInferenceConfig: () => (kind === "isolation" ? null : { isolation: "codex" }),
        getCatalog: async () => unavailableCatalog(kind),
      });
      await expect(complete(request, new AbortController().signal)).rejects.toThrow(
        "HARNESS_EVALUATION_PROVIDER_BLOCKED",
      );
      expect(f.createSession).not.toHaveBeenCalled();
    },
  );

  it("requires an explicit model rather than assigning a default", () => {
    const f = fixture();
    expect(() => configured(f, { model: "" })).toThrow("HARNESS_EXPERIMENT_UNAVAILABLE");
    expect(f.createSession).not.toHaveBeenCalled();
  });

  it.each(["provider", "model", "reasoning"])(
    "rejects every C0 character and DEL in the selected %s before dispatch",
    (field) => {
      for (let index = 0; index < 33; index++) {
        const code = index === 32 ? 127 : index;
        const value = `fixture${String.fromCharCode(code)}value`;
        const f = fixture(undefined, field === "provider" ? value : "codex");
        let options: Partial<ConfiguredEvaluationCompletionOptions> = {};
        if (field === "model") options = { model: value };
        if (field === "reasoning") options = { thinkingOptionId: value };
        expect(() => configured(f, options)).toThrow("HARNESS_EXPERIMENT_UNAVAILABLE");
        expect(f.createSession).not.toHaveBeenCalled();
      }
    },
  );

  it("keeps the existing OpenCode permission-deny configuration mandatory", async () => {
    const f = fixture(undefined, "opencode");
    const complete = configured(f, {
      model: "opencode/space-bunny-free",
      thinkingOptionId: undefined,
      getInferenceConfig: () => ({ isolation: "opencode", providerOptions: {} }),
      getCatalog: async () => [
        { provider: "opencode", id: "opencode/space-bunny-free", label: "Space Bunny Free" },
      ],
    });
    await expect(complete(request, new AbortController().signal)).rejects.toThrow(
      "HARNESS_EVALUATION_PROVIDER_BLOCKED",
    );
    expect(f.createSession).not.toHaveBeenCalled();
    expect(f.session.run).not.toHaveBeenCalled();
  });
});
