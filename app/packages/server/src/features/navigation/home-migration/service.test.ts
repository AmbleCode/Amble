import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { HomeMigrationError, migrateHome, type HomeMigrationReport } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];

async function fixture(): Promise<string> {
  const root = await createTempDir("amble-home-migration-", { cleanup: "manual" });
  roots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

async function writeJson(filePath: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(value, null, 2), "utf8");
}

interface SourceHomeInput {
  root: string;
  projects?: unknown[];
  workspaces?: unknown[];
  workspaceLabels?: unknown[];
  agents?: unknown[];
}

async function writeSourceHome(input: SourceHomeInput): Promise<void> {
  await writeJson(path.join(input.root, "projects", "projects.json"), input.projects ?? []);
  await writeJson(path.join(input.root, "projects", "workspaces.json"), input.workspaces ?? []);
  if (input.workspaceLabels) {
    await writeJson(
      path.join(input.root, "projects", "workspace-labels.json"),
      input.workspaceLabels,
    );
  }
  for (const agent of input.agents ?? []) {
    const record = agent as { id: string; cwd: string };
    const dirName = sanitizedProjectDir(record.cwd);
    await writeJson(path.join(input.root, "agents", dirName, `${record.id}.json`), record);
  }
}

function sanitizedProjectDir(cwd: string): string {
  const withoutRoot = cwd.replace(/^\//, "");
  return withoutRoot.replace(/\//g, "-");
}

function projectRecord(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    projectId: "prj_source",
    rootPath: "/repo/demo",
    kind: "git",
    displayName: "demo",
    projectKey: null,
    customName: null,
    customIconRevision: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    archivedAt: null,
    ...overrides,
  };
}

function workspaceRecord(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    workspaceId: "ws_source",
    projectId: "prj_source",
    cwd: "/repo/demo",
    kind: "local_checkout",
    displayName: "demo",
    title: "Main checkout",
    branch: null,
    worktreeRoot: "/repo/demo",
    baseBranch: null,
    isPaseoOwnedWorktree: false,
    mainRepoRoot: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    archivedAt: null,
    pinnedAt: null,
    labels: ["work"],
    ...overrides,
  };
}

function agentRecord(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "agent-1",
    provider: "claude",
    cwd: "/repo/demo",
    workspaceId: "ws_source",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    title: "Imported from previous app",
    labels: { team: "core" },
    persistence: { provider: "claude", sessionId: "session-1" },
    ...overrides,
  };
}

async function readTargetRecord(home: string, kind: "projects" | "workspaces"): Promise<unknown[]> {
  const raw = await readFile(path.join(home, "projects", `${kind}.json`), "utf8");
  return JSON.parse(raw) as unknown[];
}

async function runMigration(input: {
  sourceHome: string;
  targetHome: string;
  dryRun?: boolean;
}): Promise<HomeMigrationReport> {
  return migrateHome({
    sourceHome: input.sourceHome,
    targetHome: input.targetHome,
    logger: createTestLogger(),
    ...(input.dryRun === undefined ? {} : { dryRun: input.dryRun }),
  });
}

describe("migrateHome", () => {
  test("copies projects, workspaces and agents with remapped ownership", async () => {
    const source = await fixture();
    const target = await fixture();
    await writeSourceHome({
      root: source,
      projects: [projectRecord()],
      workspaces: [workspaceRecord()],
      agents: [agentRecord()],
    });

    const report = await runMigration({ sourceHome: source, targetHome: target });

    expect(report.dryRun).toBe(false);
    expect(report.projects).toEqual({ imported: 1, reused: 0 });
    expect(report.workspaces).toEqual({ imported: 1, reused: 0 });
    expect(report.agents).toEqual({ imported: 1, alreadyPresent: 0, skippedInternal: 0 });
    expect(report.failures).toEqual([]);

    const projects = (await readTargetRecord(target, "projects")) as Array<{
      projectId: string;
      rootPath: string;
    }>;
    const workspaces = (await readTargetRecord(target, "workspaces")) as Array<{
      workspaceId: string;
      projectId: string;
      cwd: string;
      title: string;
      labels: string[];
    }>;
    const agents = JSON.parse(
      await readFile(
        path.join(target, "agents", sanitizedProjectDir("/repo/demo"), "agent-1.json"),
        "utf8",
      ),
    ) as { workspaceId: string; labels: Record<string, string>; title: string };

    expect(projects).toHaveLength(1);
    expect(projects[0].projectId).not.toBe("prj_source");
    expect(workspaces[0].projectId).toBe(projects[0].projectId);
    expect(workspaces[0].title).toBe("Main checkout");
    expect(workspaces[0].labels).toEqual(["work"]);
    expect(agents.workspaceId).toBe(workspaces[0].workspaceId);
    expect(agents.title).toBe("Imported from previous app");
    expect(agents.labels).toEqual({ team: "core" });
  });

  test("reuses an existing target project and workspace instead of duplicating", async () => {
    const source = await fixture();
    const target = await fixture();
    await writeSourceHome({
      root: source,
      projects: [projectRecord()],
      workspaces: [workspaceRecord()],
      agents: [agentRecord()],
    });
    await writeJson(path.join(target, "projects", "projects.json"), [
      projectRecord({ projectId: "prj_target", displayName: "renamed locally" }),
    ]);
    await writeJson(path.join(target, "projects", "workspaces.json"), [
      workspaceRecord({ workspaceId: "ws_target" }),
    ]);
    const first = await runMigration({ sourceHome: source, targetHome: target });
    expect(first.projects).toEqual({ imported: 0, reused: 1 });
    expect(first.workspaces).toEqual({ imported: 0, reused: 1 });

    const workspaces = (await readTargetRecord(target, "workspaces")) as Array<{
      workspaceId: string;
      projectId: string;
    }>;
    expect(workspaces).toEqual([expect.objectContaining({ workspaceId: "ws_target" })]);
    const agents = JSON.parse(
      await readFile(
        path.join(target, "agents", sanitizedProjectDir("/repo/demo"), "agent-1.json"),
        "utf8",
      ),
    ) as { workspaceId: string };
    expect(agents.workspaceId).toBe("ws_target");
  });

  test("skips agents already imported by id or provider session and internal records", async () => {
    const source = await fixture();
    const target = await fixture();
    await writeSourceHome({
      root: source,
      projects: [projectRecord()],
      workspaces: [workspaceRecord()],
      agents: [
        agentRecord({
          id: "agent-imported",
          persistence: { provider: "claude", sessionId: "session-2" },
        }),
        agentRecord({ id: "agent-internal", internal: true }),
      ],
    });
    await writeJson(
      path.join(target, "agents", sanitizedProjectDir("/repo/demo"), "agent-existing.json"),
      {
        id: "agent-existing",
        provider: "claude",
        cwd: "/repo/demo",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        persistence: { provider: "claude", sessionId: "session-2" },
      },
    );

    const report = await runMigration({ sourceHome: source, targetHome: target });

    expect(report.agents).toEqual({ imported: 0, alreadyPresent: 1, skippedInternal: 1 });
    await expect(
      readFile(
        path.join(target, "agents", sanitizedProjectDir("/repo/demo"), "agent-imported.json"),
      ),
    ).rejects.toThrow();
  });

  test("merges workspace label definitions without disturbing existing colors", async () => {
    const source = await fixture();
    const target = await fixture();
    await writeSourceHome({
      root: source,
      projects: [projectRecord()],
      workspaces: [workspaceRecord()],
      workspaceLabels: [
        { name: "Work", color: "blue" },
        { name: "Urgent", color: "red" },
      ],
      agents: [agentRecord()],
    });
    await writeJson(path.join(target, "projects", "workspace-labels.json"), [
      { name: "work", color: "emerald" },
    ]);

    const report = await runMigration({ sourceHome: source, targetHome: target });

    expect(report.workspaceLabels).toEqual({ imported: 1, reused: 1 });
    const catalog = JSON.parse(
      await readFile(path.join(target, "projects", "workspace-labels.json"), "utf8"),
    ) as Array<{ name: string; color: string }>;
    expect(catalog).toEqual([
      { name: "work", color: "emerald" },
      { name: "Urgent", color: "red" },
    ]);
  });

  test("skips the label catalog while the target has a pending label transaction", async () => {
    const source = await fixture();
    const target = await fixture();
    await writeSourceHome({
      root: source,
      projects: [projectRecord()],
      workspaces: [workspaceRecord()],
      workspaceLabels: [{ name: "Work", color: "blue" }],
      agents: [agentRecord()],
    });
    await writeJson(path.join(target, "projects", "workspace-labels.transaction.json"), {
      phase: "prepared",
    });

    const report = await runMigration({ sourceHome: source, targetHome: target });

    expect(report.workspaceLabels).toEqual({ imported: 0, reused: 0 });
    expect(report.warnings.map((warning) => warning.id)).toContain("workspace-labels");
    await expect(
      readFile(path.join(target, "projects", "workspace-labels.json"), "utf8"),
    ).rejects.toThrow();
  });

  test("dry run reports the plan without writing", async () => {
    const source = await fixture();
    const target = await fixture();
    await writeSourceHome({
      root: source,
      projects: [projectRecord()],
      workspaces: [workspaceRecord()],
      agents: [agentRecord()],
    });

    const report = await runMigration({ sourceHome: source, targetHome: target, dryRun: true });

    expect(report.projects).toEqual({ imported: 1, reused: 0 });
    expect(report.agents.imported).toBe(1);
    await expect(readTargetRecord(target, "projects")).rejects.toThrow();
    await expect(readFile(path.join(target, "agents"))).rejects.toThrow();
  });

  test("records a workspace whose project is missing and un-owns its agents with a warning", async () => {
    const source = await fixture();
    const target = await fixture();
    await writeSourceHome({
      root: source,
      projects: [projectRecord()],
      workspaces: [workspaceRecord({ projectId: "prj_missing" })],
      agents: [agentRecord({ workspaceId: "ws_source" })],
    });

    const report = await runMigration({ sourceHome: source, targetHome: target });

    expect(report.workspaces).toEqual({ imported: 0, reused: 0 });
    expect(report.failures).toEqual([
      expect.objectContaining({ kind: "workspace", id: "ws_source" }),
    ]);
    const agents = JSON.parse(
      await readFile(
        path.join(target, "agents", sanitizedProjectDir("/repo/demo"), "agent-1.json"),
        "utf8",
      ),
    ) as { workspaceId?: string };
    expect(agents.workspaceId).toBeUndefined();
    expect(report.warnings.map((warning) => warning.id)).toContain("agent-1");
  });

  test("rejects the same home and a source without records", async () => {
    const home = await fixture();
    await expect(runMigration({ sourceHome: home, targetHome: home })).rejects.toBeInstanceOf(
      HomeMigrationError,
    );

    const empty = await fixture();
    await expect(runMigration({ sourceHome: empty, targetHome: home })).rejects.toThrow(
      /no agents or projects/,
    );
  });
});
