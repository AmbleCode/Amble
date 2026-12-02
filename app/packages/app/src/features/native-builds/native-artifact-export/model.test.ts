import { expect, test, vi } from "vitest";
import { createNativeArtifactExportModel } from "./model";
import { input, inspection, receipt } from "./test-fixture";
import type { NativeArtifactExportUiClient } from "./download";
test("review does not export, explicit start is one effect, and completed download reuses receipt", async () => {
  const request = vi.fn<NativeArtifactExportUiClient["request"]>(async ({ action }) =>
    action.kind === "inspect"
      ? { kind: "reviewed", inspection }
      : { kind: "status", job: { operationId: "export", state: "completed", code: null, receipt } },
  );
  const download = vi.fn(async () => ({ status: "saved" as const }));
  const model = createNativeArtifactExportModel({
    input,
    connection: () => ({ identity: "connection", client: { request } }),
    download,
    operationId: () => "export",
  });
  try {
    await model.review();
    expect(request).toHaveBeenCalledTimes(1);
    expect(model.getState().phase).toBe("reviewed");
    await Promise.all([model.start(), model.start()]);
    expect(request).toHaveBeenCalledTimes(2);
    expect(model.getState().phase).toBe("completed");
    await model.download();
    expect(download).toHaveBeenCalledWith(expect.objectContaining({ receipt }));
    expect(model.getState().phase).toBe("saved");
  } finally {
    model.close();
  }
});
test("unknown start outcome retains operation ID and prevents method change/repeated start", async () => {
  const request = vi.fn<NativeArtifactExportUiClient["request"]>(async ({ action }) => {
    if (action.kind === "inspect") return { kind: "reviewed", inspection };
    throw new Error("disconnected");
  });
  const model = createNativeArtifactExportModel({
    input,
    connection: () => ({ identity: "connection", client: { request } }),
    download: async () => ({ status: "saved" }),
    operationId: () => "export",
  });
  try {
    await model.review();
    await model.start();
    expect(model.getState()).toMatchObject({ phase: "unknown", operationId: "export" });
    model.setMethod("app-store");
    await model.start();
    expect(model.getState().method).toBe("development");
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    model.close();
  }
});
test("closing during inspection suppresses a late result and hidden work has no polling", async () => {
  let finish!: (value: Awaited<ReturnType<NativeArtifactExportUiClient["request"]>>) => void;
  const request = vi.fn<NativeArtifactExportUiClient["request"]>(
    () =>
      new Promise((r) => {
        finish = r;
      }),
  );
  const model = createNativeArtifactExportModel({
    input,
    connection: () => ({ identity: "connection", client: { request } }),
    download: async () => ({ status: "saved" }),
  });
  const notify = vi.fn();
  model.subscribe(notify);
  const pending = model.review();
  await Promise.resolve();
  model.close();
  const count = notify.mock.calls.length;
  finish({ kind: "reviewed", inspection });
  await pending;
  expect(notify).toHaveBeenCalledTimes(count);
  expect(request).toHaveBeenCalledTimes(1);
});
test("source verification denial starts no review or export RPC and preserves the review", async () => {
  let allow = true;
  const request = vi.fn<NativeArtifactExportUiClient["request"]>(async () => ({
    kind: "reviewed",
    inspection,
  }));
  const beforeEffect = vi.fn(async () => allow);
  const model = createNativeArtifactExportModel({
    input,
    connection: () => ({ identity: "connection", client: { request } }),
    beforeEffect,
    download: async () => ({ status: "saved" }),
  });
  try {
    allow = false;
    await model.review();
    expect(request).not.toHaveBeenCalled();
    allow = true;
    await model.review();
    allow = false;
    await model.start();
    expect(request).toHaveBeenCalledTimes(1);
    expect(model.getState()).toMatchObject({
      phase: "reviewed",
      inspection,
      code: "NATIVE_EXPORT_SOURCE_CHANGED",
    });
    expect(beforeEffect.mock.calls.length).toBe(3);
  } finally {
    model.close();
  }
});
test("source swap during verification suppresses the stale effect and invalidates its review", async () => {
  let release!: (value: boolean) => void;
  const request = vi.fn<NativeArtifactExportUiClient["request"]>(async () => ({
    kind: "reviewed",
    inspection,
  }));
  const model = createNativeArtifactExportModel({
    input,
    connection: () => ({ identity: "connection", client: { request } }),
    beforeEffect: () =>
      new Promise<boolean>((r) => {
        release = r;
      }),
    download: async () => ({ status: "saved" }),
  });
  try {
    const pending = model.review();
    model.setInput({ ...input, sourceReceipt: { ...input.sourceReceipt, digest: "d".repeat(64) } });
    release(true);
    await pending;
    expect(request).not.toHaveBeenCalled();
    expect(model.getState().inspection).toBeNull();
  } finally {
    model.close();
  }
});
test("new source keeps the original completed operation and download association", async () => {
  const request = vi.fn<NativeArtifactExportUiClient["request"]>(async ({ action }) =>
    action.kind === "inspect"
      ? { kind: "reviewed", inspection }
      : { kind: "status", job: { operationId: "export", state: "completed", code: null, receipt } },
  );
  const download = vi.fn(async () => ({ status: "saved" as const }));
  const model = createNativeArtifactExportModel({
    input,
    connection: () => ({ identity: "connection", client: { request } }),
    download,
    operationId: () => "export",
  });
  try {
    await model.review();
    await model.start();
    model.setInput({ ...input, sourceReceipt: { ...input.sourceReceipt, digest: "d".repeat(64) } });
    await model.check();
    expect(model.getState()).toMatchObject({ phase: "completed", operationId: "export", receipt });
    await model.download();
    expect(download).toHaveBeenCalledWith(expect.objectContaining({ receipt }));
  } finally {
    model.close();
  }
});
