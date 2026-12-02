import { expect, test, vi } from "vitest";
import { createNativeBuildReadinessService } from "./service.js";
import { readinessRequirement } from "./checks.js";
import { authority, binding, context, inspectors, request, receipt } from "./test-fixtures.js";

test("exact simulator preflight reports signing as not required and never calls export", async () => {
  const ports = { ...inspectors(), inspectExport: vi.fn(async () => []) };
  const service = createNativeBuildReadinessService({
    serverId: "mac",
    resolveContext: async () => context(),
    inspectors: ports,
  });
  const result = await service.request(request(), authority());
  expect(result.kind).toBe("report");
  if (result.kind !== "report") throw new Error("report expected");
  expect(result.status).toBe("ready");
  expect(result.requirements).toContainEqual(
    expect.objectContaining({ id: "signing", status: "not-required", required: false }),
  );
  expect(ports.inspectExport).not.toHaveBeenCalled();
  expect(JSON.stringify(result)).not.toContain("readiness-project");
  await service.dispose();
});
test("missing checks are unknown and required failures are never upgraded by optional success", async () => {
  const ports = inspectors();
  ports.inspectProject = async () => [
    readinessRequirement("configuration", "unknown", "open-project-setup"),
    readinessRequirement("project-dependencies", "missing", "open-project-setup"),
  ];
  ports.inspectStorage = async () => [];
  const service = createNativeBuildReadinessService({
    serverId: "mac",
    resolveContext: async () => context(),
    inspectors: ports,
  });
  const result = await service.request(request(), authority());
  expect(result.kind === "report" && result.status).toBe("unavailable");
  expect(result.kind === "report" && result.requirements).toContainEqual(
    expect.objectContaining({ id: "storage", status: "unknown", required: true }),
  );
  await service.dispose();
});
test("wrong host and changed source receipt are denied before probes", async () => {
  const ports = inspectors();
  const probe = vi.spyOn(ports, "inspectNative");
  const service = createNativeBuildReadinessService({
    serverId: "mac",
    resolveContext: async (b) => context(undefined, b),
    inspectors: ports,
  });
  const foreign = request({ ...binding, target: { ...binding.target, serverId: "other" } });
  expect(await service.request(foreign, authority())).toMatchObject({
    kind: "failed",
    code: "NATIVE_BUILD_READINESS_DENIED",
  });
  const remote = {
    ...binding,
    source: { ...binding.source, serverId: "windows" },
    sourceDigest: "a".repeat(64),
  };
  const req = { ...request(remote), sourceReceipt: { ...receipt(remote), digest: "b".repeat(64) } };
  expect(await service.request(req, authority())).toMatchObject({
    kind: "failed",
    code: "NATIVE_BUILD_READINESS_SOURCE_CHANGED",
  });
  expect(probe).not.toHaveBeenCalled();
  await service.dispose();
});
test("withdrawal and placement changes suppress data after awaited inspection", async () => {
  const ctx = context();
  let allowed = true;
  const auth = { ...authority(), authorize: async () => allowed };
  const ports = inspectors();
  ports.inspectNative = async () => {
    allowed = false;
    return [readinessRequirement("xcode", "ready")];
  };
  const service = createNativeBuildReadinessService({
    serverId: "mac",
    resolveContext: async () => ctx,
    inspectors: ports,
  });
  expect(await service.request(request(), auth)).toMatchObject({
    kind: "failed",
    code: "NATIVE_BUILD_READINESS_DENIED",
  });
  allowed = true;
  ports.inspectNative = async () => {
    ctx.workspace.revision = "replaced";
    return [];
  };
  expect(await service.request(request(), auth)).toMatchObject({
    kind: "failed",
    code: "NATIVE_BUILD_READINESS_DENIED",
  });
  await service.dispose();
});

test.each([false, true])(
  "fresh selection is checked twice independently of file authorization (changed=%s)",
  async (changed) => {
    const ctx = context();
    let selected = true;
    const verifySelection = vi.fn(async () => selected);
    ctx.verifySelection = verifySelection;
    const authorize = vi.spyOn(ctx, "authorize");
    const ports = inspectors();
    const inspectProject = ports.inspectProject;
    ports.inspectProject = async (probeContext) => {
      for (let read = 0; read < 10; read++) expect(await probeContext.authorize()).toBe(true);
      selected = !changed;
      return inspectProject(probeContext);
    };
    const service = createNativeBuildReadinessService({
      serverId: "mac",
      resolveContext: async () => ctx,
      inspectors: ports,
    });
    try {
      const result = await service.request(request(), authority());
      expect(verifySelection).toHaveBeenCalledTimes(2);
      expect(authorize.mock.calls.length).toBeGreaterThan(10);
      expect(result).toMatchObject(
        changed
          ? { kind: "failed", code: "NATIVE_BUILD_READINESS_TARGET_CHANGED" }
          : { kind: "report", status: "ready" },
      );
    } finally {
      await service.dispose();
    }
  },
);
test("only the originating session and actor cancel a probe and cancellation awaits cleanup", async () => {
  let started!: () => void;
  const entered = new Promise<void>((resolve) => {
    started = resolve;
  });
  let cleaned = false;
  const ports = inspectors();
  ports.inspectNative = async (ctx) => {
    started();
    await new Promise<void>((resolve) =>
      ctx.signal.addEventListener(
        "abort",
        () => {
          cleaned = true;
          resolve();
        },
        { once: true },
      ),
    );
    return [];
  };
  const service = createNativeBuildReadinessService({
    serverId: "mac",
    resolveContext: async () => context(),
    inspectors: ports,
  });
  const req = request();
  const pending = service.request(req, authority());
  await entered;
  const cancel = {
    type: "native.build.readiness.cancel.request" as const,
    requestId: "cancel",
    inspectionId: req.inspectionId,
    workspaceId: req.workspaceId,
    binding: req.binding,
  };
  expect(await service.request(cancel, authority("other"))).toMatchObject({
    kind: "failed",
    code: "NATIVE_BUILD_READINESS_DENIED",
  });
  expect(await service.request(cancel, authority("session", "other-actor"))).toMatchObject({
    kind: "failed",
    code: "NATIVE_BUILD_READINESS_DENIED",
  });
  expect(cleaned).toBe(false);
  expect(await service.request(cancel, authority())).toMatchObject({ kind: "cancelled" });
  expect(cleaned).toBe(true);
  expect(await pending).toMatchObject({ kind: "failed", code: "NATIVE_BUILD_READINESS_CANCELLED" });
  await service.dispose();
});
test("deadline aborts and awaits the owned probe", async () => {
  vi.useFakeTimers();
  let entered!: () => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const ports = inspectors();
  ports.inspectNative = async (ctx) => {
    entered();
    await new Promise<void>((resolve) =>
      ctx.signal.addEventListener("abort", () => resolve(), { once: true }),
    );
    return [];
  };
  const service = createNativeBuildReadinessService({
    serverId: "mac",
    timeoutMs: 10,
    resolveContext: async () => context(),
    inspectors: ports,
  });
  try {
    const pending = service.request(request(), authority());
    await started;
    await vi.advanceTimersByTimeAsync(11);
    expect(await pending).toMatchObject({ kind: "failed", code: "NATIVE_BUILD_READINESS_TIMEOUT" });
  } finally {
    await service.dispose();
    vi.useRealTimers();
  }
});
test("signed export requires its own profile checks while native build preserves configured intent", async () => {
  const selected = {
    ...binding,
    intent: {
      kind: "ios-signed-export" as const,
      nativeTargetId: "ios_target",
      method: "development" as const,
    },
    sourceDigest: "a".repeat(64),
  };
  const ctx = context(undefined, selected);
  ctx.selection.requiresSimulator = false;
  ctx.selection.requiresSigning = true;
  ctx.selection.configuration = "Release";
  ctx.sourceReceipt = receipt(selected);
  const ports = inspectors();
  ports.inspectExport = vi.fn(async () => [
    readinessRequirement("signing", "unknown", "show-signing-setup"),
    readinessRequirement("fastlane", "ready"),
  ]);
  const service = createNativeBuildReadinessService({
    serverId: "mac",
    resolveContext: async () => ctx,
    inspectors: ports,
  });
  const result = await service.request(
    { ...request(selected), sourceReceipt: receipt(selected) },
    authority(),
  );
  expect(result.kind === "report" && result.status).toBe("unavailable");
  expect(result.kind === "report" && result.requirements).toContainEqual(
    expect.objectContaining({ id: "simulator-runtime", status: "not-required" }),
  );
  expect(ports.inspectExport).toHaveBeenCalledOnce();
  await service.dispose();
});
