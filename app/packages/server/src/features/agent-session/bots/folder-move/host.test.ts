// What startup knows that the move itself cannot: who was mid-turn, which terminals and queued
// tasks are live, where provider state is filed, and what moved Bots still need on disk.
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { TaskQueueStore } from "../../../../server/agent/multitask-team/task-queue-store.js";
import type { StoredAgentRecord } from "../../../../server/agent/agent-storage.js";
import { claudeProjectDir } from "../../../../server/agent/providers/claude/project-dir.js";
import { botWorkspaceName } from "../../../../server/session/workspace-provisioning/bot-directory.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import {
  agentsAtWork,
  keepEarlierBotsFolder,
  startupMovePorts,
  type StartupMoveDeps,
} from "./host.js";
import { fileJournalStore, type BotFolderEntry } from "./journal.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const NAME = botWorkspaceName("demo-bot");

let home: string;
let earlier: string;
let current: string;

beforeEach(async () => {
  home = await realpath(await createTempDir("bot-folder-host-", { cleanup: "manual" }));
  earlier = path.join(home, "bot", "Chords", NAME);
  current = path.join(home, "Bots", NAME);
  await mkdir(earlier, { recursive: true });
});

afterEach(async () => {
  await removeTempDir(home);
});

const agent = (id: string, extra: Partial<StoredAgentRecord> = {}) =>
  ({ id, provider: "claude", cwd: earlier, lastStatus: "idle", ...extra }) as StoredAgentRecord;

function ports(extra: Partial<StartupMoveDeps> = {}) {
  return startupMovePorts({
    paseoHome: home,
    agentStoragePath: path.join(home, "agents"),
    agentsAtWork: new Set(),
    openTerminalFolders: () => [],
    agentStorage: { listAll: async () => [], upsert: async () => {} },
    workspaceRegistry: { listAll: async () => [], upsert: async () => {} },
    projectRegistry: { get: async () => null },
    logger: createTestLogger(),
    ...extra,
  });
}

describe("what keeps a Bot from moving at startup", () => {
  test("being mid-turn when the last host stopped, even once its record says closed", async () => {
    const records = [
      agent("running", { lastStatus: "running" }),
      agent("starting", { lastStatus: "initializing" }),
      agent("idle"),
      agent("archived", { lastStatus: "running", archivedAt: "2026-11-01T00:00:00Z" }),
    ];
    const atWork = await agentsAtWork({ listAll: async () => records });
    expect([...atWork].sort()).toEqual(["running", "starting"]);

    const closed = agent("running", { lastStatus: "closed" });
    expect(await ports({ agentsAtWork: atWork }).busy(earlier, [closed])).toMatch(/middle of work/);
    expect(await ports().busy(earlier, [closed])).toBeNull();
  });

  test("a terminal still open in the folder", async () => {
    const open = ports({ openTerminalFolders: () => [path.join(earlier, "notes")] });
    expect(await open.busy(earlier, [])).toMatch(/terminal/);
    const elsewhere = ports({ openTerminalFolders: () => [path.join(home, "my-project")] });
    expect(await elsewhere.busy(earlier, [])).toBeNull();
  });

  test("a queued task for one of its agents", async () => {
    const queue = new TaskQueueStore(
      path.join(home, "agents", ".multitask", "task-queue.v1.sqlite"),
    );
    queue.enqueue({
      parentId: "parent",
      requestId: "request",
      authorityKey: "owner",
      tasks: [{ id: "task", agentId: "queued", objective: "Tidy up" }],
      now: Date.now(),
    });
    queue.close();
    expect(await ports().busy(earlier, [agent("queued")])).toMatch(/queued/);
    expect(await ports().busy(earlier, [agent("idle")])).toBeNull();
  });
});

test("Claude Code's memory for the folder is copied, and nothing filed there is lost", async () => {
  const account = path.join(home, "account");
  const memory = async (folder: string) =>
    path.join(await claudeProjectDir(folder, { configDir: account }), "memory");
  const from = await memory(earlier);
  await mkdir(from, { recursive: true });
  await writeFile(path.join(from, "MEMORY.md"), "remembered\n");
  const to = await memory(current);
  await mkdir(to, { recursive: true });
  await writeFile(path.join(to, "MEMORY.md"), "already there\n");

  await ports({
    providerOverrides: {
      "cli-account-x": { extends: "claude", env: { CLAUDE_CONFIG_DIR: account } },
    } as never,
  }).prepareResume([agent("a", { provider: "cli-account-x" })], earlier, current);

  expect(await readFile(path.join(to, "MEMORY.md"), "utf8")).toBe("remembered\n");
  expect(await readFile(path.join(from, "MEMORY.md"), "utf8")).toBe("remembered\n");
  const replaced = (await readdir(path.dirname(to))).find((name) =>
    name.startsWith("memory.replaced-"),
  )!;
  expect(await readFile(path.join(path.dirname(to), replaced, "MEMORY.md"), "utf8")).toBe(
    "already there\n",
  );
});

describe("the earlier folder moved Bots still depend on", () => {
  const journalSays = (state: BotFolderEntry["state"]) =>
    fileJournalStore(home).save({
      version: 1,
      bots: {
        [NAME]: { state, direction: "forward", copied: {}, updatedAt: "2026-11-29T00:00:00Z" },
      },
    });
  const root = () => path.join(home, "bot", "Chords");

  test("is made again when someone removed it", async () => {
    await journalSays("moved");
    await rm(root(), { recursive: true });
    await keepEarlierBotsFolder(home);
    expect(existsSync(root())).toBe(true);
    expect(await readdir(root())).toEqual([]);
  });

  test("is not made on a computer where no Bot moved", async () => {
    await journalSays("kept");
    await rm(root(), { recursive: true });
    await keepEarlierBotsFolder(home);
    expect(existsSync(root())).toBe(false);
  });
});
