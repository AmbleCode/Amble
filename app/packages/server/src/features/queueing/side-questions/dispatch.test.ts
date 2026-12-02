import { expect, test, vi } from "vitest";
import { dispatchAgentAssist } from "./dispatch.js";
import type { SendPromptToAgentParams } from "../../../server/agent/agent-prompt.js";

function fixture(prompt = "/btw What is happening?") {
  let busy = true;
  let queue: (() => Promise<string>) | undefined;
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
    enqueueSystemNotification: vi.fn(async (_id, deliver) => {
      queue = deliver;
    }),
  };
  const params = {
    agentManager: manager,
    agentId: "target",
    prompt,
    source: { kind: "agent-message", agentId: "caller" },
    runOptions: { assertAdmissionCurrent: current },
    logger: { error: vi.fn() },
  } as unknown as SendPromptToAgentParams;
  const ports = { start: vi.fn(async () => {}), resolveSource: vi.fn(async () => params.source) };
  return {
    params,
    ports,
    current,
    sourceAuthority,
    ask,
    setBusy,
    defaults,
    manager,
    idle: () => {
      busy = false;
    },
    queued: () => queue!(),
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
    expect(f.ports.start).not.toHaveBeenCalled();
    expect(f.ports.resolveSource).not.toHaveBeenCalled();
    expect(f.manager.enqueueSystemNotification).not.toHaveBeenCalled();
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
  expect(f.ports.start).not.toHaveBeenCalled();
});
test("queue waits for idle, rechecks authority and never replaces the current turn", async () => {
  const f = fixture("Continue with the next task");
  expect(await dispatchAgentAssist(f.params, f.ports)).toMatchObject({
    handled: true,
    result: { queued: true },
  });
  expect(await f.queued()).toBe("deferred");
  expect(f.ports.start).not.toHaveBeenCalled();
  f.idle();
  expect(await f.queued()).toBe("delivered");
  expect(f.ports.start).toHaveBeenCalledWith(
    expect.any(String),
    expect.objectContaining({
      replaceRunning: false,
      runOptions: expect.objectContaining({ assertAdmissionCurrent: expect.any(Function) }),
    }),
  );
});
test("queued messages fail closed after revocation", async () => {
  const f = fixture("Next task");
  await dispatchAgentAssist(f.params, f.ports);
  f.idle();
  f.sourceAuthority.mockRejectedValueOnce(new Error("DEVELOPER_ACCESS_DENIED"));
  await expect(f.queued()).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
  expect(f.ports.start).not.toHaveBeenCalled();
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

test("queue preserves planning limits and denies ambiguous provider mode changes", async () => {
  const f = fixture("Prepare a plan");
  f.params.taskMode = "plan";
  await dispatchAgentAssist(f.params, f.ports);
  f.idle();
  await f.queued();
  expect(f.ports.start).toHaveBeenCalledWith(
    expect.any(String),
    expect.objectContaining({ runOptions: expect.objectContaining({ taskMode: "plan" }) }),
  );
  const g = fixture("Next task");
  g.params.sessionMode = "plan";
  await expect(dispatchAgentAssist(g.params, g.ports)).rejects.toThrow(
    "BUSY_BEHAVIOR_QUEUE_MODE_UNAVAILABLE",
  );
  expect(g.ports.start).not.toHaveBeenCalled();
});
test("goal controls bypass busy defaults so pause and clear stay prompt", async () => {
  const f = fixture("/goal pause");
  expect(await dispatchAgentAssist(f.params, f.ports)).toEqual({
    handled: false,
    activeTurnBehavior: undefined,
  });
  expect(f.defaults).not.toHaveBeenCalled();
});
