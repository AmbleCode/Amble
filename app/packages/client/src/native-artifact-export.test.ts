import { expect, test, vi } from "vitest";
import { createNativeArtifactExportClient } from "./native-artifact-export.js";
test("unsupported old peers receive no new message", async () => {
  const request = vi.fn();
  await expect(
    createNativeArtifactExportClient({ supported: () => false, request }).request({
      workspaceId: "workspace",
      action: { kind: "status", operationId: "export" },
    }),
  ).rejects.toThrow("NATIVE_EXPORT_UNAVAILABLE");
  expect(request).not.toHaveBeenCalled();
});
test("correlates exact workspace/operation/artifact instead of accepting another job response", async () => {
  const request = vi.fn(async () => ({
    workspaceId: "workspace",
    requestId: "request",
    result: {
      kind: "status",
      job: {
        operationId: "export",
        state: "unknown",
        code: "NATIVE_EXPORT_UNKNOWN",
        receipt: null,
      },
    },
  }));
  const client = createNativeArtifactExportClient({ supported: () => true, request });
  await expect(
    client.request({ workspaceId: "workspace", action: { kind: "status", operationId: "export" } }),
  ).resolves.toMatchObject({ kind: "status" });
  await expect(
    client.request({ workspaceId: "foreign", action: { kind: "status", operationId: "export" } }),
  ).rejects.toThrow("NATIVE_EXPORT_INVALID");
  await expect(
    client.request({ workspaceId: "workspace", action: { kind: "status", operationId: "other" } }),
  ).rejects.toThrow("NATIVE_EXPORT_INVALID");
});
