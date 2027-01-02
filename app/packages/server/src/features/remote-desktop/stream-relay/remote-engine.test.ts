import path from "node:path";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";
import { createPendingForgetStore } from "./forget-store.js";
import { describe, expect, test, vi } from "vitest";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { RemoteStreamEngine, StreamEngineRegistry } from "./remote-engine.js";
import {
  STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
  STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS,
} from "@getpaseo/protocol/whole-desktop";

const SOURCE: StreamSource = { sourceId: "unity-game", kind: "unity-project", title: "My Game" };

function rig() {
  const sent: unknown[] = [];
  const engine = new RemoteStreamEngine(
    {
      sources: [SOURCE],
      capabilities: { encoders: ["nvenc", "software"], softwareFallback: true },
    },
    { send: (message) => sent.push(message) },
  );
  return { engine, sent };
}

describe("RemoteStreamEngine", () => {
  test.each([60, 144])(
    "custom %s Hz forwards through its own capability without Automatic",
    async (refreshHz) => {
      const sent: { requestId?: string; mode?: unknown }[] = [];
      const engine = new RemoteStreamEngine(
        {
          sources: [],
          capabilities: { encoders: ["software"] },
          virtualDisplay: {
            state: "ready",
            modes: [],
            maxDisplays: 1,
            customMode: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
            ...(refreshHz !== 60
              ? { customRefreshRate: STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS }
              : {}),
          },
        },
        { send: (message) => sent.push(message) },
      );
      const mode = { kind: "custom" as const, width: 390, height: 844, refreshHz };
      const pending = engine.createVirtualDisplay(mode);
      expect(sent.at(-1)?.mode).toEqual(mode);
      engine.handleVirtualCreateResponse({
        type: "stream.engine.virtual.create.response",
        payload: {
          requestId: sent.at(-1)!.requestId!,
          result: { status: "denied", code: "STREAM_UNAVAILABLE", reason: "create-failed" },
        },
      });
      expect(await pending).toMatchObject({ status: "denied", reason: "create-failed" });
      engine.dispose();
    },
  );
  test("Automatic permission cannot authorize a custom size or unsupported refresh", async () => {
    const sent: unknown[] = [];
    const base = {
      sources: [],
      capabilities: { encoders: ["software" as const] },
      virtualDisplay: {
        state: "ready" as const,
        modes: [],
        maxDisplays: 1 as const,
        automaticMode: true as const,
      },
    };
    const engine = new RemoteStreamEngine(base, { send: (message) => sent.push(message) });
    const mode = { kind: "custom" as const, width: 390, height: 844, refreshHz: 144 };
    expect(await engine.createVirtualDisplay(mode)).toMatchObject({ reason: "invalid-mode" });
    engine.updateRegistration({
      ...base,
      virtualDisplay: { ...base.virtualDisplay, customMode: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS },
    });
    expect(await engine.createVirtualDisplay(mode)).toMatchObject({ reason: "invalid-mode" });
    expect(sent).toEqual([]);
    engine.dispose();
  });
  test("only the trusted desktop admission path can forward secure owner authority", () => {
    const sent: unknown[] = [];
    const engine = new RemoteStreamEngine(
      {
        sources: [SOURCE],
        desktopScreens: [{ id: "screen", label: "Display", width: 1280, height: 720 }],
        capabilities: { encoders: ["software"] },
      },
      { send: (message) => sent.push(message) },
    );
    try {
      const forgedAppRequest = {
        deviceId: "owner",
        paired: true,
        sourceId: SOURCE.sourceId,
        grant: "control" as const,
        allowSecureDesktop: true,
      };
      engine.openSession(forgedAppRequest);
      expect(sent[0]).not.toHaveProperty("allowSecureDesktop");
      engine.openDesktopSession({
        deviceId: "owner",
        paired: true,
        screenId: "screen",
        grant: "view",
        allowSecureDesktop: true,
      });
      expect(sent[1]).toHaveProperty("allowSecureDesktop", true);
      engine.openDesktopSession({
        deviceId: "developer",
        paired: true,
        screenId: "screen",
        grant: "view",
      });
      expect(sent[2]).not.toHaveProperty("allowSecureDesktop");
    } finally {
      engine.dispose();
    }
  });
  test.each([false, true])("motion commands respect engine capability (%s)", (supported) => {
    const sent: unknown[] = [];
    const engine = new RemoteStreamEngine(
      {
        sources: [SOURCE],
        capabilities: {
          encoders: ["software"],
          ...(supported ? { videoPreferences: ["detail", "motion"] } : {}),
        },
      },
      { send: (message) => sent.push(message) },
    );
    engine.openSession({
      deviceId: "device",
      paired: true,
      sourceId: SOURCE.sourceId,
      grant: "view",
      videoPreference: "motion",
    });
    if (supported) expect(sent[0]).toHaveProperty("videoPreference", "motion");
    else expect(sent[0]).not.toHaveProperty("videoPreference");
    engine.dispose();
  });
  test.each([undefined, false, true])(
    "forwards optional desktop audio (%s) to the capture owner",
    (systemAudio) => {
      const { engine, sent } = rig();
      const result = engine.openSession({
        deviceId: "device",
        paired: true,
        sourceId: SOURCE.sourceId,
        grant: "view",
        ...(systemAudio === undefined ? {} : { systemAudio }),
      });
      expect(result.status).toBe("opened");
      expect(sent[0]).toMatchObject({ type: "stream.engine.open.request" });
      if (systemAudio === undefined) expect(sent[0]).not.toHaveProperty("systemAudio");
      else expect(sent[0]).toHaveProperty("systemAudio", systemAudio);
      engine.dispose();
    },
  );

  test("committed text captures explicit host support per control session", () => {
    for (const supported of [false, true]) {
      const sent: unknown[] = [];
      const registration = {
        sources: [SOURCE],
        capabilities: {
          encoders: ["software" as const],
          ...(supported ? { textInput: true } : {}),
        },
      };
      const engine = new RemoteStreamEngine(registration, {
        send: (message) => sent.push(message),
      });
      const opened = engine.openSession({
        deviceId: "device",
        paired: true,
        sourceId: SOURCE.sourceId,
        grant: "control",
      });
      if (opened.status !== "opened") throw new Error("expected opened");
      expect(opened.session.textInput === true).toBe(supported);
      engine.updateRegistration({
        ...registration,
        capabilities: { encoders: ["software"], textInput: !supported },
      });
      sent.length = 0;
      const result = engine.sendInput(opened.session.sessionId, {
        kind: "text",
        text: "中한😀\r\nnext",
      });
      expect(result).toEqual(
        supported ? { status: "accepted" } : { status: "denied", code: "STREAM_INPUT_DENIED" },
      );
      if (supported)
        expect(sent.at(-1)).toMatchObject({ event: { kind: "text", text: "中한😀\nnext" } });
      else expect(sent).toHaveLength(0);
      sent.length = 0;
      expect(
        engine.sendInput(opened.session.sessionId, { kind: "text", text: "invalid\u0000" }),
      ).toEqual({ status: "denied", code: "STREAM_INPUT_DENIED" });
      expect(sent).toHaveLength(0);
      engine.dispose();
    }
  });

  test("Automatic selection requires the fresh marker and forwards unchanged", async () => {
    const sent: Array<{ type: string; requestId?: string; mode?: unknown }> = [];
    const base = {
      sources: [SOURCE],
      desktopScreens: [],
      capabilities: { encoders: ["software" as const] },
      virtualDisplay: { state: "ready" as const, modes: [], maxDisplays: 1 as const },
    };
    const engine = new RemoteStreamEngine(base, { send: (message) => sent.push(message) });
    expect(await engine.createVirtualDisplay({ kind: "automatic" })).toMatchObject({
      status: "denied",
      reason: "invalid-mode",
    });
    engine.updateRegistration({
      ...base,
      virtualDisplay: { ...base.virtualDisplay, automaticMode: true },
    });
    const pending = engine.createVirtualDisplay({ kind: "automatic" });
    const requestId = sent.at(-1)?.requestId;
    expect(sent.at(-1)?.mode).toEqual({ kind: "automatic" });
    engine.updateRegistration({
      ...base,
      desktopScreens: [
        {
          id: "virtual-auto",
          label: "Virtual",
          width: 1280,
          height: 720,
          kind: "virtual" as const,
        },
      ],
      virtualDisplay: {
        ...base.virtualDisplay,
        automaticMode: true,
        activeScreenId: "virtual-auto",
      },
    });
    engine.handleVirtualCreateResponse({
      type: "stream.engine.virtual.create.response",
      payload: { requestId: requestId!, result: { status: "created", screenId: "virtual-auto" } },
    });
    expect(await pending).toEqual({ status: "created", screenId: "virtual-auto" });
  });

  test("virtual create is gated by advertised modes and exact registered owned screen", async () => {
    const sent: { type: string; requestId?: string; screenId?: string }[] = [];
    const base = {
      sources: [SOURCE],
      desktopScreens: [{ id: "physical", label: "Display 1", width: 1920, height: 1080 }],
      virtualDisplay: {
        state: "ready" as const,
        modes: [{ width: 1920, height: 1080, refreshHz: 60 }],
        maxDisplays: 1 as const,
      },
      capabilities: { encoders: ["software" as const] },
    };
    const engine = new RemoteStreamEngine(base, { send: (message) => sent.push(message) });
    expect(
      await engine.createVirtualDisplay({ width: 800, height: 600, refreshHz: 60 }),
    ).toMatchObject({ status: "denied", reason: "invalid-mode" });
    const pending = engine.createVirtualDisplay(base.virtualDisplay.modes[0]!);
    expect(await engine.createVirtualDisplay(base.virtualDisplay.modes[0]!)).toMatchObject({
      status: "denied",
      reason: "busy",
    });
    const requestId = sent.at(-1)?.requestId;
    expect(requestId).toBeTruthy();
    engine.updateRegistration({
      ...base,
      desktopScreens: [
        ...base.desktopScreens,
        {
          id: "virtual-1",
          label: "Virtual display",
          width: 1920,
          height: 1080,
          kind: "virtual" as const,
        },
      ],
      virtualDisplay: { ...base.virtualDisplay, activeScreenId: "virtual-1" },
    });
    engine.handleVirtualCreateResponse({
      type: "stream.engine.virtual.create.response",
      payload: { requestId: requestId!, result: { status: "created", screenId: "virtual-1" } },
    });
    expect(await pending).toEqual({ status: "created", screenId: "virtual-1" });
    expect(await engine.removeVirtualDisplay("physical")).toMatchObject({
      status: "denied",
      reason: "not-owned",
    });
    const removing = engine.removeVirtualDisplay("virtual-1");
    const removeId = sent.at(-1)?.requestId;
    engine.updateRegistration(base);
    engine.handleVirtualRemoveResponse({
      type: "stream.engine.virtual.remove.response",
      payload: { requestId: removeId!, result: { status: "removed" } },
    });
    expect(await removing).toEqual({ status: "removed" });
    const sentCount = sent.length;
    engine.handleVirtualCreateResponse({
      type: "stream.engine.virtual.create.response",
      payload: { requestId: requestId!, result: { status: "created", screenId: "virtual-1" } },
    });
    expect(sent).toHaveLength(sentCount);
  });

  test("virtual create rejects a success without a preceding exact registration", async () => {
    const sent: { type: string; requestId?: string }[] = [];
    const engine = new RemoteStreamEngine(
      {
        sources: [],
        desktopScreens: [],
        capabilities: { encoders: ["software"] },
        virtualDisplay: {
          state: "ready",
          modes: [{ width: 1280, height: 720, refreshHz: 60 }],
          maxDisplays: 1,
        },
      },
      { send: (message) => sent.push(message) },
    );
    const pending = engine.createVirtualDisplay({ width: 1280, height: 720, refreshHz: 60 });
    engine.handleVirtualCreateResponse({
      type: "stream.engine.virtual.create.response",
      payload: {
        requestId: sent.at(-1)!.requestId!,
        result: {
          status: "created",
          screenId: "unregistered",
        },
      },
    });
    expect(await pending).toMatchObject({ status: "denied", reason: "create-failed" });
    expect(engine.listDesktopScreens()).toEqual([]);
    expect(sent.at(-1)).toMatchObject({
      type: "stream.engine.virtual.remove.request",
      screenId: "unregistered",
    });
  });

  test("a timed-out create cleans only its late generation-bound screen", async () => {
    vi.useFakeTimers();
    try {
      const sent: { type: string; requestId?: string; screenId?: string }[] = [];
      const engine = new RemoteStreamEngine(
        {
          sources: [],
          desktopScreens: [],
          capabilities: { encoders: ["software"] },
          virtualDisplay: {
            state: "ready",
            maxDisplays: 1,
            modes: [{ width: 1280, height: 720, refreshHz: 60 }],
          },
        },
        { send: (message) => sent.push(message) },
      );
      const pending = engine.createVirtualDisplay({ width: 1280, height: 720, refreshHz: 60 });
      const requestId = sent.at(-1)!.requestId!;
      await vi.advanceTimersByTimeAsync(90_000);
      expect(await pending).toMatchObject({ status: "denied", reason: "not-ready" });
      engine.handleVirtualCreateResponse({
        type: "stream.engine.virtual.create.response",
        payload: { requestId, result: { status: "created", screenId: "virtual-old-generation" } },
      });
      expect(sent.at(-1)).toMatchObject({
        type: "stream.engine.virtual.remove.request",
        screenId: "virtual-old-generation",
      });
      const count = sent.length;
      engine.handleVirtualCreateResponse({
        type: "stream.engine.virtual.create.response",
        payload: { requestId, result: { status: "created", screenId: "virtual-old-generation" } },
      });
      expect(sent).toHaveLength(count);
    } finally {
      vi.useRealTimers();
    }
  });
  test("desktop screens are reachable only through the desktop door and carry relay ICE", () => {
    const sent: unknown[] = [];
    const engine = new RemoteStreamEngine(
      {
        sources: [SOURCE],
        desktopScreens: [{ id: "desktop-screen-1", label: "Display 1", width: 1920, height: 1080 }],
        capabilities: { encoders: ["software"], softwareFallback: true },
      },
      { send: (message) => sent.push(message) },
    );
    expect(engine.listSources()).toEqual([SOURCE]);
    expect(
      engine.openSession({
        deviceId: "app-viewer",
        paired: true,
        sourceId: "desktop-screen-1",
        grant: "control",
      }),
    ).toEqual({ status: "denied", code: "STREAM_SIBLING_DENIED" });
    expect(
      engine.openDesktopSession({
        deviceId: "developer",
        paired: false,
        screenId: "desktop-screen-1",
        grant: "control",
      }),
    ).toEqual({ status: "denied", code: "STREAM_PAIRING_REQUIRED" });
    const opened = engine.openDesktopSession({
      deviceId: "developer",
      paired: true,
      screenId: "desktop-screen-1",
      grant: "control",
      iceServers: [{ urls: "turn:relay.example", username: "u", credential: "c" }],
      maxFrameRate: 60,
    });
    if (opened.status !== "opened") throw new Error();
    expect(opened.session.iceServers?.[0]?.urls).toBe("turn:relay.example");
    expect(sent.at(-1)).toMatchObject({
      type: "stream.engine.open.request",
      sourceId: "desktop-screen-1",
      iceServers: [{ urls: "turn:relay.example" }],
      maxFrameRate: 60,
    });
  });
  test("admission uses the cached registration and sends an open command", () => {
    const { engine, sent } = rig();
    expect(engine.listSources()).toEqual([SOURCE]);
    expect(
      engine.openSession({
        deviceId: "device-a",
        paired: false,
        sourceId: SOURCE.sourceId,
        grant: "view",
      }),
    ).toEqual({ status: "denied", code: "STREAM_PAIRING_REQUIRED" });
    expect(
      engine.openSession({
        deviceId: "device-a",
        paired: true,
        sourceId: "sibling",
        grant: "view",
      }),
    ).toEqual({ status: "denied", code: "STREAM_SIBLING_DENIED" });
    expect(
      engine.openSession({
        deviceId: "device-a",
        paired: true,
        sourceId: SOURCE.sourceId,
        grant: "view",
        requestedEncoder: "vaapi",
      }),
    ).toEqual({ status: "denied", code: "STREAM_ENCODER_UNSUPPORTED" });

    const opened = engine.openSession({
      deviceId: "device-a",
      paired: true,
      sourceId: SOURCE.sourceId,
      grant: "control",
    });
    if (opened.status !== "opened") throw new Error("expected opened");
    expect(opened.session.transport).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(sent[0]).toMatchObject({
      type: "stream.engine.open.request",
      sessionId: opened.session.sessionId,
      sourceId: SOURCE.sourceId,
      grant: "control",
    });
  });

  test("app sessions pass per-session relay ICE to both capture and viewer", () => {
    const { engine, sent } = rig();
    const iceServers = [{ urls: "turn:relay.example", username: "u", credential: "c" }];
    const opened = engine.openSession({
      deviceId: "device-a",
      paired: true,
      sourceId: SOURCE.sourceId,
      grant: "view",
      iceServers,
    });
    if (opened.status !== "opened") throw new Error("expected opened");
    expect(opened.session.iceServers).toEqual(iceServers);
    expect(sent.at(-1)).toMatchObject({
      type: "stream.engine.open.request",
      iceServers,
    });
  });

  test("a denied engine response retires the session", () => {
    const { engine } = rig();
    const opened = engine.openSession({
      deviceId: "device-a",
      paired: true,
      sourceId: SOURCE.sourceId,
      grant: "view",
    });
    if (opened.status !== "opened") throw new Error("expected opened");
    engine.handleOpenResponse({
      type: "stream.engine.open.response",
      payload: {
        requestId: opened.session.sessionId,
        sessionId: opened.session.sessionId,
        result: { status: "denied", code: "STREAM_UNAVAILABLE" },
      },
    });
    expect(engine.getSession(opened.session.sessionId)).toBeNull();
  });

  test("an ended capture retires the session and view sessions refuse input", () => {
    const { engine, sent } = rig();
    const opened = engine.openSession({
      deviceId: "device-a",
      paired: true,
      sourceId: SOURCE.sourceId,
      grant: "view",
    });
    if (opened.status !== "opened") throw new Error("expected opened");
    expect(engine.sendInput(opened.session.sessionId, { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
    engine.handleEnded({
      type: "stream.engine.ended",
      payload: { sessionId: opened.session.sessionId, reason: "source-ended" },
    });
    expect(engine.getSession(opened.session.sessionId)).toBeNull();
    expect(
      sent.some((message) => (message as { type: string }).type === "stream.engine.stop"),
    ).toBe(false);
  });

  test("control input forwards and device revocation stops every session", () => {
    const { engine, sent } = rig();
    const opened = engine.openSession({
      deviceId: "device-a",
      paired: true,
      sourceId: SOURCE.sourceId,
      grant: "control",
    });
    if (opened.status !== "opened") throw new Error("expected opened");
    expect(engine.sendInput(opened.session.sessionId, { kind: "scroll", dx: 0, dy: 3 })).toEqual({
      status: "accepted",
    });
    expect(sent.some((m) => (m as { type: string }).type === "stream.engine.input.request")).toBe(
      true,
    );
    engine.revokeDevice("device-a");
    expect(engine.getSession(opened.session.sessionId)).toBeNull();
    expect(sent.slice(-2)).toMatchObject([
      { type: "stream.engine.stop", payload: { sessionId: opened.session.sessionId } },
      { type: "stream.engine.forget_device", payload: { deviceId: "device-a" } },
    ]);
    expect(
      engine.openSession({
        deviceId: "device-a",
        paired: true,
        sourceId: SOURCE.sourceId,
        grant: "view",
      }),
    ).toEqual({ status: "denied", code: "STREAM_REVOKED" });
  });

  test("signals forward for live sessions and fail closed otherwise", () => {
    const { engine, sent } = rig();
    expect(engine.signalSession("engine-unknown", { kind: "answer", sdp: "v=0" })).toBe(false);

    const opened = engine.openSession({
      deviceId: "device-a",
      paired: true,
      sourceId: SOURCE.sourceId,
      grant: "view",
    });
    if (opened.status !== "opened") throw new Error("expected opened");
    expect(engine.signalSession(opened.session.sessionId, { kind: "answer", sdp: "v=0" })).toBe(
      true,
    );
    expect(sent.at(-1)).toEqual({
      type: "stream.engine.signal",
      payload: { sessionId: opened.session.sessionId, signal: { kind: "answer", sdp: "v=0" } },
    });

    engine.handleEnded({
      type: "stream.engine.ended",
      payload: { sessionId: opened.session.sessionId, reason: "stopped" },
    });
    expect(engine.signalSession(opened.session.sessionId, { kind: "answer", sdp: "v=0" })).toBe(
      false,
    );
  });
});

describe("StreamEngineRegistry", () => {
  test("fails closed without an engine and delegates after activation", () => {
    const registry = new StreamEngineRegistry();
    expect(registry.hasEngine()).toBe(false);
    expect(registry.listSources()).toEqual([]);
    expect(
      registry.openSession({
        deviceId: "device-a",
        paired: true,
        sourceId: SOURCE.sourceId,
        grant: "view",
      }),
    ).toEqual({ status: "denied", code: "STREAM_UNAVAILABLE" });
    expect(registry.signalSession("engine-1", { kind: "answer", sdp: "v=0" })).toBe(false);

    const { engine } = rig();
    registry.activate(engine);
    expect(registry.hasEngine()).toBe(true);
    expect(registry.listSources()).toEqual([SOURCE]);
    registry.deactivate(engine);
    expect(registry.hasEngine()).toBe(false);
    expect(registry.getSession("engine-1")).toBeNull();
  });

  test("notifies observers when an engine appears or disappears, not on replacement", () => {
    const registry = new StreamEngineRegistry();
    const changes: boolean[] = [];
    const stop = registry.onChange(() => changes.push(registry.hasEngine()));
    const first = rig().engine;
    const second = rig().engine;

    registry.activate(first);
    registry.activate(second);
    expect(changes).toEqual([true]);
    registry.deactivate(first);
    expect(changes).toEqual([true]);
    registry.deactivate(second);
    expect(changes).toEqual([true, false]);

    stop();
    registry.activate(first);
    expect(changes).toEqual([true, false]);
  });

  test("viewer sinks route host signals and release only their own binding", () => {
    const registry = new StreamEngineRegistry();
    const first: string[] = [];
    const second: string[] = [];
    const releaseFirst = registry.bindViewer("engine-1", (signal) => first.push(signal.kind));
    registry.bindViewer("engine-1", (signal) => second.push(signal.kind));

    registry.deliverSignal("engine-1", { kind: "offer", sdp: "v=0" });
    expect(first).toEqual([]);
    expect(second).toEqual(["offer"]);

    // A stale unsubscribe from the replaced sink must not clear the live one.
    releaseFirst();
    registry.deliverSignal("engine-1", { kind: "candidate", candidate: "candidate:1" });
    expect(second).toEqual(["offer", "candidate"]);

    registry.deliverSignal("engine-missing", { kind: "offer", sdp: "v=0" });
    expect(second).toHaveLength(2);
  });
});

test("only desktop engine sessions receive host consent, freshly evaluated per event", () => {
  const sent: unknown[] = [];
  const engine = new RemoteStreamEngine(
    {
      sources: [SOURCE],
      desktopScreens: [{ id: "screen", label: "Display", width: 1280, height: 720 }],
      capabilities: { encoders: ["software"], softwareFallback: true },
    },
    { send: (message) => sent.push(message) },
  );
  try {
    const desktop = engine.openDesktopSession({
      deviceId: "owner",
      paired: true,
      screenId: "screen",
      grant: "control",
      allowLockedDesktop: true,
    });
    expect(sent.at(-1)).toMatchObject({
      type: "stream.engine.open.request",
      allowLockedDesktop: true,
    });
    if (desktop.status !== "opened") throw new Error("expected screen");
    engine.sendInput(desktop.session.sessionId, { kind: "key", key: "a" }, true);
    expect(sent.at(-1)).toMatchObject({ allowLockedDesktop: true });
    engine.sendInput(desktop.session.sessionId, { kind: "key", key: "b" });
    expect(sent.at(-1)).not.toHaveProperty("allowLockedDesktop");
    const app = engine.openSession({
      deviceId: "owner",
      paired: true,
      sourceId: SOURCE.sourceId,
      grant: "control",
    });
    if (app.status !== "opened") throw new Error("expected app");
    engine.sendInput(app.session.sessionId, { kind: "key", key: "a" }, true);
    expect(sent.at(-1)).not.toHaveProperty("allowLockedDesktop");
    engine.closeSession(desktop.session.sessionId);
    expect(
      engine.sendInput(desktop.session.sessionId, { kind: "key", key: "a" }, true),
    ).toMatchObject({ status: "denied" });
  } finally {
    engine.dispose();
  }
});

test("a screen session names the paired device it is for", () => {
  const sent: unknown[] = [];
  const engine = new RemoteStreamEngine(
    {
      sources: [],
      desktopScreens: [{ id: "screen", label: "Display", width: 1280, height: 720 }],
      capabilities: { encoders: ["software"], softwareFallback: true },
    },
    { send: (message) => sent.push(message) },
  );
  try {
    engine.openDesktopSession({
      deviceId: "per-session",
      principalId: "paired-phone",
      paired: true,
      screenId: "screen",
      grant: "control",
    });
    expect(sent.at(-1)).toMatchObject({
      type: "stream.engine.open.request",
      principalId: "paired-phone",
    });
  } finally {
    engine.dispose();
  }
});

test("a removal waiting for a desktop app survives a daemon restart", async () => {
  const folder = createTempDirSync("forget-store-");
  try {
    const file = path.join(folder, "forget.json");
    const before = await createPendingForgetStore(file);
    new StreamEngineRegistry(before).revokeDevice("paired-phone");
    await before.settled();
    const forgotten: string[] = [];
    const { engine } = rig();
    engine.forgetDevice = (deviceId) => void forgotten.push(deviceId);
    const after = await createPendingForgetStore(file);
    new StreamEngineRegistry(after).activate(engine);
    expect(forgotten).toEqual(["paired-phone"]);
    await after.settled();
    expect((await createPendingForgetStore(file)).initial).toEqual([]);
  } finally {
    removeTempDirSync(folder);
  }
});
