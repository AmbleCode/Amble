import { afterEach, describe, expect, it, vi } from "vitest";
import type { WatchBridge } from "./bridge";
import type { WatchReply, WatchSnapshot } from "./contract";
import { watchCapabilities } from "./capabilities";
import { createWatchController, type WatchPorts, type WatchTarget } from "./controller";
import { mountWatchCompanion } from "./lifetime";

afterEach(() => vi.useRealTimers());

const target: WatchTarget = {
  serverId: "host",
  agentId: "agent",
  identity: "connection:project",
  title: "Build my app",
  computer: "My Mac",
  project: "Garden",
  status: "needsInput",
  latestReply: "Waiting",
  updatedAt: 1,
  approval: { requestId: "request", title: "Run command", detail: "npm test" },
};

function phone() {
  const state = { front: true, allowed: true, blocked: false, synced: true };
  let targets = [target];
  let id = 0;
  const ports = {
    readTargets: () => targets.slice(),
    canSend: () => state.front,
    send: vi.fn(async () => {}),
    respond: vi.fn(async () => true),
    voice: {
      start: vi.fn(async () => {}),
      chunk: vi.fn(),
      finish: vi.fn(async () => "text"),
      cancel: vi.fn(),
    },
    phoneActive: () => state.front,
    admit: vi.fn(async () => state.allowed),
    prepareRefresh: vi.fn(async () => state.synced),
    now: () => 100,
    uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
  } satisfies WatchPorts;
  return {
    state,
    ports,
    setTargets: (value: WatchTarget[]) => {
      targets = value;
    },
  };
}

function shown(reply: WatchReply): WatchSnapshot {
  if (!reply.ok || !("snapshot" in reply)) throw new Error("no snapshot");
  return reply.snapshot;
}

const refresh = { version: 1, action: "refresh" } as const;
const unavailable = { ok: false, code: "WATCH_PHONE_UNAVAILABLE" };

describe("watch companion while Amble is not in front", () => {
  it("answers a refresh after reconnecting, and says the phone is not in front", async () => {
    const { state, ports } = phone();
    const controller = createWatchController(ports);
    state.front = false;
    const snapshot = shown(await controller.handle(refresh));
    expect(ports.prepareRefresh).toHaveBeenCalledTimes(1);
    expect(snapshot.phoneActive).toBe(false);
    expect(snapshot.agents).toHaveLength(1);
  });

  it("does not reconnect or mark the snapshot while Amble is in front", async () => {
    const { ports } = phone();
    const controller = createWatchController(ports);
    const snapshot = shown(await controller.handle(refresh));
    expect(snapshot).not.toHaveProperty("phoneActive");
    expect(ports.prepareRefresh).not.toHaveBeenCalled();
  });

  it("refuses a refresh without permission or a current computer", async () => {
    const { state, ports } = phone();
    const controller = createWatchController(ports);
    state.front = false;
    state.allowed = false;
    expect(await controller.handle(refresh)).toEqual(unavailable);
    expect(ports.prepareRefresh).not.toHaveBeenCalled();
    state.allowed = true;
    state.synced = false;
    expect(await controller.handle(refresh)).toEqual(unavailable);
  });

  it("rechecks permission after the computer reconnects", async () => {
    const { state, ports } = phone();
    const controller = createWatchController(ports);
    state.front = false;
    ports.prepareRefresh.mockImplementation(async () => {
      state.allowed = false;
      return true;
    });
    expect(await controller.handle(refresh)).toEqual(unavailable);
  });

  it("sends, approves and records nothing from the background", async () => {
    const { state, ports } = phone();
    const controller = createWatchController(ports);
    const front = shown(await controller.handle(refresh));
    state.front = false;
    const base = {
      version: 1,
      sessionId: front.sessionId,
      targetId: front.agents[0]!.id,
    } as const;
    for (const request of [
      { ...base, action: "send", messageId: "10000000-0000-4000-8000-000000000001", text: "Go" },
      {
        ...base,
        action: "respond",
        approvalId: front.agents[0]!.approval!.id,
        messageId: "10000000-0000-4000-8000-000000000002",
        decision: "allow",
      },
      { ...base, action: "voiceStart", voiceId: "20000000-0000-4000-8000-000000000001" },
      { ...base, action: "callStart" },
    ])
      expect(await controller.handle(request)).toEqual(unavailable);
    expect(ports.send).not.toHaveBeenCalled();
    expect(ports.respond).not.toHaveBeenCalled();
    expect(ports.voice.start).not.toHaveBeenCalled();
  });

  it("sends a waiting note away from the front only while its own check allows it", async () => {
    const { state, ports, setTargets } = phone();
    let busy = true;
    let queuedAllowed = false;
    const queueChanged = vi.fn();
    const controller = createWatchController({
      ...ports,
      busy: () => busy,
      canSendQueued: () => queuedAllowed,
      queueChanged,
    });
    const front = shown(await controller.handle(refresh));
    const queued = await controller.handle({
      version: 1,
      action: "send",
      sessionId: front.sessionId,
      targetId: front.agents[0]!.id,
      messageId: "10000000-0000-4000-8000-000000000003",
      text: "Later",
      queueIfBusy: true,
    });
    expect(queued).toMatchObject({ ok: true });
    // The phone is asked for time as soon as a note waits.
    expect(queueChanged).toHaveBeenLastCalledWith(true);
    busy = false;
    setTargets([{ ...target, status: "idle", approval: undefined }]);
    state.front = false;
    controller.flush();
    await Promise.resolve();
    await Promise.resolve();
    expect(ports.send).not.toHaveBeenCalled();
    expect(controller.snapshot().agents[0]!.pendingSend).toBeDefined();
    queuedAllowed = true;
    controller.flush();
    await vi.waitFor(() => expect(ports.send).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(queueChanged).toHaveBeenLastCalledWith(false));
    expect(controller.snapshot().agents[0]!.queueResult).toBe("sent");
  });

  it("releases the phone's background time when a waiting note is cancelled", async () => {
    const { ports } = phone();
    const queueChanged = vi.fn();
    const controller = createWatchController({ ...ports, busy: () => true, queueChanged });
    const front = shown(await controller.handle(refresh));
    const queued = await controller.handle({
      version: 1,
      action: "send",
      sessionId: front.sessionId,
      targetId: front.agents[0]!.id,
      messageId: "10000000-0000-4000-8000-000000000005",
      text: "Later",
      queueIfBusy: true,
    });
    if (!queued.ok || !("queued" in queued) || !queued.queued) throw new Error("not queued");
    await controller.handle({
      version: 1,
      action: "cancelQueued",
      sessionId: front.sessionId,
      targetId: front.agents[0]!.id,
      queueId: queued.queued.id,
    });
    expect(queueChanged.mock.calls).toEqual([[true], [false]]);
  });

  it("still accepts a cancellation from the background", async () => {
    const { state, ports } = phone();
    const controller = createWatchController(ports);
    const front = shown(await controller.handle(refresh));
    const voiceId = "20000000-0000-4000-8000-000000000002";
    await controller.handle({
      version: 1,
      action: "voiceStart",
      sessionId: front.sessionId,
      targetId: front.agents[0]!.id,
      voiceId,
    });
    state.front = false;
    state.allowed = false;
    expect(
      await controller.handle({
        version: 1,
        action: "voiceCancel",
        sessionId: front.sessionId,
        voiceId,
      }),
    ).toEqual({ ok: true, voiceId });
    expect(ports.voice.cancel).toHaveBeenCalledWith(voiceId);
  });

  it("clears every binding with the empty snapshot", async () => {
    const { ports } = phone();
    const controller = createWatchController(ports);
    const front = shown(await controller.handle(refresh));
    expect(controller.wipe()).toEqual({
      version: 1,
      sessionId: front.sessionId,
      updatedAt: 0,
      expiresAt: 0,
      total: 0,
      agents: [],
    });
    expect(
      await controller.handle({
        version: 1,
        action: "send",
        sessionId: front.sessionId,
        targetId: front.agents[0]!.id,
        messageId: "10000000-0000-4000-8000-000000000004",
        text: "Old",
      }),
    ).toEqual({ ok: false, code: "WATCH_TARGET_UNAVAILABLE" });
  });

  it("names the phone as the reason actions are unavailable", () => {
    const value = watchCapabilities({
      connected: true,
      canWrite: true,
      thirdPartyAiAllowed: true,
      speechReady: true,
      liveCallsEnabled: true,
      liveRuntimeReady: true,
      phoneActive: false,
    });
    for (const key of ["voiceNotes", "approvals", "queuedSend", "liveCalls"] as const)
      expect(value[key]).toEqual({ available: false, reason: "phone" });
    expect(value.fullCommand).toEqual({ available: true });
  });
});

describe("watch publishing across the app's life", () => {
  function mount() {
    const setup = phone();
    const publish = vi.fn(async (_snapshot: WatchSnapshot) => {});
    const bridge: WatchBridge = { start: vi.fn(async () => {}), publish, stop: vi.fn() };
    let listener: (authorityChanged?: boolean, immediate?: boolean) => void = () => {};
    let publishable = true;
    const dispose = mountWatchCompanion(bridge, {
      ...setup.ports,
      blocked: () => setup.state.blocked,
      publishable: () => publishable,
      subscribe: (next) => {
        listener = next;
        return () => {};
      },
    });
    return {
      ...setup,
      publish,
      dispose,
      notify: () => listener(true, true),
      setPublishable: (value: boolean) => {
        publishable = value;
      },
      last: () => publish.mock.calls.at(-1)![0],
    };
  }

  it("sends the last state at once on leaving the front and keeps the bridge", async () => {
    const app = mount();
    await vi.waitFor(() => expect(app.publish).toHaveBeenCalledTimes(1));
    app.state.front = false;
    app.notify();
    await vi.waitFor(() => expect(app.publish).toHaveBeenCalledTimes(2));
    expect(app.last().phoneActive).toBe(false);
    expect(app.last().agents).toHaveLength(1);
    app.dispose();
  });

  it("does not replace the watch's list when no computer is current", async () => {
    const app = mount();
    await vi.waitFor(() => expect(app.publish).toHaveBeenCalledTimes(1));
    app.state.front = false;
    app.setPublishable(false);
    app.setTargets([]);
    app.notify();
    await Promise.resolve();
    await Promise.resolve();
    expect(app.publish).toHaveBeenCalledTimes(1);
    app.dispose();
  });

  it("publishes nothing from the background without permission", async () => {
    const app = mount();
    await vi.waitFor(() => expect(app.publish).toHaveBeenCalledTimes(1));
    app.state.front = false;
    app.state.allowed = false;
    app.notify();
    await Promise.resolve();
    await Promise.resolve();
    expect(app.publish).toHaveBeenCalledTimes(1);
    app.dispose();
  });

  it("removes what it shared when access is refused, once, and resumes after", async () => {
    const app = mount();
    await vi.waitFor(() => expect(app.publish).toHaveBeenCalledTimes(1));
    app.state.blocked = true;
    app.notify();
    app.notify();
    expect(app.publish).toHaveBeenCalledTimes(2);
    expect(app.last()).toMatchObject({ updatedAt: 0, agents: [] });
    app.state.blocked = false;
    app.notify();
    expect(app.publish).toHaveBeenCalledTimes(3);
    expect(app.last().agents).toHaveLength(1);
    app.dispose();
  });
});
