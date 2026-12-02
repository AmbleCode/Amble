import { expect, test, vi } from "vitest";
import { createNativeBuildReadinessSession } from "./session.js";
import { createNativeBuildReadinessService } from "./service.js";
import { authority, context, inspectors, request } from "./test-fixtures.js";

test("denied sessions never enter the inspector service", async () => {
  const service = createNativeBuildReadinessService({
    serverId: "mac",
    resolveContext: async () => context(),
    inspectors: inspectors(),
  });
  const call = vi.spyOn(service, "request");
  const emit = vi.fn();
  const session = createNativeBuildReadinessSession({ service, authority: async () => null, emit });
  await session.dispatch(request());
  expect(call).not.toHaveBeenCalled();
  expect(emit).toHaveBeenCalledWith(
    expect.objectContaining({
      payload: expect.objectContaining({
        result: expect.objectContaining({ code: "NATIVE_BUILD_READINESS_DENIED" }),
      }),
    }),
  );
  await session.dispose();
  await service.dispose();
});
test("session-generated identities prevent cross-session cancellation and revoke suppresses late replies", async () => {
  let started!: () => void;
  const entered = new Promise<void>((resolve) => {
    started = resolve;
  });
  let stopped = false;
  const ports = inspectors();
  ports.inspectNative = async (ctx) => {
    started();
    await new Promise<void>((resolve) =>
      ctx.signal.addEventListener(
        "abort",
        () => {
          stopped = true;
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
  const emit = vi.fn();
  const emitOther = vi.fn();
  const one = createNativeBuildReadinessSession({
    service,
    authority: async () => authority(),
    emit,
  });
  const two = createNativeBuildReadinessSession({
    service,
    authority: async () => authority(),
    emit: emitOther,
  });
  const req = request();
  const pending = one.dispatch(req);
  await entered;
  const { sourceReceipt: _sourceReceipt, ...cancel } = req;
  await two.dispatch({ ...cancel, type: "native.build.readiness.cancel.request" });
  expect(stopped).toBe(false);
  expect(emitOther).toHaveBeenCalledWith(
    expect.objectContaining({
      payload: expect.objectContaining({
        result: expect.objectContaining({ code: "NATIVE_BUILD_READINESS_DENIED" }),
      }),
    }),
  );
  await one.dispose();
  await pending;
  expect(stopped).toBe(true);
  expect(emit).not.toHaveBeenCalled();
  await two.dispose();
  await service.dispose();
});
test("same-principal physical sources in one Session cannot cancel each other's matching inspection", async () => {
  let started!: () => void;
  const entered = new Promise<void>((resolve) => {
    started = resolve;
  });
  let stopped = false;
  const ports = inspectors();
  ports.inspectNative = async (ctx) => {
    started();
    await new Promise<void>((resolve) =>
      ctx.signal.addEventListener(
        "abort",
        () => {
          stopped = true;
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
  const sourceA = {};
  const sourceB = {};
  let source = sourceA;
  const emit = vi.fn();
  const session = createNativeBuildReadinessSession({
    service,
    authority: async () => ({ ...authority(), source }),
    emit,
  });
  const req = request();
  const pending = session.dispatch(req);
  await entered;
  const { sourceReceipt: _sourceReceipt, ...fields } = req;
  const cancel = { ...fields, type: "native.build.readiness.cancel.request" };
  source = sourceB;
  await session.dispatch(cancel);
  expect(stopped).toBe(false);
  expect(emit).toHaveBeenLastCalledWith(
    expect.objectContaining({
      payload: expect.objectContaining({
        result: expect.objectContaining({ kind: "failed", code: "NATIVE_BUILD_READINESS_DENIED" }),
      }),
    }),
  );
  source = sourceA;
  await session.dispatch(cancel);
  await pending;
  expect(stopped).toBe(true);
  expect(emit).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "native.build.readiness.cancel.response",
      payload: expect.objectContaining({ result: expect.objectContaining({ kind: "cancelled" }) }),
    }),
  );
  await session.dispose();
  await service.dispose();
});
