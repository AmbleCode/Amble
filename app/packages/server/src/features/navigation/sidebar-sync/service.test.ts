import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SidebarSyncService,
  createSidebarSyncFileStorage,
  type SidebarSyncStorage,
} from "./index.js";
import type { SidebarSyncEntries, SidebarSyncEntry } from "@getpaseo/protocol/sidebar-sync";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const entry = (
  value: SidebarSyncEntry["value"],
  clock = 1,
  sourceId = "phone",
): SidebarSyncEntry => ({ value, clock, sourceId });
const allow = () => true;
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});
function memory() {
  let stored: unknown;
  const storage: SidebarSyncStorage = {
    read: vi.fn(async () => stored),
    write: vi.fn(async (entries) => {
      stored = structuredClone(entries);
    }),
  };
  return { storage, service: new SidebarSyncService(storage) };
}
describe("owner sidebar sync service", () => {
  it("merges parallel independent edits and keeps first-use seed only once", async () => {
    const { service } = memory();
    await service.exchange({}, { group: entry("project", 0) }, allow);
    await Promise.all([
      service.exchange({ filter: entry(["work"]) }, { group: entry("host", 100) }, allow),
      service.exchange({ collapsed: entry(true) }, undefined, allow),
    ]);
    expect(await service.exchange({}, undefined, allow)).toEqual({
      group: entry("project", 0),
      filter: entry(["work"]),
      collapsed: entry(true),
    });
  });
  it("retains tombstones against stale offline replay, orders source ties and replays idempotently", async () => {
    const { service, storage } = memory();
    await service.exchange({ filter: entry(null, 10, "z") }, undefined, allow);
    await service.exchange({ filter: entry(["old"], 9) }, undefined, allow);
    await service.exchange({ filter: entry(["tie"], 10, "a") }, undefined, allow);
    await service.exchange({ filter: entry(null, 10, "z") }, undefined, allow);
    expect(await service.exchange({}, undefined, allow)).toEqual({ filter: entry(null, 10, "z") });
    expect(storage.write).toHaveBeenCalledTimes(1);
  });
  it("rejects oversized patches and combined state without losing previous state", async () => {
    const { service } = memory();
    const chunk: SidebarSyncEntries = Object.fromEntries(
      Array.from({ length: 40 }, (_, i) => [`first-${i}`, entry("x".repeat(4000))]),
    );
    await service.exchange(chunk, undefined, allow);
    const other = Object.fromEntries(
      Object.entries(chunk).map(([key, value]) => [`second-${key}`, value]),
    );
    await expect(service.exchange(other, undefined, allow)).rejects.toMatchObject({
      code: "SIDEBAR_SYNC_INVALID",
    });
    await expect(
      service.exchange({ bad: entry(Array(1025).fill("x")) }, undefined, allow),
    ).rejects.toMatchObject({ code: "SIDEBAR_SYNC_INVALID" });
    expect(await service.exchange({}, undefined, allow)).toEqual(chunk);
  });
  it("persists atomically through a new service instance and leaves no temporary files", async () => {
    const root = await createTempDir("amble-sidebar-sync-", { cleanup: "manual" });
    roots.push(root);
    const file = join(root, "sidebar-preferences.json");
    const value = { group: entry("project"), filter: entry(null) };
    await new SidebarSyncService(createSidebarSyncFileStorage(file)).exchange(
      value,
      undefined,
      allow,
    );
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual(value);
    expect(
      await new SidebarSyncService(createSidebarSyncFileStorage(file)).exchange(
        {},
        undefined,
        allow,
      ),
    ).toEqual(value);
    expect(await readdir(root)).toEqual(["sidebar-preferences.json"]);
  });
  it("withdraws a file mutation before rename and removes the staged private state", async () => {
    const root = await createTempDir("amble-sidebar-sync-", { cleanup: "manual" });
    roots.push(root);
    const file = join(root, "sidebar-preferences.json");
    const storage = createSidebarSyncFileStorage(file);
    const original = { group: entry("project") };
    await storage.write(original, allow);
    let checks = 0;
    await expect(
      storage.write({ group: entry("host", 2) }, () => ++checks === 1),
    ).rejects.toMatchObject({ code: "permission_denied" });
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual(original);
    expect(await readdir(root)).toEqual(["sidebar-preferences.json"]);
  });
  it("does not replace a corrupt existing file with a seed or expose file errors", async () => {
    const root = await createTempDir("amble-sidebar-sync-", { cleanup: "manual" });
    roots.push(root);
    const file = join(root, "sidebar-preferences.json");
    await writeFile(file, "private malformed content");
    await expect(
      new SidebarSyncService(createSidebarSyncFileStorage(file)).exchange(
        {},
        { group: entry(true) },
        allow,
      ),
    ).rejects.toMatchObject({
      code: "SIDEBAR_SYNC_UNAVAILABLE",
      message: "SIDEBAR_SYNC_UNAVAILABLE",
    });
    expect(await readFile(file, "utf8")).toBe("private malformed content");
  });
  it("denies before reading and rechecks revocation after a pending read", async () => {
    const { service, storage } = memory();
    await expect(service.exchange({}, undefined, () => false)).rejects.toMatchObject({
      code: "permission_denied",
    });
    expect(storage.read).not.toHaveBeenCalled();
    let permitted = true,
      resolve!: (entries: unknown) => void;
    storage.read = vi.fn(
      () =>
        new Promise((accept) => {
          resolve = accept;
        }),
    );
    const pending = service.exchange({ group: entry(true) }, undefined, () => permitted);
    await vi.waitFor(() => expect(storage.read).toHaveBeenCalled());
    permitted = false;
    resolve({ private: entry("opaque-project") });
    await expect(pending).rejects.toMatchObject({ code: "permission_denied" });
    expect(storage.write).not.toHaveBeenCalled();
  });
  it("rechecks queued mutations and revocation during persistence, without poisoning later work", async () => {
    const { service, storage } = memory();
    let permitted = true,
      resolve!: () => void;
    storage.write = vi.fn(
      () =>
        new Promise<void>((accept) => {
          resolve = accept;
        }),
    );
    const pending = service.exchange({ group: entry(true) }, undefined, () => permitted);
    await vi.waitFor(() => expect(storage.write).toHaveBeenCalled());
    const queued = service.exchange({ filter: entry(true) }, undefined, () => permitted);
    permitted = false;
    resolve();
    await expect(pending).rejects.toMatchObject({ code: "permission_denied" });
    await expect(queued).rejects.toMatchObject({ code: "permission_denied" });
    expect(storage.write).toHaveBeenCalledTimes(1);
    expect(await service.exchange({}, undefined, allow)).toEqual({ group: entry(true) });
  });
  it("keeps the last committed state if storage fails and uses fixed diagnostics", async () => {
    const { service, storage } = memory();
    await service.exchange({ group: entry(true) }, undefined, allow);
    storage.write = vi.fn(async () => {
      throw new Error("C:/private/credential");
    });
    await expect(
      service.exchange({ group: entry(false, 2) }, undefined, allow),
    ).rejects.toMatchObject({ message: "SIDEBAR_SYNC_UNAVAILABLE" });
    expect(await service.exchange({}, undefined, allow)).toEqual({ group: entry(true) });
  });
});
