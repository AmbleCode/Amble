import { describe, expect, it } from "vitest";
import type {
  ActiveConnection,
  HostRuntimeConnectionStatus,
  HostRuntimeSnapshot,
} from "@/runtime/host-runtime";
import type { HostProfile } from "@/types/host-connection";
import {
  resolveActiveConnectionScope,
  resolveHostConnectionPresentation,
  resolveHostConnectionPresentationLabel,
  resolveHostConnectionScopeLabel,
  resolveHostConnectionState,
  resolveHostConnectionStateLabel,
} from "./host-connection-presentation";

function makeHost(input?: Partial<HostProfile>): HostProfile {
  const direct: HostProfile["connections"][number] = {
    id: "direct:localhost:6767",
    type: "directTcp",
    endpoint: "localhost:6767",
  };
  return {
    serverId: input?.serverId ?? "srv_test",
    label: input?.label ?? "test host",
    appearance: input?.appearance ?? { color: "none", badgeDisplay: null },
    lifecycle: {},
    connections: input?.connections ?? [direct],
    preferredConnectionId: input?.preferredConnectionId ?? direct.id,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function makeSnapshot(input?: {
  serverId?: string;
  activeConnection?: ActiveConnection | null;
  connectionStatus?: HostRuntimeConnectionStatus;
  lastError?: string | null;
}): HostRuntimeSnapshot {
  return {
    serverId: input?.serverId ?? "srv_test",
    activeConnectionId: input?.activeConnection ? "conn" : null,
    activeConnection: input?.activeConnection ?? null,
    connectionStatus: input?.connectionStatus ?? "connecting",
    client: null,
    lastError: input?.lastError ?? null,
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
const pairedLanTcp: ActiveConnection = {
  type: "directTcp",
  endpoint: "192.168.1.2:6767",
  display: "192.168.1.2:6767",
};
const linkLocalTcp: ActiveConnection = {
  type: "directTcp",
  endpoint: "[fe80::1]:6767",
  display: "[fe80::1]:6767",
};
const uniqueLocalTcp: ActiveConnection = {
  type: "directTcp",
  endpoint: "[fd12:3456::1]:6767",
  display: "[fd12:3456::1]:6767",
};
const mdnsTcp: ActiveConnection = {
  type: "directTcp",
  endpoint: "my-mac.local:6767",
  display: "my-mac.local:6767",
};
const publicTcp: ActiveConnection = {
  type: "directTcp",
  endpoint: "8.8.8.8:6767",
  display: "8.8.8.8:6767",
};
const relay: ActiveConnection = {
  type: "relay",
  endpoint: "relay.paseo.sh:443",
  display: "relay",
};
const socket: ActiveConnection = {
  type: "directSocket",
  endpoint: "/tmp/paseo.sock",
  display: "socket",
};
const ssh: ActiveConnection = {
  type: "remoteSsh",
  endpoint: "build-box",
  display: "build-box",
};

describe("resolveActiveConnectionScope", () => {
  it.each(["100.64.10.60:6792", "desktop.tail12345.ts.net:6792", "[fd7a:115c:a1e0::1234]:6792"])(
    "shows an active direct Tailscale route as local: %s",
    (endpoint) => {
      expect(resolveActiveConnectionScope({ type: "directTcp", endpoint, display: endpoint })).toBe(
        "local",
      );
    },
  );
  it("classifies loopback direct TCP as local", () => {
    expect(resolveActiveConnectionScope(loopbackTcp)).toBe("local");
  });

  it("classifies local sockets as local", () => {
    expect(resolveActiveConnectionScope(socket)).toBe("local");
    expect(
      resolveActiveConnectionScope({ type: "directPipe", endpoint: "\\\\pipe", display: "pipe" }),
    ).toBe("local");
  });

  it("classifies same-network direct TCP (private IPv4, link-local/ULA IPv6, mDNS) as local", () => {
    expect(resolveActiveConnectionScope(pairedLanTcp)).toBe("local");
    expect(resolveActiveConnectionScope(linkLocalTcp)).toBe("local");
    expect(resolveActiveConnectionScope(uniqueLocalTcp)).toBe("local");
    expect(resolveActiveConnectionScope(mdnsTcp)).toBe("local");
  });

  it("classifies off-network direct TCP as remote", () => {
    expect(resolveActiveConnectionScope(publicTcp)).toBe("remote");
  });

  it("classifies relay and remote SSH as remote", () => {
    expect(resolveActiveConnectionScope(relay)).toBe("remote");
    expect(resolveActiveConnectionScope(ssh)).toBe("remote");
  });
});

describe("resolveHostConnectionState", () => {
  it("maps online to connected", () => {
    expect(resolveHostConnectionState("online")).toBe("connected");
  });

  it("maps connecting and idle to connecting", () => {
    expect(resolveHostConnectionState("connecting")).toBe("connecting");
    expect(resolveHostConnectionState("idle")).toBe("connecting");
    expect(resolveHostConnectionState(null)).toBe("connecting");
    expect(resolveHostConnectionState(undefined)).toBe("connecting");
  });

  it("maps offline and error to offline", () => {
    expect(resolveHostConnectionState("offline")).toBe("offline");
    expect(resolveHostConnectionState("error")).toBe("offline");
  });
});

describe("resolveHostConnectionPresentation", () => {
  it("resolves a mixed set independently: local host vs remote host", () => {
    const localHost = makeHost({
      serverId: "srv_local",
      connections: [{ id: "direct:localhost:6767", type: "directTcp", endpoint: "localhost:6767" }],
      preferredConnectionId: "direct:localhost:6767",
    });
    const remoteHost = makeHost({
      serverId: "srv_remote",
      connections: [
        {
          id: "relay:relay.paseo.sh:443",
          type: "relay",
          relayEndpoint: "relay.paseo.sh:443",
          daemonPublicKeyB64: "pk",
        },
      ],
      preferredConnectionId: "relay:relay.paseo.sh:443",
    });

    expect(
      resolveHostConnectionPresentation({
        host: localHost,
        snapshot: makeSnapshot({ activeConnection: loopbackTcp, connectionStatus: "online" }),
      }),
    ).toEqual({ scope: "local", state: "connected" });
    expect(
      resolveHostConnectionPresentation({
        host: remoteHost,
        snapshot: makeSnapshot({ activeConnection: relay, connectionStatus: "online" }),
      }),
    ).toEqual({ scope: "remote", state: "connected" });
  });

  it("derives the intended scope from the preferred connection while offline", () => {
    const remoteHost = makeHost({
      connections: [
        {
          id: "relay:relay.paseo.sh:443",
          type: "relay",
          relayEndpoint: "relay.paseo.sh:443",
          daemonPublicKeyB64: "pk",
        },
      ],
      preferredConnectionId: "relay:relay.paseo.sh:443",
    });
    expect(
      resolveHostConnectionPresentation({
        host: remoteHost,
        snapshot: makeSnapshot({ connectionStatus: "offline" }),
      }),
    ).toEqual({ scope: "remote", state: "offline" });
  });

  it("prefers the active connection scope over the preferred connection", () => {
    const host = makeHost({
      connections: [
        { id: "direct:localhost:6767", type: "directTcp", endpoint: "localhost:6767" },
        {
          id: "relay:relay.paseo.sh:443",
          type: "relay",
          relayEndpoint: "relay.paseo.sh:443",
          daemonPublicKeyB64: "pk",
        },
      ],
      preferredConnectionId: "direct:localhost:6767",
    });
    expect(
      resolveHostConnectionPresentation({
        host,
        snapshot: makeSnapshot({ activeConnection: relay, connectionStatus: "online" }),
      }),
    ).toEqual({ scope: "remote", state: "connected" });
  });

  it("says the relay is starting after the relay refuses an upgrade with 502/503/504", () => {
    const remoteHost = makeHost({
      connections: [
        {
          id: "relay:relay.paseo.sh:443",
          type: "relay",
          relayEndpoint: "relay.paseo.sh:443",
          daemonPublicKeyB64: "pk",
        },
      ],
      preferredConnectionId: "relay:relay.paseo.sh:443",
    });
    const presentation = resolveHostConnectionPresentation({
      host: remoteHost,
      snapshot: makeSnapshot({
        activeConnection: relay,
        connectionStatus: "error",
        lastError: "Unexpected server response: 503",
      }),
    });
    expect(presentation).toEqual({ scope: "remote", state: "connecting", relayStarting: true });
    expect(resolveHostConnectionPresentationLabel(presentation)).toBe("Remote · Starting relay");
    expect(
      resolveHostConnectionPresentation({
        host: remoteHost,
        snapshot: makeSnapshot({
          activeConnection: relay,
          connectionStatus: "error",
          lastError: "Unexpected server response: 429",
        }),
      }),
    ).toEqual({ scope: "remote", state: "offline" });
  });

  it("returns a null scope and connecting state when nothing is known", () => {
    expect(resolveHostConnectionPresentation({ host: null, snapshot: null })).toEqual({
      scope: null,
      state: "connecting",
    });
    expect(
      resolveHostConnectionPresentation({
        host: makeHost({ connections: [] }),
        snapshot: null,
      }),
    ).toEqual({ scope: null, state: "connecting" });
  });
});

describe("connection presentation labels", () => {
  it("maps scope to glossary-consistent copy", () => {
    expect(resolveHostConnectionScopeLabel("local")).toBe("Local");
    expect(resolveHostConnectionScopeLabel("remote")).toBe("Remote");
    expect(resolveHostConnectionScopeLabel(null)).toBeNull();
  });

  it("maps state to glossary-consistent copy", () => {
    expect(resolveHostConnectionStateLabel("connected")).toBe("Connected");
    expect(resolveHostConnectionStateLabel("connecting")).toBe("Connecting");
    expect(resolveHostConnectionStateLabel("offline")).toBe("Offline");
  });

  it("composes scope and state into a single label", () => {
    expect(resolveHostConnectionPresentationLabel({ scope: "local", state: "connected" })).toBe(
      "Local · Connected",
    );
    expect(resolveHostConnectionPresentationLabel({ scope: "remote", state: "offline" })).toBe(
      "Remote · Offline",
    );
    expect(resolveHostConnectionPresentationLabel({ scope: "remote", state: "connecting" })).toBe(
      "Remote · Connecting",
    );
    expect(resolveHostConnectionPresentationLabel({ scope: null, state: "offline" })).toBe(
      "Offline",
    );
  });
});
