import { expect, test } from "vitest";
import { DEFAULT_RELAY_ENDPOINT } from "@amble/protocol/daemon-endpoints";
import { relayLatencyTarget } from "./measure-relay-latency";

test("requires explicit paired target material before any probe can start", () => {
  expect(() => relayLatencyTarget({})).toThrow("LATENCY_INPUT_MISSING");
  expect(() =>
    relayLatencyTarget({
      AMBLE_LATENCY_SERVER_ID: "host",
      AMBLE_LATENCY_PUBLIC_KEY_B64: "bad-pin",
      AMBLE_LATENCY_DAEMON_PASSWORD: "private",
    }),
  ).toThrow("LATENCY_INPUT_INVALID");
  expect(() =>
    relayLatencyTarget({
      AMBLE_LATENCY_SERVER_ID: "host",
      AMBLE_LATENCY_PUBLIC_KEY_B64: "A".repeat(43) + "=",
      AMBLE_LATENCY_DAEMON_PASSWORD: "private",
      AMBLE_LATENCY_RELAY_ENDPOINT: "not-an-endpoint",
    }),
  ).toThrow("LATENCY_INPUT_INVALID");
});

test("uses the current Amble relay default without embedding upstream host material", () => {
  expect(
    relayLatencyTarget({
      AMBLE_LATENCY_SERVER_ID: "host",
      AMBLE_LATENCY_PUBLIC_KEY_B64: "A".repeat(43) + "=",
      AMBLE_LATENCY_DAEMON_PASSWORD: "private",
    }),
  ).toEqual({
    serverId: "host",
    publicKeyB64: "A".repeat(43) + "=",
    daemonPassword: "private",
    endpoint: DEFAULT_RELAY_ENDPOINT,
  });
});
