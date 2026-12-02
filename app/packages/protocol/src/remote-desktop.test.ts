import { describe, expect, test } from "vitest";
import {
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
} from "./messages.js";
import {
  STREAM_REMOTE_APP_FEATURE,
  StreamAppsListResponseSchema,
  StreamSessionInputRequestSchema,
  StreamSessionOpenRequestSchema,
  StreamSessionOpenResponseSchema,
  StreamSessionSignalRequestSchema,
  StreamSignalSchema,
  StreamSourceSchema,
  StreamAppLaunchRequestSchema,
} from "./remote-desktop.js";
import { createMockStreamEngine } from "./remote-desktop.mock.js";

describe("remote-desktop phase A", () => {
  test("project document launch is additive, strict and accepts only project-relative paths", () => {
    const request = { type: "stream.apps.launch.request", requestId: "launch", sourceId: "saved" };
    expect(StreamAppLaunchRequestSchema.parse(request)).toEqual(request);
    expect(
      StreamAppLaunchRequestSchema.parse({ ...request, document: { projectId: "cad" } }).document,
    ).toEqual({ projectId: "cad" });
    expect(
      StreamAppLaunchRequestSchema.parse({
        ...request,
        document: { projectId: "cad", workspaceId: "worktree", relativePath: "model.blend" },
      }).document?.workspaceId,
    ).toBe("worktree");
    expect(
      StreamAppLaunchRequestSchema.parse({
        ...request,
        document: { projectId: "cad", relativePath: "Models/a.blend" },
      }).document,
    ).toEqual({ projectId: "cad", relativePath: "Models/a.blend" });
    for (const relativePath of [
      "../a.blend",
      "/secret.blend",
      "C:/secret.blend",
      "Models/../a.blend",
      "Models\\..\\a.blend",
      "Models//a.blend",
      "a.blend\0",
    ])
      expect(
        StreamAppLaunchRequestSchema.safeParse({
          ...request,
          document: { projectId: "cad", relativePath },
        }).success,
      ).toBe(false);
    expect(
      StreamAppLaunchRequestSchema.safeParse({
        ...request,
        resolvedDocument: { projectId: "cad", absolutePath: "/secret.blend", projectRoot: "/" },
      }).success,
    ).toBe(false);
    expect(
      StreamAppLaunchRequestSchema.safeParse({
        ...request,
        document: { projectId: "cad", relativePath: "a.blend", args: ["--background"] },
      }).success,
    ).toBe(false);
  });
  test("keeps source icons and control eligibility optional and bounded for older peers", () => {
    const legacy = { sourceId: "app-1", kind: "command", title: "Saved app" };
    expect(StreamSourceSchema.parse(legacy)).toEqual(legacy);
    expect(
      StreamSourceSchema.safeParse({
        ...legacy,
        iconPngDataUrl: `data:image/png;base64,${"A".repeat(32768)}`,
      }).success,
    ).toBe(false);
    expect(
      StreamSourceSchema.parse({
        ...legacy,
        iconPngDataUrl: "data:image/png;base64,aGVsbG8=",
        controlAvailable: false,
        available: false,
      }).controlAvailable,
    ).toBe(false);
  });
  test("unpaired devices are denied before any source check", () => {
    const engine = createMockStreamEngine();
    const outcome = engine.host.openSession({
      deviceId: "guest",
      paired: false,
      sourceId: "unity-my-game",
      grant: "view",
    });
    expect(outcome).toEqual({ status: "denied", code: "STREAM_PAIRING_REQUIRED" });
  });

  test("revoked devices lose sessions and stay denied", () => {
    const engine = createMockStreamEngine();
    const opened = engine.host.openSession({
      deviceId: "phone",
      paired: true,
      sourceId: "unity-my-game",
      grant: "view",
    });
    expect(opened.status).toBe("opened");
    if (opened.status !== "opened") return;
    engine.host.revokeDevice("phone");
    expect(engine.host.getSession(opened.session.sessionId)).toBeNull();
    expect(
      engine.host.openSession({
        deviceId: "phone",
        paired: true,
        sourceId: "unity-my-game",
        grant: "view",
      }),
    ).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    expect(
      engine.host.sendInput(opened.session.sessionId, { kind: "scroll", dx: 0, dy: 1 }),
    ).toEqual({ status: "denied", code: "STREAM_REVOKED" });
  });

  test("sibling and arbitrary source IDs are denied", () => {
    const engine = createMockStreamEngine();
    for (const sourceId of ["file-notes-doc-OTHER", "../secret", "/etc/passwd", "nope"]) {
      expect(
        engine.host.openSession({ deviceId: "a", paired: true, sourceId, grant: "view" }),
      ).toEqual({ status: "denied", code: "STREAM_SIBLING_DENIED" });
    }
    const opened = engine.host.openSession({
      deviceId: "a",
      paired: true,
      sourceId: "unity-my-game",
      grant: "view",
    });
    expect(opened.status).toBe("opened");
  });

  test("capability negotiation honors requests and falls back explicitly", () => {
    const engine = createMockStreamEngine();
    const preferred = engine.host.openSession({
      deviceId: "a",
      paired: true,
      sourceId: "unity-my-game",
      grant: "view",
      requestedEncoder: "nvenc",
    });
    expect(preferred).toMatchObject({ status: "opened", session: { encoder: "nvenc" } });
    const fallback = engine.host.openSession({
      deviceId: "a",
      paired: true,
      sourceId: "unity-my-game",
      grant: "view",
      requestedEncoder: "software",
    });
    expect(fallback).toMatchObject({
      status: "opened",
      session: { encoder: "software", softwareFallback: true },
    });
    expect(
      engine.host.openSession({
        deviceId: "a",
        paired: true,
        sourceId: "unity-my-game",
        grant: "view",
        requestedEncoder: "vaapi",
      }),
    ).toEqual({ status: "denied", code: "STREAM_ENCODER_UNSUPPORTED" });
    expect(engine.host.getCapabilities().encoders).toContain("software");
  });

  test("view grants never allow input; control grants do", () => {
    const engine = createMockStreamEngine();
    const view = engine.host.openSession({
      deviceId: "viewer",
      paired: true,
      sourceId: "unity-my-game",
      grant: "view",
    });
    const control = engine.host.openSession({
      deviceId: "player",
      paired: true,
      sourceId: "unity-my-game",
      grant: "control",
    });
    expect(view.status).toBe("opened");
    expect(control.status).toBe("opened");
    if (view.status !== "opened" || control.status !== "opened") return;
    expect(
      engine.host.sendInput(view.session.sessionId, { kind: "key", key: "Space", down: true }),
    ).toEqual({ status: "denied", code: "STREAM_INPUT_DENIED" });
    expect(
      engine.host.sendInput(control.session.sessionId, { kind: "key", key: "Space", down: true }),
    ).toEqual({ status: "accepted" });
    // Client-side path enforces the same host decision.
    const viewer = engine.createClient("viewer", true);
    viewer.attach(view.session);
    expect(viewer.sendInput({ kind: "pointer", x: 10, y: 10 })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
    const player = engine.createClient("player", true);
    player.attach(control.session);
    expect(player.sendInput({ kind: "pointer", x: 10, y: 10 })).toEqual({ status: "accepted" });
    expect(player.framesReceived()).toBeGreaterThan(1);
  });

  test("teardown closes sessions and drops client attachment", () => {
    const engine = createMockStreamEngine();
    const opened = engine.host.openSession({
      deviceId: "a",
      paired: true,
      sourceId: "unity-my-game",
      grant: "control",
    });
    expect(opened.status).toBe("opened");
    if (opened.status !== "opened") return;
    const client = engine.createClient("a", true);
    client.attach(opened.session);
    engine.host.closeSession(opened.session.sessionId);
    expect(engine.host.getSession(opened.session.sessionId)).toBeNull();
    expect(client.sendInput({ kind: "scroll", dx: 0, dy: 1 })).toEqual({
      status: "denied",
      code: "STREAM_REVOKED",
    });
  });

  test("wire sources carry opaque IDs, never paths", () => {
    const engine = createMockStreamEngine();
    for (const source of engine.host.listSources()) {
      expect(source.sourceId).not.toMatch(/[/\\.]/);
      expect(JSON.stringify(source)).not.toMatch(/projectPath|targetRef|\/home|\/Users|C:\\/);
    }
    const response = {
      type: "stream.apps.list.response",
      payload: {
        requestId: "r1",
        sources: engine.host.listSources(),
        encoders: engine.host.getCapabilities().encoders,
      },
    } as const;
    expect(StreamAppsListResponseSchema.parse(response)).toEqual(response);
    expect(SessionOutboundMessageSchema.parse(response)).toEqual(response);
  });

  test("path-like source IDs are rejected on the wire", () => {
    expect(
      StreamSessionOpenRequestSchema.safeParse({
        type: "stream.session.open.request",
        requestId: "r1",
        sourceId: "../escape",
        grant: "view",
      }).success,
    ).toBe(false);
    expect(
      StreamSessionInputRequestSchema.safeParse({
        type: "stream.session.input.request",
        requestId: "r1",
        sessionId: "stream-1",
        event: { kind: "pointer", x: 0, y: 0, extra: 1 },
      }).success,
    ).toBe(true);
  });

  test("saved-app FPS caps are additive and bounded for older peers", () => {
    const request = {
      type: "stream.session.open.request",
      requestId: "r1",
      sourceId: "app-1",
      grant: "view",
    } as const;
    expect(StreamSessionOpenRequestSchema.parse(request)).toEqual(request);
    expect(
      StreamSessionOpenRequestSchema.parse({ ...request, maxFrameRate: 60 }).maxFrameRate,
    ).toBe(60);
    expect(
      StreamSessionOpenRequestSchema.safeParse({ ...request, maxFrameRate: 121 }).success,
    ).toBe(false);
    expect(
      StreamSessionOpenRequestSchema.safeParse({ ...request, maxFrameRate: 15.5 }).success,
    ).toBe(false);
    expect(
      StreamAppsListResponseSchema.parse({
        type: "stream.apps.list.response",
        payload: { requestId: "r1", sources: [], encoders: ["software"], maxFrameRate: 120 },
      }).payload.maxFrameRate,
    ).toBe(120);
  });

  test("capability gates once on server_info.features", () => {
    expect(STREAM_REMOTE_APP_FEATURE).toBe("streamRemoteApp");
    // Old daemon payload without the flag still parses.
    const legacy = ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "old",
    });
    expect(legacy.features?.streamRemoteApp).toBeUndefined();
    const capable = ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "new",
      features: { streamRemoteApp: true },
    });
    expect(capable.features?.streamRemoteApp).toBe(true);
  });

  test("new RPCs ride the session envelope both directions", () => {
    const inbound = {
      type: "stream.session.open.request",
      requestId: "r1",
      sourceId: "unity-my-game",
      grant: "control",
    } as const;
    expect(SessionInboundMessageSchema.parse(inbound)).toEqual(inbound);
    const list = { type: "stream.apps.list.request", requestId: "r1" } as const;
    expect(SessionInboundMessageSchema.parse(list)).toEqual(list);
  });

  test("signals ride the session envelope and stay bounded", () => {
    const signal = {
      type: "stream.session.signal.request",
      requestId: "signal-1",
      sessionId: "stream-1",
      signal: { kind: "answer", sdp: "v=0" },
    } as const;
    expect(SessionInboundMessageSchema.parse(signal)).toEqual(signal);
    const inboundCandidate = {
      type: "stream.session.signal.request",
      requestId: "signal-2",
      sessionId: "stream-1",
      signal: {
        kind: "candidate",
        candidate: "candidate:1 1 udp 1 127.0.0.1 1 typ host",
        sdpMid: "0",
        sdpMLineIndex: 0,
      },
    } as const;
    expect(SessionInboundMessageSchema.parse(inboundCandidate)).toEqual(inboundCandidate);

    const event = {
      type: "stream.session.signal",
      payload: { sessionId: "stream-1", signal: { kind: "offer", sdp: "v=0" } },
    } as const;
    expect(SessionOutboundMessageSchema.parse(event)).toEqual(event);
    const response = {
      type: "stream.session.signal.response",
      payload: { requestId: "signal-1", accepted: true },
    } as const;
    expect(SessionOutboundMessageSchema.parse(response)).toEqual(response);

    expect(
      StreamSessionSignalRequestSchema.safeParse({
        type: "stream.session.signal.request",
        requestId: "signal-3",
        sessionId: "stream-1",
        signal: { kind: "offer", sdp: "x".repeat(262_145) },
      }).success,
    ).toBe(false);
    expect(StreamSignalSchema.safeParse({ kind: "candidate", candidate: "" }).success).toBe(false);
  });

  test("the mock host tracks signals per session and drops unknown ones", () => {
    const engine = createMockStreamEngine();
    const opened = engine.host.openSession({
      deviceId: "phone",
      paired: true,
      sourceId: "unity-my-game",
      grant: "view",
    });
    if (opened.status !== "opened") throw new Error("expected opened");
    expect(
      engine.host.signalSession(opened.session.sessionId, { kind: "answer", sdp: "v=0" }),
    ).toBe(true);
    expect(engine.host.signalsFor(opened.session.sessionId)).toBe(1);
    expect(engine.host.signalSession("stream-unknown", { kind: "answer", sdp: "v=0" })).toBe(false);
  });

  test("normalized pointer input and host ICE servers are additive", () => {
    expect(
      StreamSessionInputRequestSchema.parse({
        type: "stream.session.input.request",
        requestId: "input-1",
        sessionId: "stream-1",
        event: { kind: "pointer", x: 8192, y: 4096, down: true, space: "normalized" },
      }).event,
    ).toMatchObject({ space: "normalized" });
    // The original screen-space shape still parses without the new field.
    expect(
      StreamSessionInputRequestSchema.safeParse({
        type: "stream.session.input.request",
        requestId: "input-2",
        sessionId: "stream-1",
        event: { kind: "pointer", x: 10, y: 20 },
      }).success,
    ).toBe(true);
    expect(
      StreamSessionInputRequestSchema.safeParse({
        type: "stream.session.input.request",
        requestId: "input-3",
        sessionId: "stream-1",
        event: { kind: "pointer", x: 1, y: 1, space: "relative" },
      }).success,
    ).toBe(false);

    const engine = createMockStreamEngine({
      capabilities: { encoders: ["nvenc"], pointerSpace: "normalized" },
    });
    const opened = engine.host.openSession({
      deviceId: "phone",
      paired: true,
      sourceId: "unity-my-game",
      grant: "control",
    });
    if (opened.status !== "opened") throw new Error("expected opened");
    expect(opened.session.pointerSpace).toBe("normalized");
    const response = {
      type: "stream.session.open.response",
      payload: {
        requestId: "open-1",
        result: {
          status: "opened",
          sessionId: "engine-1",
          sourceId: "unity-my-game",
          grant: "control",
          encoder: "nvenc",
          pointerSpace: "normalized",
          iceServers: [{ urls: "turn:relay.example", username: "user", credential: "secret" }],
        },
      },
    } as const;
    expect(StreamSessionOpenResponseSchema.parse(response)).toEqual(response);
    expect(
      StreamAppsListResponseSchema.parse({
        type: "stream.apps.list.response",
        payload: {
          requestId: "list-1",
          sources: [],
          encoders: ["nvenc"],
          pointerSpace: "normalized",
        },
      }).payload.pointerSpace,
    ).toBe("normalized");
  });
});

test("saved project associations are optional and bounded without changing old source shapes", async () => {
  const { RemoteDesktopStreamAppSchema } = await import("./messages.js");
  const app = { id: "app", kind: "command", targetRef: "unity" };
  expect(RemoteDesktopStreamAppSchema.parse(app)).toEqual(app);
  expect(
    RemoteDesktopStreamAppSchema.parse({ ...app, projectIds: ["game", "tools"] }).projectIds,
  ).toEqual(["game", "tools"]);
  for (const projectIds of [[], [""], Array(101).fill("game"), ["x".repeat(201)]]) {
    expect(RemoteDesktopStreamAppSchema.safeParse({ ...app, projectIds }).success).toBe(false);
  }
});
