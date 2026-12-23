import { mkdir, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import type {
  PersistedProjectRecord,
  PersistedWorkspaceRecord,
} from "../../../server/workspace-registry.js";
import {
  assertNotBotsHomeProject,
  botsHomeProject,
  isBotsHomeProject,
  nameBotsHomeProjects,
  nameBotsHomeProjectsAtStartup,
} from "./bots-home-project.js";
import { createAmbleWorkspaceProvisioning } from "./chat-bot-workspaces.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

let home: string;
beforeEach(async () => {
  home = await realpath(await createTempDir("bots-home-", { cleanup: "manual" }));
  await mkdir(join(home, "bot", "Chords"), { recursive: true });
});
afterEach(async () => {
  await removeTempDir(home);
});

const record = (projectId: string, rootPath: string, customName: string | null = null) =>
  ({
    projectId,
    rootPath,
    customName,
    displayName: "Chords",
    archivedAt: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
  }) as PersistedProjectRecord;

function registry(rows: PersistedProjectRecord[]) {
  const saved = new Map(rows.map((row) => [row.projectId, row]));
  return {
    saved,
    list: async () => [...saved.values()],
    get: async (id: string) => saved.get(id) ?? null,
    update: async (id: string, change: (row: PersistedProjectRecord) => PersistedProjectRecord) => {
      const next = change(saved.get(id)!);
      saved.set(id, next);
      return next;
    },
  };
}

test("names the saved Bots storage project without moving it or touching other projects", async () => {
  const storage = join(home, "bot", "Chords");
  const projects = registry([record("bots", storage), record("own", join(home, "site"))]);
  await nameBotsHomeProjects(home, projects);
  expect(projects.saved.get("bots")).toMatchObject({
    projectId: "bots",
    rootPath: storage,
    displayName: "Chords",
    customName: "Bots",
  });
  expect(projects.saved.get("own")?.customName).toBeNull();
});

test("keeps a name the person chose", async () => {
  const projects = registry([record("bots", join(home, "bot", "Chords"), "My helpers")]);
  await nameBotsHomeProjects(home, projects);
  expect(projects.saved.get("bots")?.customName).toBe("My helpers");
});

test("refuses project changes on Bots storage only", async () => {
  const projects = registry([
    record("bots", join(home, "bot", "Chords")),
    record("own", join(home, "site")),
  ]);
  expect(isBotsHomeProject(home, projects.saved.get("bots")!)).toBe(true);
  await expect(assertNotBotsHomeProject(home, projects, "bots")).rejects.toThrow(
    "Project not found",
  );
  await expect(assertNotBotsHomeProject(home, projects, "own")).resolves.toBeUndefined();
  await expect(assertNotBotsHomeProject(home, projects, "missing")).resolves.toBeUndefined();
});

test("a name that cannot be saved is reported and does not stop startup", async () => {
  const warnings: object[] = [];
  await nameBotsHomeProjectsAtStartup(
    home,
    {
      list: async () => [record("bots", join(home, "bot", "Chords"))],
      update: async () => {
        throw new Error("disk full");
      },
    },
    { warn: (details) => warnings.push(details) },
  );
  expect(warnings).toEqual([expect.objectContaining({ code: "BOTS_PROJECT_NAME_FAILED" })]);
});

test("one saved project holds Bot folders old and new", async () => {
  const earlier = record("earlier", join(home, "bot", "Chords"));
  expect(await botsHomeProject(home, registry([]))).toBeNull();
  expect((await botsHomeProject(home, registry([earlier])))?.projectId).toBe("earlier");
  await mkdir(join(home, "Bots"));
  await writeFile(join(home, "Bots", ".amble-bots"), "");
  const current = record("current", join(home, "Bots"));
  expect((await botsHomeProject(home, registry([earlier, current])))?.projectId).toBe("current");
});

test("a new Bot on a computer with earlier Bots joins their project, in the new folder", async () => {
  const projects = registry([record("earlier", join(home, "bot", "Chords"))]);
  const created: PersistedWorkspaceRecord[] = [];
  const provisioning = createAmbleWorkspaceProvisioning({
    workspaceGitService: { getCheckout: async () => ({ isGit: false }) as never },
    workspaceRegistry: { listAll: async () => created } as never,
    projectRegistry: projects as never,
    findOrCreateProjectForDirectory: async () => {
      throw new Error("a second Bots project must not be made");
    },
    ensureWorkspaceRecordUnarchived: async (workspace) => workspace,
    createWorkspaceForDirectory: async (cwd, _title, projectId, context) => {
      const workspace = { cwd, projectId, background: context?.background } as never;
      created.push(workspace);
      return workspace;
    },
  });
  const workspace = await provisioning.createBotWorkspace(home, "demo");
  expect(workspace.cwd.startsWith(join(home, "Bots", "bot-"))).toBe(true);
  expect(workspace).toMatchObject({ projectId: "earlier", background: true });
  expect(projects.saved.get("earlier")?.customName).toBe("Bots");
});
