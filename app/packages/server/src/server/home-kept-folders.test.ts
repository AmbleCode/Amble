import { existsSync } from "node:fs";
import { mkdir, readFile, readlink, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";
import { resolveHomeFolder } from "./home-folder.js";
import { moveKeptFolders } from "./home-kept-folders.js";
import { migrateDefaultHome } from "./home-rename-migration.js";

let userHome: string;
let previous: string;
let current: string;

beforeEach(async () => {
  userHome = await createTempDir("amble-kept-folders-");
  previous = path.join(userHome, ".lyre-foundation");
  current = path.join(userHome, ".amble");
});

afterEach(async () => {
  await removeTempDir(userHome);
});

async function put(root: string, relative: string, content: string): Promise<void> {
  await mkdir(path.dirname(path.join(root, relative)), { recursive: true });
  await writeFile(path.join(root, relative), content);
}

const read = async (file: string) => JSON.parse(await readFile(file, "utf8")) as unknown;
const log = () => {};
const pluginPaths = async () =>
  (await read(path.join(current, "config.json"))) as {
    plugins: Record<string, { path: string }>;
  };

/** A 0.2.9 home with an installed plugin, an add-on and a plugin of the person's own. */
async function migratedHome(): Promise<void> {
  await put(previous, "plugins/demo/v1/plugin.json", "{}");
  await put(previous, "addons/design-1.0.0-0123abcd/package.json", "{}");
  await put(previous, "worktrees/a/file", "work");
  await put(
    previous,
    "config.json",
    JSON.stringify({
      version: 1,
      plugins: {
        demo: {
          source: "directory",
          path: path.join(previous, "plugins", "demo", "v1"),
        },
        design: {
          source: "directory",
          path: path.join(previous, "addons", "design-1.0.0-0123abcd"),
        },
        mine: {
          source: "directory",
          path: path.join(userHome, "code", "mine"),
        },
      },
    }),
  );
  await migrateDefaultHome({ env: {}, userHome, log });
}

describe("moveKeptFolders", () => {
  test("moves plugins and add-ons, repoints their saved paths and keeps the originals", async () => {
    await migratedHome();

    expect(await moveKeptFolders(current, { log })).toEqual({
      outcome: "moved",
      folders: ["addons", "plugins"],
    });

    const { plugins } = await pluginPaths();
    expect(plugins.demo!.path).toBe(path.join(current, "plugins", "demo", "v1"));
    expect(plugins.design!.path).toBe(path.join(current, "addons", "design-1.0.0-0123abcd"));
    expect(plugins.mine!.path).toBe(path.join(userHome, "code", "mine"));
    expect(resolveHomeFolder(current, "worktrees")).toBe(path.join(previous, "worktrees"));
    expect(await read(path.join(current, "amble-migration.json"))).toMatchObject({
      keptInPlace: { worktrees: path.join(previous, "worktrees") },
    });
    expect(existsSync(path.join(previous, "plugins", "demo", "v1", "plugin.json"))).toBe(true);
    expect(await moveKeptFolders(current, { log })).toEqual({
      outcome: "not-needed",
    });
  });

  test("changes nothing when copying stops, and finishes at the next start", async () => {
    await migratedHome();
    const before = await pluginPaths();

    const stopped = await moveKeptFolders(current, {
      log,
      onFileStaged: () => {
        throw Object.assign(new Error("full"), { code: "ENOSPC" });
      },
    });

    expect(stopped).toEqual({ outcome: "failed", reason: "ENOSPC" });
    expect(await pluginPaths()).toEqual(before);
    expect(existsSync(path.join(current, "addons"))).toBe(false);
    expect((await moveKeptFolders(current, { log })).outcome).toBe("moved");
  });

  test("leaves a folder that something else put in the home", async () => {
    await migratedHome();
    await put(current, "plugins/other/file", "theirs");

    expect(await moveKeptFolders(current, { log })).toEqual({
      outcome: "moved",
      folders: ["addons"],
    });

    const { plugins } = await pluginPaths();
    expect(plugins.demo!.path).toBe(path.join(previous, "plugins", "demo", "v1"));
    expect(await readFile(path.join(current, "plugins", "other", "file"), "utf8")).toBe("theirs");
  });

  test("points links inside a folder at the new place", async () => {
    await migratedHome();
    const inside = path.join(previous, "plugins", "demo", "v1");
    await symlink(inside, path.join(previous, "plugins", "demo", "latest"), "junction");
    const outside = path.join(userHome, "shared");
    await mkdir(outside);
    await symlink(outside, path.join(previous, "plugins", "demo", "shared"), "junction");

    await moveKeptFolders(current, { log });

    const linked = async (name: string) =>
      path.resolve(await readlink(path.join(current, "plugins", "demo", name)));
    expect(await linked("latest")).toBe(path.join(current, "plugins", "demo", "v1"));
    expect(await linked("shared")).toBe(outside);
  });

  test("copies plugins whose names a home would leave behind", async () => {
    await migratedHome();
    const names = ["worktrees", "team-accounts", "addons", "x.pid"];
    for (const name of names) await put(previous, `plugins/${name}/plugin.json`, "{}");

    await moveKeptFolders(current, { log });

    for (const name of names) {
      expect(existsSync(path.join(current, "plugins", name, "plugin.json"))).toBe(true);
    }
  });

  test("copies again when the old folder changed after an attempt that did not finish", async () => {
    await migratedHome();
    await moveKeptFolders(current, {
      log,
      onFileStaged: (file) => {
        // Add-ons are copied first, so this stops with their copy already in place.
        if (file.startsWith("demo")) throw Object.assign(new Error("full"), { code: "ENOSPC" });
      },
    });
    expect(existsSync(path.join(current, "addons"))).toBe(true);
    await put(previous, "addons/design-2.0.0-4567cdef/package.json", "{}");

    expect((await moveKeptFolders(current, { log })).outcome).toBe("moved");

    expect(existsSync(path.join(current, "addons", "design-2.0.0-4567cdef", "package.json"))).toBe(
      true,
    );
  });

  test("keeps the old saved paths when the record cannot be written", async () => {
    await migratedHome();
    const before = await pluginPaths();
    const blocker = path.join(current, `amble-migration.json.${process.pid}.tmp`);
    await mkdir(blocker);

    expect((await moveKeptFolders(current, { log })).outcome).toBe("failed");

    expect(await pluginPaths()).toEqual(before);
    await removeTempDir(blocker);
    expect((await moveKeptFolders(current, { log })).outcome).toBe("moved");
  });

  test("finishes a switch that stopped after the saved paths were written", async () => {
    await migratedHome();
    const recordPath = path.join(current, "amble-migration.json");
    const record = await readFile(recordPath, "utf8");
    await moveKeptFolders(current, { log });
    const after = await pluginPaths();
    await writeFile(recordPath, record);

    expect((await moveKeptFolders(current, { log })).outcome).toBe("moved");

    expect(await pluginPaths()).toEqual(after);
  });

  test("keeps the only copy when the previous home was deleted after a stopped attempt", async () => {
    await migratedHome();
    await moveKeptFolders(current, {
      log,
      onFileStaged: (file) => {
        if (file.startsWith("demo")) throw Object.assign(new Error("full"), { code: "ENOSPC" });
      },
    });
    await removeTempDir(previous);

    await moveKeptFolders(current, { log });

    const { plugins } = await pluginPaths();
    expect(plugins.design!.path).toBe(path.join(current, "addons", "design-1.0.0-0123abcd"));
    expect(existsSync(path.join(plugins.design!.path, "package.json"))).toBe(true);
    expect(existsSync(previous)).toBe(false);
  });

  test("keeps settings saved while the folders were being copied", async () => {
    await migratedHome();
    const configPath = path.join(current, "config.json");

    await moveKeptFolders(current, {
      log,
      onFileStaged: async (file) => {
        if (!file.startsWith("demo")) return;
        const config = (await read(configPath)) as Record<string, unknown>;
        await writeFile(configPath, JSON.stringify({ ...config, added: true }));
      },
    });

    expect(await read(configPath)).toMatchObject({ added: true });
    expect((await pluginPaths()).plugins.demo!.path).toBe(
      path.join(current, "plugins", "demo", "v1"),
    );
  });

  test("copies a link whose target is gone", async () => {
    await migratedHome();
    const gone = path.join(userHome, "gone");
    await symlink(gone, path.join(previous, "plugins", "demo", "broken"), "junction");

    expect((await moveKeptFolders(current, { log })).outcome).toBe("moved");

    const copied = await readlink(path.join(current, "plugins", "demo", "broken"));
    expect(path.resolve(copied)).toBe(gone);
  });
});
