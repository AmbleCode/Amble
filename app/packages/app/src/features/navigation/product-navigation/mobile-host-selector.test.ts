import { describe, expect, it } from "vitest";
import type {
  ActiveConnection,
  HostRuntimeConnectionStatus,
  HostRuntimeSnapshot,
} from "@/runtime/host-runtime";
import type { HostProfile } from "@/types/host-connection";
import {
  resolveMobileHostSelectorLabel,
  resolveMobileHostSelectorPresentation,
  resolveMobileHostSelectorTarget,
} from "./mobile-host-selector";

function makeHost(serverId: string, kind: "local" | "remote"): HostProfile {
  const connection: HostProfile["connections"][number] =
    kind === "local"
      ? { id: "direct:localhost:6767", type: "directTcp", endpoint: "localhost:6767" }
      : {
          id: "relay:relay.paseo.sh:443",
          type: "relay",
          relayEndpoint: "relay.paseo.sh:443",
          daemonPublicKeyB64: "pk",
        };
  return {
    serverId,
    label: serverId,
    appearance: { color: "none", badgeDisplay: null },
    lifecycle: {},
    connections: [connection],
    preferredConnectionId: connection.id,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function makeSnapshot(input?: {
  activeConnection?: ActiveConnection | null;
  connectionStatus?: HostRuntimeConnectionStatus;
}): HostRuntimeSnapshot {
  return {
    serverId: "srv",
    activeConnectionId: input?.activeConnection ? "conn" : null,
    activeConnection: input?.activeConnection ?? null,
    connectionStatus: input?.connectionStatus ?? "connecting",
    client: null,
    lastError: null,
    lastOnlineAt: null,
    agentDirectoryStatus: "idle",
    agentDirectoryError: null,
    hasEverLoadedAgentDirectory: false,
    hasEverSettledConnection: false,
    probeByConnectionId: new Map(),
    clientGeneration: 0,
    connectionEpoch: 0,
  };
}

const loopbackTcp: ActiveConnection = {
  type: "directTcp",
  endpoint: "localhost:6767",
  display: "localhost:6767",
};

describe("resolveMobileHostSelectorLabel", () => {
  const localNamed = { ...makeHost("local", "local"), label: "Studio Mac" };
  const remoteNamed = { ...makeHost("remote", "remote"), label: "Build server" };

  it("names the single selected host", () => {
    expect(resolveMobileHostSelectorLabel([remoteNamed], [localNamed, remoteNamed])).toBe(
      "Build server",
    );
  });

  it("counts a real multi-select", () => {
    expect(
      resolveMobileHostSelectorLabel([localNamed, remoteNamed], [localNamed, remoteNamed]),
    ).toBe("2 computers");
  });

  it("falls back to the first linked host before anything is chosen", () => {
    expect(resolveMobileHostSelectorLabel([], [localNamed, remoteNamed])).toBe("Studio Mac");
  });

  it("invites a choice when no host exists", () => {
    expect(resolveMobileHostSelectorLabel([], [])).toBe("Choose computer");
  });
});

describe("resolveMobileHostSelectorTarget", () => {
  it("targets the single selected host", () => {
    const hosts = [makeHost("local", "local"), makeHost("remote", "remote")];
    expect(resolveMobileHostSelectorTarget([hosts[1]!], hosts)?.serverId).toBe("remote");
  });

  it("targets the default first host while nothing is selected", () => {
    const hosts = [makeHost("local", "local"), makeHost("remote", "remote")];
    expect(resolveMobileHostSelectorTarget([], hosts)?.serverId).toBe("local");
  });

  it("returns null for a mixed multi-select so the label stays aggregate", () => {
    const hosts = [makeHost("local", "local"), makeHost("remote", "remote")];
    expect(resolveMobileHostSelectorTarget(hosts, hosts)).toBeNull();
  });

  it("returns null when no hosts exist", () => {
    expect(resolveMobileHostSelectorTarget([], [])).toBeNull();
  });
});

describe("resolveMobileHostSelectorPresentation", () => {
  it("resolves the single selected local host as Local · Connected", () => {
    const local = makeHost("srv_local", "local");
    const remote = makeHost("srv_remote", "remote");
    expect(
      resolveMobileHostSelectorPresentation({
        selectedHosts: [local],
        hosts: [local, remote],
        snapshots: new Map([
          [
            "srv_local",
            makeSnapshot({ activeConnection: loopbackTcp, connectionStatus: "online" }),
          ],
        ]),
      }),
    ).toEqual({ scope: "local", state: "connected" });
  });

  it("resolves the single selected remote host as Remote · Offline", () => {
    const local = makeHost("srv_local", "local");
    const remote = makeHost("srv_remote", "remote");
    expect(
      resolveMobileHostSelectorPresentation({
        selectedHosts: [remote],
        hosts: [local, remote],
        snapshots: new Map([["srv_remote", makeSnapshot({ connectionStatus: "offline" })]]),
      }),
    ).toEqual({ scope: "remote", state: "offline" });
  });

  it("resolves each host of a mixed set independently from its own snapshot", () => {
    const local = makeHost("srv_local", "local");
    const remote = makeHost("srv_remote", "remote");
    const presentationFor = (
      host: HostProfile,
      snapshots: Map<string, HostRuntimeSnapshot | null>,
    ) =>
      resolveMobileHostSelectorPresentation({
        selectedHosts: [host],
        hosts: [local, remote],
        snapshots,
      });

    expect(
      presentationFor(
        local,
        new Map([
          [
            "srv_local",
            makeSnapshot({ activeConnection: loopbackTcp, connectionStatus: "online" }),
          ],
        ]),
      ),
    ).toEqual({ scope: "local", state: "connected" });
    expect(
      presentationFor(
        remote,
        new Map([["srv_remote", makeSnapshot({ connectionStatus: "connecting" })]]),
      ),
    ).toEqual({ scope: "remote", state: "connecting" });
  });

  it("resolves a same-network direct host as Local, not Remote", () => {
    const lan: HostProfile = {
      ...makeHost("srv_lan", "local"),
      connections: [
        { id: "direct:192.168.1.2:6767", type: "directTcp", endpoint: "192.168.1.2:6767" },
      ],
      preferredConnectionId: "direct:192.168.1.2:6767",
    };
    const lanTcp: ActiveConnection = {
      type: "directTcp",
      endpoint: "192.168.1.2:6767",
      display: "192.168.1.2:6767",
    };
    expect(
      resolveMobileHostSelectorPresentation({
        selectedHosts: [lan],
        hosts: [lan],
        snapshots: new Map([
          ["srv_lan", makeSnapshot({ activeConnection: lanTcp, connectionStatus: "online" })],
        ]),
      }),
    ).toEqual({ scope: "local", state: "connected" });
  });

  it("returns null for a mixed multi-select (aggregate summary only)", () => {
    const hosts = [makeHost("local", "local"), makeHost("remote", "remote")];
    expect(
      resolveMobileHostSelectorPresentation({
        selectedHosts: hosts,
        hosts,
        snapshots: new Map(),
      }),
    ).toBeNull();
  });

  it("falls back to the first host when nothing is selected", () => {
    const hosts = [makeHost("local", "local"), makeHost("remote", "remote")];
    expect(
      resolveMobileHostSelectorPresentation({
        selectedHosts: [],
        hosts,
        snapshots: new Map([
          ["local", makeSnapshot({ activeConnection: loopbackTcp, connectionStatus: "online" })],
        ]),
      }),
    ).toEqual({ scope: "local", state: "connected" });
  });

  it("returns null when nothing can be resolved", () => {
    expect(
      resolveMobileHostSelectorPresentation({
        selectedHosts: [],
        hosts: [],
        snapshots: new Map(),
      }),
    ).toBeNull();
  });
});
