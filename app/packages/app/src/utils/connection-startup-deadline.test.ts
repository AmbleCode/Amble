import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  connectToDaemon,
  type DaemonConnectionDependencies,
  type DaemonProbeClient,
} from "./test-daemon-connection";
import type { HostConnection } from "@/types/host-connection";

vi.mock("@/features/remote-routes/remote-access/client", () => ({
  createNativeOwnerTransportFactory: () => () => ({}),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("__DEV__", false);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function delayedClient(delay: number) {
  let timer: ReturnType<typeof setTimeout>;
  const client: DaemonProbeClient = {
    lastError: null,
    connect: () =>
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, delay);
      }),
    close: vi.fn(async () => {
      clearTimeout(timer);
    }),
    getLastServerInfoMessage: () => ({ serverId: "saved-host", hostname: "Computer" }),
  };
  const deps: DaemonConnectionDependencies<DaemonProbeClient> = {
    createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }) as never,
    getClientId: async () => "test-client",
    resolveAppVersion: () => "0.1.5",
    createDesktopTransportFactory: () => null,
    buildDesktopTransportUrl: () => "",
    createClient: () => client,
  };
  return { client, deps };
}

const lan: HostConnection = {
  id: "lan",
  type: "directTcp",
  endpoint: "192.168.1.2:6792",
  ownerLan: true,
};
const relay: HostConnection = {
  id: "relay",
  type: "relay",
  relayEndpoint: "relay.example.test:443",
  daemonPublicKeyB64: "A".repeat(43) + "=",
};

test.each([
  [lan, 7_700],
  [relay, 10_500],
] as const)(
  "allows owner route recovery to finish inside the client's existing connection budget",
  async (connection, delay) => {
    const { client, deps } = delayedClient(delay);
    const pending = connectToDaemon(connection, { serverId: "saved-host" }, deps);
    const succeeded = expect(pending).resolves.toMatchObject({ client, serverId: "saved-host" });
    await vi.advanceTimersByTimeAsync(delay);
    await succeeded;
    expect(client.close).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  },
);

test("retains the explicit caller deadline", async () => {
  const { client, deps } = delayedClient(900);
  const pending = connectToDaemon(lan, { serverId: "saved-host", timeoutMs: 800 }, deps);
  const rejected = expect(pending).rejects.toThrow("Connection timed out");
  await vi.advanceTimersByTimeAsync(800);
  await rejected;
  expect(client.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test("keeps owner startup bounded to 15 seconds", async () => {
  const { client, deps } = delayedClient(15_001);
  const pending = connectToDaemon(lan, { serverId: "saved-host" }, deps);
  const rejected = expect(pending).rejects.toThrow("Connection timed out");
  await vi.advanceTimersByTimeAsync(15_000);
  await rejected;
  expect(client.close).toHaveBeenCalledOnce();
});

test("keeps the six-second limit for local socket probes", async () => {
  const { client, deps } = delayedClient(6_001);
  const pending = connectToDaemon(
    { id: "local", type: "directSocket", path: "/tmp/amble.sock" },
    undefined,
    deps,
  );
  const rejected = expect(pending).rejects.toThrow("Connection timed out");
  await vi.advanceTimersByTimeAsync(6_000);
  await rejected;
  expect(client.close).toHaveBeenCalledOnce();
});
