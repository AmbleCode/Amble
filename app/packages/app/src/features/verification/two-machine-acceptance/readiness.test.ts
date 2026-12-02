import { afterEach, expect, test, vi } from "vitest";
import ambleVersion from "../../../../amble-version.json";
import { inspectMachine, machineReadGuard, type ReadinessSource } from "./readiness";

function fixture() {
  const client = {
    fetchWorkspaces: vi.fn(async () => ({
      entries: [{ id: "approved" }],
      pageInfo: { hasMore: false, nextCursor: null },
    })),
    listAvailableProviders: vi.fn(async () => ({
      providers: [{ available: true }, { available: false }],
      error: null,
    })),
    getConnectionRoute: vi.fn(() => ({ type: "directTcp" })),
  };
  const snapshot = {
    client,
    clientGeneration: 1,
    connectionStatus: "online",
    activeConnection: { type: "relay" },
  };
  const source = {
    snapshot: () => snapshot,
    serverInfo: () => ({
      version: ambleVersion.version,
      platform: "macos",
      features: { streamWholeDesktop: true, remoteModels: true },
    }),
  } as unknown as ReadinessSource;
  return { client, snapshot, source };
}
afterEach(() => vi.useRealTimers());

test("reads authorized readiness without dispatching work", async () => {
  const { source, client } = fixture();
  expect(await inspectMachine(source, "mac", "A", new AbortController().signal)).toMatchObject({
    online: true,
    route: "directTcp",
    workspaceCount: 1,
    availableProviderCount: 1,
  });
  expect(client.fetchWorkspaces).toHaveBeenCalledWith({ page: { limit: 200 } });
});

test("offline hosts do not make RPCs", async () => {
  const { source, snapshot, client } = fixture();
  snapshot.connectionStatus = "offline";
  expect(await inspectMachine(source, "mac", "A", new AbortController().signal)).toMatchObject({
    online: false,
    version: null,
    workspaceCount: null,
  });
  expect(client.fetchWorkspaces).not.toHaveBeenCalled();
  expect(client.listAvailableProviders).not.toHaveBeenCalled();
});

test("a stalled read is bounded while the other result survives", async () => {
  vi.useFakeTimers();
  const { source, client } = fixture();
  client.fetchWorkspaces.mockImplementation(() => new Promise(() => undefined));
  const result = inspectMachine(source, "mac", "A", new AbortController().signal, 100);
  await vi.advanceTimersByTimeAsync(100);
  expect(await result).toMatchObject({
    online: true,
    workspaceCount: null,
    availableProviderCount: 1,
  });
  expect(vi.getTimerCount()).toBe(0);
});

test("stopping discards pending reads and cleans up deadlines", async () => {
  vi.useFakeTimers();
  const { source, client } = fixture();
  client.fetchWorkspaces.mockImplementation(() => new Promise(() => undefined));
  const controller = new AbortController();
  const result = inspectMachine(source, "mac", "A", controller.signal);
  const rejected = expect(result).rejects.toThrow("READINESS_STOPPED");
  await vi.advanceTimersByTimeAsync(0);
  controller.abort();
  await rejected;
  expect(vi.getTimerCount()).toBe(0);
});

test("a changed client generation cannot pass with old counts", async () => {
  const { source, snapshot, client } = fixture();
  client.listAvailableProviders.mockImplementation(async () => {
    snapshot.clientGeneration += 1;
    return { providers: [{ available: true }], error: null };
  });
  expect(await inspectMachine(source, "mac", "A", new AbortController().signal)).toMatchObject({
    online: false,
    route: "unknown",
    workspaceCount: null,
    availableProviderCount: null,
  });
});

test("the first computer cannot pass after changing while the other computer is pending", async () => {
  const { source, snapshot } = fixture();
  const guard = machineReadGuard(source, "mac");
  const machine = await inspectMachine(source, "mac", "A", new AbortController().signal);
  snapshot.clientGeneration += 1;
  expect(guard(machine)).toMatchObject({ online: false, workspaceCount: null, route: "unknown" });
});
