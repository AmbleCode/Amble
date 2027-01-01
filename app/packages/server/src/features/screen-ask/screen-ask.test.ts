import { describe, expect, it, vi } from "vitest";
import type { SourceWorkerDependencies } from "../models/remote-models/index.js";
import type { SessionOutboundMessage } from "../../server/messages.js";
import { ScreenAskSession } from "./session.js";

function setup(options: { local?: boolean; isolation?: "claude" | "opencode" } = {}) {
  const emitted: SessionOutboundMessage[] = [];
  const createSession = vi.fn();
  const source = {
    getClient: () => ({ provider: "claude", createSession }),
    getCatalog: async () => [
      {
        provider: "claude",
        id: "m1",
        label: "M1",
        thinkingOptions: [{ id: "high", label: "High" }],
      },
    ],
    getInferenceConfig: () => ({
      isolation: options.isolation ?? "claude",
      providerOptions: {},
    }),
    assertAuthorized: () => undefined,
  } as unknown as SourceWorkerDependencies;
  const session = new ScreenAskSession({
    isLocalDesktop: () => options.local ?? true,
    emit: (message) => emitted.push(message),
    ports: { source: () => source, providers: () => [{ id: "claude", label: "Claude" }] },
  });
  return { session, emitted, createSession };
}

const ask = {
  type: "screen_ask.ask.request" as const,
  requestId: "r1",
  provider: "claude",
  model: "m1",
  question: "What is this?",
  text: "captured",
};

describe("screen ask on the host", () => {
  it("refuses a connection that is not from this computer", async () => {
    const { session, emitted, createSession } = setup({ local: false });
    await session.handle(ask);
    expect(createSession).not.toHaveBeenCalled();
    expect(emitted).toEqual([
      {
        type: "screen_ask.ask.response",
        payload: { requestId: "r1", error: "SCREEN_ASK_LOCAL_ONLY" },
      },
    ]);
  });

  it("offers only providers that can run without tools and take pictures", async () => {
    for (const [isolation, count] of [
      ["claude", 1],
      ["opencode", 0],
    ] as const) {
      const { session, emitted } = setup({ isolation });
      await session.handle({ type: "screen_ask.targets.list.request", requestId: "r2" });
      expect(emitted[0]).toMatchObject({ payload: { targets: { length: count } } });
    }
  });

  it("gives the model the earlier turns, dropping the oldest when they do not fit", async () => {
    const { session, createSession } = setup();
    const run = vi.fn(async () => {
      throw new Error("stop here");
    });
    createSession.mockResolvedValue({
      run,
      subscribe: () => () => undefined,
      interrupt: async () => undefined,
      close: async () => undefined,
    });
    const long = "a".repeat(8_000);
    const history = Array.from({ length: 10 }, (_, index) => ({
      question: `question ${index} ${"q".repeat(3_900)}`,
      answer: long,
    }));
    await session.handle({ ...ask, text: "t".repeat(32_000), history });
    const sent = JSON.stringify([createSession.mock.calls, run.mock.calls]);
    expect(sent).toContain("earlierTurns");
    expect(sent).toContain("question 9 ");
    expect(sent).not.toContain("question 0 ");
  });

  it("starts the session with a chosen effort, only when the model has it", async () => {
    const { session, emitted, createSession } = setup();
    createSession.mockRejectedValue(new Error("stop here"));
    await session.handle({ ...ask, thinkingOptionId: "max" });
    expect(createSession).not.toHaveBeenCalled();
    expect(emitted[0]).toMatchObject({ payload: { error: "SOURCE_DENIED" } });
    await session.handle({ ...ask, thinkingOptionId: "high" });
    expect(createSession).toHaveBeenCalledWith(
      expect.objectContaining({ thinkingOptionId: "high" }),
      undefined,
      { persistSession: false },
    );
  });

  it("starts an unsaved session with no tools or MCP servers and returns a code on failure", async () => {
    const { session, emitted, createSession } = setup();
    createSession.mockRejectedValue(new Error("provider said: captured"));
    await session.handle(ask);
    expect(createSession).toHaveBeenCalledWith(
      expect.objectContaining({ remoteInference: true, internal: true, mcpServers: {} }),
      undefined,
      { persistSession: false },
    );
    expect(JSON.stringify(emitted)).not.toContain("captured");
    expect(emitted[0]).toMatchObject({ payload: { error: "SOURCE_FAILED" } });
  });
});
