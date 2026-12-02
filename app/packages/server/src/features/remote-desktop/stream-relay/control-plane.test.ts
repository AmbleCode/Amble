import { describe, expect, test } from "vitest";
import { createMockStreamEngine } from "@getpaseo/protocol/remote-desktop.mock";
import { StreamControlPlane } from "./control-plane.js";
import { StreamGrants } from "./grants.js";

const DEVICE = "device-a";
const SIBLING_DEVICE = "device-b";
const SOURCE = "unity-my-game";
const SIBLING_SOURCE = "file-notes-doc";

function rig() {
  const engine = createMockStreamEngine().host;
  const grants = new StreamGrants();
  const plane = new StreamControlPlane({ grants, engine });
  return { plane, grants, engine };
}

describe("StreamControlPlane.list", () => {
  test("no principal lists no sources but keeps host capabilities", () => {
    const { plane } = rig();
    expect(plane.list(undefined)).toEqual({
      sources: [],
      encoders: ["nvenc", "software"],
      softwareFallback: true,
    });
  });

  test("lists only sources granted to that device", () => {
    const { plane, grants } = rig();
    grants.grant(DEVICE, SOURCE, "view");
    expect(plane.list(DEVICE)).toEqual({
      sources: [
        { sourceId: SOURCE, kind: "unity-project", title: "My Game", controlAvailable: false },
      ],
      encoders: ["nvenc", "software"],
      softwareFallback: true,
    });
    expect(plane.list(SIBLING_DEVICE).sources).toEqual([]);
  });

  test("a grant for an unknown source never surfaces a fabricated entry", () => {
    const { plane, grants } = rig();
    grants.grant(DEVICE, "retired-source", "view");
    expect(plane.list(DEVICE).sources).toEqual([]);
  });

  test("reports control only for a supported source with that principal's grant", () => {
    const grants = new StreamGrants();
    const engine = createMockStreamEngine().host;
    const plane = new StreamControlPlane({ grants, engine });
    grants.grant(DEVICE, SOURCE, "control");
    // Older engine registrations omit support metadata; the client cannot claim it.
    expect(plane.list(DEVICE).sources[0]?.controlAvailable).toBe(false);
    grants.grant(DEVICE, SOURCE, "view");
    expect(plane.list(DEVICE).sources[0]?.controlAvailable).toBe(false);
  });
});

describe("StreamControlPlane.open", () => {
  test("forwards a supported frame-rate cap only after the device grant", () => {
    const { plane, grants, engine } = rig();
    engine.getCapabilities = () => ({ encoders: ["software"], maxFrameRate: 120 });
    const openSession = engine.openSession.bind(engine);
    let receivedFrameRate: number | undefined;
    engine.openSession = (options) => {
      receivedFrameRate = options.maxFrameRate;
      return openSession(options);
    };
    expect(plane.list(DEVICE).maxFrameRate).toBe(120);
    expect(
      plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "view", maxFrameRate: 60 }).status,
    ).toBe("denied");
    expect(receivedFrameRate).toBeUndefined();
    grants.grant(DEVICE, SOURCE, "view");
    expect(
      plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "view", maxFrameRate: 60 }).status,
    ).toBe("opened");
    expect(receivedFrameRate).toBe(60);
  });

  test("a missing principal cannot open a session", () => {
    const { plane, grants } = rig();
    grants.grant(DEVICE, SOURCE, "view");
    expect(plane.open({ deviceId: undefined, sourceId: SOURCE, grant: "view" })).toEqual({
      status: "denied",
      code: "STREAM_PAIRING_REQUIRED",
    });
  });

  test("an ungranted view reads as a sibling denial, an ungranted control as input denial", () => {
    const { plane } = rig();
    expect(plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "view" })).toEqual({
      status: "denied",
      code: "STREAM_SIBLING_DENIED",
    });
    expect(plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "control" })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
  });

  test("a view grant never authorizes a control session", () => {
    const { plane, grants } = rig();
    grants.grant(DEVICE, SOURCE, "view");
    expect(plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "control" })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
  });

  test("an explicitly unsupported source rejects control even with a control grant", () => {
    const grants = new StreamGrants();
    const source = {
      sourceId: SOURCE,
      kind: "unity-project" as const,
      title: "My Game",
      controlAvailable: false,
    };
    const engine = createMockStreamEngine().host;
    engine.listSources = () => [source];
    const plane = new StreamControlPlane({ grants, engine });
    grants.grant(DEVICE, SOURCE, "control");
    expect(plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "control" })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
  });

  test("a granted view opens an opaque session that rejects input host-side", () => {
    const { plane, grants } = rig();
    grants.grant(DEVICE, SOURCE, "view");
    const opened = plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "view" });
    expect(opened).toMatchObject({
      status: "opened",
      sourceId: SOURCE,
      grant: "view",
      encoder: "nvenc",
    });
    if (opened.status !== "opened") throw new Error("expected opened");
    expect(plane.input(DEVICE, opened.sessionId, { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
  });

  test("a granted control session accepts input", () => {
    const { plane, grants } = rig();
    grants.grant(DEVICE, SOURCE, "control");
    const opened = plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "control" });
    if (opened.status !== "opened") throw new Error("expected opened");
    expect(plane.input(DEVICE, opened.sessionId, { kind: "scroll", dx: 0, dy: 4 })).toEqual({
      status: "accepted",
    });
  });

  test("an unsupported encoder request fails closed", () => {
    const { plane, grants } = rig();
    grants.grant(DEVICE, SOURCE, "view");
    expect(
      plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "view", requestedEncoder: "vaapi" }),
    ).toEqual({ status: "denied", code: "STREAM_ENCODER_UNSUPPORTED" });
  });

  test("a revoked device is refused and its live session is gone", () => {
    const { plane, grants, engine } = rig();
    grants.grant(DEVICE, SOURCE, "control");
    const opened = plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "control" });
    if (opened.status !== "opened") throw new Error("expected opened");
    engine.revokeDevice(DEVICE);
    expect(plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "control" })).toEqual({
      status: "denied",
      code: "STREAM_REVOKED",
    });
    expect(plane.input(DEVICE, opened.sessionId, { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_REVOKED",
    });
  });
});

describe("StreamControlPlane.stop", () => {
  test("the owning device stops its session and a stale id reads as revoked", () => {
    const { plane, grants } = rig();
    grants.grant(DEVICE, SOURCE, "view");
    const opened = plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "view" });
    if (opened.status !== "opened") throw new Error("expected opened");
    expect(plane.stop(DEVICE, opened.sessionId)).toEqual({ status: "stopped" });
    expect(plane.stop(DEVICE, opened.sessionId)).toEqual({
      status: "denied",
      code: "STREAM_REVOKED",
    });
  });

  test("a sibling device cannot stop another device's session", () => {
    const { plane, grants } = rig();
    grants.grant(DEVICE, SOURCE, "view");
    const opened = plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "view" });
    if (opened.status !== "opened") throw new Error("expected opened");
    expect(plane.stop(SIBLING_DEVICE, opened.sessionId)).toEqual({
      status: "denied",
      code: "STREAM_SIBLING_DENIED",
    });
    expect(plane.stop(undefined, opened.sessionId)).toEqual({
      status: "denied",
      code: "STREAM_PAIRING_REQUIRED",
    });
    expect(plane.stop(DEVICE, opened.sessionId)).toEqual({ status: "stopped" });
  });

  test("revoking the control grant ends input while the session still lives", () => {
    const { plane, grants } = rig();
    grants.grant(DEVICE, SOURCE, "control");
    const opened = plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "control" });
    if (opened.status !== "opened") throw new Error("expected opened");
    expect(plane.input(DEVICE, opened.sessionId, { kind: "key", key: "a" })).toEqual({
      status: "accepted",
    });
    grants.revokeDevice(DEVICE);
    expect(plane.input(DEVICE, opened.sessionId, { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
    expect(plane.stop(DEVICE, opened.sessionId)).toEqual({ status: "stopped" });
  });

  test("a sibling device cannot inject input into another device's session", () => {
    const { plane, grants } = rig();
    grants.grant(DEVICE, SOURCE, "control");
    grants.grant(SIBLING_DEVICE, SIBLING_SOURCE, "control");
    const opened = plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "control" });
    if (opened.status !== "opened") throw new Error("expected opened");
    expect(plane.input(SIBLING_DEVICE, opened.sessionId, { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_SIBLING_DENIED",
    });
  });
});

describe("StreamControlPlane.signal", () => {
  test("only the owning device routes a signal, and the engine sees it once", () => {
    const { plane, grants, engine } = rig();
    grants.grant(DEVICE, SOURCE, "view");
    const opened = plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "view" });
    if (opened.status !== "opened") throw new Error("expected opened");

    expect(plane.signal(undefined, opened.sessionId, { kind: "answer", sdp: "v=0" })).toBe(false);
    expect(plane.signal(SIBLING_DEVICE, opened.sessionId, { kind: "answer", sdp: "v=0" })).toBe(
      false,
    );
    expect(engine.signalsFor(opened.sessionId)).toBe(0);

    expect(plane.signal(DEVICE, opened.sessionId, { kind: "answer", sdp: "v=0" })).toBe(true);
    expect(engine.signalsFor(opened.sessionId)).toBe(1);

    // A stale session id fails closed at the engine.
    expect(plane.signal(DEVICE, "engine-missing", { kind: "answer", sdp: "v=0" })).toBe(false);
  });
});

test("live project associations are copied only for granted sources and never grant access", () => {
  const engine = createMockStreamEngine().host;
  const grants = new StreamGrants();
  let projectIds = ["game", "tools"];
  const plane = new StreamControlPlane({ grants, engine, sourceProjectIds: () => projectIds });
  expect(plane.list(DEVICE).sources).toEqual([]);
  expect(plane.open({ deviceId: DEVICE, sourceId: SOURCE, grant: "view" })).toEqual({
    status: "denied",
    code: "STREAM_SIBLING_DENIED",
  });
  grants.grant(DEVICE, SOURCE, "view");
  const listed = plane.list(DEVICE).sources[0]!;
  expect(listed.projectIds).toEqual(["game", "tools"]);
  listed.projectIds!.push("client-mutation");
  expect(projectIds).toEqual(["game", "tools"]);
  projectIds = ["other"];
  expect(plane.list(DEVICE).sources[0]?.projectIds).toEqual(["other"]);
  grants.revoke(DEVICE, SOURCE);
  expect(plane.list(DEVICE).sources).toEqual([]);
});

test("project-scoped principals receive only visible association IDs", () => {
  const engine = createMockStreamEngine().host;
  const grants = new StreamGrants();
  let visible = ["game"];
  const plane = new StreamControlPlane({
    grants,
    engine,
    sourceProjectIds: () => ["game", "private"],
    deviceProjectIds: () => visible,
  });
  grants.grant(DEVICE, SOURCE, "view");
  expect(plane.list(DEVICE).sources[0]?.projectIds).toEqual(["game"]);
  visible = ["other"];
  expect(plane.list(DEVICE).sources[0]?.projectIds).toEqual([]);
});
