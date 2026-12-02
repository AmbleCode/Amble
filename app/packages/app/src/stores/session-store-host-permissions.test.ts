import { beforeEach, describe, expect, it } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { useHostPermissionsCache } from "@/runtime/host-permissions-cache";
import { useSessionStore, type DaemonServerInfo } from "./session-store";

const SERVER = "host-a";
const OTHER = "host-b";

function serverInfo(
  serverId: string,
  permissions?: NonNullable<DaemonServerInfo["permissions"]>,
): DaemonServerInfo {
  return {
    serverId,
    hostname: "Studio",
    version: "0.1.9",
    ...(permissions ? { permissions } : {}),
  };
}

function cached(serverId: string) {
  return useHostPermissionsCache.getState().entries[serverId]?.permissions;
}

beforeEach(() => {
  useSessionStore.setState({ sessions: {} });
  useHostPermissionsCache.setState({ entries: {}, clockFloor: undefined });
  for (const id of [SERVER, OTHER])
    useSessionStore.getState().initializeSession(id, null as unknown as DaemonClient);
});

describe("session handshake and the last-granted permission cache", () => {
  it("records the live grant per computer", () => {
    useSessionStore
      .getState()
      .updateSessionServerInfo(SERVER, serverInfo(SERVER, ["daemon.manage"]));
    useSessionStore.getState().updateSessionServerInfo(OTHER, serverInfo(OTHER, []));

    expect(cached(SERVER)).toEqual(["daemon.manage"]);
    expect(cached(OTHER)).toEqual([]);
  });

  it("a live downgrade overwrites the broader cached grant", () => {
    const store = useSessionStore.getState();
    store.updateSessionServerInfo(SERVER, serverInfo(SERVER, ["daemon.manage", "workspace.write"]));
    store.updateSessionServerInfo(SERVER, serverInfo(SERVER, ["workspace.read"]));

    expect(cached(SERVER)).toEqual(["workspace.read"]);
    expect(useSessionStore.getState().sessions[SERVER]?.serverInfo?.permissions).toEqual([
      "workspace.read",
    ]);
  });

  it("a reachable host that reports no permissions removes the cached grant", () => {
    const store = useSessionStore.getState();
    store.updateSessionServerInfo(SERVER, serverInfo(SERVER, ["daemon.manage"]));
    store.updateSessionServerInfo(SERVER, serverInfo(SERVER));

    expect(cached(SERVER)).toBeUndefined();
    expect(useSessionStore.getState().sessions[SERVER]?.serverInfo?.permissions).toBeUndefined();
  });

  it("ending access clears the live permissions but keeps the other handshake facts", () => {
    const store = useSessionStore.getState();
    store.updateSessionServerInfo(SERVER, serverInfo(SERVER, ["daemon.manage"]));
    store.clearSessionPermissions(SERVER);

    const info = useSessionStore.getState().sessions[SERVER]?.serverInfo;
    expect(info?.permissions).toBeUndefined();
    expect(info?.hostname).toBe("Studio");
    // Another computer's grant is untouched.
    store.updateSessionServerInfo(OTHER, serverInfo(OTHER, ["daemon.manage"]));
    store.clearSessionPermissions(SERVER);
    expect(useSessionStore.getState().sessions[OTHER]?.serverInfo?.permissions).toEqual([
      "daemon.manage",
    ]);
  });

  it("clearing permissions for a computer without a handshake is a no-op", () => {
    const before = useSessionStore.getState().sessions;
    useSessionStore.getState().clearSessionPermissions(SERVER);
    expect(useSessionStore.getState().sessions).toBe(before);
  });
});
