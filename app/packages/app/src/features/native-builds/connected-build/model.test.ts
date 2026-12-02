import { describe, expect, it, vi } from "vitest";
import { createConnectedBuildModel, type ConnectedBuildConnection } from "./model";
import type {
  ConnectedBuildAction,
  ConnectedBuildManifest,
  ConnectedBuildResult,
} from "@getpaseo/protocol/connected-build";

const source = { serverId: "windows", workspaceId: "source", projectId: "project" };
const target = { serverId: "mac", workspaceId: "target", projectId: "mac-project" };
function fixture() {
  let sourceChanged = false;
  let targetChanged = false;
  let targetIdentity = "one";
  let loseAcknowledgement = false;
  let chunkOffset = 0;
  const digest = "a".repeat(64);
  const manifest: ConnectedBuildManifest = {
    version: 1,
    source,
    target,
    files: [{ path: "App.swift", bytes: 4, sha256: "b".repeat(64), mode: 0o644 }],
    totalBytes: 4,
  };
  const receipt = {
    version: 1 as const,
    source,
    target,
    transferId: "transfer",
    digest,
    files: 1,
    totalBytes: 4,
    acknowledgedAt: new Date().toISOString(),
  };
  const calls: ConnectedBuildAction[] = [];
  const requestSource = vi.fn(
    async ({
      action,
    }: {
      workspaceId: string;
      action: ConnectedBuildAction;
    }): Promise<ConnectedBuildResult> => {
      calls.push(action);
      if (action.kind === "capture")
        return {
          kind: "captured",
          snapshotId: "snapshot",
          digest: sourceChanged ? "c".repeat(64) : digest,
          manifest,
          exclusions: { localPaths: 0, privatePaths: 0, blockedSourcePaths: 0 },
          modePolicy: "windows-wrappers",
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        };
      if (action.kind === "read")
        return {
          kind: "bytes",
          snapshotId: "snapshot",
          path: "App.swift",
          offset: action.offset,
          contentBase64: btoa("code"),
          done: true,
        };
      if (action.kind === "verify") return { kind: "verified", snapshotId: "snapshot", digest };
      return { kind: "cancelled" };
    },
  );
  const requestTarget = vi.fn(
    async ({
      action,
    }: {
      workspaceId: string;
      action: ConnectedBuildAction;
    }): Promise<ConnectedBuildResult> => {
      calls.push(action);
      if (action.kind === "review")
        return {
          kind: "reviewed",
          transferId: "transfer",
          needed: ["App.swift"],
          conflicts: [],
          removed: [],
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        };
      if (action.kind === "chunk") {
        chunkOffset += atob(action.contentBase64).length;
        return { kind: "accepted", transferId: "transfer", path: action.path, offset: chunkOffset };
      }
      if (action.kind === "commit") {
        if (loseAcknowledgement) throw new Error("lost");
        return { kind: "committed", receipt };
      }
      if (action.kind === "verify-target")
        return targetChanged
          ? { kind: "failed", code: "CONNECTED_BUILD_SOURCE_CHANGED" }
          : { kind: "target-verified", receipt };
      if (action.kind === "status")
        return {
          kind: "status",
          receipt,
          incomplete: false,
          pendingDigest: null,
          pendingTransferId: null,
        };
      return { kind: "cancelled" };
    },
  );
  const options = {
    source,
    computers: () => [{ serverId: "mac", label: "My Mac" }],
    destinations: async () => [{ ...target, label: "Project / Preview", cwd: "/approved/project" }],
    connection: (serverId: string): ConnectedBuildConnection =>
      serverId === "windows"
        ? { identity: "source-one", request: requestSource }
        : { identity: targetIdentity, request: requestTarget },
  };
  const model = createConnectedBuildModel(options);
  async function select() {
    await model.selectComputer("mac");
    model.selectDestination("target");
  }
  return {
    model,
    select,
    requestSource,
    requestTarget,
    calls,
    receipt,
    sourceChanged: () => {
      sourceChanged = true;
    },
    targetChanged: () => {
      targetChanged = true;
    },
    reconnect: () => {
      targetIdentity = "two";
    },
    loseAcknowledgement: () => {
      loseAcknowledgement = true;
    },
  };
}
describe("connected build client workflow", () => {
  it("reports why paired Macs are unavailable and whether the source is already a Mac", () => {
    let unavailable = [{ serverId: "mac-2", label: "Studio Mac", reason: "offline" as const }];
    let sourceIsMac = false;
    const model = createConnectedBuildModel({
      source,
      computers: () => [],
      unavailableComputers: () => unavailable,
      sourceIsMac: () => sourceIsMac,
      destinations: async () => [],
      connection: () => null,
    });
    expect(model.getState()).toMatchObject({ computers: [], unavailableComputers: unavailable });
    expect(model.getState().sourceIsMac).toBe(false);
    unavailable = [];
    sourceIsMac = true;
    model.refresh();
    expect(model.getState()).toMatchObject({ unavailableComputers: [], sourceIsMac: true });
  });
  it("transfers with acknowledgement backpressure then verifies both source and live target before preview", async () => {
    const f = fixture();
    await f.select();
    expect(f.requestSource).not.toHaveBeenCalled();
    await f.model.sync();
    expect(f.model.getState()).toMatchObject({
      phase: "ready",
      receipt: f.receipt,
      transferredBytes: 4,
      autoStart: true,
    });
    expect(f.calls.map((call) => call.kind)).toEqual([
      "capture",
      "review",
      "read",
      "chunk",
      "verify",
      "commit",
      "verify",
      "verify-target",
      "cancel",
      "release",
    ]);
    expect(await f.model.preparePublish()).toBe(true);
    expect(f.calls.slice(-3).map((call) => call.kind)).toEqual([
      "capture",
      "release",
      "verify-target",
    ]);
  });
  it("keeps a lost commit response unknown and reconciles instead of replaying", async () => {
    const f = fixture();
    await f.select();
    f.loseAcknowledgement();
    await f.model.sync();
    expect(f.model.getState().phase).toBe("unknown");
    await f.model.check();
    expect(f.model.getState().phase).toBe("ready");
    expect(f.calls.filter((action) => action.kind === "commit")).toHaveLength(1);
  });
  it("does not autostart an acknowledged transfer when the source changed after a lost reply", async () => {
    const f = fixture();
    await f.select();
    f.loseAcknowledgement();
    await f.model.sync();
    f.sourceChanged();
    await f.model.check();
    expect(f.model.getState()).toMatchObject({
      phase: "failed",
      code: "CONNECTED_BUILD_SOURCE_CHANGED",
      receipt: null,
      autoStart: false,
    });
  });
  it("offers explicit recovery of the previous journal when current source differs, then requires resync", async () => {
    const f = fixture();
    await f.select();
    f.requestTarget.mockImplementation(async ({ action }): Promise<ConnectedBuildResult> => {
      if (action.kind === "review") return { kind: "failed", code: "CONNECTED_BUILD_INCOMPLETE" };
      if (action.kind === "status")
        return {
          kind: "status",
          receipt: null,
          incomplete: true,
          pendingDigest: "d".repeat(64),
          pendingTransferId: "previous-transfer",
        };
      if (action.kind === "recover")
        return { kind: "committed", receipt: { ...f.receipt, digest: "d".repeat(64) } };
      return { kind: "cancelled" };
    });
    await f.model.sync();
    expect(f.model.getState()).toMatchObject({
      phase: "incomplete",
      pendingDigest: "d".repeat(64),
    });
    await f.model.recover();
    expect(f.model.getState()).toMatchObject({
      phase: "failed",
      pendingDigest: null,
      code: "CONNECTED_BUILD_SOURCE_CHANGED",
      receipt: null,
      autoStart: false,
    });
  });
  it("retires stale target identity and never enables Publish after source changes", async () => {
    const f = fixture();
    await f.select();
    await f.model.sync();
    f.sourceChanged();
    expect(await f.model.preparePublish()).toBe(false);
    expect(f.model.getState()).toMatchObject({
      phase: "failed",
      code: "CONNECTED_BUILD_SOURCE_CHANGED",
      receipt: null,
    });
    const fresh = fixture();
    await fresh.select();
    await fresh.model.sync();
    fresh.reconnect();
    fresh.model.refresh();
    expect(fresh.model.getState()).toMatchObject({
      phase: "failed",
      code: "CONNECTED_BUILD_TARGET_CHANGED",
      receipt: null,
    });
  });
  it("finishes an admitted journal even when current source now has blocked paths, without starting a stale build", async () => {
    const f = fixture();
    await f.select();
    const original = f.requestSource.getMockImplementation()!;
    let recovered = false;
    f.requestSource.mockImplementation(async (input) => {
      const result = await original(input);
      return recovered && result.kind === "captured"
        ? { ...result, exclusions: { localPaths: 0, privatePaths: 0, blockedSourcePaths: 1 } }
        : result;
    });
    f.requestTarget.mockImplementation(async ({ action }): Promise<ConnectedBuildResult> => {
      if (action.kind === "review") return { kind: "failed", code: "CONNECTED_BUILD_INCOMPLETE" };
      if (action.kind === "status")
        return {
          kind: "status",
          receipt: null,
          incomplete: true,
          pendingDigest: f.receipt.digest,
          pendingTransferId: "previous-transfer",
        };
      if (action.kind === "recover") {
        recovered = true;
        return { kind: "committed", receipt: f.receipt };
      }
      return { kind: "cancelled" };
    });
    await f.model.sync();
    expect(f.model.getState().phase).toBe("incomplete");
    await f.model.recover();
    expect(recovered).toBe(true);
    expect(f.model.getState()).toMatchObject({
      phase: "failed",
      code: "CONNECTED_BUILD_PRIVATE_FILE",
      receipt: null,
      pendingDigest: null,
      autoStart: false,
    });
  });
  it("requires renewed source review when private exclusions change without changing the admitted file digest", async () => {
    const f = fixture();
    await f.select();
    await f.model.sync();
    const original = f.requestSource.getMockImplementation()!;
    f.requestSource.mockImplementation(async (input) => {
      const result = await original(input);
      return result.kind === "captured"
        ? { ...result, exclusions: { localPaths: 0, privatePaths: 1, blockedSourcePaths: 0 } }
        : result;
    });
    expect(await f.model.preparePublish()).toBe(false);
    expect(f.model.getState()).toMatchObject({
      phase: "failed",
      code: "CONNECTED_BUILD_SOURCE_CHANGED",
      receipt: null,
      autoStart: false,
    });
    expect(f.calls.at(-1)?.kind).toBe("release");
  });
  it("cancels recovery using the durable transfer id returned by status", async () => {
    const f = fixture();
    await f.select();
    let finish!: (result: ConnectedBuildResult) => void;
    f.requestTarget.mockImplementation(async ({ action }): Promise<ConnectedBuildResult> => {
      if (action.kind === "review") return { kind: "failed", code: "CONNECTED_BUILD_INCOMPLETE" };
      if (action.kind === "status")
        return {
          kind: "status",
          receipt: null,
          incomplete: true,
          pendingDigest: f.receipt.digest,
          pendingTransferId: "durable-transfer",
        };
      if (action.kind === "recover")
        return new Promise((resolve) => {
          finish = resolve;
        });
      return { kind: "cancelled" };
    });
    await f.model.sync();
    const recovering = f.model.recover();
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    await f.model.cancel();
    expect(f.requestTarget).toHaveBeenCalledWith(
      expect.objectContaining({ action: { kind: "cancel", transferId: "durable-transfer" } }),
    );
    finish({ kind: "failed", code: "CONNECTED_BUILD_CANCELLED" });
    await recovering;
    expect(f.model.getState()).toMatchObject({
      phase: "cancelled",
      receipt: null,
      autoStart: false,
    });
  });
  it("does not trust a durable receipt when Mac files changed", async () => {
    const f = fixture();
    await f.select();
    await f.model.sync();
    f.targetChanged();
    expect(await f.model.preparePublish()).toBe(false);
    expect(f.model.getState().phase).toBe("failed");
  });
  it("shows exclusions before transfer and blocks omitted native source instead of claiming a complete sync", async () => {
    const f = fixture();
    await f.select();
    const original = f.requestSource.getMockImplementation()!;
    let blocked = false;
    f.requestSource.mockImplementation(async (input) => {
      const result = await original(input);
      if (result.kind !== "captured") return result;
      return {
        ...result,
        exclusions: { localPaths: 1, privatePaths: 1, blockedSourcePaths: blocked ? 1 : 0 },
      };
    });
    await f.model.sync();
    expect(f.model.getState()).toMatchObject({
      phase: "source-review",
      exclusions: { localPaths: 1, privatePaths: 1, blockedSourcePaths: 0 },
    });
    expect(f.requestTarget).not.toHaveBeenCalled();
    await f.model.sync(true);
    expect(f.model.getState()).toMatchObject({ phase: "ready", autoStart: false });
    blocked = true;
    await f.model.sync();
    expect(f.model.getState()).toMatchObject({
      phase: "failed",
      code: "CONNECTED_BUILD_PRIVATE_FILE",
      exclusions: { blockedSourcePaths: 1 },
    });
  });
  it("does not commit when the destination requests unmanifested files", async () => {
    const f = fixture();
    await f.select();
    f.requestTarget.mockImplementation(async ({ action }) =>
      action.kind === "review"
        ? {
            kind: "reviewed",
            transferId: "transfer",
            needed: [".lyre/key"],
            conflicts: [],
            removed: [],
            expiresAt: new Date().toISOString(),
          }
        : { kind: "cancelled" },
    );
    await f.model.sync();
    expect(f.model.getState()).toMatchObject({ phase: "failed", code: "CONNECTED_BUILD_INVALID" });
    expect(f.calls.some((action) => action.kind === "commit")).toBe(false);
  });
  it("cancels while a pending source read is in flight and drops its late reply", async () => {
    const f = fixture();
    await f.select();
    let complete!: (result: ConnectedBuildResult) => void;
    f.requestSource.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const syncing = f.model.sync();
    await vi.waitFor(() => expect(complete).toBeTypeOf("function"));
    await f.model.cancel();
    complete({ kind: "failed", code: "CONNECTED_BUILD_CANCELLED" });
    await syncing;
    expect(f.model.getState()).toMatchObject({ phase: "cancelled", receipt: null });
    expect(f.requestTarget).not.toHaveBeenCalled();
  });
});
