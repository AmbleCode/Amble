import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drainChatAgents, type DrainableChatAgent } from "./drain.js";

/** A fake whose work ends only when the test says so, or when it is interrupted. */
function fakeAgent(initialTurns: number) {
  let turns = initialTurns;
  const agent: DrainableChatAgent & { finish(): void } = {
    beginDrain: vi.fn(),
    activeWork: () => ({ turns, running: Math.min(turns, 1) }),
    async waitForIdle({ signal, pollMs = 100, onWaiting, warnEveryMs = 30_000 }) {
      let nextWarn = Date.now() + warnEveryMs;
      const idle = () => turns <= 0;
      while (!idle()) {
        if (signal?.aborted) return false;
        if (Date.now() >= nextWarn) {
          onWaiting?.({ turns, running: Math.min(turns, 1) });
          nextWarn = Date.now() + warnEveryMs;
        }
        await new Promise((resolve) => setTimeout(resolve, pollMs));
      }
      return true;
    },
    interruptActive: vi.fn(async () => {
      const cut = turns;
      turns = 0;
      return cut;
    }),
    finish() {
      turns = 0;
    },
  };
  return agent;
}
const log = () => ({ info: vi.fn(), warn: vi.fn() });

describe("drainChatAgents", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("waits for admitted turns and never interrupts them when they finish in time", async () => {
    const channel = fakeAgent(1);
    const slack = fakeAgent(0);
    const logger = log();
    const done = drainChatAgents(
      { "channel-agent": channel, "slack-agent": slack },
      { timeoutMs: 20_000, graceMs: 5_000, log: logger },
    );
    await vi.advanceTimersByTimeAsync(7_000);
    channel.finish();
    await vi.advanceTimersByTimeAsync(200);
    await expect(done).resolves.toEqual({ clean: true, interrupted: {}, stillBusy: [] });
    expect(channel.beginDrain).toHaveBeenCalledOnce();
    expect(slack.beginDrain).toHaveBeenCalledOnce();
    expect(channel.interruptActive).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("interrupts what is still running at the timeout and stays within timeout plus grace", async () => {
    const channel = fakeAgent(2);
    const slack = fakeAgent(1);
    const idle = fakeAgent(0);
    const logger = log();
    const started = Date.now();
    const done = drainChatAgents(
      { "channel-agent": channel, "slack-agent": slack, other: idle },
      { timeoutMs: 20_000, graceMs: 5_000, log: logger },
    );
    await vi.advanceTimersByTimeAsync(19_000);
    expect(channel.interruptActive).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_300);
    const result = await done;
    expect(channel.interruptActive).toHaveBeenCalledOnce();
    expect(slack.interruptActive).toHaveBeenCalledOnce();
    expect(idle.interruptActive).not.toHaveBeenCalled();
    expect(result).toEqual({
      clean: false,
      interrupted: { "channel-agent": 2, "slack-agent": 1 },
      stillBusy: [],
    });
    expect(Date.now() - started).toBeLessThan(26_000);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ timeoutMs: 20_000 }),
      expect.stringContaining("interrupting"),
    );
  });

  it("stops inbound after withdrawing admission, and survives a failing stop", async () => {
    const order: string[] = [];
    const channel = fakeAgent(0);
    channel.beginDrain = vi.fn(() => void order.push("begin"));
    channel.stopInbound = vi.fn(async () => void order.push("stop"));
    const slack = fakeAgent(0);
    slack.stopInbound = vi.fn(async () => {
      throw new Error("boom");
    });
    const logger = log();
    await drainChatAgents(
      { "channel-agent": channel, "slack-agent": slack },
      { timeoutMs: 1_000, graceMs: 100, log: logger },
    );
    expect(order).toEqual(["begin", "stop"]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ agent: "slack-agent" }),
      expect.stringContaining("inbound"),
    );
  });

  it("warns while waiting, with counts only", async () => {
    const channel = fakeAgent(1);
    const logger = log();
    const done = drainChatAgents(
      { "channel-agent": channel },
      { timeoutMs: 2_000, graceMs: 100, warnEveryMs: 500, log: logger },
    );
    await vi.advanceTimersByTimeAsync(2_500);
    await done;
    expect(logger.info).toHaveBeenCalledWith(
      { agent: "channel-agent", turns: 1, running: 1 },
      expect.any(String),
    );
  });

  it("a zero timeout interrupts at once without waiting", async () => {
    const channel = fakeAgent(1);
    const done = drainChatAgents(
      { "channel-agent": channel },
      { timeoutMs: 0, graceMs: 1_000, log: log() },
    );
    await vi.advanceTimersByTimeAsync(50);
    await expect(done).resolves.toMatchObject({
      clean: false,
      interrupted: { "channel-agent": 1 },
    });
  });

  it("goes ahead and reports an agent whose interruption never settles its work", async () => {
    const stuck = fakeAgent(1);
    stuck.interruptActive = vi.fn(async () => 1);
    const logger = log();
    const done = drainChatAgents(
      { "slack-agent": stuck },
      { timeoutMs: 1_000, graceMs: 1_000, log: logger },
    );
    await vi.advanceTimersByTimeAsync(2_500);
    await expect(done).resolves.toMatchObject({ stillBusy: ["slack-agent"] });
  });

  it("survives an agent that throws, and does nothing when no agent exists", async () => {
    const broken = fakeAgent(1);
    broken.waitForIdle = async () => {
      throw new Error("boom");
    };
    broken.interruptActive = vi.fn(async () => {
      throw new Error("boom");
    });
    const logger = log();
    const done = drainChatAgents({ a: broken }, { timeoutMs: 100, graceMs: 100, log: logger });
    await vi.advanceTimersByTimeAsync(500);
    await expect(done).resolves.toMatchObject({ clean: false });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ agent: "a" }),
      expect.stringContaining("failed"),
    );
    await expect(drainChatAgents({ x: undefined }, { timeoutMs: 1, log: log() })).resolves.toEqual({
      clean: true,
      interrupted: {},
      stillBusy: [],
    });
  });
});
