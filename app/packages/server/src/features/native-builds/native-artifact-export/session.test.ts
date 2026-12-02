import { expect, test, vi } from "vitest";
import { createNativeArtifactExportSession } from "./session.js";
import { fixture } from "./test-fixture.js";
test("late revocation replaces results with denial and disposal suppresses replies", async () => {
  const f = await fixture();
  const emit = vi.fn();
  const session = createNativeArtifactExportSession({
    service: f.service,
    authority: async () => f.authority,
    emit,
  });
  try {
    const inspect = vi.spyOn(f.exporter, "inspect").mockImplementation(async () => {
      f.deny();
      return f.inspection;
    });
    await session.dispatch({
      type: "native.artifact.export.request",
      requestId: "request",
      workspaceId: "target",
      action: {
        kind: "inspect",
        targetId: "ios-app",
        method: "development",
        sourceReceipt: f.receipt,
      },
    });
    expect(inspect).toHaveBeenCalledOnce();
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          result: { kind: "failed", code: "NATIVE_EXPORT_DENIED" },
        }),
      }),
    );
    await session.dispose();
    emit.mockClear();
    await session.dispatch({
      type: "native.artifact.export.request",
      requestId: "request",
      workspaceId: "target",
      action: { kind: "status", operationId: "missing" },
    });
    expect(emit).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});
