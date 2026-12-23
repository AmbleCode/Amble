import { mkdir, readdir, stat, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { provisionChatDirectory } from "./chat-directory.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});
async function fixture() {
  const root = await createTempDir("amble-chat-test-", { cleanup: "manual" });
  roots.push(root);
  return root;
}
test("chat requests reuse the named directory and retain its files", async () => {
  const root = await fixture();
  const first = await provisionChatDirectory(
    root,
    async (cwd) => cwd,
    async () => false,
  );
  await writeFile(join(first, "draft"), "preserve");
  const second = await provisionChatDirectory(
    root,
    async (cwd) => cwd,
    async () => false,
  );
  expect(first).toBe(second);
  expect(await readdir(first)).toEqual(["draft"]);
  expect(first).toBe(join(root, "chat-workspaces", "Chats"));
  if (process.platform !== "win32") expect((await stat(first)).mode & 0o777).toBe(0o700);
});
test("failed provisioning removes only its new empty unregistered directory", async () => {
  const root = await fixture();
  await expect(
    provisionChatDirectory(
      root,
      async () => {
        throw new Error("failed");
      },
      async () => false,
    ),
  ).rejects.toThrow("failed");
  expect(await readdir(join(root, "chat-workspaces"))).toEqual([]);
  await expect(
    provisionChatDirectory(
      root,
      async () => {
        throw new Error("registered");
      },
      async () => true,
    ),
  ).rejects.toThrow("registered");
  expect(await readdir(join(root, "chat-workspaces"))).toHaveLength(1);
  await expect(
    provisionChatDirectory(
      root,
      async (cwd) => {
        await writeFile(join(cwd, "draft"), "preserve");
        throw new Error("nonempty");
      },
      async () => false,
    ),
  ).rejects.toThrow("nonempty");
  expect(await readdir(join(root, "chat-workspaces"))).toEqual(["Chats"]);
});
test("failed provisioning preserves a new nonempty directory and a pre-existing empty one", async () => {
  for (const preexisting of [false, true]) {
    const root = await fixture();
    const chats = join(root, "chat-workspaces", "Chats");
    if (preexisting) await mkdir(chats, { recursive: true });
    await expect(
      provisionChatDirectory(
        root,
        async (cwd) => {
          if (!preexisting) await writeFile(join(cwd, "draft"), "preserve");
          throw new Error("failed");
        },
        async () => false,
      ),
    ).rejects.toThrow("failed");
    expect((await stat(chats)).isDirectory()).toBe(true);
  }
});
test("a linked Chats directory is rejected without touching its target", async () => {
  const root = await fixture();
  const outside = await fixture();
  await mkdir(join(root, "chat-workspaces"));
  await symlink(
    outside,
    join(root, "chat-workspaces", "Chats"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(
    provisionChatDirectory(
      root,
      async (cwd) => cwd,
      async () => false,
    ),
  ).rejects.toThrow("CHAT_WORKSPACE_CREATE_FAILED");
  expect(await readdir(outside)).toEqual([]);
});
test("relative data roots and linked allocation parents fail closed", async () => {
  await expect(
    provisionChatDirectory(
      "relative",
      async (cwd) => cwd,
      async () => false,
    ),
  ).rejects.toThrow("CHAT_WORKSPACE_CREATE_FAILED");
  const root = await fixture();
  const outside = await fixture();
  await symlink(
    outside,
    join(root, "chat-workspaces"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(
    provisionChatDirectory(
      root,
      async (cwd) => cwd,
      async () => false,
    ),
  ).rejects.toThrow("CHAT_WORKSPACE_CREATE_FAILED");
  expect(await readdir(outside)).toEqual([]);
});
