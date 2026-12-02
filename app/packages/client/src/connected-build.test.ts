import { describe, expect, it, vi } from "vitest";
import { createConnectedBuildClient } from "./connected-build.js";
describe("connected build client", () => {
  it("gates watch and live commit independently of legacy connected-build support", async () => {
    const request = vi.fn();
    const client = createConnectedBuildClient({ supported: () => true, request });
    await expect(
      client.watch({ workspaceId: "workspace", snapshotId: "snapshot" }, () => {}),
    ).rejects.toThrow("CONNECTED_BUILD_UNAVAILABLE");
    await expect(
      client.request({
        workspaceId: "workspace",
        action: { kind: "commit", transferId: "transfer", confirm: true, includeLiveSync: true },
      }),
    ).rejects.toThrow("CONNECTED_BUILD_UNAVAILABLE");
    expect(request).not.toHaveBeenCalled();
  });
  it("retains an early host-assigned event, rejects foreign/replayed events and awaits stop", async () => {
    const source = { serverId: "pc", projectId: "project", workspaceId: "workspace" };
    const target = { serverId: "mac", projectId: "project", workspaceId: "target" };
    let emit: (message: unknown) => void = () => {};
    const unlisten = vi.fn();
    const event = (subscriptionId = "watch", sequence = 1) => ({
      type: "connected.build.watch",
      payload: {
        subscriptionId,
        workspaceId: "workspace",
        source,
        target,
        sequence,
        state: "changed",
      },
    });
    const request = vi.fn(async ({ action }: { action: { kind: string } }) => {
      if (action.kind === "watch-start") emit(event());
      return {
        requestId: "request",
        workspaceId: "workspace",
        result:
          action.kind === "watch-start"
            ? {
                kind: "watching",
                watchId: "watch",
                source,
                target,
                digest: "a".repeat(64),
                sequence: 0,
              }
            : { kind: "cancelled" },
      };
    });
    const listener = vi.fn();
    const client = createConnectedBuildClient({
      supported: () => true,
      liveSupported: () => true,
      request,
      subscribe: (callback) => {
        emit = callback;
        return unlisten;
      },
    });
    const handle = await client.watch(
      { workspaceId: "workspace", snapshotId: "snapshot" },
      listener,
    );
    expect(listener).toHaveBeenCalledTimes(1);
    emit(event());
    emit(event("foreign", 2));
    expect(listener).toHaveBeenCalledTimes(1);
    await handle.acknowledge(1);
    await handle.close();
    expect(unlisten).toHaveBeenCalledOnce();
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: { kind: "watch-stop", watchId: "watch" } }),
    );
    emit(event("watch", 3));
    expect(listener).toHaveBeenCalledTimes(1);
  });
  it("never sends a new discriminator to an unsupported peer", async () => {
    const request = vi.fn();
    const client = createConnectedBuildClient({ supported: () => false, request });
    await expect(
      client.request({
        workspaceId: "workspace",
        action: {
          kind: "status",
          source: { serverId: "source", projectId: "project", workspaceId: "workspace" },
        },
      }),
    ).rejects.toThrow("CONNECTED_BUILD_UNAVAILABLE");
    expect(request).not.toHaveBeenCalled();
  });
  it("validates the workspace and exact snapshot/path/offset response", async () => {
    const request = vi.fn(async () => ({
      requestId: "request",
      workspaceId: "workspace",
      result: {
        kind: "bytes",
        snapshotId: "snapshot",
        path: "App.swift",
        offset: 0,
        contentBase64: "",
        done: true,
      },
    }));
    const client = createConnectedBuildClient({ supported: () => true, request });
    await expect(
      client.request({
        workspaceId: "workspace",
        action: { kind: "read", snapshotId: "snapshot", path: "App.swift", offset: 0 },
      }),
    ).resolves.toMatchObject({ kind: "bytes" });
    await expect(
      client.request({
        workspaceId: "foreign",
        action: { kind: "read", snapshotId: "snapshot", path: "App.swift", offset: 0 },
      }),
    ).rejects.toThrow("CONNECTED_BUILD_INVALID");
    await expect(
      client.request({
        workspaceId: "workspace",
        action: { kind: "read", snapshotId: "other", path: "App.swift", offset: 0 },
      }),
    ).rejects.toThrow("CONNECTED_BUILD_INVALID");
    await expect(
      client.request({
        workspaceId: "workspace",
        action: { kind: "read", snapshotId: "snapshot", path: "Other.swift", offset: 0 },
      }),
    ).rejects.toThrow("CONNECTED_BUILD_INVALID");
  });
});
