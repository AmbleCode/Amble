import { expect, test, vi } from "vitest";
import { createNativeBuildReadinessModel } from "./model";
import type { NativeBuildReadinessClient } from "@getpaseo/client/native-build-readiness";
import type { NativeBuildReadinessReport } from "@getpaseo/protocol/native-build-readiness";

vi.mock("expo-crypto", () => ({ randomUUID: () => "00000000-0000-4000-8000-000000000001" }));
const peer = { serverId: "mac", projectId: "project", workspaceId: "workspace" };
const binding = {
  source: peer,
  target: peer,
  sourceDigest: null,
  intent: { kind: "simulator-preview" as const, nativeTargetId: "ios_target" },
};
function report(inspectionId: string): NativeBuildReadinessReport {
  return {
    kind: "report",
    inspectionId,
    binding,
    selectionRevision: "selection",
    checkedAt: "2026-10-24T12:00:00.000Z",
    status: "needs-setup",
    requirements: [
      {
        id: "xcode",
        status: "missing",
        required: true,
        code: "NATIVE_BUILD_READINESS_MISSING",
        recovery: "show-mac-toolchain-setup",
      },
    ],
  };
}
function client(): NativeBuildReadinessClient {
  return {
    inspect: vi.fn<NativeBuildReadinessClient["inspect"]>(async (input) =>
      report(input.inspectionId),
    ),
    cancel: vi.fn<NativeBuildReadinessClient["cancel"]>(async (input) => ({
      kind: "cancelled",
      inspectionId: input.inspectionId,
    })),
  };
}
test("checks are explicit, recovery uses the existing owner, and hidden panels do no work", async () => {
  const port = client();
  const recover = vi.fn();
  const model = createNativeBuildReadinessModel({
    binding,
    sourceReceipt: null,
    connection: () => ({ identity: "one", client: port }),
    recover,
  });
  expect(port.inspect).not.toHaveBeenCalled();
  model.setActive(false);
  await model.check();
  expect(port.inspect).not.toHaveBeenCalled();
  model.setActive(true);
  await model.check();
  expect(model.getState().phase).toBe("complete");
  await model.recover("show-mac-toolchain-setup");
  expect(recover).toHaveBeenCalledWith("show-mac-toolchain-setup", binding);
  await model.recover("show-signing-setup");
  expect(recover).toHaveBeenCalledOnce();
  model.close();
});
test("selection replacement clears the prior report and ignores its late response", async () => {
  let complete!: (value: NativeBuildReadinessReport) => void;
  const pending = new Promise<NativeBuildReadinessReport>((resolve) => {
    complete = resolve;
  });
  const port = client();
  port.inspect = vi.fn(async () => pending);
  const model = createNativeBuildReadinessModel({
    binding,
    sourceReceipt: null,
    connection: () => ({ identity: "one", client: port }),
  });
  const check = model.check();
  await Promise.resolve();
  model.setBinding({ ...binding, target: { ...peer, workspaceId: "other-workspace" } }, null);
  complete(report("00000000-0000-4000-8000-000000000001"));
  await check;
  expect(model.getState().report).toBeNull();
  expect(model.getState().binding.target.workspaceId).toBe("other-workspace");
  expect(port.cancel).toHaveBeenCalledOnce();
  model.close();
});
test("connection generations invalidate late results even without a renderer refresh", async () => {
  let complete!: (value: NativeBuildReadinessReport) => void;
  const pending = new Promise<NativeBuildReadinessReport>((resolve) => {
    complete = resolve;
  });
  const port = client();
  port.inspect = vi.fn(async () => pending);
  let identity = "one";
  const model = createNativeBuildReadinessModel({
    binding,
    sourceReceipt: null,
    connection: () => ({ identity, client: port }),
  });
  const check = model.check();
  await Promise.resolve();
  identity = "two";
  complete(report("00000000-0000-4000-8000-000000000001"));
  await check;
  expect(model.getState().report).toBeNull();
  model.connectionChanged();
  expect(model.getState().phase).toBe("idle");
  model.close();
});
test("connected source is reverified after host inspection and a changed source never becomes ready", async () => {
  const remote = {
    ...binding,
    source: { ...peer, serverId: "windows" },
    sourceDigest: "a".repeat(64),
  };
  const port = client();
  port.inspect = vi.fn(async (input) => ({ ...report(input.inspectionId), binding: remote }));
  const verifySource = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  const model = createNativeBuildReadinessModel({
    binding: remote,
    sourceReceipt: null,
    connection: () => ({ identity: "one", client: port }),
    verifySource,
  });
  await model.check();
  expect(model.getState()).toMatchObject({
    phase: "failed",
    code: "NATIVE_BUILD_READINESS_SOURCE_CHANGED",
    report: null,
  });
  expect(verifySource).toHaveBeenCalledTimes(2);
  model.close();
});
test("hiding cancels only the current check and stale report remains visibly stale", async () => {
  const port = client();
  const model = createNativeBuildReadinessModel({
    binding,
    sourceReceipt: null,
    connection: () => ({ identity: "one", client: port }),
  });
  await model.check();
  let finish!: (value: NativeBuildReadinessReport) => void;
  port.inspect = vi.fn(
    async () =>
      new Promise<NativeBuildReadinessReport>((resolve) => {
        finish = resolve;
      }),
  );
  const pending = model.check();
  await Promise.resolve();
  model.setActive(false);
  finish(report("00000000-0000-4000-8000-000000000001"));
  await pending;
  expect(model.getState()).toMatchObject({ phase: "cancelled", stale: true, active: false });
  expect(port.cancel).toHaveBeenCalledOnce();
  model.close();
});
test("cancel is sent once and missing host support is explicit", async () => {
  const model = createNativeBuildReadinessModel({
    binding,
    sourceReceipt: null,
    connection: () => null,
  });
  await model.check();
  expect(model.getState()).toMatchObject({
    phase: "unavailable",
    code: "NATIVE_BUILD_READINESS_UNSUPPORTED",
  });
  model.close();
  let finish!: (value: NativeBuildReadinessReport) => void;
  const port = client();
  port.inspect = vi.fn(
    async () =>
      new Promise<NativeBuildReadinessReport>((resolve) => {
        finish = resolve;
      }),
  );
  const active = createNativeBuildReadinessModel({
    binding,
    sourceReceipt: null,
    connection: () => ({ identity: "one", client: port }),
  });
  const check = active.check();
  await Promise.resolve();
  await active.cancel();
  finish(report("00000000-0000-4000-8000-000000000001"));
  await check;
  expect(port.cancel).toHaveBeenCalledOnce();
  expect(active.getState().phase).toBe("cancelled");
  active.close();
});
