import { describe, expect, test } from "vitest";
import type { DaemonRelayStatus } from "@getpaseo/protocol/messages";
import { evaluateRelayServerForm, openRelayServerDraft } from "./relay-server-form";

const HOSTED: DaemonRelayStatus = {
  enabled: true,
  endpoint: "relay.amblecode.com:443",
  publicEndpoint: "relay.amblecode.com:443",
  useTls: true,
  publicUseTls: true,
};
const CUSTOM: DaemonRelayStatus = {
  ...HOSTED,
  endpoint: "relay.example.test:443",
  publicEndpoint: "relay.example.test:443",
};

describe("relay server form", () => {
  test("opens on the default relay and saves nothing", () => {
    const draft = openRelayServerDraft(HOSTED);
    expect(draft.choice).toBe("default");
    expect(evaluateRelayServerForm(HOSTED, draft).change).toBeNull();
  });

  test("moves to a custom relay, and back", () => {
    const custom = evaluateRelayServerForm(HOSTED, {
      choice: "custom",
      address: "wss://relay.example.test",
      separatePublic: false,
      publicAddress: "",
    });
    expect(custom).toMatchObject({
      change: { endpoint: "wss://relay.example.test", publicEndpoint: null },
      movesPublicAddress: true,
    });
    expect(
      evaluateRelayServerForm(CUSTOM, { ...openRelayServerDraft(CUSTOM), choice: "default" })
        .change,
    ).toEqual({ endpoint: null });
  });

  test("an unchanged custom relay saves nothing", () => {
    expect(evaluateRelayServerForm(CUSTOM, openRelayServerDraft(CUSTOM)).change).toBeNull();
  });

  test("blocks saving an address that cannot be used", () => {
    expect(
      evaluateRelayServerForm(HOSTED, {
        choice: "custom",
        address: "relay.example.test:0",
        separatePublic: false,
        publicAddress: "",
      }),
    ).toMatchObject({ change: null, addressError: "Port must be between 1 and 65535" });
  });

  test("leaves an address set at startup alone", () => {
    const locked = { ...CUSTOM, endpointLockedBySource: "AMBLE_RELAY_ENDPOINT" };
    const draft = openRelayServerDraft(locked);
    expect(
      evaluateRelayServerForm(locked, {
        ...draft,
        separatePublic: true,
        publicAddress: "wss://public.example.test",
      }).change,
    ).toEqual({ publicEndpoint: "wss://public.example.test" });
  });
});
