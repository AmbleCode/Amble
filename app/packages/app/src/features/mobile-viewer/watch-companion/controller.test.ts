import { describe, expect, it, vi } from "vitest";
import { createWatchController, type WatchTarget } from "./controller";
import { WATCH_MAX_BYTES, WatchRequestSchema, watchJsonBytes } from "./contract";
import { createWatchLiveCallController } from "./live-call";

function fixture() {
  let id = 0;
  let now = 100;
  let targets: WatchTarget[] = [
    {
      serverId: "host",
      agentId: "agent",
      identity: "connection:project",
      title: "Build my app",
      computer: "My Mac",
      project: "Garden",
      status: "working",
      latestReply: "Working on it",
      updatedAt: 1,
    },
  ];
  const send = vi.fn(async () => {});
  const canSend = vi.fn(() => true);
  const controller = createWatchController({
    readTargets: () => targets.slice(),
    send,
    canSend,
    now: () => now,
    uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
  });
  const snapshot = controller.snapshot();
  const request = {
    version: 1,
    action: "send",
    sessionId: snapshot.sessionId,
    targetId: snapshot.agents[0].id,
    messageId: "10000000-0000-4000-8000-000000000001",
    text: "  Make it green  ",
  };
  return {
    controller,
    request,
    send,
    canSend,
    setTargets: (value: WatchTarget[]) => {
      targets = value;
    },
    expire: () => {
      now += 60_000;
    },
    targets,
  };
}
describe("watch companion", () => {
  it("publishes capability readiness without any content", () => {
    const ports = {
      readTargets: () => [],
      send: vi.fn(async () => {}),
      canSend: vi.fn(() => true),
      now: () => 1,
      uuid: () => "00000000-0000-4000-8000-000000000001",
      capabilities: () => ({
        voiceNotes: { available: false, reason: "consent" as const },
        approvals: { available: true },
        fullCommand: { available: true },
        queuedSend: { available: true },
        liveCalls: { available: false, reason: "runtime" as const },
      }),
    };
    const controller = createWatchController(ports);
    expect(controller.snapshot().capabilities).toEqual({
      voiceNotes: { available: false, reason: "consent" },
      approvals: { available: true },
      fullCommand: { available: true },
      queuedSend: { available: true },
      liveCalls: { available: false, reason: "runtime" },
    });
  });

  it("queues a note only after the person chooses to wait, then sends once", async () => {
    let chatBusy = true;
    let id = 0;
    const target: WatchTarget = {
      serverId: "host",
      agentId: "agent",
      identity: "connection:project",
      title: "Build my app",
      computer: "My Mac",
      project: "Garden",
      status: "needsInput",
      latestReply: "",
      updatedAt: 1,
    };
    const send = vi.fn(async () => {});
    const controller = createWatchController({
      readTargets: () => [target],
      send,
      canSend: () => true,
      busy: () => chatBusy,
      now: () => 100,
      uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    });
    const snapshot = controller.snapshot();
    const first = {
      version: 1 as const,
      action: "send" as const,
      sessionId: snapshot.sessionId,
      targetId: snapshot.agents[0]!.id,
      messageId: "10000000-0000-4000-8000-000000000001",
      text: "Make it green",
    };
    expect(await controller.handle(first)).toEqual({ ok: false, code: "WATCH_BUSY" });
    const queued = await controller.handle({
      ...first,
      messageId: "10000000-0000-4000-8000-000000000002",
      queueIfBusy: true,
    });
    expect(queued).toMatchObject({ ok: true, messageId: first.messageId.replace(/1$/u, "2") });
    if (!queued.ok || !("queued" in queued) || !queued.queued) throw new Error("not queued");
    expect(controller.snapshot().agents[0]!.pendingSend).toMatchObject({ id: queued.queued.id });
    expect(send).not.toHaveBeenCalled();

    // The chat frees up; the flush rechecks and sends exactly once.
    chatBusy = false;
    target.status = "idle";
    controller.flush();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      target,
      "Make it green",
      "10000000-0000-4000-8000-000000000002",
    );
    controller.flush();
    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(1);
    expect(controller.snapshot().agents[0]!.pendingSend).toBeUndefined();
    expect(controller.snapshot().agents[0]!.queueResult).toBe("sent");
  });

  it("cancels a queued note and never sends it", async () => {
    const target: WatchTarget = {
      serverId: "host",
      agentId: "agent",
      identity: "connection:project",
      title: "Build my app",
      computer: "My Mac",
      project: "Garden",
      status: "needsInput",
      latestReply: "",
      updatedAt: 1,
    };
    let id = 0;
    const send = vi.fn(async () => {});
    const controller = createWatchController({
      readTargets: () => [target],
      send,
      canSend: () => true,
      busy: () => true,
      now: () => 100,
      uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    });
    const snapshot = controller.snapshot();
    const request = {
      version: 1 as const,
      action: "send" as const,
      sessionId: snapshot.sessionId,
      targetId: snapshot.agents[0]!.id,
      messageId: "10000000-0000-4000-8000-000000000003",
      text: "Make it green",
      queueIfBusy: true,
    };
    const queued = await controller.handle(request);
    if (!queued.ok || !("queued" in queued) || !queued.queued) throw new Error("not queued");
    await controller.handle({
      version: 1,
      action: "cancelQueued",
      sessionId: snapshot.sessionId,
      targetId: snapshot.agents[0]!.id,
      queueId: queued.queued.id,
    });
    target.status = "idle";
    controller.flush();
    await Promise.resolve();
    expect(send).not.toHaveBeenCalled();
    expect(controller.snapshot().agents[0]!.queueResult).toBe("cancelled");
  });

  it("refuses Allow for a command that was cut, but still denies", async () => {
    const target: WatchTarget = {
      serverId: "host",
      agentId: "agent",
      identity: "connection:project",
      title: "Build my app",
      computer: "My Mac",
      project: "Garden",
      status: "needsInput",
      latestReply: "",
      updatedAt: 1,
      approval: {
        requestId: "20000000-0000-4000-8000-000000000001",
        title: "Run command",
        detail: "A very long command",
        command: "echo start",
        commandTruncated: true,
      },
    };
    let id = 0;
    const respond = vi.fn(async () => true);
    const controller = createWatchController({
      readTargets: () => [target],
      send: vi.fn(async () => {}),
      canSend: () => true,
      respond,
      now: () => 100,
      uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    });
    const snapshot = controller.snapshot();
    const approvalId = snapshot.agents[0]!.approval!.id;
    const base = {
      version: 1 as const,
      action: "respond" as const,
      sessionId: snapshot.sessionId,
      targetId: snapshot.agents[0]!.id,
      approvalId,
    };
    expect(
      await controller.handle({
        ...base,
        messageId: "30000000-0000-4000-8000-000000000001",
        decision: "allow",
      }),
    ).toEqual({ ok: false, code: "WATCH_APPROVAL_UNAVAILABLE" });
    expect(respond).not.toHaveBeenCalled();
    expect(
      await controller.handle({
        ...base,
        messageId: "30000000-0000-4000-8000-000000000002",
        decision: "deny",
      }),
    ).toEqual({
      ok: true,
      messageId: "30000000-0000-4000-8000-000000000002",
      resolved: "deny",
    });
    expect(respond).toHaveBeenCalledWith(target, target.approval!.requestId, "deny");
  });

  it("sends reviewed dictation to the exact target, with a stable message ID", async () => {
    const f = fixture();
    expect(await f.controller.handle(f.request)).toEqual({
      ok: true,
      messageId: f.request.messageId,
    });
    expect(f.send).toHaveBeenCalledWith(f.targets[0], "Make it green", f.request.messageId);
  });
  it("coalesces repeated delivery and retains the receipt", async () => {
    const f = fixture();
    const replies = await Promise.all([
      f.controller.handle(f.request),
      f.controller.handle(f.request),
    ]);
    expect(replies[0]).toEqual(replies[1]);
    await f.controller.handle(f.request);
    expect(f.send).toHaveBeenCalledTimes(1);
    expect(await f.controller.handle({ ...f.request, text: "Different note" })).toEqual({
      ok: false,
      code: "WATCH_INVALID_REQUEST",
    });
  });
  it("retains uncertain delivery and never automatically resends", async () => {
    const f = fixture();
    f.send.mockRejectedValue(new Error("private /path and content"));
    expect(await f.controller.handle(f.request)).toEqual({
      ok: false,
      code: "WATCH_DELIVERY_UNKNOWN",
    });
    await f.controller.handle(f.request);
    expect(f.send).toHaveBeenCalledTimes(1);
  });
  it.each(["removed", "connection", "project", "expired", "session", "disposed"])(
    "denies a %s target",
    async (reason) => {
      const f = fixture();
      if (reason === "removed") f.setTargets([]);
      if (reason === "connection" || reason === "project")
        f.setTargets([{ ...f.targets[0], identity: reason }]);
      if (reason === "expired") f.expire();
      if (reason === "session") f.request.sessionId = "20000000-0000-4000-8000-000000000001";
      if (reason === "disposed") f.controller.dispose();
      expect((await f.controller.handle(f.request)).ok).toBe(false);
      expect(f.send).not.toHaveBeenCalled();
    },
  );
  it("checks consent again immediately before dispatch", async () => {
    const f = fixture();
    const pending = f.controller.handle(f.request);
    f.canSend.mockReturnValue(false);
    expect(await pending).toEqual({ ok: false, code: "WATCH_CONSENT_REQUIRED" });
    expect(f.send).not.toHaveBeenCalled();
  });
  it("retires a target revoked between request receipt and dispatch", async () => {
    const f = fixture();
    const pending = f.controller.handle(f.request);
    f.setTargets([]);
    expect(await pending).toEqual({ ok: false, code: "WATCH_TARGET_UNAVAILABLE" });
    expect(f.send).not.toHaveBeenCalled();
  });
  it("prevents another note from racing a pending send to the same agent", async () => {
    const f = fixture();
    let finish!: () => void;
    f.send.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const pending = f.controller.handle(f.request);
    await Promise.resolve();
    const another = {
      ...f.request,
      messageId: "10000000-0000-4000-8000-000000000002",
      text: "Another note",
    };
    expect(await f.controller.handle(another)).toEqual({ ok: false, code: "WATCH_BUSY" });
    finish();
    await pending;
    expect(f.send).toHaveBeenCalledTimes(1);
  });
  it("bounds receipts without evicting an old send ID that could be replayed", async () => {
    const f = fixture();
    for (let i = 1; i <= 256; i++) {
      const request = {
        ...f.request,
        messageId: `10000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      };
      expect((await f.controller.handle(request)).ok).toBe(true);
    }
    expect(
      await f.controller.handle({
        ...f.request,
        messageId: "10000000-0000-4000-8000-000000000257",
      }),
    ).toEqual({ ok: false, code: "WATCH_LIMIT_REACHED" });
    expect((await f.controller.handle(f.request)).ok).toBe(true);
    expect(f.send).toHaveBeenCalledTimes(256);
  });
  it.each(["", " ", "x".repeat(2001)])(
    "rejects an invalid note without losing it in the caller",
    async (text) => {
      const f = fixture();
      expect(await f.controller.handle({ ...f.request, text })).toEqual({
        ok: false,
        code: "WATCH_INVALID_REQUEST",
      });
      expect(f.send).not.toHaveBeenCalled();
    },
  );
  it("rejects extra operations and mismatched protocol versions", async () => {
    const f = fixture();
    for (const request of [
      { ...f.request, version: 2 },
      { ...f.request, action: "approve" },
      { ...f.request, path: "/secret" },
    ])
      expect(await f.controller.handle(request)).toEqual({
        ok: false,
        code: "WATCH_INVALID_REQUEST",
      });
  });
  it("bounds the payload and gives attention priority with honest truncation", () => {
    const f = fixture();
    f.setTargets(
      Array.from({ length: 40 }, (_, i) => ({
        ...f.targets[0],
        agentId: String(i),
        title: "🌳".repeat(200),
        latestReply: "🌳".repeat(1000),
        status: i === 39 ? "needsInput" : "working",
      })),
    );
    const snapshot = f.controller.snapshot();
    expect(snapshot.total).toBe(40);
    expect(snapshot.agents).toHaveLength(20);
    expect(snapshot.agents[0].status).toBe("needsInput");
    expect(watchJsonBytes(JSON.stringify(snapshot))).toBeLessThanOrEqual(WATCH_MAX_BYTES);
    expect(JSON.stringify(snapshot)).not.toContain("connection:project");
    f.setTargets([]);
    expect(f.controller.snapshot().agents).toEqual([]);
    expect(f.controller.snapshot().total).toBe(0);
  });
});

describe("watch approvals and accent", () => {
  const approval = { requestId: "perm-1", title: "Run command", detail: "npm test" };
  function approvalFixture(respond = vi.fn(async () => true)) {
    let id = 0;
    const target: WatchTarget = {
      serverId: "host",
      agentId: "agent",
      identity: "connection:project",
      title: "Build",
      computer: "My Mac",
      project: "Garden",
      status: "needsInput",
      latestReply: "",
      updatedAt: 1,
      approval,
    };
    let targets = [target];
    const controller = createWatchController({
      readTargets: () => targets.slice(),
      send: vi.fn(async () => {}),
      canSend: () => true,
      respond,
      accent: () => "#326B9E",
      now: () => 100,
      uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    });
    const snapshot = controller.snapshot();
    const row = snapshot.agents[0]!;
    const request = {
      version: 1,
      action: "respond",
      sessionId: snapshot.sessionId,
      targetId: row.id,
      approvalId: row.approval!.id,
      messageId: "10000000-0000-4000-8000-000000000009",
      decision: "allow",
    };
    return {
      controller,
      snapshot,
      request,
      respond,
      setTargets: (v: WatchTarget[]) => (targets = v),
    };
  }
  it("shows a bounded approval and the phone accent, and answers it once", async () => {
    const f = approvalFixture();
    expect(f.snapshot.accent).toBe("#326B9E");
    expect(f.snapshot.agents[0]!.approval).toMatchObject({
      title: "Run command",
      detail: "npm test",
    });
    expect(await f.controller.handle(f.request)).toEqual({
      ok: true,
      messageId: f.request.messageId,
      resolved: "allow",
    });
    await f.controller.handle(f.request);
    expect(f.respond).toHaveBeenCalledTimes(1);
    expect(f.respond).toHaveBeenCalledWith(expect.anything(), "perm-1", "allow");
  });
  it("refuses when the request changed, and never resends an unconfirmed answer", async () => {
    const f = approvalFixture();
    f.setTargets([]);
    expect(await f.controller.handle(f.request)).toEqual({
      ok: false,
      code: "WATCH_APPROVAL_UNAVAILABLE",
    });
    const g = approvalFixture(vi.fn(async () => false));
    expect(await g.controller.handle(g.request)).toEqual({
      ok: false,
      code: "WATCH_DELIVERY_UNKNOWN",
    });
    await g.controller.handle(g.request);
    expect(g.respond).toHaveBeenCalledTimes(1);
  });
  it("rejects a wrong approval ID and an unsafe accent is dropped", async () => {
    const f = approvalFixture();
    expect(
      await f.controller.handle({
        ...f.request,
        approvalId: "20000000-0000-4000-8000-000000000001",
      }),
    ).toEqual({ ok: false, code: "WATCH_APPROVAL_UNAVAILABLE" });
    const bad = createWatchController({
      readTargets: () => [],
      send: vi.fn(),
      canSend: () => true,
      accent: () => "red; drop",
      now: () => 1,
      uuid: () => "00000000-0000-4000-8000-000000000001",
    });
    expect(bad.snapshot().accent).toBeUndefined();
  });
});

describe("watch voice notes", () => {
  const voiceId = "30000000-0000-4000-8000-000000000001";
  function voiceFixture(
    overrides: Partial<NonNullable<Parameters<typeof createWatchController>[0]["voice"]>> = {},
  ) {
    let id = 0;
    let identity = "connection:project";
    const voice = {
      start: vi.fn(async () => {}),
      chunk: vi.fn(),
      finish: vi.fn(async () => "  Make the header green  "),
      cancel: vi.fn(),
      ...overrides,
    };
    const target: WatchTarget = {
      serverId: "host",
      agentId: "agent",
      identity,
      title: "Build",
      computer: "My Mac",
      project: "Garden",
      status: "idle",
      latestReply: "",
      updatedAt: 1,
    };
    const controller = createWatchController({
      readTargets: () => [{ ...target, identity }],
      send: vi.fn(async () => {}),
      canSend: () => true,
      voice,
      now: () => 100,
      uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    });
    const snapshot = controller.snapshot();
    const base = { version: 1, sessionId: snapshot.sessionId, voiceId };
    return {
      controller,
      voice,
      start: { ...base, action: "voiceStart", targetId: snapshot.agents[0]!.id },
      chunk: (seq: number) => ({ ...base, action: "voiceChunk", seq, audio: "AAAA" }),
      finish: (finalSeq: number) => ({ ...base, action: "voiceFinish", finalSeq }),
      cancel: { ...base, action: "voiceCancel" },
      revoke: () => (identity = "other"),
    };
  }
  it("relays ordered chunks and returns a bounded, trimmed transcript", async () => {
    const f = voiceFixture();
    expect(await f.controller.handle(f.start)).toEqual({ ok: true, voiceId });
    expect(await f.controller.handle(f.chunk(0))).toEqual({ ok: true, voiceId });
    expect(await f.controller.handle(f.chunk(1))).toEqual({ ok: true, voiceId });
    expect(await f.controller.handle(f.finish(1))).toEqual({
      ok: true,
      voiceId,
      text: "Make the header green",
    });
    expect(f.voice.chunk).toHaveBeenCalledTimes(2);
    // Finished: nothing is left to continue or replay.
    expect(await f.controller.handle(f.chunk(2))).toEqual({
      ok: false,
      code: "WATCH_VOICE_UNAVAILABLE",
    });
  });
  it("allows one recording at a time and rejects gaps, then discards the recording", async () => {
    const f = voiceFixture();
    await f.controller.handle(f.start);
    expect(
      await f.controller.handle({ ...f.start, voiceId: "30000000-0000-4000-8000-000000000002" }),
    ).toEqual({ ok: false, code: "WATCH_BUSY" });
    expect(await f.controller.handle(f.chunk(1))).toEqual({
      ok: false,
      code: "WATCH_INVALID_REQUEST",
    });
    expect(f.voice.cancel).toHaveBeenCalledWith(voiceId);
  });
  it("cancels when the target's authority changes mid-recording", async () => {
    const f = voiceFixture();
    await f.controller.handle(f.start);
    await f.controller.handle(f.chunk(0));
    f.revoke();
    expect(await f.controller.handle(f.chunk(1))).toEqual({
      ok: false,
      code: "WATCH_TARGET_UNAVAILABLE",
    });
    expect(f.voice.cancel).toHaveBeenCalledWith(voiceId);
  });
  it.each(["chunk", "finish"] as const)(
    "sends no %s once the third-party AI switch is turned off",
    async (step) => {
      let allowed = true;
      const f = voiceFixture({ allowed: () => allowed });
      await f.controller.handle(f.start);
      await f.controller.handle(f.chunk(0));
      allowed = false;
      expect(await f.controller.handle(step === "chunk" ? f.chunk(1) : f.finish(0))).toEqual({
        ok: false,
        code: "WATCH_CONSENT_REQUIRED",
      });
      expect(f.voice.chunk).toHaveBeenCalledTimes(1);
      expect(f.voice.finish).not.toHaveBeenCalled();
      expect(f.voice.cancel).toHaveBeenCalledWith(voiceId);
    },
  );
  it("never forwards transcription errors and refuses a finish that misses chunks", async () => {
    const f = voiceFixture({
      finish: vi.fn(async () => Promise.reject(new Error("/private/path"))),
    });
    await f.controller.handle(f.start);
    await f.controller.handle(f.chunk(0));
    expect(await f.controller.handle(f.finish(0))).toEqual({
      ok: false,
      code: "WATCH_VOICE_FAILED",
    });
    const g = voiceFixture();
    await g.controller.handle(g.start);
    await g.controller.handle(g.chunk(0));
    expect(await g.controller.handle(g.finish(5))).toEqual({
      ok: false,
      code: "WATCH_INVALID_REQUEST",
    });
  });
  it("cancels an active recording on dispose and rejects malformed audio", async () => {
    const f = voiceFixture();
    await f.controller.handle(f.start);
    expect(await f.controller.handle({ ...f.chunk(0), audio: "not base64!!" })).toEqual({
      ok: false,
      code: "WATCH_INVALID_REQUEST",
    });
    f.controller.dispose();
    expect(f.voice.cancel).toHaveBeenCalledWith(voiceId);
  });
});

describe("watch calls, replies and voice limits", () => {
  function wired() {
    let id = 0;
    const target: WatchTarget = {
      serverId: "host",
      agentId: "agent",
      identity: "connection:project",
      title: "Build my app",
      computer: "My Mac",
      project: "Garden",
      status: "idle",
      latestReply: "",
      updatedAt: 1,
    };
    const uuid = () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`;
    const stop = vi.fn(async () => {});
    const liveCall = createWatchLiveCallController({
      now: () => 100,
      uuid,
      canCall: () => ({ available: true }),
      findTarget: (targetKey, identity) => ({ targetKey, identity, title: target.title }),
      start: async () => {},
      stop,
    });
    const follow = vi.fn();
    const catchUp = vi.fn(async () => {
      target.latestReply = "Done.";
    });
    const controller = createWatchController({
      readTargets: () => [{ ...target }],
      send: async () => {},
      canSend: () => true,
      now: () => 100,
      uuid,
      liveCall,
      follow,
      catchUp,
      voiceBytes: 32_000,
    });
    const snapshot = controller.snapshot();
    const base = { version: 1 as const, sessionId: snapshot.sessionId };
    return { controller, snapshot, base, stop, follow, catchUp, target };
  }

  it("replaces a call the watch lost instead of refusing every new one", async () => {
    const f = wired();
    const call = { ...f.base, action: "callStart", targetId: f.snapshot.agents[0]!.id };
    const first = await f.controller.handle(call);
    const second = await f.controller.handle(call);
    expect(second).toMatchObject({ ok: true, call: { state: "active" } });
    expect(second).not.toEqual(first);
    expect(f.stop).toHaveBeenCalledTimes(1);
  });

  it("reads new replies before answering a refresh, and follows a chat it sends to", async () => {
    const f = wired();
    const reply = await f.controller.handle({ version: 1, action: "refresh" });
    if (!reply.ok || !("snapshot" in reply)) throw new Error("no snapshot");
    expect(reply.snapshot?.agents[0]?.latestReply).toBe("Done.");
    await f.controller.handle({
      ...f.base,
      action: "send",
      targetId: reply.snapshot!.agents[0]!.id,
      messageId: "10000000-0000-4000-8000-000000000001",
      text: "Make it green",
    });
    expect(f.follow).toHaveBeenCalledWith(expect.objectContaining({ agentId: "agent" }));
  });

  it("tells the watch how much audio one message may carry, and accepts that much", async () => {
    const f = wired();
    expect(f.snapshot.voiceBytes).toBe(32_000);
    const chunk = {
      ...f.base,
      action: "voiceChunk",
      voiceId: "20000000-0000-4000-8000-000000000001",
      seq: 0,
      audio: Buffer.alloc(32_000, 1).toString("base64"),
    };
    expect(WatchRequestSchema.safeParse(chunk).success).toBe(true);
    const oversized = { ...chunk, audio: Buffer.alloc(32_100, 1).toString("base64") };
    expect(WatchRequestSchema.safeParse(oversized).success).toBe(false);
  });
});

describe("watch queued note while it is being sent", () => {
  it("still shows it waiting until the outcome is known", async () => {
    let id = 0;
    let busy = true;
    let delivered = () => {};
    const target: WatchTarget = {
      serverId: "host",
      agentId: "agent",
      identity: "connection:project",
      title: "Build my app",
      computer: "My Mac",
      project: "Garden",
      status: "idle",
      latestReply: "",
      updatedAt: 1,
    };
    const controller = createWatchController({
      readTargets: () => [target],
      send: () =>
        new Promise<void>((resolve) => {
          delivered = resolve;
        }),
      canSend: () => true,
      busy: () => busy,
      now: () => 100,
      uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    });
    const first = controller.snapshot();
    await controller.handle({
      version: 1,
      action: "send",
      sessionId: first.sessionId,
      targetId: first.agents[0]!.id,
      messageId: "10000000-0000-4000-8000-000000000001",
      text: "Make it green",
      queueIfBusy: true,
    });
    busy = false;
    controller.flush();
    const sending = controller.snapshot().agents[0]!;
    expect(sending.pendingSend).toBeDefined();
    expect(sending.queueResult).toBeUndefined();
    await vi.waitFor(() => {
      delivered();
      expect(controller.snapshot().agents[0]!.queueResult).toBe("sent");
    });
    expect(controller.snapshot().agents[0]!.pendingSend).toBeUndefined();
  });
});
