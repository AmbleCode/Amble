import { describe, expect, test } from "vitest";
import pino from "pino";

import { createRelayControl } from "./relay-control.js";
import { createRelayRuntime } from "./relay-runtime.js";

function setup(input: { clients?: number; webAccess?: boolean } = {}) {
  const relay = {
    enabled: true,
    endpoint: "relay.amblecode.com:443",
    publicEndpoint: "relay.amblecode.com:443",
    useTls: true,
    publicUseTls: true,
  };
  const applied: unknown[] = [];
  const runtime = createRelayRuntime({
    config: { ...relay, enabled: input.webAccess !== false },
    logger: pino({ level: "silent" }),
    attachSocket: async () => undefined,
    serverId: "relay-control-test",
    clients: { count: () => input.clients ?? 0, disconnect: () => undefined },
    startTransport: () => ({
      status: () => ({ state: "connected", lastError: null }),
      stop: async () => undefined,
    }),
  });
  const control = createRelayControl({
    store: {
      get: () => ({ relay }) as never,
      updateRelay: async (change, approve) => {
        const ok = approve({ ...relay, enabled: change.enabled ?? true });
        if (ok) applied.push(change);
        return ok;
      },
    },
    runtime: () => runtime,
    locks: {},
    webAccessEnabled: () => input.webAccess !== false,
  });
  return { control, applied };
}

describe("relay control", () => {
  test("asks before disconnecting clients, then applies once confirmed", async () => {
    const { control, applied } = setup({ clients: 2 });

    const first = await control.set({ enabled: false }, { usesRelay: true });
    expect(first).toMatchObject({ confirmationRequired: true, disconnectedSessionCount: 0 });
    expect(first.relay.disconnectsCurrentConnection).toBe(true);
    expect(applied).toEqual([]);

    const second = await control.set({ enabled: false, confirmed: true }, { usesRelay: true });
    expect(second).toMatchObject({ confirmationRequired: false, disconnectedSessionCount: 2 });
    expect(applied).toEqual([{ enabled: false }]);
  });

  test("does not ask when nobody is connected", async () => {
    const { control } = setup();
    const result = await control.set({ enabled: false }, { usesRelay: false });
    expect(result.confirmationRequired).toBe(false);
  });

  test("says when Web access is what keeps the relay off", () => {
    const { control } = setup({ webAccess: false });
    expect(control.status({ usesRelay: false })).toMatchObject({
      enabled: false,
      state: "off",
      blockedByWebAccess: true,
    });
  });
});
