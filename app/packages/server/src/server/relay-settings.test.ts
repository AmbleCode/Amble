import { describe, expect, test } from "vitest";

import {
  applyRelaySettingsChange,
  assertRelayChangeUnlocked,
  resolveRelayLocks,
} from "./relay-settings.js";

describe("relay settings changes", () => {
  test("saves an address as host:port with its TLS setting", () => {
    expect(
      applyRelaySettingsChange(
        { enabled: true, useTls: false },
        { endpoint: "https://relay.example.test/ws" },
      ),
    ).toEqual({ enabled: true, endpoint: "relay.example.test:443", useTls: true });
  });

  test("returning to the default relay drops both addresses and keeps the rest", () => {
    expect(
      applyRelaySettingsChange(
        {
          enabled: false,
          requireProtectedSecurity: false,
          endpoint: "relay:8787",
          useTls: false,
          publicEndpoint: "relay.example.test:443",
          publicUseTls: true,
        },
        { endpoint: null },
      ),
    ).toEqual({ enabled: false, requireProtectedSecurity: false });
  });

  test("a public address that says nothing about TLS follows the host's own setting", () => {
    expect(
      applyRelaySettingsChange(
        { publicUseTls: true },
        { publicEndpoint: "relay.example.test:9000" },
      ),
    ).toEqual({ publicEndpoint: "relay.example.test:9000" });
  });

  test("refuses an unusable address", () => {
    expect(() => applyRelaySettingsChange({}, { endpoint: "relay.example.test:0" })).toThrow(
      "Port must be between 1 and 65535",
    );
  });
});

describe("relay launch locks", () => {
  test("names the variable or flag that owns each setting", () => {
    expect(
      resolveRelayLocks(
        { PASEO_RELAY_ENABLED: "true", PASEO_RELAY_PUBLIC_USE_TLS: "true" },
        { relayEnabled: false, relayUseTls: true },
      ),
    ).toEqual({
      enabled: "--no-relay",
      endpoint: "--relay-use-tls",
      publicEndpoint: "AMBLE_RELAY_PUBLIC_USE_TLS",
    });
  });

  test("refuses only the locked setting", () => {
    const locks = resolveRelayLocks({ PASEO_RELAY_ENDPOINT: "relay.example.test" });
    expect(() => assertRelayChangeUnlocked({ endpoint: null }, locks)).toThrow(
      "The relay address is set by AMBLE_RELAY_ENDPOINT",
    );
    expect(() => assertRelayChangeUnlocked({ enabled: false }, locks)).not.toThrow();
  });
});
