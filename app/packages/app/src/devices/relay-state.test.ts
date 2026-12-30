import type { TFunction } from "i18next";
import { describe, expect, test } from "vitest";
import type { DaemonRelayStatus } from "@getpaseo/protocol/messages";
import { describeRelayRow } from "./relay-state";

const t = ((key: string, values?: { source?: string }) =>
  values?.source ? `${key} ${values.source}` : key) as unknown as TFunction;

const RELAY: DaemonRelayStatus = {
  enabled: true,
  endpoint: "relay.amblecode.com:443",
  publicEndpoint: "relay.amblecode.com:443",
  useTls: true,
  publicUseTls: true,
  isDefaultEndpoint: true,
  state: "connected",
};

describe("describeRelayRow", () => {
  test("shows why the relay cannot be reached and offers a refresh", () => {
    expect(describeRelayRow({ ...RELAY, state: "error", lastError: "ECONNREFUSED" }, t)).toEqual({
      on: true,
      hint: "devices.relay.state.error · ECONNREFUSED",
      hintStatus: "error",
      canRefresh: true,
    });
  });

  test("keeps the switch on while Web access holds the relay off", () => {
    expect(
      describeRelayRow({ ...RELAY, enabled: false, state: "off", blockedByWebAccess: true }, t),
    ).toMatchObject({ on: true, hint: "devices.relay.webAccessOff", canRefresh: false });
  });

  test("names a custom relay and what set it", () => {
    expect(
      describeRelayRow(
        {
          ...RELAY,
          isDefaultEndpoint: false,
          publicEndpoint: "relay.example.test:443",
          lockedBySource: "--relay",
        },
        t,
      ).hint,
    ).toBe("devices.relay.state.connected · relay.example.test:443 · devices.relay.setBy --relay");
  });
});
