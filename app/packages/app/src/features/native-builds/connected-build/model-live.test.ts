import { describe, expect, it, vi } from "vitest";
import { createConnectedBuildModel } from "./model";
import type {
  ConnectedBuildAction,
  ConnectedBuildResult,
  ConnectedBuildWatchEvent,
  ConnectedBuildReceipt,
} from "@getpaseo/protocol/connected-build";

const source = { serverId: "pc", workspaceId: "source", projectId: "project" };
const target = { serverId: "mac", workspaceId: "target", projectId: "project" };
function fixture() {
  let version = 1;
  let sequence = 0;
  let connected = true;
  let privatePaths = 0;
  let blockedSourcePaths = 0;
  let reviewedDigest = "";
  let receipt: ConnectedBuildReceipt | undefined;
  let event: (value: ConnectedBuildWatchEvent["payload"]) => void = () => {};
  let wait: Promise<void> | undefined;
  let release = () => {};
  const snapshots = new Map<string, string>();
  const digest = () => version.toString(16).repeat(64);
  const close = vi.fn(async () => {});
  const acknowledge = vi.fn(async () => {});
  const request = vi.fn(
    async ({
      action,
    }: {
      workspaceId: string;
      action: ConnectedBuildAction;
    }): Promise<ConnectedBuildResult> => {
      if (action.kind === "capture") {
        const snapshotId = `snapshot-${++sequence}`;
        snapshots.set(snapshotId, digest());
        return {
          kind: "captured",
          snapshotId,
          digest: digest(),
          manifest: { version: 1, source, target, files: [], totalBytes: 0 },
          exclusions: { localPaths: 1, privatePaths, blockedSourcePaths },
          modePolicy: "windows-wrappers",
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        };
      }
      if (action.kind === "verify")
        return snapshots.get(action.snapshotId) === digest()
          ? { kind: "verified", snapshotId: action.snapshotId, digest: digest() }
          : { kind: "failed", code: "CONNECTED_BUILD_SOURCE_CHANGED" };
      if (action.kind === "review") {
        reviewedDigest = action.digest;
        return {
          kind: "reviewed",
          transferId: "transfer",
          needed: [],
          conflicts: [],
          removed: [],
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        };
      }
      if (action.kind === "commit") {
        await wait;
        receipt = {
          version: 1,
          source,
          target,
          transferId: "transfer",
          digest: reviewedDigest,
          files: 0,
          totalBytes: 0,
          acknowledgedAt: new Date().toISOString(),
        };
        return { kind: "committed", receipt };
      }
      if (action.kind === "verify-target" && receipt) return { kind: "target-verified", receipt };
      return { kind: "cancelled" };
    },
  );
  const model = createConnectedBuildModel({
    source,
    computers: () => [{ serverId: "mac", label: "Mac" }],
    destinations: async () => [{ ...target, label: "Target", cwd: "/project" }],
    connection: () =>
      connected
        ? {
            identity: "generation-1",
            liveSupported: true,
            request,
            watch: async (_input, listener) => {
              event = listener;
              return { source, target, digest: digest(), close, acknowledge };
            },
          }
        : null,
  });
  return {
    model,
    request,
    close,
    acknowledge,
    async start() {
      await model.selectComputer("mac");
      model.selectDestination("target");
      await model.sync();
      await model.sync(true);
      await model.startAutomaticUpdates();
    },
    change() {
      version++;
      event({
        subscriptionId: "watch",
        workspaceId: source.workspaceId,
        source,
        target,
        sequence: version,
        state: "changed",
      });
    },
    privateChange(blocked = false) {
      if (blocked) blockedSourcePaths++;
      else privatePaths++;
      event({
        subscriptionId: "watch",
        workspaceId: source.workspaceId,
        source,
        target,
        sequence: ++sequence,
        state: "changed",
      });
    },
    disconnect() {
      connected = false;
      model.refresh();
    },
    hold() {
      wait = new Promise<void>((resolve) => {
        release = resolve;
      });
    },
    release() {
      wait = undefined;
      release();
    },
  };
}
describe("continuous connected source development", () => {
  it("keeps manual exclusion review and syncs later saved source without repeated digest consent", async () => {
    const f = fixture();
    try {
      await f.start();
      expect(f.model.getState()).toMatchObject({ phase: "ready", liveStatus: "watching" });
      f.change();
      await vi.waitFor(() => expect(f.acknowledge).toHaveBeenCalled());
      expect(f.model.getState()).toMatchObject({ phase: "ready", autoStart: false });
      expect(f.request).toHaveBeenCalledWith(
        expect.objectContaining({
          action: expect.objectContaining({ kind: "commit", includeLiveSync: true }),
        }),
      );
    } finally {
      f.model.close();
    }
  });
  it("coalesces save bursts serially and catches source changes after acknowledged commit", async () => {
    const f = fixture();
    try {
      await f.start();
      const before = f.request.mock.calls.filter(([call]) => call.action.kind === "commit").length;
      f.hold();
      f.change();
      await vi.waitFor(() => expect(f.model.getState().phase).toBe("applying"));
      f.change();
      f.change();
      f.release();
      await vi.waitFor(() =>
        expect(f.model.getState()).toMatchObject({ phase: "ready", liveStatus: "watching" }),
      );
      expect(f.model.getState().receipt?.digest).toBe("4".repeat(64));
      expect(
        f.request.mock.calls.filter(([call]) => call.action.kind === "commit").length - before,
      ).toBeLessThanOrEqual(3);
    } finally {
      f.release();
      f.model.close();
    }
  });
  it.each([false, true])(
    "pauses excluded source drift without a target mutation (blocked=%s)",
    async (blocked) => {
      const f = fixture();
      try {
        await f.start();
        const commits = f.request.mock.calls.filter(
          ([call]) => call.action.kind === "commit",
        ).length;
        f.privateChange(blocked);
        await vi.waitFor(() => expect(f.model.getState().liveStatus).toBe("paused"));
        expect(f.request.mock.calls.filter(([call]) => call.action.kind === "commit").length).toBe(
          commits,
        );
        expect(f.close).toHaveBeenCalledOnce();
      } finally {
        f.model.close();
      }
    },
  );
  it("stops watches on disconnect/hide and ignores old events", async () => {
    const f = fixture();
    try {
      await f.start();
      f.model.setActive(false);
      await vi.waitFor(() => expect(f.close).toHaveBeenCalledOnce());
      const calls = f.request.mock.calls.length;
      f.change();
      expect(f.request.mock.calls.length).toBe(calls);
      f.model.setActive(true);
      await f.model.startAutomaticUpdates();
      f.disconnect();
      await vi.waitFor(() => expect(f.model.getState().liveStatus).toBe("paused"));
    } finally {
      f.model.close();
    }
  });
  it("pauses automatic source application before existing Publish verification", async () => {
    const f = fixture();
    try {
      await f.start();
      await expect(f.model.preparePublish()).resolves.toBe(true);
      expect(f.close).toHaveBeenCalledOnce();
      expect(f.model.getState().liveStatus).toBe("paused");
    } finally {
      f.model.close();
    }
  });
});
