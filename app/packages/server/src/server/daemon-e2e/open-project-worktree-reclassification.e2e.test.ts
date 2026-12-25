// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { execSync } from "node:child_process";
import { realpathSync, writeFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";

import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestAmbleDaemon, type TestAmbleDaemon } from "../test-utils/amble-daemon.js";
import {
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
  type PersistedProjectRecord,
  type PersistedWorkspaceRecord,
} from "../workspace-registry.js";
import { createTempDirSync, removeTempDir } from "../../test-utils/temp-dir.js";

const cleanupPaths = new Set<string>();
const cleanupDaemons = new Set<TestAmbleDaemon>();
const cleanupClients = new Set<DaemonClient>();

afterEach(async () => {
  await Promise.all(Array.from(cleanupClients, (client) => client.close().catch(() => undefined)));
  cleanupClients.clear();
  await Promise.all(Array.from(cleanupDaemons, (daemon) => daemon.close().catch(() => undefined)));
  cleanupDaemons.clear();
  await Promise.all(Array.from(cleanupPaths, (target) => removeTempDir(target)));
  cleanupPaths.clear();
});

test("openProject preserves a worktree's exact-root project without rehoming it", async () => {
  const previousSupervised = process.env.AMBLE_SUPERVISED;
  process.env.AMBLE_SUPERVISED = "0";
  try {
    const repoRoot = realpathSync(
      createTempDirSync("amble-open-project-repo-", { cleanup: "manual" }),
    );
    const worktreeRoot = realpathSync(
      createTempDirSync("amble-open-project-worktree-", { cleanup: "manual" }),
    );
    const ambleHomeRoot = realpathSync(
      createTempDirSync("amble-open-project-home-", { cleanup: "manual" }),
    );
    cleanupPaths.add(repoRoot);
    cleanupPaths.add(worktreeRoot);
    cleanupPaths.add(ambleHomeRoot);

    execSync("git init -b main", { cwd: repoRoot, stdio: "pipe" });
    execSync('git config user.email "test@getpaseo.dev"', { cwd: repoRoot, stdio: "pipe" });
    execSync('git config user.name "Amble Test"', { cwd: repoRoot, stdio: "pipe" });
    writeFileSync(path.join(repoRoot, "README.md"), "# repo\n", "utf8");
    execSync("git add README.md", { cwd: repoRoot, stdio: "pipe" });
    execSync('git -c commit.gpgSign=false commit -m "initial"', { cwd: repoRoot, stdio: "pipe" });
    execSync("git branch feature/desktop-daemon-settings", { cwd: repoRoot, stdio: "pipe" });
    execSync(`git worktree add ${JSON.stringify(worktreeRoot)} feature/desktop-daemon-settings`, {
      cwd: repoRoot,
      stdio: "pipe",
    });

    const ambleHome = path.join(ambleHomeRoot, ".amble");
    const projectsPath = path.join(ambleHome, "projects", "projects.json");
    // Seeded as the previous registry file; the daemon migrates it and then only writes v2.
    const workspacesPath = path.join(ambleHome, "projects", "workspaces.json");
    const persistedWorkspacesPath = path.join(ambleHome, "projects", "workspaces.v2.json");
    const timestamp = "2026-04-24T09:46:43.146Z";

    await mkdir(path.dirname(projectsPath), { recursive: true });
    await writeRegistry(projectsPath, [
      createPersistedProjectRecord({
        projectId: repoRoot,
        rootPath: repoRoot,
        kind: "git",
        displayName: "repo",
        createdAt: timestamp,
        updatedAt: timestamp,
      }),
      createPersistedProjectRecord({
        projectId: worktreeRoot,
        rootPath: worktreeRoot,
        kind: "non_git",
        displayName: "desktop-daemon-settings",
        createdAt: timestamp,
        updatedAt: timestamp,
      }),
    ]);
    await writeRegistry(workspacesPath, [
      createPersistedWorkspaceRecord({
        workspaceId: repoRoot,
        projectId: repoRoot,
        cwd: repoRoot,
        kind: "local_checkout",
        displayName: "main",
        createdAt: timestamp,
        updatedAt: timestamp,
      }),
      createPersistedWorkspaceRecord({
        workspaceId: worktreeRoot,
        projectId: worktreeRoot,
        cwd: worktreeRoot,
        kind: "directory",
        displayName: "desktop-daemon-settings",
        createdAt: timestamp,
        updatedAt: timestamp,
      }),
    ]);

    const daemon = await createTestAmbleDaemon({ ambleHomeRoot, cleanup: false });
    cleanupDaemons.add(daemon);
    const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
    cleanupClients.add(client);
    await client.connect();
    await client.fetchAgents({ subscribe: {} });

    const response = await client.openProject(worktreeRoot);
    const persistedProjects = await readRegistry<PersistedProjectRecord>(projectsPath);
    const persistedWorkspaces =
      await readRegistry<PersistedWorkspaceRecord>(persistedWorkspacesPath);

    expect(response.error).toBeNull();
    expect(response.workspace?.projectId).toBe(worktreeRoot);
    expect(persistedProjects.find((project) => project.projectId === repoRoot)?.rootPath).toBe(
      repoRoot,
    );
    expect(
      persistedWorkspaces.find((workspace) => workspace.workspaceId === worktreeRoot)?.projectId,
    ).toBe(worktreeRoot);
  } finally {
    process.env.AMBLE_SUPERVISED = previousSupervised;
  }
}, 30_000);

async function writeRegistry(
  filePath: string,
  records: PersistedProjectRecord[] | PersistedWorkspaceRecord[],
): Promise<void> {
  await writeFile(filePath, JSON.stringify(records, null, 2), "utf8");
}

async function readRegistry<TRecord>(filePath: string): Promise<TRecord[]> {
  return JSON.parse(await readFile(filePath, "utf8")) as TRecord[];
}
