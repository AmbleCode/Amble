import { afterEach, expect, test, vi } from "vitest";
import type { StreamEngineResizeRequest } from "@getpaseo/protocol/stream-engine";
import { RemoteStreamEngine, StreamEngineRegistry } from "./remote-engine.js";
import { StreamControlPlane } from "./control-plane.js";
import { StreamGrants } from "./grants.js";
import { requiredPermissionForInbound } from "../../../server/authorization/operation-permissions.js";

const size = { kind: "resize" as const, width: 390, height: 844 };
const engines: RemoteStreamEngine[] = [];
afterEach(() => {
  for (const engine of engines.splice(0)) engine.dispose();
  vi.useRealTimers();
});

function setup(options: { capable?: boolean; grant?: "view" | "control" } = {}) {
  const requests: StreamEngineResizeRequest[] = [];
  const engine = new RemoteStreamEngine(
    {
      sources: [
        {
          sourceId: "app",
          kind: "command",
          title: "App",
          controlAvailable: true,
          ...(options.capable === false ? {} : { windowResize: true }),
        },
      ],
      desktopScreens: [{ id: "screen", label: "Screen", width: 1920, height: 1080 }],
      capabilities: { encoders: ["software"] },
    },
    {
      send: (message) => {
        if (message.type === "stream.engine.resize.request") requests.push(message);
      },
    },
  );
  engines.push(engine);
  const registry = new StreamEngineRegistry();
  registry.activate(engine);
  const grants = new StreamGrants();
  grants.grant("owner", "app", options.grant ?? "control");
  const plane = new StreamControlPlane({ engine: registry, grants });
  const result = plane.open({
    deviceId: "owner",
    sourceId: "app",
    grant: options.grant ?? "control",
  });
  if (result.status !== "opened") throw new Error("Expected session");
  const respond = (
    request: StreamEngineResizeRequest,
    measured = { status: "applied" as const, width: 640, height: 800 },
  ) =>
    engine.handleResizeResponse({
      type: "stream.engine.resize.response",
      payload: { requestId: request.requestId, sessionId: request.sessionId, result: measured },
    });
  return {
    engine,
    registry,
    grants,
    plane,
    sessionId: result.sessionId,
    result,
    requests,
    respond,
  };
}

test("resize remains behind write authority and source control, never just pairing/view", async () => {
  const r = setup();
  expect(
    requiredPermissionForInbound({
      type: "stream.session.resize.request",
      requestId: "r",
      sessionId: r.sessionId,
      size,
    }),
  ).toBe("workspace.write");
  expect(await r.plane.resize(undefined, r.sessionId, size)).toMatchObject({
    code: "STREAM_PAIRING_REQUIRED",
  });
  expect(await r.plane.resize("sibling", r.sessionId, size)).toMatchObject({
    code: "STREAM_SIBLING_DENIED",
  });
  r.grants.revoke("owner", "app");
  expect(await r.plane.resize("owner", r.sessionId, size)).toMatchObject({
    code: "STREAM_INPUT_DENIED",
  });
  const view = setup({ grant: "view" });
  expect(await view.plane.resize("owner", view.sessionId, size)).toMatchObject({
    code: "STREAM_INPUT_DENIED",
  });
  expect([...r.requests, ...view.requests]).toEqual([]);
});

test("older engines and whole-desktop sources cannot be resized through the app path", async () => {
  const old = setup({ capable: false });
  expect(old.result.windowResize).toBeUndefined();
  expect(await old.plane.resize("owner", old.sessionId, size)).toMatchObject({
    code: "STREAM_RESIZE_UNSUPPORTED",
  });
  const r = setup();
  const screen = r.engine.openDesktopSession({
    deviceId: "owner",
    paired: true,
    grant: "control",
    screenId: "screen",
  });
  if (screen.status !== "opened") throw new Error("Expected screen");
  expect(await r.engine.resizeSession(screen.session.sessionId, size)).toMatchObject({
    code: "STREAM_RESIZE_UNSUPPORTED",
  });
  expect(r.requests).toEqual([]);
});

test("one pending request is correlated to the exact session and returns measured dimensions", async () => {
  const r = setup();
  expect(r.result.windowResize).toBe(true);
  const pending = r.plane.resize("owner", r.sessionId, size);
  const request = r.requests[0];
  expect(request.size).toEqual(size);
  expect(await r.plane.resize("owner", r.sessionId, size)).toMatchObject({
    code: "STREAM_RESIZE_BUSY",
  });
  r.engine.handleResizeResponse({
    type: "stream.engine.resize.response",
    payload: {
      requestId: request.requestId,
      sessionId: "wrong",
      result: { status: "applied", width: 1, height: 1 },
    },
  });
  r.respond(request);
  expect(await pending).toEqual({ status: "applied", width: 640, height: 800 });
  const restore = r.plane.resize("owner", r.sessionId, { kind: "restore" });
  expect(r.requests[1].size).toEqual({ kind: "restore" });
  r.respond(r.requests[1], { status: "applied", width: 1280, height: 720 });
  expect(await restore).toMatchObject({ width: 1280, height: 720 });
});

test("revocation, engine loss and deadlines settle pending requests without accepting a late result", async () => {
  const r = setup();
  const pending = r.plane.resize("owner", r.sessionId, size);
  r.engine.revokeDevice("owner");
  expect(await pending).toMatchObject({ code: "STREAM_REVOKED" });
  r.respond(r.requests[0]);
  const disconnect = setup();
  const disconnected = disconnect.plane.resize("owner", disconnect.sessionId, size);
  disconnect.registry.deactivate(disconnect.engine);
  expect(await disconnected).toMatchObject({ code: "STREAM_REVOKED" });
  vi.useFakeTimers();
  const timeout = setup();
  const waiting = timeout.plane.resize("owner", timeout.sessionId, size);
  await vi.advanceTimersByTimeAsync(15_001);
  expect(await waiting).toMatchObject({ code: "STREAM_RESIZE_FAILED" });
});

test("a grant revoked during native sizing is rechecked before returning its result", async () => {
  const r = setup();
  const pending = r.plane.resize("owner", r.sessionId, size);
  r.grants.revoke("owner", "app");
  r.respond(r.requests[0]);
  expect(await pending).toMatchObject({ code: "STREAM_INPUT_DENIED" });
});
