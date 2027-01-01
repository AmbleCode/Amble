import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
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
        demo: { source: "directory", path: path.join(previous, "plugins", "demo", "v1") },
        design: {
          source: "directory",
          path: path.join(previous, "addons", "design-1.0.0-0123abcd"),
        },
        mine: { source: "directory", path: path.join(userHome, "code", "mine") },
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
    expect(await moveKeptFolders(current, { log })).toEqual({ outcome: "not-needed" });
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
});
