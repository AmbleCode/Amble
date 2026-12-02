import { expect, test } from "vitest";
import { DEFAULT_RELAY_ENDPOINT } from "@getpaseo/protocol/daemon-endpoints";
import { relayLatencyTarget } from "./measure-relay-latency";

test("requires explicit paired target material before any probe can start", () => {
  expect(() => relayLatencyTarget({})).toThrow("LATENCY_INPUT_MISSING");
  expect(() =>
    relayLatencyTarget({
      LYRE_LATENCY_SERVER_ID: "host",
      LYRE_LATENCY_PUBLIC_KEY_B64: "bad-pin",
      LYRE_LATENCY_DAEMON_PASSWORD: "private",
    }),
  ).toThrow("LATENCY_INPUT_INVALID");
  expect(() =>
    relayLatencyTarget({
      LYRE_LATENCY_SERVER_ID: "host",
      LYRE_LATENCY_PUBLIC_KEY_B64: "A".repeat(43) + "=",
      LYRE_LATENCY_DAEMON_PASSWORD: "private",
      LYRE_LATENCY_RELAY_ENDPOINT: "not-an-endpoint",
    }),
  ).toThrow("LATENCY_INPUT_INVALID");
});

test("uses the current Amble relay default without embedding upstream host material", () => {
  expect(
    relayLatencyTarget({
      LYRE_LATENCY_SERVER_ID: "host",
      LYRE_LATENCY_PUBLIC_KEY_B64: "A".repeat(43) + "=",
      LYRE_LATENCY_DAEMON_PASSWORD: "private",
    }),
  ).toEqual({
    serverId: "host",
    publicKeyB64: "A".repeat(43) + "=",
    daemonPassword: "private",
    endpoint: DEFAULT_RELAY_ENDPOINT,
  });
});
