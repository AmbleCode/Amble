import { expect, test, vi } from "vitest";
import { RemoteStreamEngine } from "./remote-engine.js";
import type { StreamEngineClipboardRequest } from "@getpaseo/protocol/stream-engine";
import { SessionAuthorization } from "../../../server/authorization/index.js";

function rig(capable = true, grant: "view" | "control" = "control") {
  const requests: StreamEngineClipboardRequest[] = [];
  const registration = {
    sources: [],
    desktopScreens: [{ id: "screen", label: "Screen", width: 1280, height: 720 }],
    capabilities: { encoders: ["software" as const], nativeClipboard: capable },
  };
  const engine = new RemoteStreamEngine(registration, {
    send: (message) => {
      if (message.type === "stream.engine.clipboard.request") requests.push(message);
    },
  });
  const result = engine.openDesktopSession({
    paired: true,
    deviceId: "owner",
    screenId: "screen",
    grant,
  });
  if (result.status !== "opened") throw new Error("expected open");
  return {
    engine,
    requests,
    registration,
    id: result.session.sessionId,
    respond: (request: StreamEngineClipboardRequest, sessionId = request.sessionId) =>
      engine.handleClipboardResponse({
        type: "stream.engine.clipboard.response",
        payload: {
          requestId: request.requestId,
          sessionId,
          result: { status: "read", text: "private" },
        },
      }),
  };
}
test("native clipboard request and response admission excludes developer and app-only grants", () => {
  const developer = new SessionAuthorization(["workspace.read", "workspace.write", "desktop.use"]);
  const viewer = new SessionAuthorization(["desktop.use"], true);
  const owner = new SessionAuthorization(["daemon.manage"]);
  for (const operation of ["read", "write"] as const) {
    const message = {
      type: `stream.desktop.clipboard.${operation}.request` as const,
      requestId: "r",
      sessionId: "s",
      authorized: true as const,
      text: "x",
    };
    expect(owner.allowsInbound(message)).toBe(true);
    expect(developer.allowsInbound(message)).toBe(false);
    expect(viewer.allowsInbound(message)).toBe(false);
    const response = {
      type: `stream.desktop.clipboard.${operation}.response` as const,
      payload: { requestId: "r", result: { status: "written" as const } },
    };
    expect(owner.allowsOutbound(response)).toBe(true);
    expect(developer.allowsOutbound(response)).toBe(false);
    expect(viewer.allowsOutbound(response)).toBe(false);
  }
});
test("proxy correlates exact session and explicit request, and does not duplicate an outstanding operation", async () => {
  const f = rig();
  try {
    const result = f.engine.clipboard(f.id, "read");
    expect(f.requests[0]).toMatchObject({ authorized: true, operation: "read", sessionId: f.id });
    expect((await f.engine.clipboard(f.id, "read")).status).toBe("denied");
    f.respond(f.requests[0]!, "other");
    f.respond(f.requests[0]!);
    expect(await result).toEqual({ status: "read", text: "private" });
    expect(f.requests).toHaveLength(1);
  } finally {
    f.engine.dispose();
  }
});
test("old capabilities, view writes and malformed text dispatch no command; registration cannot widen a live session", async () => {
  const f = rig(false);
  try {
    f.engine.updateRegistration({
      ...f.registration,
      capabilities: { ...f.registration.capabilities, nativeClipboard: true },
    });
    expect((await f.engine.clipboard(f.id, "read")).status).toBe("denied");
    expect(f.requests).toHaveLength(0);
  } finally {
    f.engine.dispose();
  }
  const view = rig(true, "view");
  try {
    expect((await view.engine.clipboard(view.id, "write", "x")).status).toBe("denied");
    expect(view.requests).toHaveLength(0);
  } finally {
    view.engine.dispose();
  }
  const g = rig();
  try {
    for (const text of ["\0", "\ud800", "x".repeat(65537)])
      expect((await g.engine.clipboard(g.id, "write", text)).status).toBe("denied");
    expect(g.requests).toHaveLength(0);
  } finally {
    g.engine.dispose();
  }
});
test("stop cancels a pending read and late response cannot revive it", async () => {
  const f = rig();
  try {
    const result = f.engine.clipboard(f.id, "read");
    f.engine.closeSession(f.id);
    expect(await result).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    f.respond(f.requests[0]!);
    expect(f.engine.getSession(f.id)).toBeNull();
  } finally {
    f.engine.dispose();
  }
});
test("timeout makes no automatic retry and ignores late completion", async () => {
  vi.useFakeTimers();
  const f = rig();
  try {
    const result = f.engine.clipboard(f.id, "read");
    await vi.advanceTimersByTimeAsync(5000);
    expect(await result).toEqual({ status: "denied", code: "STREAM_UNAVAILABLE" });
    f.respond(f.requests[0]!);
    expect(f.requests).toHaveLength(1);
  } finally {
    f.engine.dispose();
    vi.useRealTimers();
  }
});
