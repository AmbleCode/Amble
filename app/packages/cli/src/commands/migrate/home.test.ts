import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { HomeMigrationReport } from "@getpaseo/server/home-migration";
import { runMigrateHomeCommand, type MigrateHomeOptions } from "./home.js";

const daemonControl = vi.hoisted(() => ({
  readDaemonInstance: vi.fn(async (): Promise<{ pid: number } | null> => null),
  acquirePidLock: vi.fn(async () => undefined),
  releasePidLock: vi.fn(async () => undefined),
}));

vi.mock("@getpaseo/server/daemon-control", () => ({
  ...daemonControl,
  resolvePaseoHome: (env?: NodeJS.ProcessEnv) => env?.AMBLE_HOME ?? "/tmp/default-home",
}));

vi.mock("@getpaseo/server/logger", () => ({
  createStderrLogger: () => {
    const logger: Record<string, unknown> = {};
    logger.child = () => logger;
    logger.info = () => undefined;
    logger.warn = () => undefined;
    logger.error = () => undefined;
    logger.debug = () => undefined;
    return logger;
  },
}));

const roots: string[] = [];

async function fixture(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-cli-migrate-"));
  roots.push(root);
  return root;
}

afterEach(async () => {
  vi.clearAllMocks();
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function writeJson(filePath: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(value, null, 2), "utf8");
}

const PROJECT_DIR = "repo-demo";

async function writeSourceHome(root: string): Promise<void> {
  await writeJson(path.join(root, "projects", "projects.json"), [
    {
      projectId: "prj_source",
      rootPath: "/repo/demo",
      kind: "git",
      displayName: "demo",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
      archivedAt: null,
    },
  ]);
  await writeJson(path.join(root, "projects", "workspaces.json"), [
    {
      workspaceId: "ws_source",
      projectId: "prj_source",
      cwd: "/repo/demo",
      kind: "local_checkout",
      displayName: "demo",
      title: "Main checkout",
      worktreeRoot: "/repo/demo",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
      archivedAt: null,
    },
  ]);
  await writeJson(path.join(root, "agents", PROJECT_DIR, "agent-1.json"), {
    id: "agent-1",
    provider: "claude",
    cwd: "/repo/demo",
    workspaceId: "ws_source",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    persistence: { provider: "claude", sessionId: "session-1" },
  });
}

function options(input: { from?: string; home?: string; dryRun?: boolean }): MigrateHomeOptions {
  return {
    daemonTarget: { kind: "instance", home: input.home ?? "/tmp/target-home" },
    ...input,
  } as MigrateHomeOptions;
}

describe("runMigrateHomeCommand", () => {
  test("migrates the source home into --home and reports counts", async () => {
    const source = await fixture();
    const target = await fixture();
    await writeSourceHome(source);

    const result = await runMigrateHomeCommand(
      options({ from: source, home: target }),
      {} as never,
    );

    const report = result.data as HomeMigrationReport;
    expect(report.sourceHome).toBe(source);
    expect(report.targetHome).toBe(target);
    expect(report.agents.imported).toBe(1);
    expect(daemonControl.readDaemonInstance).toHaveBeenCalledWith(target);
    expect(daemonControl.acquirePidLock).toHaveBeenCalledWith(target, null, {
      ownerPid: process.pid,
    });
    expect(daemonControl.releasePidLock).toHaveBeenCalledWith(target, { ownerPid: process.pid });
    const agent = JSON.parse(
      await readFile(path.join(target, "agents", PROJECT_DIR, "agent-1.json"), "utf8"),
    ) as { title: string | null; workspaceId: string };
    expect(agent.workspaceId).toBeDefined();
  });

  test("dry run writes nothing and does not take the lock", async () => {
    const source = await fixture();
    const target = await fixture();
    await writeSourceHome(source);

    const result = await runMigrateHomeCommand(
      options({ from: source, home: target, dryRun: true }),
      {} as never,
    );

    expect((result.data as HomeMigrationReport).dryRun).toBe(true);
    expect(daemonControl.acquirePidLock).not.toHaveBeenCalled();
    await expect(
      readFile(path.join(target, "agents", PROJECT_DIR, "agent-1.json")),
    ).rejects.toThrow();
  });

  test("refuses a running daemon on the target home", async () => {
    const source = await fixture();
    const target = await fixture();
    await writeSourceHome(source);
    daemonControl.readDaemonInstance.mockResolvedValueOnce({ pid: 4242 });

    await expect(
      runMigrateHomeCommand(options({ from: source, home: target }), {} as never),
    ).rejects.toEqual(expect.objectContaining({ code: "DAEMON_RUNNING" }));
    expect(daemonControl.acquirePidLock).not.toHaveBeenCalled();
  });

  test("refuses the same source and target home", async () => {
    const home = await fixture();
    await expect(runMigrateHomeCommand(options({ from: home, home }), {} as never)).rejects.toEqual(
      expect.objectContaining({ code: "SAME_HOME" }),
    );
  });

  test("surfaces a missing source as a command error", async () => {
    const target = await fixture();
    await expect(
      runMigrateHomeCommand(options({ from: "/nope/missing-home", home: target }), {} as never),
    ).rejects.toEqual(expect.objectContaining({ code: "SOURCE_MISSING" }));
  });
});
