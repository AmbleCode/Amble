import {
  chmod,
  link,
  lstat,
  mkdir,
  readdir,
  readFile,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { botWorkspaceName } from "../../../../server/session/workspace-provisioning/bot-directory.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
import { BotFolderUnsafeError, botComputerFolders, emptyBotFolders } from "./erase-folder.js";

let root: string;
let home: string;
let outside: string;

beforeEach(async () => {
  root = await createTempDir("bot-erase-", { cleanup: "manual" });
  home = join(root, "home");
  outside = join(root, "outside");
  await mkdir(join(outside, "nested"), { recursive: true });
  await writeFile(join(outside, "keep.txt"), "keep");
  await writeFile(join(outside, "nested", "deep.txt"), "deep");
  await mkdir(home);
});

/** Links are taken away one at a time before the scratch folder is removed. */
async function removeLinks(directory: string): Promise<void> {
  for (const name of await readdir(directory)) {
    const path = join(directory, name);
    const stat = await lstat(path);
    if (stat.isSymbolicLink()) await unlink(path);
    else if (stat.isDirectory()) await removeLinks(path);
  }
}

afterEach(async () => {
  await removeLinks(root);
  await removeTempDir(root);
});

const folderOf = (dotId: string, ...parent: string[]) =>
  join(home, ...(parent.length ? parent : ["Bots"]), botWorkspaceName(dotId));

/** A junction on Windows, which needs no rights; an ordinary link elsewhere. */
const linkFolder = (target: string, path: string) => symlink(target, path, "junction");

async function expectOutsideKept() {
  expect((await readdir(outside)).sort()).toEqual(["keep.txt", "nested"]);
  expect(await readFile(join(outside, "keep.txt"), "utf8")).toBe("keep");
  expect(await readFile(join(outside, "nested", "deep.txt"), "utf8")).toBe("deep");
}

async function erase(dotId: string) {
  return emptyBotFolders(await botComputerFolders(home, dotId));
}

describe("erasing a Bot's folder", () => {
  it("empties only that Bot's folders, in both places, and keeps the folders", async () => {
    const current = folderOf("a");
    const earlier = folderOf("a", "bot", "Chords");
    const other = folderOf("b");
    for (const folder of [current, earlier, other]) {
      await mkdir(join(folder, "work", "more"), { recursive: true });
      await writeFile(join(folder, "work", "more", "file.txt"), "x");
      await writeFile(join(folder, ".hidden"), "x");
    }
    await writeFile(join(home, "Bots", ".amble-bots"), "marker");
    await writeFile(join(home, "config.json"), "{}");

    await expect(erase("a")).resolves.toEqual({ removed: 8, remaining: 0 });

    expect(await readdir(current)).toEqual([]);
    expect(await readdir(earlier)).toEqual([]);
    expect((await readdir(other)).sort()).toEqual([".hidden", "work"]);
    expect(await readFile(join(home, "config.json"), "utf8")).toBe("{}");
    expect(await readFile(join(home, "Bots", ".amble-bots"), "utf8")).toBe("marker");
  });

  it("does nothing for a Bot that has no folder", async () => {
    await expect(erase("never-ran")).resolves.toEqual({ removed: 0, remaining: 0 });
    await expect(readdir(home)).resolves.toEqual([]);
  });

  it("removes a junction or folder link without touching what it points to", async () => {
    const folder = folderOf("a");
    await mkdir(join(folder, "sub"), { recursive: true });
    await linkFolder(outside, join(folder, "direct"));
    await linkFolder(outside, join(folder, "sub", "nested-link"));
    await linkFolder(root, join(folder, "up"));
    await linkFolder(folder, join(folder, "loop"));

    await expect(erase("a")).resolves.toMatchObject({ remaining: 0 });

    expect(await readdir(folder)).toEqual([]);
    await expectOutsideKept();
  });

  it("removes a link whose target is gone", async () => {
    const folder = folderOf("a");
    await mkdir(folder, { recursive: true });
    await mkdir(join(root, "gone"));
    await linkFolder(join(root, "gone"), join(folder, "dangling"));
    await removeTempDir(join(root, "gone"));

    await expect(erase("a")).resolves.toEqual({ removed: 1, remaining: 0 });
    expect(await readdir(folder)).toEqual([]);
  });

  it("removes a file link and a hard link but not the file outside", async (context) => {
    const folder = folderOf("a");
    await mkdir(folder, { recursive: true });
    await link(join(outside, "keep.txt"), join(folder, "hard.txt"));
    try {
      await symlink(join(outside, "keep.txt"), join(folder, "soft.txt"), "file");
    } catch (error) {
      // Windows needs a developer setting for file links.
      if ((error as NodeJS.ErrnoException).code !== "EPERM") throw error;
      context.annotate?.("file links are not permitted here; only the hard link was checked");
    }

    await expect(erase("a")).resolves.toMatchObject({ remaining: 0 });
    expect(await readdir(folder)).toEqual([]);
    await expectOutsideKept();
  });

  it("removes a read-only file", async () => {
    const folder = folderOf("a");
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "locked.txt"), "x");
    await chmod(join(folder, "locked.txt"), 0o444);

    await expect(erase("a")).resolves.toEqual({ removed: 1, remaining: 0 });
  });

  it.each([
    ["the Bot's folder", () => folderOf("a")],
    ["the Bots folder", () => join(home, "Bots")],
    ["the earlier parent folder", () => join(home, "bot")],
  ])("refuses when %s is itself a link, and removes nothing", async (_name, at) => {
    const real = folderOf("b", "bot-elsewhere");
    await mkdir(real, { recursive: true });
    await writeFile(join(outside, botWorkspaceName("a")), "not a folder of ours");
    // The other place also holds real work: it must survive the refusal too.
    const target = at();
    await mkdir(join(target, ".."), { recursive: true });
    await linkFolder(outside, target);

    await expect(erase("a")).rejects.toThrow("BOT_COMPUTER_ERASE_UNSAFE_FOLDER");
    expect(await readFile(join(outside, "keep.txt"), "utf8")).toBe("keep");
    expect(await readFile(join(outside, "nested", "deep.txt"), "utf8")).toBe("deep");
  });

  it("checks every folder before removing from any", async () => {
    const current = folderOf("a");
    await mkdir(current, { recursive: true });
    await writeFile(join(current, "work.txt"), "x");
    await mkdir(join(home, "bot", "Chords"), { recursive: true });
    await linkFolder(outside, folderOf("a", "bot", "Chords"));

    await expect(erase("a")).rejects.toBeInstanceOf(BotFolderUnsafeError);
    expect(await readdir(current)).toEqual(["work.txt"]);
    await expectOutsideKept();
  });

  it("refuses a folder swapped for a link after it was chosen", async () => {
    const folder = folderOf("a");
    await mkdir(folder, { recursive: true });
    const folders = await botComputerFolders(home, "a");
    await removeTempDir(folder);
    await linkFolder(outside, folder);

    await expect(emptyBotFolders(folders)).rejects.toBeInstanceOf(BotFolderUnsafeError);
    await expectOutsideKept();
  });

  it("works when the Amble folder is reached through a link", async () => {
    const folder = folderOf("a");
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "work.txt"), "x");
    await linkFolder(home, join(root, "linked-home"));

    const folders = await botComputerFolders(join(root, "linked-home"), "a");
    await expect(emptyBotFolders(folders)).resolves.toEqual({ removed: 1, remaining: 0 });
  });

  it("never takes a path from the Bot's id", async () => {
    await mkdir(folderOf("a"), { recursive: true });
    for (const dotId of ["..", ".", "../outside", "a/../b"]) {
      await expect(botComputerFolders(home, dotId)).resolves.toEqual([]);
    }
    await expectOutsideKept();
  });
});
