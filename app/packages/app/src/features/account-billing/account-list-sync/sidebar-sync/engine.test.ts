import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SidebarSyncEntries } from "@getpaseo/protocol/sidebar-sync";
import { mergeSidebarEntries, startSidebarSync, type SidebarSyncHost } from "./engine";
import type { SidebarPreferences } from "./model";

const entry = (value: boolean | string | null, clock = 1, sourceId = "remote") => ({
  value,
  clock,
  sourceId,
});
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
function host(initial?: SidebarSyncEntries) {
  let stored = initial;
  const client = {
    isConnected: true,
    exchangeSidebarSync: vi.fn(async (changes: SidebarSyncEntries, seed?: SidebarSyncEntries) => {
      stored = mergeSidebarEntries(stored ?? seed ?? {}, changes);
      return { entries: structuredClone(stored) };
    }),
  };
  return { client, clientGeneration: 1, supported: true, lists: false, read: () => stored };
}
function device(
  hosts: Record<string, SidebarSyncHost>,
  saved: SidebarSyncEntries = {},
  initial: SidebarPreferences = { groupMode: "project" },
) {
  let local = initial;
  let durable = saved;
  let listener = () => {};
  let hostsListener = () => {};
  const apply = vi.fn((entries: SidebarSyncEntries) => {
    local = Object.fromEntries(
      Object.entries(entries)
        .filter(([, v]) => v.value !== null)
        .map(([k, v]) => [k, v.value]),
    );
    listener();
  });
  const status = vi.fn();
  const engine = startSidebarSync({
    sourceId: "device",
    now: () => 100,
    read: () => local,
    apply,
    entries: () => durable,
    save: (entries) => {
      durable = entries;
    },
    hosts: () => hosts,
    subscribe: (fn) => {
      listener = fn;
      return () => {
        listener = () => {};
      };
    },
    subscribeHosts: (fn) => {
      hostsListener = fn;
      return () => {
        hostsListener = () => {};
      };
    },
    status,
  });
  return {
    engine,
    apply,
    status,
    local: () => local,
    saved: () => durable,
    edit(next: SidebarPreferences) {
      local = next;
      listener();
    },
    hostsChanged() {
      hostsListener();
    },
  };
}

test("joining consumes Host preferences instead of publishing restored defaults", async () => {
  const remote = host({ groupMode: entry("status", 0, "a") });
  const d = device({ remote });
  await vi.advanceTimersByTimeAsync(0);
  expect(remote.client.exchangeSidebarSync.mock.calls[0][0]).toEqual({});
  expect(d.local()).toEqual({ groupMode: "status" });
  expect(d.saved()).toEqual(remote.read());
  d.engine.close();
});

test("offline edits survive restart and upload when the same Host reconnects", async () => {
  const remote = host({ groupMode: entry("status") });
  remote.client.isConnected = false;
  const d = device({ remote });
  d.edit({ groupMode: "label", collapsed: true });
  expect(d.saved().groupMode.value).toBe("label");
  expect(remote.client.exchangeSidebarSync).not.toHaveBeenCalled();
  d.engine.close();
  const resumed = device({ remote }, d.saved(), d.local());
  await vi.advanceTimersByTimeAsync(0);
  remote.client.isConnected = true;
  resumed.hostsChanged();
  await vi.advanceTimersByTimeAsync(0);
  expect(remote.read()?.groupMode.value).toBe("label");
  expect(remote.read()?.collapsed.value).toBe(true);
  expect(resumed.local()).toEqual(d.local());
  resumed.engine.close();
});

test("different fields converge across two Hosts without restamping remote echoes", async () => {
  const a = host({ groupMode: entry("status", 2, "a") });
  const b = host({ collapsed: entry(true, 3, "b") });
  const d = device({ a, b });
  await vi.advanceTimersByTimeAsync(0);
  await d.engine.flush();
  const final = { groupMode: entry("status", 2, "a"), collapsed: entry(true, 3, "b") };
  expect(a.read()).toEqual(final);
  expect(b.read()).toEqual(final);
  await d.engine.flush();
  expect(d.saved()).toEqual(final);
  const applications = d.apply.mock.calls.length;
  await d.engine.flush();
  expect(d.apply).toHaveBeenCalledTimes(applications);
  d.engine.close();
});

test("a newer local edit survives an older in-flight acknowledgement", async () => {
  let resolve!: (result: { entries: SidebarSyncEntries }) => void;
  const remote = host();
  remote.client.exchangeSidebarSync.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const d = device({ remote });
  d.edit({ groupMode: "label" });
  resolve({ entries: { groupMode: entry("status", 1) } });
  await vi.advanceTimersByTimeAsync(0);
  expect(d.local().groupMode).toBe("label");
  expect(d.saved().groupMode.clock).toBe(101);
  d.engine.close();
});

test.each(["replaced", "revoked", "closed"])(
  "late response is ignored after %s",
  async (reason) => {
    let resolve!: (result: { entries: SidebarSyncEntries }) => void;
    const remote = host();
    remote.client.exchangeSidebarSync.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const hosts = { remote };
    const d = device(hosts);
    if (reason === "replaced") remote.clientGeneration++;
    if (reason === "revoked") remote.supported = false;
    if (reason === "closed") d.engine.close();
    resolve({ entries: { groupMode: entry("status") } });
    await vi.advanceTimersByTimeAsync(0);
    expect(d.apply).not.toHaveBeenCalled();
    expect(d.saved()).toEqual({});
    d.engine.close();
  },
);

test("older and restricted Hosts receive no new RPC while local edits are retained", async () => {
  const remote = host();
  remote.supported = false;
  const d = device({ remote });
  d.edit({ groupMode: "none" });
  await vi.advanceTimersByTimeAsync(5000);
  expect(remote.client.exchangeSidebarSync).not.toHaveBeenCalled();
  expect(d.saved().groupMode.value).toBe("none");
  d.engine.close();
});

test("expanding a section sends a durable tombstone and stopping detaches gestures", async () => {
  const remote = host({ collapsed: entry(true) });
  const d = device({ remote });
  await vi.advanceTimersByTimeAsync(0);
  d.edit({});
  await d.engine.flush();
  expect(remote.read()?.collapsed.value).toBeNull();
  d.engine.close();
  const before = d.saved();
  d.edit({ groupMode: "none" });
  await vi.advanceTimersByTimeAsync(5000);
  expect(d.saved()).toBe(before);
});

test("malformed Host data keeps current preferences and reports unavailable", async () => {
  const remote = host();
  remote.client.exchangeSidebarSync.mockResolvedValueOnce({
    entries: { groupMode: { ...entry("status"), clock: -1 } },
  });
  const d = device({ remote });
  await vi.advanceTimersByTimeAsync(0);
  expect(d.local().groupMode).toBe("project");
  expect(d.status).toHaveBeenLastCalledWith("unavailable");
  d.engine.close();
});
