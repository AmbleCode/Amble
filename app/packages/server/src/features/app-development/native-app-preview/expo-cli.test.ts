import { mkdir, realpath, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { resolveExpoCli } from "./expo-cli.js";
import { inspectExpoProject as inspectPreview } from "./expo-driver.js";
import { inspectExpoProject as inspectSetup } from "./expo-project.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => Promise.all(roots.splice(0).map((root) => removeTempDir(root))));

async function temporary() {
  const directory = await realpath(await createTempDir("amble-expo-cli-", { cleanup: "manual" }));
  roots.push(directory);
  return directory;
}
async function installExpo(directory: string) {
  const expo = path.join(directory, "node_modules", "expo");
  await mkdir(path.join(expo, "bin"), { recursive: true });
  await writeFile(path.join(expo, "package.json"), "{}");
  await writeFile(path.join(expo, "bin", "cli"), "// installed CLI");
  return path.join(expo, "bin", "cli");
}
/** repository/app/packages/app, the npm workspace layout with expo hoisted to repository/app. */
async function monorepo(options: { repository: boolean }) {
  const repository = await temporary();
  if (options.repository) await mkdir(path.join(repository, ".git"));
  const workspace = path.join(repository, "app");
  const root = path.join(workspace, "packages", "app");
  await mkdir(root, { recursive: true });
  await writeFile(path.join(workspace, "package.json"), '{"workspaces":["packages/*"]}');
  await writeFile(path.join(root, "package.json"), '{"dependencies":{"expo":"~55.0.0"}}');
  const input = { root, signal: new AbortController().signal, authorize: () => true };
  return { repository, workspace, root, input };
}

test.each([true, false])(
  "finds a CLI hoisted to the workspace root (repository: %s)",
  async (repository) => {
    const f = await monorepo({ repository });
    const cli = await installExpo(f.workspace);
    expect(await inspectPreview(f.input)).toMatchObject({ cli });
    expect(await inspectSetup(f.input, "darwin")).toMatchObject({ cliReady: true });
  },
);
test("prefers the nearest install and ignores a folder that is not a package", async () => {
  const f = await monorepo({ repository: true });
  const hoisted = await installExpo(f.workspace);
  await mkdir(path.join(f.root, "node_modules", "expo", "bin"), { recursive: true });
  await writeFile(path.join(f.root, "node_modules", "expo", "bin", "cli"), "// stub");
  expect(await resolveExpoCli(f.input)).toBe(hoisted);
  const local = await installExpo(f.root);
  expect(await resolveExpoCli(f.input)).toBe(local);
});
test("never leaves the repository, by walking up or through a link", async () => {
  const outside = await temporary();
  await installExpo(outside);
  const repository = path.join(outside, "repository");
  await mkdir(path.join(repository, ".git"), { recursive: true });
  const input = { root: repository, authorize: () => true };
  expect(await resolveExpoCli(input)).toBeNull();
  await mkdir(path.join(repository, "node_modules"));
  // A junction needs no privilege on Windows; other hosts ignore the type.
  await symlink(
    path.join(outside, "node_modules", "expo"),
    path.join(repository, "node_modules", "expo"),
    "junction",
  );
  expect(await resolveExpoCli(input)).toBeNull();
});
test("a project outside any repository or workspace stays in its own root", async () => {
  const parent = await temporary();
  await installExpo(parent);
  const root = path.join(parent, "project");
  await mkdir(root);
  expect(await resolveExpoCli({ root, authorize: () => true })).toBeNull();
});
test("follows a linked package store that stays inside the repository", async () => {
  const f = await monorepo({ repository: true });
  const store = path.join(f.workspace, "node_modules", ".store");
  const cli = await installExpo(store);
  await symlink(
    path.join(store, "node_modules", "expo"),
    path.join(f.workspace, "node_modules", "expo"),
    "junction",
  );
  expect(await resolveExpoCli(f.input)).toBe(cli);
});
test("revoked authority resolves nothing", async () => {
  const f = await monorepo({ repository: true });
  await installExpo(f.workspace);
  expect(await resolveExpoCli({ ...f.input, authorize: () => false })).toBeNull();
});
