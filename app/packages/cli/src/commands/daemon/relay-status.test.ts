import { describe, expect, test } from "vitest";
import { describeRelayStatus } from "./relay-status.js";

const HOSTED = {
  enabled: true,
  endpoint: "relay.amblecode.com:443",
  publicEndpoint: "relay.amblecode.com:443",
  useTls: true,
  publicUseTls: true,
};

describe("describeRelayStatus", () => {
  test("shows the state, a custom address, locks and the client count", () => {
    expect(
      describeRelayStatus({
        ...HOSTED,
        endpoint: "relay.example.test:443",
        publicEndpoint: "relay.example.test:443",
        state: "error",
        lastError: "connect ECONNREFUSED",
        endpointLockedBySource: "AMBLE_RELAY_ENDPOINT",
        connectedClientCount: 1,
      }),
    ).toBe(
      [
        "relay: error",
        "  error: connect ECONNREFUSED",
        "  endpoint: wss://relay.example.test:443 (Set by AMBLE_RELAY_ENDPOINT)",
        "  connected clients: 1",
      ].join("\n"),
    );
  });

  test("reads a host that reports no connection state", () => {
    expect(describeRelayStatus(HOSTED)).toBe("relay: enabled");
  });
});
