import { expect, test, vi } from "vitest";
import { createNativeBuildReadinessClient } from "./native-build-readiness.js";

const peer = { serverId: "mac", projectId: "project", workspaceId: "workspace" };
const binding = {
  source: peer,
  target: peer,
  sourceDigest: null,
  intent: { kind: "simulator-preview" as const, nativeTargetId: "ios_target" },
};
const input = {
  inspectionId: "00000000-0000-4000-8000-000000000001",
  workspaceId: "workspace",
  binding,
  sourceReceipt: null,
};
const report = {
  kind: "report",
  inspectionId: input.inspectionId,
  binding,
  selectionRevision: "selection",
  checkedAt: "2026-10-24T12:00:00.000Z",
  status: "ready",
  requirements: [
    {
      id: "source",
      status: "ready",
      required: true,
      code: "NATIVE_BUILD_READINESS_CHECKED",
      recovery: null,
    },
  ],
};
test("absent capability sends no new RPC", async () => {
  const request = vi.fn();
  const client = createNativeBuildReadinessClient({ supported: () => false, request });
  await expect(client.inspect(input)).rejects.toThrow("NATIVE_BUILD_READINESS_UNSUPPORTED");
  expect(request).not.toHaveBeenCalled();
});
test("strict response parsing rejects wrong selected host, attempt and aggregate", async () => {
  for (const result of [
    { ...report, binding: { ...binding, target: { ...peer, serverId: "other" } } },
    { ...report, inspectionId: "00000000-0000-4000-8000-000000000002" },
    { ...report, status: "unavailable" },
    { ...report, requirements: [...report.requirements, ...report.requirements] },
  ]) {
    const client = createNativeBuildReadinessClient({
      supported: () => true,
      request: async () => ({ requestId: "request", workspaceId: "workspace", result }),
    });
    await expect(client.inspect(input)).rejects.toThrow("NATIVE_BUILD_READINESS_INVALID");
  }
});
test("inspection and cancellation use independent correlated namespaced pairs", async () => {
  const request = vi.fn(async (message: { type: string }) => ({
    requestId: "request",
    workspaceId: "workspace",
    result: message.type.includes("cancel")
      ? { kind: "cancelled", inspectionId: input.inspectionId }
      : report,
  }));
  const client = createNativeBuildReadinessClient({ supported: () => true, request });
  expect(await client.inspect(input)).toEqual(report);
  const { sourceReceipt: _sourceReceipt, ...cancel } = input;
  expect(await client.cancel(cancel)).toMatchObject({ kind: "cancelled" });
  expect(request.mock.calls.map(([message]) => message.type)).toEqual([
    "native.build.readiness.inspect.request",
    "native.build.readiness.cancel.request",
  ]);
});
