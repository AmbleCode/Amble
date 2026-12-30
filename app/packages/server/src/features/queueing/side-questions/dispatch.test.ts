import { expect, test, vi } from "vitest";
import { dispatchAgentAssist } from "./dispatch.js";
import type { SendPromptToAgentParams } from "../../../server/agent/agent-prompt.js";

function fixture(prompt = "/btw What is happening?") {
  let busy = true;
  const current = vi.fn(async () => {});
  const sourceAuthority = vi.fn(async () => {});
  const ask = vi.fn(async () => ({ answer: "Checking tests", assertCurrent: () => {} }));
  const setBusy = vi.fn(async () => {});
  const defaults = vi.fn(async () => "queue" as const);
  const manager = {
    authorizeAgentMessage: sourceAuthority,
    agentAssists: { hasBusyPreferences: true, ask, setBusy, busyDefault: defaults },
    hasInFlightRun: () => busy,
    getAgent: () => ({ pendingPermissions: new Map(), lifecycle: busy ? "running" : "idle" }),
  };
  const params = {
    agentManager: manager,
    agentId: "target",
    prompt,
    source: { kind: "agent-message", agentId: "caller" },
    runOptions: { assertAdmissionCurrent: current },
    logger: { error: vi.fn() },
  } as unknown as SendPromptToAgentParams;
  // Delivery itself (waiting, order, restarts) is the saved queue's: see busy-queue.e2e.test.ts.
  const receipt = {
    status: "queued" as const,
    messageId: "m1",
    activeTurnBehavior: "queue" as const,
    guidance: "",
    dispatched: Promise.resolve("turn_started" as const),
  };
  let admission: (() => Promise<void>) | undefined;
  const ports = {
    queue: vi.fn(async (assertAuthority: () => Promise<void>) => {
      admission = assertAuthority;
      return receipt;
    }),
  };
  return {
    params,
    ports,
    current,
    sourceAuthority,
    ask,
    setBusy,
    defaults,
    manager,
    receipt,
    idle: () => {
      busy = false;
    },
    recheck: () => admission!(),
  };
}
test.each([true, false])(
  "side questions preserve running=%s conversation and return ephemeral RPC output",
  async (running) => {
    const f = fixture();
    if (!running) f.idle();
    expect(await dispatchAgentAssist(f.params, f.ports)).toMatchObject({
      handled: true,
      result: { disposition: "out_of_band", answer: "Checking tests" },
    });
    expect(f.ask).toHaveBeenCalledTimes(1);
    expect(f.sourceAuthority).toHaveBeenCalledWith("caller", "target");
    expect(f.ports.queue).not.toHaveBeenCalled();
  },
);
test("unauthorized questions cannot read context or allocate a side session", async () => {
  const f = fixture();
  f.sourceAuthority.mockRejectedValueOnce(new Error("DEVELOPER_ACCESS_DENIED"));
  await expect(dispatchAgentAssist(f.params, f.ports)).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
  expect(f.ask).not.toHaveBeenCalled();
});
test("preference changes use existing principal authority and no turn", async () => {
  const f = fixture("/busy queue");
  expect(await dispatchAgentAssist(f.params, f.ports)).toMatchObject({
    handled: true,
    result: { answer: "Busy-agent default: queue." },
  });
  expect(f.setBusy).toHaveBeenCalledWith("target", "queue", f.params.runOptions, "caller");
  expect(f.ports.queue).not.toHaveBeenCalled();
});
test("a busy chat saves the message and hands the queue the sender's checks", async () => {
  const f = fixture("Continue with the next task");
  expect(await dispatchAgentAssist(f.params, f.ports)).toEqual({
    handled: true,
    result: { disposition: "queued", receipt: f.receipt },
  });
  expect(f.ports.queue).toHaveBeenCalledTimes(1);
  await f.recheck();
  f.sourceAuthority.mockRejectedValueOnce(new Error("DEVELOPER_ACCESS_DENIED"));
  await expect(f.recheck()).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
});
test("an idle chat is not queued", async () => {
  const f = fixture("Next task");
  f.idle();
  expect(await dispatchAgentAssist(f.params, f.ports)).toEqual({
    handled: false,
    activeTurnBehavior: undefined,
  });
  expect(f.ports.queue).not.toHaveBeenCalled();
});
test("explicit behavior wins and no saved default preserves old behavior", async () => {
  const f = fixture("Next task");
  f.params.activeTurnBehavior = "interrupt";
  expect(await dispatchAgentAssist(f.params, f.ports)).toEqual({
    handled: false,
    activeTurnBehavior: "interrupt",
  });
  expect(f.defaults).not.toHaveBeenCalled();
  f.params.activeTurnBehavior = undefined;
  f.defaults.mockResolvedValueOnce(undefined as unknown as "queue");
  expect(await dispatchAgentAssist(f.params, f.ports)).toEqual({
    handled: false,
    activeTurnBehavior: undefined,
  });
});

test("queue denies ambiguous provider mode changes", async () => {
  const g = fixture("Next task");
  g.params.sessionMode = "plan";
  await expect(dispatchAgentAssist(g.params, g.ports)).rejects.toThrow(
    "BUSY_BEHAVIOR_QUEUE_MODE_UNAVAILABLE",
  );
  expect(g.ports.queue).not.toHaveBeenCalled();
});
test("goal controls bypass busy defaults so pause and clear stay prompt", async () => {
  const f = fixture("/goal pause");
  expect(await dispatchAgentAssist(f.params, f.ports)).toEqual({
    handled: false,
    activeTurnBehavior: undefined,
  });
  expect(f.defaults).not.toHaveBeenCalled();
});
