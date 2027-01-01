// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test, vi } from "vitest";
import pino from "pino";
import { generateKeyPair } from "@getpaseo/relay";
import { createRelayRuntime } from "./relay-runtime.js";
import { startRelayTransport, type RelayTransportController } from "./relay-transport.js";

describe("RelayRuntime", () => {
  test("starts and stops transport as enabled state changes", async () => {
    const stops: Array<ReturnType<typeof vi.fn>> = [];
    const starts: string[] = [];
    const startTransport: typeof startRelayTransport = (options) => {
      starts.push(options.relayEndpoint);
      const stop = vi.fn(async () => undefined);
      stops.push(stop);
      const status = () => ({ state: "connected" as const, lastError: null });
      return { status, stop } satisfies RelayTransportController;
    };
    const runtime = createRelayRuntime({
      config: {
        enabled: false,
        endpoint: "relay.example.test:443",
        publicEndpoint: "relay.example.test:443",
        useTls: true,
        publicUseTls: true,
      },
      logger: pino({ level: "silent" }),
      attachSocket: async () => undefined,
      serverId: "relay-runtime-test",
      daemonKeyPair: generateKeyPair(),
      startTransport,
    });

    expect(starts).toEqual([]);
    runtime.setEnabled(true);
    runtime.setEnabled(true);
    expect(starts).toEqual(["relay.example.test:443"]);
    expect(runtime.getConfig().enabled).toBe(true);

    runtime.setEnabled(false);
    await vi.waitFor(() => expect(stops[0]).toHaveBeenCalledOnce());
    expect(runtime.getConfig().enabled).toBe(false);
  });

  test("drops clients before leaving a relay, one turn after the change", async () => {
    const events: string[] = [];
    const runtime = createRelayRuntime({
      config: {
        enabled: true,
        endpoint: "relay.example.test:443",
        publicEndpoint: "relay.example.test:443",
        useTls: true,
        publicUseTls: true,
      },
      logger: pino({ level: "silent" }),
      attachSocket: async () => undefined,
      serverId: "relay-runtime-test",
      clients: { count: () => 1, disconnect: () => events.push("disconnect clients") },
      startTransport: (options) => {
        events.push(`start ${options.relayEndpoint}`);
        return {
          status: () => ({ state: "connected", lastError: null }),
          stop: async () => {
            events.push("stop transport");
          },
        };
      },
    });

    runtime.reconfigure({
      endpoint: "other.example.test:443",
      publicEndpoint: "other.example.test:443",
      useTls: true,
      publicUseTls: true,
    });
    // The reply to the client that asked for this still goes out on the old relay.
    expect(events).toEqual(["start relay.example.test:443"]);
    expect(runtime.status().state).toBe("connecting");

    await vi.waitFor(() =>
      expect(events).toEqual([
        "start relay.example.test:443",
        "disconnect clients",
        "stop transport",
        "start other.example.test:443",
      ]),
    );
    await runtime.stop();
  });

  test("moving a disabled relay does not turn it on", async () => {
    const startTransport = vi.fn();
    const runtime = createRelayRuntime({
      config: {
        enabled: false,
        endpoint: "relay.example.test:443",
        publicEndpoint: "relay.example.test:443",
        useTls: true,
        publicUseTls: true,
      },
      logger: pino({ level: "silent" }),
      attachSocket: async () => undefined,
      serverId: "relay-runtime-test",
      startTransport,
    });

    runtime.reconfigure({
      endpoint: "other.example.test:443",
      publicEndpoint: "other.example.test:443",
      useTls: true,
      publicUseTls: true,
    });
    await new Promise((resolve) => setImmediate(resolve));

    expect(startTransport).not.toHaveBeenCalled();
    expect(runtime.getConfig()).toMatchObject({
      enabled: false,
      endpoint: "other.example.test:443",
    });
  });

  test("keeps relay disabled when transport startup fails", () => {
    const runtime = createRelayRuntime({
      config: {
        enabled: false,
        endpoint: "invalid-endpoint",
        publicEndpoint: "invalid-endpoint",
        useTls: false,
        publicUseTls: false,
      },
      logger: pino({ level: "silent" }),
      attachSocket: async () => undefined,
      serverId: "relay-runtime-test",
      daemonKeyPair: generateKeyPair(),
      startTransport: () => {
        throw new Error("Invalid relay endpoint");
      },
    });

    expect(() => runtime.setEnabled(true)).toThrow("Invalid relay endpoint");
    expect(runtime.getConfig().enabled).toBe(false);
  });
});
