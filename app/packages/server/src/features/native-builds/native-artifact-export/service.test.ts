import { expect, test, vi } from "vitest";
import { fixture } from "./test-fixture.js";
import { createNativeArtifactExportService } from "./service.js";
import type {
  NativeArtifactExportRequest,
  NativeArtifactExportResult,
} from "@getpaseo/protocol/native-artifact-export";
const request = (action: NativeArtifactExportRequest["action"]): NativeArtifactExportRequest => ({
  type: "native.artifact.export.request",
  requestId: "request",
  workspaceId: "target",
  action,
});
async function settled(f: Awaited<ReturnType<typeof fixture>>, operationId = "export1") {
  let result: NativeArtifactExportResult = { kind: "failed", code: "NATIVE_EXPORT_FAILED" };
  await vi.waitFor(async () => {
    result = await f.service.request(request({ kind: "status", operationId }), f.authority);
    expect(result.kind === "status" && result.job.state !== "running").toBe(true);
  });
  return result;
}
async function reviewed(f: Awaited<ReturnType<typeof fixture>>) {
  const result = await f.service.request(
    request({
      kind: "inspect",
      targetId: "ios-app",
      method: "development",
      sourceReceipt: f.receipt,
    }),
    f.authority,
  );
  expect(result).toMatchObject({ kind: "reviewed" });
  return result;
}

test("strict receipt equality ignores object key order but rejects changed verified facts", async () => {
  const f = await fixture();
  try {
    const reordered = Object.fromEntries(
      Object.entries(f.receipt).toReversed(),
    ) as typeof f.receipt;
    const verification = vi.spyOn(f.options, "verifyTargetReceipt").mockResolvedValue(reordered);
    await reviewed(f);
    verification.mockResolvedValue({ ...reordered, digest: "d".repeat(64) });
    expect(
      await f.service.request(
        request({
          kind: "inspect",
          targetId: "ios-app",
          method: "development",
          sourceReceipt: f.receipt,
        }),
        f.authority,
      ),
    ).toMatchObject({ kind: "failed", code: "NATIVE_EXPORT_SOURCE_CHANGED" });
    expect(f.exports).toBe(0);
  } finally {
    await f.close();
  }
});
test("denies before parsing, registry inspection or export effects", async () => {
  const f = await fixture();
  try {
    f.deny();
    const spy = vi.spyOn(f.options, "resolveWorkspace");
    expect(await f.service.request({} as NativeArtifactExportRequest, f.authority)).toEqual({
      kind: "failed",
      code: "NATIVE_EXPORT_DENIED",
    });
    expect(spy).not.toHaveBeenCalled();
    expect(f.exports).toBe(0);
  } finally {
    await f.close();
  }
});
test("explicit review creates one durable signed artifact without claiming compiled source attestation", async () => {
  const f = await fixture();
  try {
    expect(
      (
        await f.service.request(
          request({
            kind: "inspect",
            targetId: "ios-app",
            method: "development",
            sourceReceipt: f.receipt,
          }),
          f.authority,
        )
      ).kind,
    ).toBe("reviewed");
    await f.service.request(
      request({ kind: "start", reviewId: "review", operationId: "export1", confirm: true }),
      f.authority,
    );
    const result = await settled(f);
    expect(result).toMatchObject({
      kind: "status",
      job: {
        state: "completed",
        receipt: {
          source: { evidenceKind: "reviewed-source-association", compiledSourceAttestation: false },
        },
      },
    });
    await f.service.request(
      request({ kind: "start", reviewId: "review", operationId: "export1", confirm: true }),
      f.authority,
    );
    expect(f.exports).toBe(1);
    expect(f.releases).toBe(1);
    const reconnected = createNativeArtifactExportService(f.options);
    try {
      expect(
        await reconnected.request(request({ kind: "status", operationId: "export1" }), f.authority),
      ).toMatchObject({ kind: "status", job: { state: "completed" } });
    } finally {
      await reconnected.dispose();
    }
  } finally {
    await f.close();
  }
});
test("rejects a forged target/source and replayed/expired review", async () => {
  const f = await fixture();
  try {
    expect(
      await f.service.request(
        request({
          kind: "inspect",
          targetId: "ios-app",
          method: "development",
          sourceReceipt: { ...f.receipt, target: { ...f.target, workspaceId: "foreign" } },
        }),
        f.authority,
      ),
    ).toMatchObject({ kind: "failed", code: "NATIVE_EXPORT_TARGET_CHANGED" });
    expect(
      await f.service.request(
        request({ kind: "start", reviewId: "missing", operationId: "export1", confirm: true }),
        f.authority,
      ),
    ).toMatchObject({ kind: "failed", code: "NATIVE_EXPORT_REVIEW_EXPIRED" });
    expect(f.exports).toBe(0);
  } finally {
    await f.close();
  }
});
test("revocation during export suppresses completed artifact delivery and releases after cleanup", async () => {
  const f = await fixture();
  let started!: () => void;
  const began = new Promise<void>((resolve) => {
    started = resolve;
  });
  let finish!: () => void;
  const wait = new Promise<void>((r) => {
    finish = r;
  });
  vi.spyOn(f.exporter, "export").mockImplementation(async () => {
    started();
    await wait;
    f.deny();
    throw new Error("cancelled");
  });
  try {
    await reviewed(f);
    await f.service.request(
      request({ kind: "start", reviewId: "review", operationId: "export1", confirm: true }),
      f.authority,
    );
    await began;
    finish();
    await f.service.dispose();
    expect(
      await f.service.request(request({ kind: "status", operationId: "export1" }), f.authority),
    ).toMatchObject({ kind: "failed", code: "NATIVE_EXPORT_DENIED" });
    expect(f.releases).toBe(1);
  } finally {
    finish();
    await f.close();
  }
});
test("unknown prior process outcome is reported without another export", async () => {
  const f = await fixture();
  try {
    const { NativeArtifactExportJournal } = await import("./storage.js");
    await new NativeArtifactExportJournal(f.options.directory).write({
      version: 1,
      principalId: "owner",
      workspaceId: "target",
      projectId: f.target.projectId,
      root: f.root,
      workspaceRevision: "root-v1",
      planDigest: "b".repeat(64),
      job: { operationId: "export1", state: "running", code: null, receipt: null },
    });
    expect(
      await f.service.request(request({ kind: "status", operationId: "export1" }), f.authority),
    ).toMatchObject({
      kind: "status",
      job: { state: "unknown", code: "NATIVE_EXPORT_INCOMPLETE" },
    });
    expect(f.exports).toBe(0);
  } finally {
    await f.close();
  }
});
test("expired reviews never launch a tool", async () => {
  const f = await fixture();
  const service = createNativeArtifactExportService({
    ...f.options,
    now: () => Date.now() + 700_000,
  });
  try {
    await service.request(
      request({
        kind: "inspect",
        targetId: "ios-app",
        method: "development",
        sourceReceipt: f.receipt,
      }),
      f.authority,
    );
    expect(
      await service.request(
        request({ kind: "start", reviewId: "review", operationId: "expired", confirm: true }),
        f.authority,
      ),
    ).toMatchObject({ kind: "failed", code: "NATIVE_EXPORT_REVIEW_EXPIRED" });
    expect(f.exports).toBe(0);
  } finally {
    await service.dispose();
    await f.close();
  }
});
test("cancel waits for owned export cleanup before releasing its native reservation", async () => {
  const f = await fixture();
  let finishCleanup!: () => void;
  const cleanup = new Promise<void>((resolve) => {
    finishCleanup = resolve;
  });
  let exportSignal: AbortSignal | undefined;
  let started!: () => void;
  const began = new Promise<void>((resolve) => {
    started = resolve;
  });
  vi.spyOn(f.exporter, "export").mockImplementation(async (context) => {
    exportSignal = context.signal;
    started();
    await new Promise<void>((resolve) => {
      context.signal.addEventListener("abort", () => resolve(), {
        once: true,
      });
    });
    await cleanup;
    throw new Error("cancelled");
  });
  try {
    await reviewed(f);
    await f.service.request(
      request({ kind: "start", reviewId: "review", operationId: "export1", confirm: true }),
      f.authority,
    );
    await began;
    expect(f.releases).toBe(0);
    const cancelling = f.service.request(
      request({ kind: "cancel", operationId: "export1" }),
      f.authority,
    );
    await vi.waitFor(() => expect(exportSignal?.aborted).toBe(true));
    expect(f.releases).toBe(0);
    finishCleanup();
    expect(await cancelling).toMatchObject({
      kind: "status",
      job: { state: "cancelled", receipt: null },
    });
    expect(f.releases).toBe(1);
  } finally {
    finishCleanup();
    await f.close();
  }
});
test("unconfirmed process-tree cleanup stays unknown and does not release the guard", async () => {
  const f = await fixture();
  vi.spyOn(f.exporter, "export").mockRejectedValue(new Error("NATIVE_COMMAND_CLEANUP_FAILED"));
  try {
    await f.service.request(
      request({
        kind: "inspect",
        targetId: "ios-app",
        method: "development",
        sourceReceipt: f.receipt,
      }),
      f.authority,
    );
    await f.service.request(
      request({ kind: "start", reviewId: "review", operationId: "export1", confirm: true }),
      f.authority,
    );
    expect(await settled(f)).toMatchObject({
      kind: "status",
      job: { state: "unknown", code: "NATIVE_EXPORT_UNKNOWN" },
    });
    expect(f.releases).toBe(0);
  } finally {
    await f.close();
  }
});
test("concurrent identical starts create exactly one lease and export", async () => {
  const f = await fixture();
  const lease = vi.spyOn(f.options, "acquireMutation");
  try {
    await f.service.request(
      request({
        kind: "inspect",
        targetId: "ios-app",
        method: "development",
        sourceReceipt: f.receipt,
      }),
      f.authority,
    );
    const starts = await Promise.all(
      Array.from({ length: 12 }, () =>
        f.service.request(
          request({ kind: "start", reviewId: "review", operationId: "export1", confirm: true }),
          { ...f.authority },
        ),
      ),
    );
    expect(starts.every((r) => r.kind === "status")).toBe(true);
    await settled(f);
    expect(f.exports).toBe(1);
    expect(lease).toHaveBeenCalledTimes(1);
  } finally {
    await f.close();
  }
});
test("concurrent reviews reserve their bounded slots before inspector awaits", async () => {
  const f = await fixture();
  let finish!: () => void;
  const gate = new Promise<void>((r) => {
    finish = r;
  });
  let count = 0;
  vi.spyOn(f.exporter, "inspect").mockImplementation(async () => {
    await gate;
    return { ...f.inspection, reviewId: "review" + ++count };
  });
  try {
    const requests = Array.from({ length: 20 }, () =>
      f.service.request(
        request({
          kind: "inspect",
          targetId: "ios-app",
          method: "development",
          sourceReceipt: f.receipt,
        }),
        f.authority,
      ),
    );
    finish();
    const results = await Promise.all(requests);
    expect(results.filter((r) => r.kind === "reviewed")).toHaveLength(8);
    expect(
      results.filter((r) => r.kind === "failed" && r.code === "NATIVE_EXPORT_LIMIT"),
    ).toHaveLength(12);
  } finally {
    finish();
    await f.close();
  }
});
