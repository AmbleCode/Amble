import { lstat, mkdir, mkdtemp, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  BOTS_FOLDER_MARKER,
  isBotProjectRoot,
  provisionBotWorkspaceDirectory,
  botWorkspaceName,
} from "./song-bot-directory.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function fixture() {
  const root = await realpath(await mkdtemp(join(tmpdir(), "amble-song-bot-test-")));
  roots.push(root);
  return root;
}
const linkType = process.platform === "win32" ? "junction" : "dir";
const nobody = async () => false;
const provision = (
  root: string,
  dotId: string,
  registered: (cwd: string) => Promise<boolean> = nobody,
  report?: (folder: string) => void,
) => provisionBotWorkspaceDirectory(root, dotId, async (cwd) => cwd, registered, report);

test("each new bot gets its own folder under Bots and keeps its files", async () => {
  const root = await fixture();
  const first = await provision(root, "song-one");
  await writeFile(join(first, "draft"), "preserve");
  const again = await provision(root, "song-one");
  const other = await provision(root, "song-two");
  expect(again).toBe(first);
  expect(first).toBe(join(root, "Bots", botWorkspaceName("song-one")));
  expect(other).toBe(join(root, "Bots", botWorkspaceName("song-two")));
  expect(await readdir(first)).toEqual(["draft"]);
  expect((await lstat(join(root, "Bots", BOTS_FOLDER_MARKER))).isFile()).toBe(true);
});

test("a bot with a folder in the earlier place keeps it, and new bots do not join it", async () => {
  const root = await fixture();
  const earlier = join(root, "song", "Chords", botWorkspaceName("song-old"));
  await mkdir(earlier, { recursive: true });
  await writeFile(join(earlier, "draft"), "preserve");
  expect(await provision(root, "song-old")).toBe(earlier);
  expect(await readdir(earlier)).toEqual(["draft"]);
  expect(await provision(root, "song-new")).toBe(join(root, "Bots", botWorkspaceName("song-new")));
});

test("a bot registered in the earlier place stays there even if its folder is gone", async () => {
  const root = await fixture();
  const earlier = join(root, "song", "Chords", botWorkspaceName("song-old"));
  expect(await provision(root, "song-old", async (cwd) => cwd === earlier)).toBe(earlier);
});

test("a bot that has both folders uses the newer one", async () => {
  const root = await fixture();
  const first = await provision(root, "song-one");
  await mkdir(join(root, "song", "Chords", botWorkspaceName("song-one")), { recursive: true });
  expect(await provision(root, "song-one")).toBe(first);
});

test("a copy no record points at does not take over from the saved earlier folder", async () => {
  const root = await fixture();
  const leftover = await provision(root, "song-one");
  const earlier = join(root, "song", "Chords", botWorkspaceName("song-one"));
  await mkdir(earlier, { recursive: true });
  expect(await provision(root, "song-one", async (cwd) => cwd === earlier)).toBe(earlier);
  expect((await lstat(leftover)).isDirectory()).toBe(true);
});

test("a Bots folder that holds someone else's files is left alone", async () => {
  const root = await fixture();
  await mkdir(join(root, "Bots"));
  await writeFile(join(root, "Bots", "mine.txt"), "mine");
  const reported: string[] = [];
  const cwd = await provision(root, "song-one", nobody, (folder) => reported.push(folder));
  expect(cwd).toBe(join(root, "song", "Chords", botWorkspaceName("song-one")));
  expect(reported).toEqual([join(root, "Bots")]);
  expect(await readdir(join(root, "Bots"))).toEqual(["mine.txt"]);
  expect(isBotProjectRoot(root, join(root, "Bots"))).toBe(false);
});

test("an empty Bots folder opened by someone as a project is left alone", async () => {
  const root = await fixture();
  await mkdir(join(root, "Bots"));
  const cwd = await provision(root, "song-one", async (path) => path === join(root, "Bots"));
  expect(cwd).toBe(join(root, "song", "Chords", botWorkspaceName("song-one")));
  expect(await readdir(join(root, "Bots"))).toEqual([]);
});

test("a file, a link or another spelling in the place of Bots is never used", async () => {
  const asFile = await fixture();
  await writeFile(join(asFile, "Bots"), "mine");
  expect(await provision(asFile, "song-one")).toContain(join("song", "Chords"));

  const linked = await fixture();
  const outside = await fixture();
  await symlink(outside, join(linked, "Bots"), linkType);
  expect(await provision(linked, "song-one")).toContain(join("song", "Chords"));
  expect(await readdir(outside)).toEqual([]);
});

test("a lower-case bots folder is not taken over where names ignore case", async (context) => {
  const root = await fixture();
  await mkdir(join(root, "bots"));
  await writeFile(join(root, "bots", "mine.txt"), "mine");
  const sameFolder = await lstat(join(root, "Bots")).then(
    () => true,
    () => false,
  );
  if (!sameFolder) context.skip();
  expect(await provision(root, "song-one")).toContain(join("song", "Chords"));
  expect(await readdir(join(root, "bots"))).toEqual(["mine.txt"]);
});

test("dot identifiers cannot escape the host allocation root", async () => {
  const root = await fixture();
  const name = botWorkspaceName("../../outside:dot");
  expect(name).toMatch(/^bot-[a-f0-9]{40}$/);
  const cwd = await provision(root, "../../outside:dot");
  expect(cwd).toBe(join(root, "Bots", name));
});

test("relative data roots and linked earlier folders fail closed", async () => {
  await expect(provision("relative", "song-one")).rejects.toThrow(
    "SONG_BOT_WORKSPACE_CREATE_FAILED",
  );
  const root = await fixture();
  const outside = await fixture();
  await mkdir(join(outside, "Chords", botWorkspaceName("song-one")), { recursive: true });
  await symlink(outside, join(root, "song"), linkType);
  await expect(provision(root, "song-one")).rejects.toThrow("SONG_BOT_WORKSPACE_CREATE_FAILED");
});

test("only Bot storage is a host-internal project root", async () => {
  const root = await fixture();
  const earlier = join(root, "song", "Chords");
  expect(isBotProjectRoot(root, earlier)).toBe(true);
  expect(isBotProjectRoot(root, join(earlier, botWorkspaceName("song-one")))).toBe(true);
  expect(isBotProjectRoot(root, join(root, "song", "Chords2"))).toBe(false);
  expect(isBotProjectRoot(root, join(root, "song"))).toBe(false);
  expect(isBotProjectRoot(root, join(root, "project"))).toBe(false);
  // Before Amble makes it, a folder called Bots is anyone's.
  expect(isBotProjectRoot(root, join(root, "Bots"))).toBe(false);
  await provision(root, "song-one");
  expect(isBotProjectRoot(root, join(root, "Bots"))).toBe(true);
  expect(isBotProjectRoot(root, join(root, "Bots", botWorkspaceName("song-one")))).toBe(true);
  expect(isBotProjectRoot(root, join(root, "Bots", "my-app"))).toBe(false);
  expect(isBotProjectRoot(root, join(root, "Bots2"))).toBe(false);
});

test("failed provisioning keeps a registered or nonempty directory and removes only its own empty one", async () => {
  const root = await fixture();
  const folder = join(root, "Bots");
  const botFolders = async () =>
    (await readdir(folder)).filter((entry) => entry !== BOTS_FOLDER_MARKER).sort();
  const failing = (dotId: string, message: string, registered = nobody) =>
    provisionBotWorkspaceDirectory(
      root,
      dotId,
      async (cwd) => {
        if (message === "nonempty") await writeFile(join(cwd, "draft"), "preserve");
        throw new Error(message);
      },
      registered,
    );
  await expect(failing("song-one", "failed")).rejects.toThrow("failed");
  expect(await botFolders()).toEqual([]);
  await expect(failing("song-two", "registered", async () => true)).rejects.toThrow("registered");
  expect(await botFolders()).toHaveLength(1);
  await mkdir(join(folder, botWorkspaceName("song-three")));
  await expect(failing("song-three", "nonempty")).rejects.toThrow("nonempty");
  expect(await botFolders()).toEqual(
    [botWorkspaceName("song-two"), botWorkspaceName("song-three")].sort(),
  );
});
