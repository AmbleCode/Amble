import { describe, expect, test, vi } from "vitest";
import type {
  ConnectedBuildAction,
  ConnectedBuildResult,
} from "@getpaseo/protocol/connected-build";
import { createInjectedConnectedNativeSync } from "./native-connected-sync";
import { syncConnectedNativeTarget } from "./native-connected-sync";

const source = { serverId: "windows", workspaceId: "source", projectId: "source-project" };
const destination = { serverId: "linux", workspaceId: "target", projectId: "target-project" };
const target = { ...destination };
const digest = "a".repeat(64);
const receipt = {
  version: 1 as const,
  source,
  target,
  transferId: "transfer",
  digest,
  files: 0,
  totalBytes: 0,
  acknowledgedAt: "2026-12-15T12:00:00.000Z",
};

function fixture(options?: { emptyExclusions?: boolean }) {
  const requestSource = vi.fn(
    async ({
      action,
    }: {
      workspaceId: string;
      action: ConnectedBuildAction;
    }): Promise<ConnectedBuildResult> => {
      if (action.kind === "capture")
        return {
          kind: "captured",
          snapshotId: "snapshot",
          digest,
          manifest: { version: 1, source, target, files: [], totalBytes: 0 },
          exclusions: {
            localPaths: options?.emptyExclusions ? 0 : 1,
            privatePaths: 0,
            blockedSourcePaths: 0,
          },
          modePolicy: "windows-wrappers",
          expiresAt: "2099-01-01T00:00:00.000Z",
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
      if (action.kind === "review")
        return {
          kind: "reviewed",
          transferId: "transfer",
          needed: [],
          conflicts: [],
          removed: [],
          expiresAt: "2099-01-01T00:00:00.000Z",
        };
      if (action.kind === "commit") return { kind: "committed", receipt };
      if (action.kind === "verify-target") return { kind: "target-verified", receipt };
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
  const model = createInjectedConnectedNativeSync({
    source,
    computers: () => [{ serverId: "linux", label: "Linux build host" }],
    destinations: async () => [{ ...destination, label: "App / main", cwd: "/home/me/app" }],
    connection: (serverId) =>
      serverId === source.serverId
        ? { identity: "source", request: requestSource }
        : { identity: "target", request: requestTarget },
  });
  return { model, requestSource, requestTarget };
}

describe("connected native target sync", () => {
  test("selects the chosen destination, confirms excluded files once and reaches ready", async () => {
    const f = fixture();
    await syncConnectedNativeTarget(f.model, destination);
    expect(f.model.getState()).toMatchObject({
      phase: "ready",
      computer: { serverId: "linux" },
      destination: { workspaceId: "target" },
      receipt: { digest },
    });
    expect(
      f.requestSource.mock.calls.filter(([input]) => input.action.kind === "capture"),
    ).toHaveLength(2);
    f.model.close();
  });

  test("reports a conflict code without claiming readiness", async () => {
    const f = fixture({ emptyExclusions: true });
    const requestTarget = vi.fn(
      async ({
        action,
      }: {
        workspaceId: string;
        action: ConnectedBuildAction;
      }): Promise<ConnectedBuildResult> => {
        if (action.kind === "review")
          return {
            kind: "reviewed",
            transferId: "transfer",
            needed: [],
            conflicts: ["App.swift"],
            removed: [],
            expiresAt: "2099-01-01T00:00:00.000Z",
          };
        return { kind: "cancelled" };
      },
    );
    const model = createInjectedConnectedNativeSync({
      source,
      computers: () => [{ serverId: "linux", label: "Linux build host" }],
      destinations: async () => [{ ...destination, label: "App / main", cwd: "/home/me/app" }],
      connection: (serverId) =>
        serverId === source.serverId
          ? { identity: "source", request: f.requestSource }
          : { identity: "target", request: requestTarget },
    });
    await expect(syncConnectedNativeTarget(model, destination)).rejects.toThrow(
      "CONNECTED_BUILD_CONFLICT",
    );
    expect(model.getState().phase).toBe("conflict");
    model.close();
  });
});
