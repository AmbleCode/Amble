import { describe, expect, it, vi } from "vitest";
import type { NativeSnapshotResult } from "@getpaseo/protocol/whole-desktop";
import {
  AgentRemoteDesktopService,
  UNTRUSTED_SCREEN_NOTICE,
  type AgentCaller,
  type AgentRemoteDesktopAudit,
  type DecidingPrincipal,
  type SnapshotRequest,
} from "./index.js";

const agent: AgentCaller = {
  agentId: "agent-1",
  ownerLevel: true,
  hostRun: true,
  botManaged: false,
};
const owner: DecidingPrincipal = { ownerLevel: true, deviceId: "phone-1" };
const image: NativeSnapshotResult = {
  status: "image",
  format: "jpeg",
  base64: "SECRET-IMAGE-BYTES",
  width: 1568,
  height: 980,
  capturedAtMs: 5,
};

function setup(overrides: Partial<Parameters<typeof build>[0]> = {}) {
  return build(overrides);
}

function build(
  options: {
    available?: boolean;
    plan?: boolean;
    access?: boolean;
    screens?: { id: string; name: string }[];
    capture?: (request: SnapshotRequest) => Promise<NativeSnapshotResult>;
    limits?: Record<string, number>;
  } = {},
) {
  const state = {
    now: 1_000_000,
    available: options.available ?? true,
    plan: options.plan ?? true,
    access: options.access ?? true,
    screens: options.screens ?? [{ id: "screen:0", name: "Main" }],
    ids: 0,
  };
  const audit: AgentRemoteDesktopAudit[] = [];
  const captures: SnapshotRequest[] = [];
  let changes = 0;
  const service = new AgentRemoteDesktopService({
    nowMs: () => state.now,
    newId: () => `s${++state.ids}`,
    featureAvailable: () => state.available,
    planAllows: () => state.plan,
    desktopAccessAllowed: () => state.access,
    listScreens: () => state.screens,
    capture:
      options.capture ??
      (async (request) => {
        captures.push(request);
        return image;
      }),
    controlEnabled: () => false,
    controlAvailable: () => false,
    sendInput: async () => ({ status: "applied" }),
    audit: (entry) => audit.push(entry),
    changed: () => {
      changes += 1;
    },
    ...(options.limits ? { limits: options.limits } : {}),
  });
  return { service, state, audit, captures, changes: () => changes };
}

function approved(options?: Parameters<typeof build>[0]) {
  const ctx = build(options);
  const request = ctx.service.requestSession(agent, { screenId: "screen:0" });
  if (!request.ok) throw new Error("request refused");
  expect(ctx.service.decide(owner, request.sessionId, "approve")).toEqual({
    ok: true,
    state: "active",
  });
  return { ...ctx, sessionId: request.sessionId };
}

describe("agent remote desktop: requesting a session", () => {
  it("creates a pending session that shows nothing until an Owner approves", async () => {
    const { service, captures } = setup();
    const request = service.requestSession(agent, { screenId: "screen:0" });
    expect(request).toMatchObject({ ok: true, state: "pending" });
    if (!request.ok) return;
    expect(await service.snapshot(agent, request.sessionId)).toEqual({
      ok: false,
      code: "ARD_APPROVAL_PENDING",
    });
    expect(captures).toHaveLength(0);
  });

  it.each([
    ["a Bots-managed agent", { ...agent, botManaged: true }, "ARD_BOT_REFUSED"],
    ["a caller without Owner authority", { ...agent, ownerLevel: false }, "ARD_CALLER_REFUSED"],
    [
      "a caller that is not a host-run project agent",
      { ...agent, hostRun: false },
      "ARD_CALLER_REFUSED",
    ],
  ] as const)("refuses %s before any session exists", (_label, caller, code) => {
    const { service } = setup();
    expect(service.requestSession(caller, { screenId: "screen:0" })).toEqual({ ok: false, code });
    expect(service.listActive()).toEqual([]);
  });

  it("refuses when the host or engine lacks the capability or desktop access", () => {
    expect(
      setup({ available: false }).service.requestSession(agent, { screenId: "screen:0" }),
    ).toEqual({
      ok: false,
      code: "ARD_NOT_AVAILABLE",
    });
    expect(
      setup({ access: false }).service.requestSession(agent, { screenId: "screen:0" }),
    ).toEqual({
      ok: false,
      code: "ARD_DESKTOP_ACCESS_OFF",
    });
  });

  it("refuses a screen the host does not list, so a typo or stale id fails closed", () => {
    expect(setup().service.requestSession(agent, { screenId: "screen:9" })).toEqual({
      ok: false,
      code: "ARD_UNKNOWN_SCREEN",
    });
  });

  it("reuses one pending request for the same agent and screen", () => {
    const { service } = setup();
    const first = service.requestSession(agent, { screenId: "screen:0" });
    const second = service.requestSession(agent, { screenId: "screen:0" });
    expect(first).toEqual(second);
    expect(service.listActive()).toHaveLength(1);
  });
});

describe("agent remote desktop: approval", () => {
  it("lets only an Owner-level principal decide, and an agent cannot", () => {
    const { service } = setup();
    const request = service.requestSession(agent, { screenId: "screen:0" });
    if (!request.ok) throw new Error("unexpected");
    const viewer: DecidingPrincipal = { ownerLevel: false, deviceId: "viewer" };
    expect(service.decide(viewer, request.sessionId, "approve")).toEqual({
      ok: false,
      code: "ARD_NOT_OWNER",
    });
    expect(service.status(agent, request.sessionId)).toMatchObject({ ok: true, state: "pending" });
  });

  it("denial ends the session and later calls say it was denied", async () => {
    const { service } = setup();
    const request = service.requestSession(agent, { screenId: "screen:0" });
    if (!request.ok) throw new Error("unexpected");
    expect(service.decide(owner, request.sessionId, "deny")).toEqual({ ok: true, state: "ended" });
    expect(await service.snapshot(agent, request.sessionId)).toEqual({
      ok: false,
      code: "ARD_APPROVAL_DENIED",
    });
  });

  it("an unanswered request expires and cannot be approved late", async () => {
    const { service, state } = setup();
    const request = service.requestSession(agent, { screenId: "screen:0" });
    if (!request.ok) throw new Error("unexpected");
    state.now += 120_000;
    expect(service.decide(owner, request.sessionId, "approve")).toEqual({
      ok: false,
      code: "ARD_APPROVAL_EXPIRED",
    });
    expect(await service.snapshot(agent, request.sessionId)).toEqual({
      ok: false,
      code: "ARD_APPROVAL_EXPIRED",
    });
  });

  it("will not approve when a live host condition has since been lost", () => {
    const { service, state } = setup();
    const request = service.requestSession(agent, { screenId: "screen:0" });
    if (!request.ok) throw new Error("unexpected");
    state.access = false;
    expect(service.decide(owner, request.sessionId, "approve")).toEqual({
      ok: false,
      code: "ARD_DESKTOP_ACCESS_OFF",
    });
  });

  describe("plan (Free keeps local use; relayed use needs a paid plan)", () => {
    const remoteOwner = { ownerLevel: true, deviceId: "dev-remote", remote: true };

    it("a Free host still lets an agent request, and a local Owner approve and view", async () => {
      const { service, captures } = setup({ plan: false });
      const request = service.requestSession(agent, { screenId: "screen:0" });
      if (!request.ok) throw new Error("request refused on Free");
      expect(service.decide({ ...owner, remote: false }, request.sessionId, "approve")).toEqual({
        ok: true,
        state: "active",
      });
      expect(await service.snapshot(agent, request.sessionId)).toMatchObject({ ok: true });
      expect(captures).toHaveLength(1);
    });

    it("a Free host refuses approval from a relayed connection and leaves the request pending", () => {
      const { service } = setup({ plan: false });
      const request = service.requestSession(agent, { screenId: "screen:0" });
      if (!request.ok) throw new Error("unexpected");
      expect(service.decide(remoteOwner, request.sessionId, "approve")).toEqual({
        ok: false,
        code: "ARD_PLAN_REQUIRED",
      });
      expect(service.listActive()[0]?.state).toBe("pending");
    });

    it("a paid host lets a relayed Owner approve, and the session ends if the plan later lapses", async () => {
      const { service, state, captures } = setup();
      const request = service.requestSession(agent, { screenId: "screen:0" });
      if (!request.ok) throw new Error("unexpected");
      expect(service.decide(remoteOwner, request.sessionId, "approve")).toEqual({
        ok: true,
        state: "active",
      });
      expect(await service.snapshot(agent, request.sessionId)).toMatchObject({ ok: true });
      state.plan = false;
      state.now += 5_000;
      expect(await service.snapshot(agent, request.sessionId)).toEqual({
        ok: false,
        code: "ARD_SESSION_REVOKED",
      });
      expect(captures).toHaveLength(1);
      expect(service.listActive()).toEqual([]);
    });

    it("a session approved locally keeps working on a host whose plan lapses", async () => {
      const { service, state } = setup();
      const request = service.requestSession(agent, { screenId: "screen:0" });
      if (!request.ok) throw new Error("unexpected");
      service.decide({ ...owner, remote: false }, request.sessionId, "approve");
      state.plan = false;
      state.now += 5_000;
      expect(await service.snapshot(agent, request.sessionId)).toMatchObject({ ok: true });
    });
  });

  it("an approved session belongs to one agent; another agent cannot use, read or end it", async () => {
    const { service, sessionId } = approved();
    const other: AgentCaller = { ...agent, agentId: "agent-2" };
    expect(await service.snapshot(other, sessionId)).toEqual({
      ok: false,
      code: "ARD_WRONG_AGENT",
    });
    expect(service.status(other, sessionId)).toEqual({ ok: false, code: "ARD_WRONG_AGENT" });
    expect(service.endByAgent(other, sessionId)).toEqual({ ok: false, code: "ARD_WRONG_AGENT" });
    expect(service.status(agent, sessionId)).toMatchObject({ ok: true, state: "active" });
  });

  it("an unknown session id is refused", async () => {
    const { service } = setup();
    expect(await service.snapshot(agent, "nope")).toEqual({
      ok: false,
      code: "ARD_NO_SUCH_SESSION",
    });
  });
});

describe("agent remote desktop: taking a snapshot", () => {
  it("returns a bounded image with the untrusted-screen notice and clamps the requested size", async () => {
    const { service, sessionId, captures } = approved();
    const result = await service.snapshot(agent, sessionId, { maxWidth: 99_999, maxHeight: 10 });
    expect(result).toMatchObject({
      ok: true,
      image: { format: "jpeg", width: 1568, height: 980 },
      notice: UNTRUSTED_SCREEN_NOTICE,
    });
    expect(captures[0]).toEqual({
      sourceId: "screen:0",
      maxWidth: 1568,
      maxHeight: 160,
      quality: 70,
    });
  });

  it("rate limits a second snapshot inside the interval and allows it afterwards", async () => {
    const { service, sessionId, state } = approved();
    expect((await service.snapshot(agent, sessionId)).ok).toBe(true);
    const limited = await service.snapshot(agent, sessionId);
    expect(limited).toEqual({ ok: false, code: "ARD_RATE_LIMITED", retryAfterMs: 1000 });
    state.now += 1000;
    expect((await service.snapshot(agent, sessionId)).ok).toBe(true);
  });

  it("allows one capture at a time and clears the slot when it finishes", async () => {
    let release: (value: NativeSnapshotResult) => void = () => undefined;
    const { service, sessionId, state } = approved({
      capture: () => new Promise<NativeSnapshotResult>((resolve) => (release = resolve)),
    });
    const first = service.snapshot(agent, sessionId);
    expect(await service.snapshot(agent, sessionId)).toEqual({ ok: false, code: "ARD_BUSY" });
    release(image);
    expect((await first).ok).toBe(true);
    state.now += 1000;
    const second = service.snapshot(agent, sessionId);
    release(image);
    expect((await second).ok).toBe(true);
  });

  it("gives up at the deadline without retrying and frees the slot", async () => {
    let calls = 0;
    const { service, sessionId, state } = approved({
      limits: { snapshotDeadlineMs: 20 },
      capture: () => {
        calls += 1;
        return new Promise<NativeSnapshotResult>(() => undefined);
      },
    });
    const result = await service.snapshot(agent, sessionId);
    expect(result).toEqual({ ok: false, code: "ARD_SNAPSHOT_UNAVAILABLE", reason: "failed" });
    expect(calls).toBe(1);
    state.now += 1000;
    const again = service.snapshot(agent, sessionId);
    expect(calls).toBe(2);
    void again;
  });

  it("reports why the engine could not capture instead of returning an empty image", async () => {
    const { service, sessionId } = approved({
      capture: async () => ({ status: "unavailable", reason: "permission" }),
    });
    expect(await service.snapshot(agent, sessionId)).toEqual({
      ok: false,
      code: "ARD_SNAPSHOT_UNAVAILABLE",
      reason: "permission",
    });
  });

  it("refuses an oversized image", async () => {
    const { service, sessionId } = approved({
      limits: { maxBase64Bytes: 4 },
      capture: async () => image,
    });
    expect(await service.snapshot(agent, sessionId)).toEqual({ ok: false, code: "ARD_TOO_LARGE" });
  });

  it("treats an engine denial as a revoked session", async () => {
    const { service, sessionId } = approved({
      capture: async () => ({ status: "denied", code: "STREAM_REVOKED" }),
    });
    expect(await service.snapshot(agent, sessionId)).toEqual({
      ok: false,
      code: "ARD_SESSION_REVOKED",
    });
  });
});

describe("agent remote desktop: losing authority mid-session", () => {
  it("ends the session when a live condition is lost between calls", async () => {
    for (const lose of ["access", "available"] as const) {
      const { service, sessionId, state } = approved();
      state[lose] = false;
      expect(await service.snapshot(agent, sessionId)).toEqual({
        ok: false,
        code: "ARD_SESSION_REVOKED",
      });
      state[lose] = true;
      expect(await service.snapshot(agent, sessionId)).toEqual({
        ok: false,
        code: "ARD_SESSION_REVOKED",
      });
    }
  });

  it("ends the session when the screen disappears", async () => {
    const { service, sessionId, state } = approved();
    state.screens = [];
    expect(await service.snapshot(agent, sessionId)).toEqual({
      ok: false,
      code: "ARD_SESSION_REVOKED",
    });
  });

  it("drops a capture that finishes after the session was revoked, never delivering the image", async () => {
    let release: (value: NativeSnapshotResult) => void = () => undefined;
    const { service, sessionId } = approved({
      capture: () => new Promise<NativeSnapshotResult>((resolve) => (release = resolve)),
    });
    const pending = service.snapshot(agent, sessionId);
    service.revokeAll();
    release(image);
    expect(await pending).toEqual({ ok: false, code: "ARD_SESSION_REVOKED" });
  });

  it("drops a capture that finishes after the owner turned desktop access off", async () => {
    let release: (value: NativeSnapshotResult) => void = () => undefined;
    const { service, sessionId, state } = approved({
      capture: () => new Promise<NativeSnapshotResult>((resolve) => (release = resolve)),
    });
    const pending = service.snapshot(agent, sessionId);
    state.access = false;
    release(image);
    expect(await pending).toEqual({ ok: false, code: "ARD_SESSION_REVOKED" });
  });

  it("ends an approved session at its maximum duration", async () => {
    const { service, sessionId, state } = approved();
    state.now += 30 * 60_000;
    expect(await service.snapshot(agent, sessionId)).toEqual({
      ok: false,
      code: "ARD_SESSION_ENDED",
    });
  });

  it("revokeAll ends pending and active sessions and clears the banner list", () => {
    const { service } = approved();
    service.requestSession({ ...agent, agentId: "agent-2" }, { screenId: "screen:0" });
    expect(service.listActive()).toHaveLength(2);
    service.revokeAll();
    expect(service.listActive()).toEqual([]);
  });

  it("lets the owner end any session and the agent end its own", () => {
    const first = approved();
    expect(first.service.endByOwner({ ownerLevel: false, deviceId: "x" }, first.sessionId)).toEqual(
      {
        ok: false,
        code: "ARD_NOT_OWNER",
      },
    );
    expect(first.service.endByOwner(owner, first.sessionId)).toEqual({ ok: true });
    const second = approved();
    expect(second.service.endByAgent(agent, second.sessionId)).toEqual({ ok: true });
    expect(second.service.status(agent, second.sessionId)).toEqual({
      ok: false,
      code: "ARD_SESSION_ENDED",
    });
  });

  it("re-checks the caller on every call, not only when the session was created", async () => {
    const { service, sessionId } = approved();
    expect(await service.snapshot({ ...agent, botManaged: true }, sessionId)).toEqual({
      ok: false,
      code: "ARD_BOT_REFUSED",
    });
  });
});

describe("agent remote desktop: audit and banner", () => {
  it("records the lifecycle by name and never includes image content", async () => {
    const { service, sessionId, audit } = approved();
    await service.snapshot(agent, sessionId);
    service.endByAgent(agent, sessionId);
    expect(audit.map((entry) => entry.event)).toEqual([
      "requested",
      "approved",
      "snapshot",
      "ended",
    ]);
    expect(JSON.stringify(audit)).not.toContain("SECRET-IMAGE-BYTES");
    expect(audit.find((entry) => entry.event === "approved")).toMatchObject({
      byDevice: "phone-1",
    });
  });

  it("tells clients when the set of sessions changes so the banner can update", () => {
    const { service, changes } = setup();
    const request = service.requestSession(agent, { screenId: "screen:0" });
    if (!request.ok) throw new Error("unexpected");
    const afterRequest = changes();
    service.decide(owner, request.sessionId, "approve");
    service.endByAgent(agent, request.sessionId);
    expect(afterRequest).toBe(1);
    expect(changes()).toBe(3);
  });
});

describe("agent remote desktop: input and Amble's own approvals", () => {
  function controlling(state: { blocked: boolean }) {
    const sent: unknown[] = [];
    const noteInput = vi.fn();
    const service = new AgentRemoteDesktopService({
      nowMs: () => 1_000_000,
      newId: () => "s1",
      featureAvailable: () => true,
      planAllows: () => true,
      desktopAccessAllowed: () => true,
      listScreens: () => [{ id: "screen:0", name: "Main" }],
      capture: async () => image,
      controlEnabled: () => true,
      controlAvailable: () => true,
      sendInput: async (_screen, events) => {
        sent.push(events);
        return { status: "applied" };
      },
      inputBlocked: () => state.blocked,
      noteInput,
      audit: () => {},
    });
    const request = service.requestSession(agent, { screenId: "screen:0" });
    if (!request.ok) throw new Error("request refused");
    return { service, sent, noteInput, sessionId: request.sessionId };
  }

  it("sends nothing while the person has an approval to answer", async () => {
    const state = { blocked: true };
    const ctx = controlling(state);
    const key = { action: "key", key: "Enter" } as const;
    expect(await ctx.service.input(agent, ctx.sessionId, key)).toEqual({
      ok: false,
      code: "ARD_APPROVAL_PENDING",
    });
    expect(ctx.sent).toEqual([]);
    expect(ctx.noteInput).not.toHaveBeenCalled();
    state.blocked = false;
    expect(await ctx.service.input(agent, ctx.sessionId, key)).toEqual({ ok: true });
    expect(ctx.sent).toHaveLength(1);
    // Noted before and after, so the whole send is covered.
    expect(ctx.noteInput).toHaveBeenCalledTimes(2);
  });
});
