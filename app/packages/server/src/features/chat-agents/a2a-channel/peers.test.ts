import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createA2APeerStore } from "./peers.js";

async function storeAt(now: () => number = () => 0) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "a2a-peers-"));
  const file = path.join(directory, "peers.json");
  const store = createA2APeerStore({ file, now });
  await store.load();
  return { store, file };
}

describe("A2A peer store", () => {
  it("shows a token once and stores only a salted hash", async () => {
    const { store, file } = await storeAt();
    const created = store.create({
      name: "hermes",
      projectId: null,
      perMinute: 20,
      perDay: 200,
    });
    if ("error" in created) throw new Error(created.error);
    expect(created.token).toMatch(/^[A-Za-z0-9_-]{43}$/u);
    expect(JSON.stringify(store.list())).not.toContain(created.token);
    expect(store.verify(created.token)).toMatchObject({ name: "hermes" });
    expect(store.verify("wrong")).toBeNull();

    const reloaded = createA2APeerStore({ file, now: () => 0 });
    await reloaded.load();
    expect(reloaded.verify(created.token)).toMatchObject({ name: "hermes" });
  });

  it("refuses a duplicate name and a removed peer's token", async () => {
    const { store } = await storeAt();
    const created = store.create({ name: "hermes", projectId: null, perMinute: 20, perDay: 200 });
    if ("error" in created) throw new Error(created.error);
    expect(store.create({ name: "hermes", projectId: null, perMinute: 20, perDay: 200 })).toEqual({
      error: "duplicate",
    });
    expect(store.remove(created.peer.peerId)).toBe(true);
    expect(store.verify(created.token)).toBeNull();
  });

  it("meters per minute and per day, and resets the day", async () => {
    let at = Date.UTC(2026, 10, 25, 12, 0, 0);
    const { store } = await storeAt(() => at);
    const created = store.create({ name: "peer", projectId: null, perMinute: 2, perDay: 3 });
    if ("error" in created) throw new Error(created.error);
    expect(store.charge(created.peer.peerId)).toEqual({ ok: true });
    expect(store.charge(created.peer.peerId)).toEqual({ ok: true });
    expect(store.charge(created.peer.peerId)).toEqual({ ok: false, code: "minute" });
    at += 61_000;
    expect(store.charge(created.peer.peerId)).toEqual({ ok: true });
    at += 61_000;
    expect(store.charge(created.peer.peerId)).toEqual({ ok: false, code: "day" });
    at += 86_400_000;
    expect(store.charge(created.peer.peerId)).toEqual({ ok: true });
    expect(store.list()[0]?.tasksToday).toBe(1);
  });
});
