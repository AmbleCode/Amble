import { expect, test, vi } from "vitest";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { SessionDelivery } from "../../../server/session/owned-subscriptions/index.js";
import { WholeDesktopService } from "./service.js";
import { DesktopSessionController } from "./session.js";
import { defaultDesktopConfig } from "./store.js";

test("controller advertises view-only independently and forwards live control authority", async () => {
  const source = {};
  const sent: SessionOutboundMessage[] = [];
  const delivery = new SessionDelivery((_source, message) => sent.push(message));
  delivery.attach(source, true);
  const controlAllowed = vi.fn(() => false);
  const open = vi.fn(async () => ({
    status: "denied" as const,
    code: "STREAM_ACCESS_DENIED" as const,
  }));
  const reconcileAccess = vi.fn();
  const controller = new DesktopSessionController({
    service: {
      status: async () => ({
        available: true,
        protocol: "native",
        reason: null,
        grant: "desktop-control",
      }),
      open,
      reconcileAccess,
      activeSessions: 0,
    } as unknown as WholeDesktopService,
    delivery,
    kind: "owner",
    allowed: () => true,
    controlAllowed,
    canConfigure: () => false,
    reply: (message) => delivery.reply(message),
  });
  try {
    for (const message of [
      { type: "stream.desktop.status.request", requestId: "status" },
      { type: "stream.desktop.open.request", requestId: "open", grant: "desktop-control" },
    ] as const)
      await delivery.request(source, message, async () => {
        await controller.dispatch(message);
      });
    expect(sent[0]).toMatchObject({
      payload: { availability: { available: true, grant: "desktop-view" } },
    });
    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({ controlAllowed }),
      expect.anything(),
    );
    controller.policyChanged();
    expect(reconcileAccess).toHaveBeenCalledOnce();
  } finally {
    await delivery.close();
  }
});

test("clipboard completion after physical source replacement sends no old content", async () => {
  const source = {},
    replacement = {};
  const sent: SessionOutboundMessage[] = [];
  const delivery = new SessionDelivery((_source, message) => sent.push(message));
  delivery.attach(source, true);
  let finish!: (result: { status: "read"; text: string }) => void;
  const nativeClipboard = vi.fn(
    () =>
      new Promise<{ status: "read"; text: string }>((resolve) => {
        finish = resolve;
      }),
  );
  const controller = new DesktopSessionController({
    service: { nativeClipboard } as unknown as WholeDesktopService,
    delivery,
    kind: "owner",
    allowed: () => true,
    canConfigure: () => true,
    reply: (message) => delivery.reply(message),
  });
  const message: SessionInboundMessage = {
    type: "stream.desktop.clipboard.read.request",
    requestId: "clipboard-read",
    sessionId: "session",
    authorized: true,
  };
  try {
    const pending = delivery.request(source, message, async () => {
      await controller.dispatch(message);
    });
    await vi.waitFor(() => expect(nativeClipboard).toHaveBeenCalledOnce());
    await delivery.detach(source);
    delivery.attach(replacement, true);
    finish({ status: "read", text: "secret" });
    await pending;
    expect(sent).toHaveLength(0);
  } finally {
    await delivery.close();
  }
});

test("desktop controller passes the native lock gate and reconciles host lock reports", async () => {
  const source = {};
  const delivery = new SessionDelivery(() => undefined);
  delivery.attach(source, true);
  const status = vi.fn(async () => ({
    available: false as const,
    protocol: null,
    reason: "access-denied" as const,
  }));
  const reconcileNativeAccess = vi.fn();
  const nativeAllowed = vi.fn(() => false);
  const controller = new DesktopSessionController({
    service: { status, reconcileNativeAccess, activeSessions: 0 } as unknown as WholeDesktopService,
    delivery,
    kind: "owner",
    allowed: () => true,
    nativeAllowed,
    nativeInputAllowed: () => false,
    canConfigure: () => false,
    reply: (message) => delivery.reply(message),
  });
  try {
    const message: SessionInboundMessage = {
      type: "stream.desktop.status.request",
      requestId: "locked-status",
    };
    await delivery.request(source, message, async () => {
      await controller.dispatch(message);
    });
    expect(status).toHaveBeenCalledOnce();
    expect(status).toHaveBeenCalledWith(
      "owner",
      expect.any(Function),
      false,
      source,
      nativeAllowed,
    );
    controller.hostLockChanged();
    expect(reconcileNativeAccess).toHaveBeenCalledOnce();
  } finally {
    await delivery.close();
  }
});

test("desktop status names a locked screen", async () => {
  const source = {};
  const sent: SessionOutboundMessage[] = [];
  const delivery = new SessionDelivery((_source, message) => sent.push(message));
  delivery.attach(source, true);
  const controller = new DesktopSessionController({
    service: {
      status: async () => ({ available: false, protocol: null, reason: "access-denied" }),
      activeSessions: 0,
    } as unknown as WholeDesktopService,
    delivery,
    kind: "owner",
    allowed: () => true,
    screenLocked: () => true,
    canConfigure: () => false,
    reply: (message) => delivery.reply(message),
  });
  try {
    const message: SessionInboundMessage = {
      type: "stream.desktop.status.request",
      requestId: "locked",
    };
    await delivery.request(source, message, () => controller.dispatch(message));
    expect(JSON.stringify(sent)).toContain('"hostScreen":"locked"');
  } finally {
    await delivery.close();
  }
});

test("a lock the host still allows is reported apart from one it cannot show", async () => {
  const sent: unknown[] = [];
  const delivery = new SessionDelivery((_source, message) => sent.push(message));
  const source = {};
  delivery.attach(source, true);
  const controller = new DesktopSessionController({
    service: {
      status: async () => ({ available: false, protocol: null, reason: "access-denied" }),
      activeSessions: 0,
    } as unknown as WholeDesktopService,
    delivery,
    kind: "owner",
    allowed: () => true,
    screenLocked: () => false,
    lockedButAllowed: () => true,
    canConfigure: () => false,
    reply: (message) => delivery.reply(message),
  });
  try {
    const message: SessionInboundMessage = {
      type: "stream.desktop.status.request",
      requestId: "locked-allowed",
    };
    await delivery.request(source, message, () => controller.dispatch(message));
    expect(JSON.stringify(sent)).toContain('"hostScreen":"locked-allowed"');
  } finally {
    await delivery.close();
  }
});

test("relay desktop denial occurs before the host opens capture", async () => {
  const source = {};
  const sent: SessionOutboundMessage[] = [];
  const delivery = new SessionDelivery((_source, message) => sent.push(message));
  delivery.attach(source, true);
  const open = vi.fn();
  const controller = new DesktopSessionController({
    service: { open } as unknown as WholeDesktopService,
    delivery,
    kind: "owner",
    allowed: () => true,
    relayAllowed: () => false,
    canConfigure: () => false,
    reply: (message) => delivery.reply(message),
  });
  const message: SessionInboundMessage = {
    type: "stream.desktop.open.request",
    requestId: "relay-free",
    grant: "desktop-view",
  };
  try {
    await delivery.request(source, message, async () => {
      await controller.dispatch(message);
    });
    expect(open).not.toHaveBeenCalled();
    expect(sent).toContainEqual({
      type: "stream.desktop.open.response",
      payload: {
        requestId: "relay-free",
        result: { status: "denied", code: "STREAM_ACCESS_DENIED" },
      },
    });
  } finally {
    await delivery.close();
  }
});

test("virtual display creation is owner-only and its lease ends with the creator source", async () => {
  const ownerSource = {};
  const sent: SessionOutboundMessage[] = [];
  const delivery = new SessionDelivery((_source, message) => sent.push(message));
  delivery.attach(ownerSource, true);
  const config = { ...defaultDesktopConfig("win32"), enabled: false };
  let screenId: string | undefined;
  const remove = vi.fn(async (id: string) => {
    if (id !== screenId) throw new Error("wrong screen");
    screenId = undefined;
    return { status: "removed" as const };
  });
  const service = new WholeDesktopService({
    virtualDisplayAllowed: () => true,
    store: { read: () => ({ config, password: "" }), write: vi.fn() },
    native: {
      listDesktopScreens: () =>
        screenId
          ? [{ id: screenId, label: "Virtual", width: 1280, height: 720, kind: "virtual" }]
          : [],
      virtualDisplayCapability: () => ({
        state: "ready",
        maxDisplays: 1,
        modes: [{ width: 1280, height: 720, refreshHz: 60 }],
        ...(screenId ? { activeScreenId: screenId } : {}),
      }),
      createVirtualDisplay: async () => {
        screenId = "owned-screen";
        return { status: "created", screenId };
      },
      removeVirtualDisplay: remove,
      openDesktopSession: vi.fn(() => ({
        status: "denied" as const,
        code: "STREAM_UNAVAILABLE" as const,
      })),
      bindViewer: vi.fn(() => vi.fn()),
      signalSession: vi.fn(() => false),
      sendInput: vi.fn(() => ({ status: "denied" as const })),
      getSession: vi.fn(() => null),
      closeSession: vi.fn(),
    },
  });
  const controller = new DesktopSessionController({
    service,
    delivery,
    kind: "owner",
    allowed: () => true,
    canConfigure: () => true,
    reply: (message) => delivery.reply(message),
  });
  try {
    const message: SessionInboundMessage = {
      type: "stream.desktop.virtual.create.request",
      requestId: "v1",
      mode: { width: 1280, height: 720, refreshHz: 60 },
    };
    await delivery.request(ownerSource, message, async () => {
      await controller.dispatch(message);
    });
    expect(
      sent.find((entry) => entry.type === "stream.desktop.virtual.create.response"),
    ).toMatchObject({ payload: { result: { status: "created", screenId: "owned-screen" } } });
    expect(remove).not.toHaveBeenCalled();
    await delivery.detach(ownerSource);
    await expect.poll(() => remove.mock.calls.length, { timeout: 10_000 }).toBe(1);
    expect(remove).toHaveBeenCalledWith("owned-screen");
  } finally {
    await delivery.close();
    service.close();
  }
});

test("agent viewing requests need an Owner connection that can manage the host, and a service", async () => {
  const { AgentRemoteDesktopService } = await import("../agent-remote-desktop/index.js");
  const agent = new AgentRemoteDesktopService({
    nowMs: () => 1_000,
    newId: () => "s1",
    featureAvailable: () => true,
    planAllows: () => true,
    desktopAccessAllowed: () => true,
    listScreens: () => [{ id: "screen:1", name: "Main" }],
    capture: async () => ({ status: "unavailable", reason: "failed" }),
    controlEnabled: () => false,
    controlAvailable: () => false,
    audit: () => undefined,
  });
  agent.requestSession(
    { agentId: "a1", ownerLevel: true, hostRun: true, botManaged: false },
    { screenId: "screen:1" },
  );
  const message = {
    type: "stream.desktop.agent.request",
    requestId: "r",
    action: "approve",
    sessionId: "s1",
  } as const;
  const build = (over: {
    kind: "owner" | "viewer";
    canConfigure: boolean;
    withService: boolean;
  }) => {
    const replies: SessionOutboundMessage[] = [];
    const service = over.withService
      ? ({ agentDesktop: agent } as unknown as WholeDesktopService)
      : ({} as WholeDesktopService);
    const source = {};
    const delivery = new SessionDelivery(() => undefined);
    delivery.attach(source, true);
    const controller = new DesktopSessionController({
      service,
      delivery,
      kind: over.kind,
      allowed: () => true,
      canConfigure: () => over.canConfigure,
      deviceId: "dev1",
      reply: (m) => replies.push(m),
    });
    return { controller, replies, delivery, source };
  };
  for (const denied of [
    { kind: "viewer", canConfigure: true, withService: true },
    { kind: "owner", canConfigure: false, withService: true },
  ] as const) {
    const { controller, replies } = build(denied);
    await expect(controller.dispatch(message)).rejects.toThrow("STREAM_ACCESS_DENIED");
    expect(replies).toEqual([]);
  }
  await expect(
    build({ kind: "owner", canConfigure: true, withService: false }).controller.dispatch(message),
  ).rejects.toThrow("STREAM_UNAVAILABLE");
  expect(agent.listActive()[0]?.state).toBe("pending");
  const ok = build({ kind: "owner", canConfigure: true, withService: true });
  await ok.delivery.request(ok.source, message, async () => {
    await ok.controller.dispatch(message);
  });
  expect(ok.replies[0]).toMatchObject({
    type: "stream.desktop.agent.response",
    payload: { result: { ok: true }, sessions: [{ sessionId: "s1", state: "active" }] },
  });
});
