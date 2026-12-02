import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";
import {
  createNativeConnectedBuildTools,
  type NativeConnectedBuildToolsInput,
  type NativeConnectedBuildToolsRuntime,
} from "./native-connected-build-tools";
import type {
  NativeArtifactExportInspection,
  NativeArtifactExportReceipt,
} from "@getpaseo/protocol/native-artifact-export";
import type { NativeArtifactExportUiClient } from "@/features/native-builds/native-artifact-export";
import type { NativeBuildReadinessClient } from "@getpaseo/client/native-build-readiness";

vi.mock("@/runtime/host-runtime", () => ({ getHostRuntimeStore: vi.fn() }));
// The base select field pulls untranspiled Flow sources the unit environment cannot parse.
vi.mock("@/components/ui/select-field", () => ({ SelectField: () => null }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "00000000-0000-4000-8000-000000000001" }));
const source = { serverId: "windows", projectId: "source-project", workspaceId: "source" };
const target = { serverId: "mac", projectId: "mac-project", workspaceId: "target" };
const bytes = new Uint8Array([1, 2, 3]);
const hash = createHash("sha256").update(bytes).digest("hex");
function fixture(targetPlatform: string | null = "macos") {
  const verifySource = vi.fn(async () => true);
  const sourceReceipt = {
    version: 1 as const,
    source,
    target,
    transferId: "sync",
    digest: "a".repeat(64),
    files: 1,
    totalBytes: 1,
    acknowledgedAt: "2026-10-24T12:00:00.000Z",
  };
  const input: NativeConnectedBuildToolsInput = {
    source,
    destination: { ...target, label: "Project / Native workspace", cwd: "/approved/project" },
    receipt: sourceReceipt,
    target: {
      id: "ios_app",
      platform: "ios",
      label: "Example app / iPhone",
      variants: [],
      schemes: ["App"],
    },
    active: true,
    verifySource,
  };
  const inspection: NativeArtifactExportInspection = {
    scope: { source, target, nativeTargetId: "ios_app" },
    intent: "ios-signed-export",
    sourceDigest: sourceReceipt.digest,
    selection: {
      selectionId: "selection",
      revision: "v1",
      nativeTargetId: "ios_app",
      scheme: "App",
      configuration: "Release",
      profileRevision: null,
    },
    method: "development",
    requirements: [
      {
        id: "signing",
        status: "unknown",
        code: "NATIVE_EXPORT_SIGNING_REQUIRED",
        recoveryId: "show-signing-setup",
      },
    ],
    reviewId: "review",
    planDigest: "b".repeat(64),
    expiresAt: "2099-10-24T12:00:00.000Z",
    canExport: true,
  };
  let exported: NativeArtifactExportReceipt | null = null;
  const exportRequest = vi.fn<NativeArtifactExportUiClient["request"]>(async ({ action }) => {
    if (action.kind === "inspect")
      return {
        kind: "reviewed",
        inspection: { ...inspection, sourceDigest: action.sourceReceipt.digest },
      };
    if (action.kind === "start") {
      exported = {
        version: 1,
        operationId: action.operationId,
        artifactId: "artifact",
        scope: inspection.scope,
        source: {
          receipt: sourceReceipt,
          evidenceKind: "reviewed-source-association",
          compiledSourceAttestation: false,
        },
        selection: inspection.selection,
        exportMethod: "development",
        toolchain: { xcodeVersion: "27.0", buildVersion: "18A1", fastlaneVersion: "2.228.0" },
        signing: { verified: true },
        artifact: { fileName: "app.ipa", size: 3, sha256: hash },
        createdAt: "2026-10-24T12:00:00.000Z",
      };
      return {
        kind: "status",
        job: { operationId: action.operationId, state: "completed", code: null, receipt: exported },
      };
    }
    if (action.kind === "status")
      return {
        kind: "status",
        job: { operationId: action.operationId, state: "completed", code: null, receipt: exported },
      };
    if (action.kind === "prepare-download")
      return {
        kind: "download-ready",
        operationId: action.operationId,
        artifactId: action.artifactId,
        token: "token",
      };
    if (action.kind === "download") {
      if (action.command.action === "open")
        return {
          kind: "download",
          operationId: action.operationId,
          artifactId: action.artifactId,
          result: { status: "opened", transferId: "transfer", fileName: "app.ipa", size: 3 },
        };
      if (action.command.action === "close")
        return {
          kind: "download",
          operationId: action.operationId,
          artifactId: action.artifactId,
          result: { status: "closed" },
        };
      return {
        kind: "download",
        operationId: action.operationId,
        artifactId: action.artifactId,
        result: {
          status: "chunk",
          transferId: "transfer",
          offset: 0,
          data: btoa(String.fromCharCode(...bytes)),
          sha256: hash,
        },
      };
    }
    throw new Error("unexpected export request");
  });
  const inspect = vi.fn<NativeBuildReadinessClient["inspect"]>(async (request) => ({
    kind: "report",
    inspectionId: request.inspectionId,
    binding: request.binding,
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
  }));
  const cancel = vi.fn<NativeBuildReadinessClient["cancel"]>(async (request) => ({
    kind: "cancelled",
    inspectionId: request.inspectionId,
  }));
  const features = {
    connectedBuild: true,
    nativeBuildReadiness: true,
    nativeArtifactExport: true,
    fileDownloadTransport: true,
    publishAllowed: true,
    appActionPolicy: true,
  };
  let generation = 1;
  const listeners = new Map<string, Set<() => void>>();
  function client(serverId: string) {
    return {
      getConnectionState: () => ({ status: "connected" }),
      getLastServerInfoMessage: () => ({
        serverId,
        platform: serverId === "mac" ? targetPlatform : "windows",
        permissions: ["workspace.read", "workspace.write", "publish.manage"],
        features,
      }),
      nativeBuildReadiness: { inspect, cancel },
      nativeArtifactExport: { request: exportRequest },
    };
  }
  const clients = { windows: client("windows"), mac: client("mac") };
  const runtime: NativeConnectedBuildToolsRuntime = {
    getClient: (id) => clients[id as keyof typeof clients] ?? null,
    getSnapshot: () => ({
      clientGeneration: generation,
      activeConnectionId: "connection",
      connectionEpoch: 1,
    }),
    getHosts: () => [{ serverId: "mac", label: "Connected Mac" }],
    subscribe(id, listener) {
      const set = listeners.get(id) ?? new Set();
      set.add(listener);
      listeners.set(id, set);
      return () => {
        set.delete(listener);
      };
    },
  };
  const desktopSave = vi.fn(async (request: unknown) =>
    (request as { action: string }).action === "prepare" ? "local-save" : undefined,
  );
  const owner = createNativeConnectedBuildTools({ input, runtime, desktopSave });
  return {
    owner,
    input,
    verifySource,
    exportRequest,
    inspect,
    cancel,
    features,
    desktopSave,
    listeners,
    changeConnection() {
      generation++;
      owner.refresh();
    },
  };
}
test("real doctor and export models use the selected Mac and verify source before each effect", async () => {
  const f = fixture();
  try {
    await f.owner.readiness.check();
    expect(f.verifySource).toHaveBeenCalledTimes(2);
    expect(f.inspect).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: "target",
        binding: expect.objectContaining({ target }),
      }),
    );
    expect(f.owner.readiness.getState().report?.status).toBe("needs-setup");
    f.owner.openExport();
    expect(f.exportRequest).not.toHaveBeenCalled();
    await f.owner.artifactExport.review();
    await f.owner.artifactExport.start();
    expect(f.verifySource).toHaveBeenCalledTimes(4);
    expect(f.owner.artifactExport.getState().phase).toBe("completed");
    expect(f.exportRequest.mock.calls.map(([request]) => request.workspaceId)).toEqual([
      "target",
      "target",
    ]);
  } finally {
    f.owner.close();
  }
});

test("unknown peer platform cannot become a selected Mac or dispatch readiness/export RPCs", async () => {
  const f = fixture(null);
  try {
    await f.owner.readiness.check();
    f.owner.openExport();
    await f.owner.artifactExport.review();
    await f.owner.artifactExport.start();
    expect(f.owner.getState()).toMatchObject({
      connected: false,
      exportAvailable: false,
      exportOpen: false,
    });
    expect(f.owner.readiness.getState().report).toBeNull();
    expect(f.inspect).not.toHaveBeenCalled();
    expect(f.exportRequest).not.toHaveBeenCalled();
    expect(f.verifySource).not.toHaveBeenCalled();
  } finally {
    f.owner.close();
  }
});

test("missing negotiated download transport prevents export without sending an RPC", async () => {
  const f = fixture();
  try {
    f.features.fileDownloadTransport = false;
    f.owner.refresh();
    f.owner.openExport();
    await f.owner.artifactExport.review();
    await f.owner.artifactExport.start();
    expect(f.owner.getState()).toMatchObject({ exportAvailable: false, exportOpen: false });
    expect(f.exportRequest).not.toHaveBeenCalled();
    expect(f.verifySource).not.toHaveBeenCalled();
  } finally {
    f.owner.close();
  }
});
test("receipt updates retain completed operation/dialog and checked desktop save uses its original artifact", async () => {
  const f = fixture();
  try {
    f.owner.openExport();
    await f.owner.artifactExport.review();
    await f.owner.artifactExport.start();
    const operationId = f.owner.artifactExport.getState().operationId;
    f.owner.setInput({ ...f.input, active: false });
    expect(f.owner.getState().exportOpen).toBe(true);
    f.owner.setInput({
      ...f.input,
      receipt: { ...f.input.receipt, transferId: "new-sync", digest: "d".repeat(64) },
      active: true,
    });
    expect(f.owner.artifactExport.getState()).toMatchObject({
      phase: "completed",
      operationId,
      receipt: { source: { receipt: { digest: f.input.receipt.digest } } },
    });
    await f.owner.artifactExport.download();
    expect(f.owner.artifactExport.getState().phase).toBe("saved");
    expect(f.desktopSave).toHaveBeenCalledWith({ action: "prepare", fileName: "app.ipa" });
    expect(f.desktopSave).toHaveBeenCalledWith({
      action: "finish",
      id: "local-save",
      size: 3,
      sha256: hash,
    });
  } finally {
    f.owner.close();
  }
});
test("source changes during verification send no export RPC and hidden tools cannot launch checks", async () => {
  const f = fixture();
  let finish!: (value: boolean) => void;
  f.verifySource.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  try {
    const pending = f.owner.artifactExport.review();
    await Promise.resolve();
    f.owner.setInput({ ...f.input, receipt: { ...f.input.receipt, digest: "c".repeat(64) } });
    finish(true);
    await pending;
    expect(f.exportRequest).not.toHaveBeenCalled();
    expect(f.owner.artifactExport.getState().code).toBe("NATIVE_EXPORT_SOURCE_CHANGED");
    f.owner.setVisible(false);
    await f.owner.readiness.check();
    await f.owner.artifactExport.review();
    expect(f.inspect).not.toHaveBeenCalled();
    expect(f.exportRequest).not.toHaveBeenCalled();
  } finally {
    f.owner.close();
  }
});
test("connection/capability changes suppress in-flight actions and subscriptions dispose", async () => {
  const f = fixture();
  const unlisten = f.owner.subscribe(() => {});
  let finish!: (value: boolean) => void;
  f.verifySource.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  try {
    const pending = f.owner.artifactExport.review();
    await Promise.resolve();
    f.changeConnection();
    finish(true);
    await pending;
    expect(f.exportRequest).not.toHaveBeenCalled();
    f.features.nativeArtifactExport = false;
    f.owner.refresh();
    expect(f.owner.getState().exportAvailable).toBe(false);
    f.features.nativeBuildReadiness = false;
    await f.owner.readiness.check();
    expect(f.inspect).not.toHaveBeenCalled();
    expect(f.owner.readiness.getState().phase).toBe("unavailable");
    unlisten();
    expect([...f.listeners.values()].every((set) => set.size === 0)).toBe(true);
  } finally {
    f.owner.close();
  }
});
