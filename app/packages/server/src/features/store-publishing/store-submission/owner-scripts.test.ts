import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  createOwnerPublishScripts,
  createOwnerScriptReader,
  createOwnerScriptStore,
  emptyOwnerPublishConfig,
  formatPublishCommand,
  resolvePublishProjectRoot,
  type OwnerPublishConfig,
} from "./owner-scripts.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let base: string;
let home: string;
let project: string;
let worktree: string;
let other: string;

beforeEach(() => {
  base = createTempDirSync("amble-owner-scripts-", { cleanup: "manual" });
  [home, project, worktree, other] = ["home", "project", "worktree", "other"].map((name) => {
    const path = join(base, name);
    mkdirSync(path);
    return path;
  }) as [string, string, string, string];
});
afterEach(() => removeTempDirSync(base));

const script = {
  id: "ship",
  label: "Ship",
  program: "node",
  args: ["ship.mjs"],
  desktop: false,
  pin: null,
};
const addScript = (config: OwnerPublishConfig) => ({ ...config, scripts: [script] });

function access(isOwner: () => boolean) {
  return createOwnerPublishScripts({
    home,
    projects: async () => [
      { projectId: "a", rootPath: project },
      { projectId: "b", rootPath: other },
    ],
    workspaces: async () => [{ projectId: "a", cwd: worktree }],
    isOwner,
  });
}

test("saves under the daemon home, per project, shared with that project's worktrees", async () => {
  await access(() => true).update(project, addScript);
  expect(readdirSync(project)).toEqual([]);
  expect(readdirSync(join(home, "publish-scripts"))).toHaveLength(1);
  const reader = createOwnerScriptReader(
    home,
    { list: async () => [{ projectId: "a", rootPath: project }] },
    { listAll: async () => [{ projectId: "a", cwd: worktree }] },
  );
  expect((await reader(worktree)).scripts).toEqual([script]);
  expect((await access(() => true).read(other)).scripts).toEqual([]);
});

test("a connection that is not an Owner cannot write", async () => {
  await expect(access(() => false).update(project, addScript)).rejects.toMatchObject({
    code: "STORE_SCRIPT_OWNER_REQUIRED",
  });
  expect(() => readdirSync(join(home, "publish-scripts"))).toThrow();
});

test("authority withdrawn while resolving the project prevents the write", async () => {
  let checks = 0;
  await expect(access(() => ++checks === 1).update(project, addScript)).rejects.toMatchObject({
    code: "STORE_SCRIPT_OWNER_REQUIRED",
  });
  expect((await access(() => true).read(project)).scripts).toEqual([]);
});

test("a damaged saved file fails closed instead of reading as empty", async () => {
  const directory = join(home, "publish-scripts");
  const store = createOwnerScriptStore(directory);
  await store.write(project, { ...emptyOwnerPublishConfig(), scripts: [script] });
  writeFileSync(join(directory, readdirSync(directory)[0]!), "{broken");
  await expect(store.read(project)).rejects.toThrow(/could not be read/);
});

test("a folder maps to its registered project, never to anything the folder claims", () => {
  const projects = [{ projectId: "a", rootPath: project }];
  const workspaces = [{ projectId: "a", cwd: worktree }];
  const nested = join(worktree, "apps");
  mkdirSync(nested);
  expect(resolvePublishProjectRoot(nested, projects, workspaces)).toBe(project);
  expect(resolvePublishProjectRoot(other, projects, workspaces)).toBe(other);
});

test("the reviewed command line keeps arguments distinct", () => {
  expect(formatPublishCommand("node", ["a b", 'say "hi"', "", `"'`])).toBe(
    `node "a b" 'say "hi"' "" ""'"'"'"`,
  );
});
