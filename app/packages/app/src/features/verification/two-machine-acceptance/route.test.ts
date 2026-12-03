import { describe, expect, it } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { HostRuntimeSnapshot } from "@/runtime/host-runtime";
import { observedExecutionRoute } from "./route";

function fixture(clientRoute: string | undefined, activeRoute: string | undefined) {
  const client = {
    getConnectionRoute: () => (clientRoute ? { type: clientRoute } : undefined),
  } as unknown as DaemonClient;
  const snapshot = {
    client,
    clientGeneration: 7,
    connectionStatus: "online",
    activeConnection: activeRoute ? { type: activeRoute } : null,
  } as HostRuntimeSnapshot;
  return { client, snapshot };
}

describe("execution route observation", () => {
  it("uses the current client transport when available", () => {
    const { client, snapshot } = fixture("relay", "directTcp");
    expect(observedExecutionRoute(snapshot, client, 7)).toBe("relay");
  });

  it("uses the runtime's admitted active connection when the transport omits its route", () => {
    const { client, snapshot } = fixture(undefined, "directTcp");
    expect(observedExecutionRoute(snapshot, client, 7)).toBe("directTcp");
  });

  it("never accepts a route from another client, generation, or offline snapshot", () => {
    const { client, snapshot } = fixture(undefined, "directTcp");
    expect(observedExecutionRoute(snapshot, client, 8)).toBeNull();
    expect(observedExecutionRoute({ ...snapshot, client: null }, client, 7)).toBeNull();
    expect(
      observedExecutionRoute({ ...snapshot, connectionStatus: "offline" }, client, 7),
    ).toBeNull();
  });

  it("does not label desktop socket or unknown routes as physical LAN or relay", () => {
    const { client, snapshot } = fixture("directSocket", "directTcp");
    expect(observedExecutionRoute(snapshot, client, 7)).toBeNull();
  });
});
