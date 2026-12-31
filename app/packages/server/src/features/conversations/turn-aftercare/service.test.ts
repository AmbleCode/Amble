import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import { buildRecapPrompt, RECAP_PROMPT_MAX_BYTES } from "./recap-prompt.js";
import { TurnAftercare, type TurnAftercareDeps } from "./service.js";

const exchange = (n: number): AgentTimelineItem[] => [
  { type: "user_message", text: `ask ${n}` },
  { type: "assistant_message", text: `answer ${n}` },
];
const threeTurns = [...exchange(1), ...exchange(2), ...exchange(3)];

function harness(settings: { chatRecaps: boolean; autoCompactAtPercent: number }) {
  let listener: ((event: unknown) => void) | undefined;
  const agent = {
    id: "a",
    internal: false,
    lifecycle: "idle",
    pendingPermissions: new Map(),
    lastUsage: { contextWindowUsedTokens: 90, contextWindowMaxTokens: 100 },
    session: { listCommands: async () => [{ name: "compact" }] },
  };
  const agents = {
    subscribe: (callback: (event: unknown) => void) => {
      listener = callback;
      return () => {};
    },
    getAgent: () => agent,
    getTimeline: async () => threeTurns,
    hasInFlightRun: () => false,
    getAgentLocalWaitingOn: () => 0,
    setRecap: vi.fn(),
  };
  const generateRecap = vi.fn(async () => ({ goal: "g", done: "d", next: null }));
  const compact = vi.fn(async () => {});
  const aftercare = new TurnAftercare({
    agents: agents as unknown as TurnAftercareDeps["agents"],
    settings: () => settings,
    generateRecap,
    compact,
    warn: () => {},
    idleDelayMs: 10,
  });
  const emit = (type: string) =>
    listener?.({ type: "agent_stream", agentId: "a", event: { type } });
  const finishTurn = async () => {
    emit("turn_completed");
    await vi.advanceTimersByTimeAsync(10);
  };
  return { aftercare, agent, agents, generateRecap, compact, emit, finishTurn };
}

describe("turn aftercare", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("does nothing while both settings are off", async () => {
    const h = harness({ chatRecaps: false, autoCompactAtPercent: 0 });
    await h.finishTurn();
    expect(h.generateRecap).not.toHaveBeenCalled();
    expect(h.compact).not.toHaveBeenCalled();
  });

  it("writes one recap after a finished turn and clears it when the next starts", async () => {
    const h = harness({ chatRecaps: true, autoCompactAtPercent: 0 });
    await h.finishTurn();
    expect(h.generateRecap).toHaveBeenCalledTimes(1);
    expect(h.agents.setRecap).toHaveBeenLastCalledWith("a", expect.objectContaining({ goal: "g" }));
    h.emit("turn_started");
    expect(h.agents.setRecap).toHaveBeenLastCalledWith("a", undefined);
  });

  it("drops the pending work when a new turn starts first", async () => {
    const h = harness({ chatRecaps: true, autoCompactAtPercent: 80 });
    h.emit("turn_completed");
    h.emit("turn_started");
    await vi.advanceTimersByTimeAsync(20);
    expect(h.generateRecap).not.toHaveBeenCalled();
    expect(h.compact).not.toHaveBeenCalled();
  });

  it("compacts once per crossing of the threshold", async () => {
    const h = harness({ chatRecaps: false, autoCompactAtPercent: 80 });
    await h.finishTurn();
    await h.finishTurn();
    expect(h.compact).toHaveBeenCalledTimes(1);
    h.agent.lastUsage.contextWindowUsedTokens = 20;
    await h.finishTurn();
    h.agent.lastUsage.contextWindowUsedTokens = 85;
    await h.finishTurn();
    expect(h.compact).toHaveBeenCalledTimes(2);
  });

  it("leaves a provider without /compact alone", async () => {
    const h = harness({ chatRecaps: false, autoCompactAtPercent: 80 });
    h.agent.session.listCommands = async () => [];
    await h.finishTurn();
    expect(h.compact).not.toHaveBeenCalled();
  });
});

describe("recap prompt", () => {
  it("waits for the third turn", () => {
    expect(buildRecapPrompt([...exchange(1), ...exchange(2)])).toBeNull();
    expect(buildRecapPrompt(threeTurns)).toContain("User: ask 3");
  });

  it("skips a compaction turn", () => {
    expect(
      buildRecapPrompt([
        ...threeTurns,
        { type: "user_message", text: "/compact" },
        { type: "assistant_message", text: "done" },
      ]),
    ).toBeNull();
  });

  it("stays within the size ceiling and keeps the newest text", () => {
    const prompt = buildRecapPrompt([
      ...threeTurns,
      { type: "user_message", text: "é".repeat(40_000) },
      { type: "assistant_message", text: "newest" },
    ])!;
    expect(Buffer.byteLength(prompt)).toBeLessThanOrEqual(RECAP_PROMPT_MAX_BYTES);
    expect(prompt.endsWith("Assistant: newest")).toBe(true);
  });
});
