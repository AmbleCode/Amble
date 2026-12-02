import { expect, test, vi } from "vitest";
import { createMockStreamEngine } from "@getpaseo/protocol/remote-desktop.mock";
import {
  StreamAppLaunchRequestSchema,
  StreamSourceSchema,
} from "@getpaseo/protocol/remote-desktop";
import { StreamControlPlane } from "./control-plane.js";
import { StreamGrants } from "./grants.js";
import { RemoteStreamEngine, StreamEngineRegistry } from "./remote-engine.js";
import { SessionAuthorization } from "../../../server/authorization/index.js";

const source = {
  sourceId: "saved-app",
  kind: "file" as const,
  title: "Saved app",
  available: false,
  launchAvailable: true,
};

test("launch uses an opaque source and old source descriptors stay valid", () => {
  expect(
    StreamSourceSchema.parse({ sourceId: "old", kind: "file", title: "Old app" }).launchAvailable,
  ).toBeUndefined();
  const request = { type: "stream.apps.launch.request", requestId: "one", sourceId: "saved-app" };
  expect(StreamAppLaunchRequestSchema.safeParse(request).success).toBe(true);
  for (const invalid of [
    { ...request, sourceId: "C:/other.exe" },
    { ...request, targetRef: "other" },
  ])
    expect(StreamAppLaunchRequestSchema.safeParse(invalid).success).toBe(false);
});

test("session authority rejects developer, app-only and desktop-only launches", () => {
  const request = {
    type: "stream.apps.launch.request" as const,
    requestId: "one",
    sourceId: source.sourceId,
  };
  for (const permissions of [["workspace.read", "workspace.write"], ["desktop.use"], []] as const)
    expect(new SessionAuthorization([...permissions]).allowsInbound(request)).toBe(false);
  expect(new SessionAuthorization(["daemon.manage"]).allowsInbound(request)).toBe(true);
});

test("launch admission checks principal, exact source, control grant and engine support", async () => {
  const engine = createMockStreamEngine().host;
  engine.listSources = () => [source];
  const launchSource = vi.fn(async () => ({ status: "started" as const }));
  const grants = new StreamGrants();
  const plane = new StreamControlPlane({ engine: Object.assign(engine, { launchSource }), grants });
  expect(await plane.launch(undefined, source.sourceId)).toMatchObject({
    code: "STREAM_PAIRING_REQUIRED",
  });
  expect(await plane.launch("owner", source.sourceId)).toMatchObject({
    code: "STREAM_ACCESS_DENIED",
  });
  grants.grant("viewer", source.sourceId, "view");
  expect(plane.list("viewer").sources[0]?.launchAvailable).toBe(false);
  expect(await plane.launch("viewer", source.sourceId)).toMatchObject({
    code: "STREAM_ACCESS_DENIED",
  });
  grants.grant("owner", source.sourceId, "control");
  expect(plane.list("owner").sources[0]?.launchAvailable).toBe(true);
  expect(await plane.launch("owner", "other")).toMatchObject({ status: "denied" });
  expect(launchSource).not.toHaveBeenCalled();
  expect(await plane.launch("owner", source.sourceId)).toEqual({ status: "started" });
  expect(launchSource).toHaveBeenCalledExactlyOnceWith(source.sourceId);
  delete (engine as import("@getpaseo/protocol/remote-desktop").StreamEngineHost).launchSource;
  const old = new StreamControlPlane({ engine, grants });
  expect(await old.launch("owner", source.sourceId)).toMatchObject({ code: "STREAM_UNAVAILABLE" });
});

test("engine launch requests deduplicate, reject unknown replies, time out, and settle on detach", async () => {
  vi.useFakeTimers();
  try {
    const send = vi.fn();
    const engine = new RemoteStreamEngine(
      { sources: [source], capabilities: { encoders: ["software"] } },
      { send },
    );
    const registry = new StreamEngineRegistry();
    registry.activate(engine);
    const first = registry.launchSource(source.sourceId);
    const duplicate = registry.launchSource(source.sourceId);
    expect(send).toHaveBeenCalledTimes(1);
    engine.handleLaunchResponse({
      type: "stream.engine.launch.response",
      payload: { requestId: "unknown", result: { status: "started" } },
    });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await first).toMatchObject({ code: "STREAM_UNAVAILABLE" });
    expect(await duplicate).toMatchObject({ status: "denied" });
    const next = registry.launchSource(source.sourceId);
    engine.handleLaunchResponse({
      type: "stream.engine.launch.response",
      payload: { requestId: send.mock.calls[1]![0].requestId, result: { status: "started" } },
    });
    expect(await next).toEqual({ status: "started" });
    const pending = registry.launchSource(source.sourceId);
    registry.deactivate(engine);
    expect(await pending).toMatchObject({ status: "denied" });
  } finally {
    vi.useRealTimers();
  }
});

test("revocation while the host is starting an app denies the late result", async () => {
  const engine = createMockStreamEngine().host;
  engine.listSources = () => [source];
  let finish!: () => void;
  const launchSource = vi.fn(
    () =>
      new Promise<{ status: "started" }>((resolve) => {
        finish = () => resolve({ status: "started" });
      }),
  );
  const grants = new StreamGrants();
  grants.grant("owner", source.sourceId, "control");
  const plane = new StreamControlPlane({ engine: Object.assign(engine, { launchSource }), grants });
  const pending = plane.launch("owner", source.sourceId);
  grants.revokeDevice("owner");
  finish();
  expect(await pending).toEqual({ status: "denied", code: "STREAM_REVOKED" });
  expect(plane.list("owner").sources).toEqual([]);
});

const document = {
  projectId: "cad",
  kind: "file" as const,
  projectRoot: "/approved",
  absolutePath: "/approved/model.blend",
};
const documentSource = {
  ...source,
  projectTool: "blender",
  projectLaunchTarget: "file" as const,
  projectFileExtensions: [".blend"],
  documentLaunchAvailable: true,
};

test("project-aware admission requires negotiated engine and exact source support without weakening grants", async () => {
  const engine = createMockStreamEngine().host;
  engine.listSources = () => [documentSource];
  const launchSource = vi.fn(async () => ({ status: "started" as const }));
  Object.assign(engine, { launchSource });
  const grants = new StreamGrants();
  grants.grant("owner", source.sourceId, "control");
  const plane = new StreamControlPlane({ engine, grants });
  expect(plane.supportsDocumentLaunch()).toBe(false);
  expect(await plane.launch("owner", source.sourceId, document)).toMatchObject({
    code: "STREAM_UNAVAILABLE",
  });
  engine.getCapabilities = () => ({ encoders: ["software"], appDocumentLaunch: true });
  expect(plane.supportsDocumentLaunch()).toBe(true);
  expect(await plane.launch("viewer", source.sourceId, document)).toMatchObject({
    code: "STREAM_ACCESS_DENIED",
  });
  expect(launchSource).not.toHaveBeenCalled();
  expect(await plane.launch("owner", source.sourceId, document)).toEqual({ status: "started" });
  expect(launchSource).toHaveBeenCalledExactlyOnceWith(source.sourceId, document);
  engine.listSources = () => [{ ...source, projectTool: "soma", documentLaunchAvailable: false }];
  expect(await plane.launch("owner", source.sourceId, document)).toMatchObject({
    code: "STREAM_UNAVAILABLE",
  });
  expect(await plane.launch("owner", source.sourceId)).toEqual({ status: "started" });
});

test("engine bridge sends resolved context, deduplicates per exact file and preserves public profile metadata", async () => {
  const send = vi.fn();
  const engine = new RemoteStreamEngine(
    {
      sources: [documentSource],
      capabilities: { encoders: ["software"], appDocumentLaunch: true },
    },
    { send },
  );
  const first = engine.launchSource(source.sourceId, document);
  const duplicate = engine.launchSource(source.sourceId, { ...document });
  const second = engine.launchSource(source.sourceId, {
    ...document,
    absolutePath: "/approved/other.blend",
  });
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[0]?.[0]).toMatchObject({ resolvedDocument: document });
  expect(send.mock.calls[0]?.[0]).not.toHaveProperty("document");
  const listed = engine.listSources()[0]!;
  expect(listed).toMatchObject(documentSource);
  listed.projectFileExtensions!.push(".secret");
  expect(engine.listSources()[0]?.projectFileExtensions).toEqual([".blend"]);
  for (const [message] of send.mock.calls)
    engine.handleLaunchResponse({
      type: "stream.engine.launch.response",
      payload: { requestId: message.requestId, result: { status: "started" } },
    });
  expect(await Promise.all([first, duplicate, second])).toEqual([
    { status: "started" },
    { status: "started" },
    { status: "started" },
  ]);
  engine.updateRegistration({
    sources: [documentSource],
    capabilities: { encoders: ["software"] },
  });
  expect(await engine.launchSource(source.sourceId, document)).toMatchObject({
    code: "STREAM_UNAVAILABLE",
  });
  engine.dispose();
});
