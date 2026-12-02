import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { PersistentFolderGrants } from "./folder-grants.js";

const homes: string[] = [];
afterEach(async () => {
  for (const home of homes.splice(0)) await rm(home, { recursive: true, force: true });
});
async function rig() {
  const home = await mkdtemp(path.join(os.tmpdir(), "amble-store-grants-"));
  homes.push(home);
  const stops: ReturnType<typeof vi.fn>[] = [];
  const startAccessing = vi.fn(() => {
    const stop = vi.fn();
    stops.push(stop);
    return stop;
  });
  const onUnavailable = vi.fn();
  const owner = new PersistentFolderGrants({ home, startAccessing, onUnavailable });
  return {
    home,
    owner,
    stops,
    startAccessing,
    onUnavailable,
    file: path.join(home, "mas-folder-bookmarks.json"),
  };
}

test("persists scopes before exposing folders, replaces a grant and restores after restart", async () => {
  const h = await rig();
  await h.owner.save([{ path: "/project", bookmark: "YWJj" }]);
  expect(JSON.parse(await readFile(h.file, "utf8")).folders).toEqual([
    { path: "/project", bookmark: "YWJj" },
  ]);
  await h.owner.save([{ path: "/project", bookmark: "ZGVm" }]);
  expect(h.stops[0]).toHaveBeenCalledOnce();
  expect(h.stops[1]).not.toHaveBeenCalled();
  await h.owner.dispose();
  expect(h.stops[1]).toHaveBeenCalledOnce();
  const restored = new PersistentFolderGrants({
    home: h.home,
    startAccessing: h.startAccessing,
    onUnavailable: h.onUnavailable,
  });
  await restored.restore();
  expect(h.startAccessing).toHaveBeenLastCalledWith("ZGVm");
  await restored.dispose();
  await expect(h.owner.save([])).rejects.toThrow("CLOSED");
});

test("failed persistence releases new scopes and retains previously persisted grants", async () => {
  const h = await rig();
  await h.owner.save([{ path: "/project", bookmark: "YWJj" }]);
  const before = await readFile(h.file, "utf8");
  // An existing directory at the atomic rename target guarantees failure on either host OS.
  await rm(h.file);
  const { mkdir } = await import("node:fs/promises");
  await mkdir(h.file);
  await expect(h.owner.save([{ path: "/project", bookmark: "ZGVm" }])).rejects.toThrow();
  expect(h.stops[0]).not.toHaveBeenCalled();
  expect(h.stops[1]).toHaveBeenCalledOnce();
  await rm(h.file, { recursive: true });
  await writeFile(h.file, before);
  await h.owner.dispose();
});

test("one invalid or stale saved grant leaves the host available for folder reselection", async () => {
  const h = await rig();
  await writeFile(h.file, "invalid json");
  await h.owner.restore();
  expect(h.onUnavailable).toHaveBeenCalledOnce();
  expect(h.startAccessing).not.toHaveBeenCalled();
  await writeFile(
    h.file,
    JSON.stringify({
      schemaVersion: 1,
      folders: [
        { path: "/old", bookmark: "YWJj" },
        { path: "/valid", bookmark: "ZGVm" },
      ],
    }),
  );
  h.startAccessing.mockImplementationOnce(() => {
    throw new Error("stale");
  });
  await h.owner.restore();
  expect(h.onUnavailable).toHaveBeenCalledTimes(2);
  expect(h.startAccessing).toHaveBeenCalledTimes(2);
  await h.owner.save([{ path: "/old", bookmark: "Z2hp" }]);
  expect(JSON.parse(await readFile(h.file, "utf8")).folders).toHaveLength(2);
  await h.owner.dispose();
});
