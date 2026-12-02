import { expect, test, vi } from "vitest";
import type { SongRuntimeRequest, SongRuntimeResult } from "@getpaseo/protocol/song-runtime";
import { createBotsRuntimeModel, BotsRuntimePreflightError, type BotsRuntimeHost } from "./model";

const running = (): SongRuntimeResult => ({
  paused: false,
  revision: 0,
  updatedAt: 0,
  durability: "confirmed",
  cleanup: [],
});
const host: BotsRuntimeHost = {
  hostId: "host-a",
  name: "Computer A",
  online: true,
  supported: true,
};
function fixture(raw: unknown = null) {
  let disk = raw;
  let sequence = 0;
  const state = new Map<string, SongRuntimeResult>();
  const storage = {
    load: vi.fn(async () => structuredClone(disk)),
    save: vi.fn(async (value: unknown) => {
      disk = structuredClone(value);
    }),
  };
  const request = vi.fn(async (id: string, query: SongRuntimeRequest) => {
    const current = state.get(id) ?? running();
    if (query.action === "set_paused") {
      const next = { ...current, paused: query.paused, revision: current.revision + 1 };
      state.set(id, next);
      return next;
    }
    return current;
  });
  const ports = { storage, request, newId: () => `change-${++sequence}` };
  const model = createBotsRuntimeModel(ports);
  model.setHosts([host]);
  return { model, ports, storage, request, state, disk: () => disk };
}

test("loading intent is inert and status reads never send a pause", async () => {
  const f = fixture();
  expect(f.request).not.toHaveBeenCalled();
  expect(f.model.getSnapshot().ready).toBe(false);
  await f.model.refresh();
  expect(f.model.getSnapshot()).toMatchObject({
    ready: true,
    hosts: [{ status: "confirmed", result: { paused: false } }],
  });
  expect(f.request.mock.calls.every(([, request]) => request.action === "status")).toBe(true);
});

test("global intent records offline and old peers without fabricating confirmation", async () => {
  const f = fixture();
  f.model.setHosts([
    host,
    { ...host, hostId: "offline", online: false },
    { ...host, hostId: "old", supported: false },
  ]);
  await f.model.setPaused(true);
  const result = f.model.getSnapshot();
  expect(result.hosts.map((entry) => [entry.hostId, entry.status])).toEqual([
    ["host-a", "confirmed"],
    ["offline", "pending"],
    ["old", "unsupported"],
  ]);
  expect(result.hosts[0]?.result?.paused).toBe(true);
  expect(f.request.mock.calls.some(([id]) => id !== "host-a")).toBe(false);
  expect(f.disk()).toMatchObject({
    pending: [
      expect.objectContaining({ hostId: "offline" }),
      expect.objectContaining({ hostId: "old" }),
    ],
  });
});

test("offline explicit pause survives recreation and applies only when its host returns", async () => {
  const f = fixture();
  f.model.setHosts([{ ...host, online: false }]);
  await f.model.setPaused(true);
  expect(f.request).not.toHaveBeenCalled();
  const restarted = createBotsRuntimeModel(f.ports);
  restarted.setHosts([host]);
  await restarted.refresh();
  expect(restarted.getSnapshot().hosts[0]).toMatchObject({
    status: "confirmed",
    result: { paused: true },
  });
  expect(f.disk()).toMatchObject({ pending: [] });
});

test("lost response retains the exact mutation identity for retry", async () => {
  const f = fixture();
  const ordinary = f.request.getMockImplementation()!;
  let failed = false;
  f.request.mockImplementation(async (id, request) => {
    if (request.action === "set_paused" && !failed) {
      failed = true;
      throw new Error("network");
    }
    return ordinary(id, request);
  });
  await expect(f.model.setPaused(true)).rejects.toThrow("SONG_RUNTIME_UNAVAILABLE");
  expect(f.model.getSnapshot().hosts[0]?.status).toBe("pending");
  await f.model.refresh();
  const mutations = f.request.mock.calls.filter(([, request]) => request.action === "set_paused");
  expect(mutations).toHaveLength(2);
  expect(mutations[0]?.[1]).toEqual(mutations[1]?.[1]);
});

test("a rejected resume keeps the last confirmed state and reports its code", async () => {
  const loaded: SongRuntimeResult = {
    paused: true,
    revision: 3,
    updatedAt: 1_700_000_000_000,
    durability: "confirmed",
    cleanup: [],
  };
  const f = fixture();
  f.state.set(host.hostId, loaded);
  f.request.mockImplementation(async (id, request) => {
    if (request.action === "set_paused") throw new Error("SONG_RUNTIME_DENIED");
    return f.state.get(id) ?? loaded;
  });
  await f.model.refresh();
  expect(f.model.getSnapshot().hosts[0]?.result).toMatchObject(loaded);
  await expect(f.model.setPaused(false)).rejects.toThrow("SONG_RUNTIME_DENIED");
  const entry = f.model.getSnapshot().hosts[0];
  expect(entry?.result).toMatchObject({ paused: true, revision: 3, updatedAt: 1_700_000_000_000 });
  expect(entry).toMatchObject({
    status: "failed",
    error: "SONG_RUNTIME_DENIED",
    failure: "request",
  });
  // A definite rejection drops the optimistic intent instead of retrying forever.
  expect((f.disk() as { pending: unknown[] }).pending).toEqual([]);
});

test("a linked-conversation preflight failure is reported before the pause is sent", async () => {
  const f = fixture();
  const ordinary = f.request.getMockImplementation()!;
  f.request.mockImplementation(async (id, request) => {
    if (request.action === "set_paused")
      throw new BotsRuntimePreflightError("SONG_RUNTIME_CONFLICT");
    return ordinary(id, request);
  });
  await f.model.refresh();
  const error = await f.model.setPaused(true).catch((value: unknown) => value);
  expect(error).toBeInstanceOf(BotsRuntimePreflightError);
  expect((error as BotsRuntimePreflightError).code).toBe("SONG_RUNTIME_CONFLICT");
  expect(f.model.getSnapshot().hosts[0]).toMatchObject({
    status: "failed",
    failure: "enroll",
    error: "SONG_RUNTIME_CONFLICT",
  });
});

test("an in-flight change ignores a duplicate click", async () => {
  const f = fixture();
  let release!: (result: SongRuntimeResult) => void;
  const ordinary = f.request.getMockImplementation()!;
  f.request.mockImplementation(async (id, request) => {
    if (request.action === "set_paused")
      return await new Promise<SongRuntimeResult>((resolve) => {
        release = resolve;
      });
    return ordinary(id, request);
  });
  const first = f.model.setPaused(true);
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  await f.model.setPaused(true);
  release({ ...running(), paused: true, revision: 1 });
  await first;
  expect(
    f.request.mock.calls.filter(([, request]) => request.action === "set_paused"),
  ).toHaveLength(1);
});

test("late results from a removed host cannot overwrite a new scope", async () => {
  const f = fixture();
  let resolve!: (result: SongRuntimeResult) => void;
  f.request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = f.model.refresh();
  await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
  f.model.setHosts([{ ...host, hostId: "host-b" }]);
  await f.model.refresh();
  resolve({ ...running(), paused: true });
  await pending;
  expect(f.model.getSnapshot().hosts).toEqual([
    expect.objectContaining({ hostId: "host-b", result: { ...running() } }),
  ]);
});

test("corrupt saved intent is retained and blocks mutations", async () => {
  const f = fixture({ version: 1, desiredPaused: true, pending: "invalid" });
  await f.model.refresh();
  await expect(f.model.setPaused(false)).rejects.toThrow("SONG_RUNTIME_UNAVAILABLE");
  expect(f.storage.save).not.toHaveBeenCalled();
  expect(f.request).not.toHaveBeenCalled();
});

test("uncertain local write prevents a network mutation", async () => {
  const f = fixture();
  f.storage.save.mockRejectedValueOnce(new Error("disk"));
  await expect(f.model.setPaused(true)).rejects.toThrow("SONG_RUNTIME_UNAVAILABLE");
  expect(f.request).not.toHaveBeenCalled();
  expect(f.model.getSnapshot().storageError).toBe(true);
});

test("pending hosts remain visible after their connection is removed", async () => {
  const f = fixture();
  f.model.setHosts([{ ...host, online: false }]);
  await f.model.setPaused(true);
  f.model.setHosts([]);
  expect(f.model.getSnapshot().hosts).toEqual([
    expect.objectContaining({ hostId: host.hostId, online: false, status: "pending" }),
  ]);
});
