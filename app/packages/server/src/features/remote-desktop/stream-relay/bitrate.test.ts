import { expect, test, vi } from "vitest";
import { RemoteStreamEngine } from "./remote-engine.js";
import type { StreamEngineBitrateRequest } from "@getpaseo/protocol/stream-engine";
import { SessionAuthorization } from "../../../server/authorization/index.js";

function rig(capable = true) {
  const requests: StreamEngineBitrateRequest[] = [];
  const registration = {
    sources: [],
    desktopScreens: [{ id: "screen", label: "Screen", width: 1280, height: 720 }],
    capabilities: {
      encoders: ["software" as const],
      ...(capable ? { liveBitrateUpdate: true as const } : {}),
    },
  };
  const engine = new RemoteStreamEngine(registration, {
    send: (message) => {
      if (message.type === "stream.engine.bitrate.request") requests.push(message);
    },
  });
  const opened = engine.openDesktopSession({
    deviceId: "d",
    paired: true,
    screenId: "screen",
    grant: "view",
  });
  if (opened.status !== "opened") throw new Error("expected open");
  return {
    engine,
    registration,
    requests,
    id: opened.session.sessionId,
    respond(request: StreamEngineBitrateRequest, sessionId = request.sessionId, effective = 2_000) {
      engine.handleBitrateResponse({
        type: "stream.engine.bitrate.response",
        payload: {
          requestId: request.requestId,
          sessionId,
          result: {
            status: "applied",
            maxBitrateKbps: request.maxBitrateKbps,
            effectiveMaxBitrateKbps: effective,
          },
        },
      });
    },
  };
}

test("bitrate authority matches desktop media; app-only and engine forgery remain denied", () => {
  const request = {
    type: "stream.desktop.bitrate.request" as const,
    requestId: "r",
    sessionId: "s",
    maxBitrateKbps: 2_000,
  };
  const response = {
    type: "stream.desktop.bitrate.response" as const,
    payload: {
      requestId: "r",
      result: { status: "denied" as const, code: "STREAM_REVOKED" as const },
    },
  };
  const developer = new SessionAuthorization(["workspace.read", "workspace.write"]);
  expect(developer.allowsInbound(request)).toBe(true);
  expect(developer.allowsOutbound(response)).toBe(true);
  for (const permissions of [[], ["desktop.use"], ["workspace.read"]] as const) {
    const appOnly = new SessionAuthorization(permissions, true);
    expect(appOnly.allowsInbound(request)).toBe(false);
    expect(appOnly.allowsOutbound(response)).toBe(false);
  }
  const engineReply = {
    type: "stream.engine.bitrate.response" as const,
    payload: { requestId: "r", sessionId: "s", result: response.payload.result },
  };
  expect(developer.allowsInbound(engineReply)).toBe(false);
  expect(new SessionAuthorization(["access.manage"]).allowsInbound(engineReply)).toBe(true);
});

test("proxy correlates exact session, bounds pending work and rejects over-ceiling replies", async () => {
  const f = rig();
  try {
    const pending = f.engine.updateBitrate(f.id, 2_000);
    expect(await f.engine.updateBitrate(f.id, 3_000)).toMatchObject({
      status: "denied",
      reason: "busy",
    });
    f.respond(f.requests[0]!, "sibling");
    expect(f.requests).toHaveLength(1);
    f.respond(f.requests[0]!);
    expect(await pending).toMatchObject({ status: "applied", effectiveMaxBitrateKbps: 2_000 });
    const invalid = f.engine.updateBitrate(f.id, 2_000);
    f.respond(f.requests[1]!, f.id, 3_000);
    expect(await invalid).toMatchObject({ status: "denied", reason: "unknown" });
  } finally {
    f.engine.dispose();
  }
});

test("registration cannot widen an old session; invalid values and unknown session send nothing", async () => {
  const f = rig(false);
  try {
    f.engine.updateRegistration({
      ...f.registration,
      capabilities: { ...f.registration.capabilities, liveBitrateUpdate: true },
    });
    expect((await f.engine.updateBitrate(f.id, 2_000)).status).toBe("denied");
    expect((await f.engine.updateBitrate("sibling", 2_000)).status).toBe("denied");
    expect((await f.engine.updateBitrate(f.id, 99_000)).status).toBe("denied");
    expect(f.requests).toHaveLength(0);
  } finally {
    f.engine.dispose();
  }
});

test.each(["close", "revoke", "dispose", "registration"] as const)(
  "pending response cannot survive %s",
  async (action) => {
    const f = rig();
    try {
      const pending = f.engine.updateBitrate(f.id, 2_000);
      if (action === "close") f.engine.closeSession(f.id);
      if (action === "revoke") f.engine.revokeDevice("d");
      if (action === "dispose") f.engine.dispose();
      if (action === "registration")
        f.engine.updateRegistration({ ...f.registration, desktopScreens: [] });
      f.respond(f.requests[0]!);
      expect(await pending).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    } finally {
      f.engine.dispose();
    }
  },
);

test("deadline reports unknown without retry; late acknowledgement is ignored", async () => {
  vi.useFakeTimers();
  const f = rig();
  try {
    const pending = f.engine.updateBitrate(f.id, null);
    await vi.advanceTimersByTimeAsync(5_001);
    expect(await pending).toMatchObject({ status: "denied", reason: "unknown" });
    f.respond(f.requests[0]!);
    expect(f.requests).toHaveLength(1);
  } finally {
    f.engine.dispose();
    vi.useRealTimers();
  }
});
