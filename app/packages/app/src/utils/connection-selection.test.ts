// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import type { HostConnection } from "@/types/host-connection";
import {
  selectBestConnection,
  type ConnectionCandidate,
  type ConnectionProbeState,
} from "./connection-selection";

function makeDirect(id: string, endpoint: string): HostConnection {
  return { id, type: "directTcp", endpoint };
}

function makeRelay(id: string, relayEndpoint: string, daemonPublicKeyB64 = "abc"): HostConnection {
  return { id, type: "relay", relayEndpoint, daemonPublicKeyB64 };
}

function probes(input: Record<string, ConnectionProbeState>): Map<string, ConnectionProbeState> {
  return new Map(Object.entries(input));
}

describe("selectBestConnection", () => {
  it("ranks the route used by a probe, including a saved LAN address that fell back to relay", () => {
    const candidates = [
      { connectionId: "saved-lan", connection: makeDirect("saved-lan", "192.168.1.2:6767") },
      { connectionId: "saved-relay", connection: makeRelay("saved-relay", "relay.example:443") },
    ];
    const probeByConnectionId = probes({
      "saved-lan": { status: "available", latencyMs: 5, scope: "remote" },
      "saved-relay": { status: "available", latencyMs: 80, scope: "local" },
    });
    expect(selectBestConnection({ candidates, probeByConnectionId })).toBe("saved-relay");
    probeByConnectionId.set("saved-relay", { status: "available", latencyMs: 1, scope: "remote" });
    expect(selectBestConnection({ candidates, probeByConnectionId })).toBe("saved-relay");
  });

  it.each([
    "127.0.0.1:6767",
    "192.168.1.2:6767",
    "100.64.10.60:6767",
    "desktop.tail12345.ts.net:6767",
  ])("prefers an authenticated direct local route over a faster cloud relay: %s", (endpoint) => {
    const candidates = [
      { connectionId: "relay", connection: makeRelay("relay", "relay.example:443") },
      { connectionId: "direct", connection: makeDirect("direct", endpoint) },
    ];
    expect(
      selectBestConnection({
        candidates,
        probeByConnectionId: probes({
          relay: { status: "available", latencyMs: 5 },
          direct: { status: "available", latencyMs: 80 },
        }),
      }),
    ).toBe("direct");
    expect(
      selectBestConnection({
        candidates,
        probeByConnectionId: probes({
          relay: { status: "available", latencyMs: 5 },
          direct: { status: "unavailable", latencyMs: null },
        }),
      }),
    ).toBe("relay");
  });

  it("uses the observed local route of a saved relay pairing", () => {
    expect(
      selectBestConnection({
        candidates: [
          { connectionId: "saved", connection: makeRelay("saved", "relay.example:443") },
          { connectionId: "public", connection: makeDirect("public", "8.8.8.8:6767") },
        ],
        probeByConnectionId: probes({
          saved: { status: "available", latencyMs: 80 },
          public: { status: "available", latencyMs: 5 },
        }),
        observedScopes: new Map([["saved", "local"]]),
      }),
    ).toBe("saved");
  });
  it("picks the available connection with lowest latency regardless of transport", () => {
    const candidates: ConnectionCandidate[] = [
      { connectionId: "direct:a", connection: makeDirect("direct:a", "a:6767") },
      {
        connectionId: "relay:b",
        connection: makeRelay("relay:b", "relay.example:443"),
      },
    ];

    const selected = selectBestConnection({
      candidates,
      probeByConnectionId: probes({
        "direct:a": { status: "available", latencyMs: 84 },
        "relay:b": { status: "available", latencyMs: 34 },
      }),
    });

    expect(selected).toBe("relay:b");
  });

  it("picks the lowest-latency connection among mixed transport candidates", () => {
    const candidates: ConnectionCandidate[] = [
      { connectionId: "direct:a", connection: makeDirect("direct:a", "a:6767") },
      { connectionId: "direct:c", connection: makeDirect("direct:c", "c:6767") },
      {
        connectionId: "relay:b",
        connection: makeRelay("relay:b", "relay.example:443"),
      },
    ];

    const selected = selectBestConnection({
      candidates,
      probeByConnectionId: probes({
        "direct:a": { status: "available", latencyMs: 84 },
        "direct:c": { status: "available", latencyMs: 41 },
        "relay:b": { status: "available", latencyMs: 12 },
      }),
    });

    expect(selected).toBe("relay:b");
  });

  it("ignores unavailable and pending probes", () => {
    const candidates: ConnectionCandidate[] = [
      { connectionId: "direct:a", connection: makeDirect("direct:a", "a:6767") },
      {
        connectionId: "relay:b",
        connection: makeRelay("relay:b", "relay.example:443"),
      },
      { connectionId: "direct:c", connection: makeDirect("direct:c", "c:6767") },
    ];

    const selected = selectBestConnection({
      candidates,
      probeByConnectionId: probes({
        "direct:a": { status: "pending", latencyMs: null },
        "relay:b": { status: "unavailable", latencyMs: null },
        "direct:c": { status: "available", latencyMs: 41 },
      }),
    });

    expect(selected).toBe("direct:c");
  });

  it("returns null when no candidates are available", () => {
    const candidates: ConnectionCandidate[] = [
      { connectionId: "direct:a", connection: makeDirect("direct:a", "a:6767") },
      {
        connectionId: "relay:b",
        connection: makeRelay("relay:b", "relay.example:443"),
      },
    ];

    const selected = selectBestConnection({
      candidates,
      probeByConnectionId: probes({
        "direct:a": { status: "pending", latencyMs: null },
        "relay:b": { status: "unavailable", latencyMs: null },
      }),
    });

    expect(selected).toBeNull();
  });

  it("returns null when no probes are available even if candidates exist", () => {
    const candidates: ConnectionCandidate[] = [
      { connectionId: "direct:a", connection: makeDirect("direct:a", "a:6767") },
      {
        connectionId: "relay:b",
        connection: makeRelay("relay:b", "relay.example:443"),
      },
    ];

    const selected = selectBestConnection({
      candidates,
      probeByConnectionId: probes({
        "direct:a": { status: "unavailable", latencyMs: null },
        "relay:b": { status: "pending", latencyMs: null },
      }),
    });

    expect(selected).toBeNull();
  });
});
