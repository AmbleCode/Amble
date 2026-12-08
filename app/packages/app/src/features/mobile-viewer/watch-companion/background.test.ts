import { afterEach, describe, expect, it, vi } from "vitest";
import type { WatchBridge } from "./bridge";
import type { WatchReply, WatchSnapshot } from "./contract";
import { watchCapabilities } from "./capabilities";
import { createWatchBackgroundRefresh, createWatchConnect } from "./background-refresh";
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

  it("sends, approves and records nothing from the background without Apple's access", async () => {
    const { state, ports } = phone();
    const controller = createWatchController(ports);
    const front = shown(await controller.handle(refresh));
    state.front = false;
    state.allowed = false;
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
    expect(ports.prepareRefresh).not.toHaveBeenCalled();
  });

  async function away() {
    const setup = phone();
    const controller = createWatchController({ ...setup.ports, canSend: () => true });
    setup.state.front = false;
    const snapshot = shown(await controller.handle(refresh));
    setup.ports.prepareRefresh.mockClear();
    setup.ports.admit.mockClear();
    const base = {
      version: 1,
      sessionId: snapshot.sessionId,
      targetId: snapshot.agents[0]!.id,
    } as const;
    return { ...setup, controller, snapshot, base };
  }

  it("sends and answers from the background after verifying that computer", async () => {
    const { controller, ports, snapshot, base } = await away();
    expect(snapshot).toMatchObject({ phoneActive: false, awayActions: true });
    const messageId = "10000000-0000-4000-8000-000000000011";
    expect(await controller.handle({ ...base, action: "send", messageId, text: "Go" })).toEqual({
      ok: true,
      messageId,
    });
    expect(ports.prepareRefresh).toHaveBeenCalledWith("host");
    // Asked once to enter, then again after the connection was verified.
    expect(ports.admit.mock.calls).toEqual([[], [true]]);
    const answer = await controller.handle({
      ...base,
      action: "respond",
      approvalId: snapshot.agents[0]!.approval!.id,
      messageId: "10000000-0000-4000-8000-000000000012",
      decision: "allow",
    });
    expect(answer).toMatchObject({ ok: true, resolved: "allow" });
    expect(ports.send).toHaveBeenCalledTimes(1);
    expect(ports.respond).toHaveBeenCalledTimes(1);
  });

  it("records a voice note from the background and keeps the phone awake for it", async () => {
    const setup = phone();
    const queueChanged = vi.fn();
    const controller = createWatchController({
      ...setup.ports,
      canSend: () => true,
      queueChanged,
    });
    setup.state.front = false;
    const snapshot = shown(await controller.handle(refresh));
    setup.ports.prepareRefresh.mockClear();
    const voice = {
      version: 1,
      sessionId: snapshot.sessionId,
      voiceId: "20000000-0000-4000-8000-000000000011",
    } as const;
    await controller.handle({ ...voice, action: "voiceStart", targetId: snapshot.agents[0]!.id });
    expect(queueChanged).toHaveBeenLastCalledWith(true);
    await controller.handle({ ...voice, action: "voiceChunk", seq: 0, audio: "AAAA" });
    expect(await controller.handle({ ...voice, action: "voiceFinish", finalSeq: 0 })).toEqual({
      ok: true,
      voiceId: voice.voiceId,
      text: "text",
    });
    expect(queueChanged).toHaveBeenLastCalledWith(false);
    // Only the start verifies the computer; a check mid-recording could replace the connection.
    expect(setup.ports.prepareRefresh).toHaveBeenCalledTimes(1);
    expect(setup.ports.send).not.toHaveBeenCalled();
  });

  it("sends nothing when the computer cannot be verified or access ends meanwhile", async () => {
    const { controller, ports, state, base } = await away();
    state.synced = false;
    const request = { ...base, action: "send", text: "Go" } as const;
    expect(
      await controller.handle({ ...request, messageId: "10000000-0000-4000-8000-000000000013" }),
    ).toEqual(unavailable);
    state.synced = true;
    ports.prepareRefresh.mockImplementation(async () => {
      state.allowed = false;
      return true;
    });
    expect(
      await controller.handle({ ...request, messageId: "10000000-0000-4000-8000-000000000014" }),
    ).toEqual(unavailable);
    expect(ports.send).not.toHaveBeenCalled();
  });

  it("does not send to a target whose connection was replaced while verifying", async () => {
    const { controller, ports, setTargets, base } = await away();
    ports.prepareRefresh.mockImplementation(async () => {
      setTargets([{ ...target, identity: "reconnected:project" }]);
      return true;
    });
    expect(
      await controller.handle({
        ...base,
        action: "send",
        messageId: "10000000-0000-4000-8000-000000000015",
        text: "Go",
      }),
    ).toEqual({ ok: false, code: "WATCH_TARGET_UNAVAILABLE" });
    expect(ports.send).not.toHaveBeenCalled();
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
    const start = vi.fn(async (_receive: (request: unknown) => Promise<WatchReply>) => {});
    const bridge: WatchBridge = { start, publish, stop: vi.fn() };
    let listener: (authorityChanged?: boolean, immediate?: boolean) => void = () => {};
    let publishable = true;
    const dispose = mountWatchCompanion(bridge, {
      ...setup.ports,
      canSend: () => true,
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
      receive: () => start.mock.calls[0]![0],
      setPublishable: (value: boolean) => {
        publishable = value;
      },
      last: () => publish.mock.calls.at(-1)![0],
    };
  }

  it("ends a recording on leaving the front only without Apple's access", async () => {
    for (const allowed of [true, false]) {
      const app = mount();
      await vi.waitFor(() => expect(app.publish).toHaveBeenCalledTimes(1));
      const snapshot = app.last();
      const receive = app.receive();
      const voiceId = "20000000-0000-4000-8000-000000000012";
      await receive({
        version: 1,
        action: "voiceStart",
        sessionId: snapshot.sessionId,
        targetId: snapshot.agents[0]!.id,
        voiceId,
      });
      app.state.front = false;
      app.state.allowed = allowed;
      app.notify();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(app.ports.voice.cancel).toHaveBeenCalledTimes(allowed ? 0 : 1);
      app.dispose();
    }
  });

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

describe("watch connection check", () => {
  it("keeps a connection that answers and replaces only a dead one", async () => {
    const reconnect = vi.fn(async () => {});
    let ping: Promise<unknown> | null = Promise.resolve(5);
    const connect = createWatchConnect({ ping: () => ping, reconnect });
    await connect("host");
    expect(reconnect).not.toHaveBeenCalled();
    ping = Promise.reject(new Error("timeout"));
    await connect("host");
    ping = null;
    await connect("host");
    expect(reconnect).toHaveBeenCalledTimes(2);
  });

  it("reads the saved computers first and verifies only the one asked for", async () => {
    let saved: string[] = [];
    const connect = vi.fn(async () => {});
    const prepare = createWatchBackgroundRefresh({
      loaded: async () => {
        saved = ["first", "second"];
      },
      serverIds: () => saved,
      connect,
      demand: () => () => {},
      current: () => true,
      now: () => 0,
      wait: () => new Promise((resolve) => setTimeout(resolve, 0)),
    });
    expect(await prepare("second")).toBe(true);
    expect(connect.mock.calls).toEqual([["second"]]);
  });
});
