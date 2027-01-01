import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, realpath, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";
import { resolveHomeFolder } from "./home-folder.js";
import { provisionChatDirectory } from "./session/workspace-provisioning/chat-directory.js";
import {
  HOME_MIGRATION_STAGING,
  migrateDefaultHome,
  type HomeRenameOptions,
} from "./home-rename-migration.js";

let userHome: string;
let previous: string;
let current: string;
let messages: string[];

beforeEach(async () => {
  userHome = await createTempDir("amble-home-rename-");
  previous = path.join(userHome, ".lyre-foundation");
  current = path.join(userHome, ".amble");
  messages = [];
});

afterEach(async () => {
  await removeTempDir(userHome);
});

const run = (options: Partial<HomeRenameOptions> = {}) =>
  migrateDefaultHome({
    env: {},
    userHome,
    log: (message) => messages.push(message),
    ...options,
  });

async function put(root: string, relative: string, content: string): Promise<void> {
  await mkdir(path.dirname(path.join(root, relative)), { recursive: true });
  await writeFile(path.join(root, relative), content);
}

/** Every file below a folder with its content. */
async function snapshot(root: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    files[path.relative(root, file).replaceAll("\\", "/")] = await readFile(file, "utf8");
  }
  return files;
}

/** The layout a 0.2.9 install without ~/.amble leaves behind. */
async function writePreviousHome(): Promise<void> {
  await put(previous, "config.json", '{"version":1}');
  await put(previous, "server-id", "srv_test");
  await put(previous, "daemon-keypair.json", '{"secretKeyB64":"SECRET-KEY"}');
  await put(previous, "paseo.db", "database");
  await put(previous, "paseo.db-wal", "log-ahead");
  await put(previous, "agents/project/agent.json", '{"id":"agent"}');
  await put(previous, "projects/workspaces.json", "[]");
  await put(previous, "bot/runtime/state.json", "{}");
  await put(previous, "daemon.log", "old log");
  await put(previous, "worktrees/abc/feature/file.txt", "uncommitted work");
  await put(previous, "chat-workspaces/Chats/notes.md", "notes");
  await put(previous, "claude-accounts/cli-account-1/.credentials.json", "SECRET-TOKEN");
  await put(previous, "plugins/demo/plugin.json", "{}");
}

describe("migrateDefaultHome", () => {
  test("copies a 0.2.9 home, keeps the original and leaves path-bound folders in place", async () => {
    await writePreviousHome();
    const before = await snapshot(previous);

    const result = await run();

    expect(result).toMatchObject({
      outcome: "migrated",
      keptInPlace: ["chat-workspaces", "claude-accounts", "plugins", "worktrees"],
    });
    expect(await snapshot(previous)).toEqual(before);
    const copied = await snapshot(current);
    delete copied["amble-migration.json"];
    expect(copied).toEqual({
      "agents/project/agent.json": '{"id":"agent"}',
      "bot/runtime/state.json": "{}",
      "config.json": '{"version":1}',
      "daemon-keypair.json": '{"secretKeyB64":"SECRET-KEY"}',
      "paseo.db": "database",
      "paseo.db-wal": "log-ahead",
      "projects/workspaces.json": "[]",
      "server-id": "srv_test",
    });
    for (const folder of ["worktrees", "chat-workspaces", "claude-accounts", "plugins"]) {
      expect(resolveHomeFolder(current, folder)).toBe(path.join(previous, folder));
    }
    expect(resolveHomeFolder(current, "agents")).toBe(path.join(current, "agents"));
    expect(resolveHomeFolder(current, "codex-accounts")).toBe(path.join(current, "codex-accounts"));
    expect(messages.join("\n")).not.toContain("SECRET");
    expect(await readFile(path.join(current, "amble-migration.json"), "utf8")).not.toContain(
      "SECRET",
    );
  });

  test("does nothing on a fresh install", async () => {
    expect(await run()).toEqual({ outcome: "not-needed" });
    expect(await readdir(userHome)).toEqual([]);
  });

  test("runs once", async () => {
    await writePreviousHome();
    await run();
    await put(current, "config.json", '{"version":2}');

    expect(await run()).toEqual({ outcome: "not-needed" });
    expect(await readFile(path.join(current, "config.json"), "utf8")).toBe('{"version":2}');
  });

  test("never merges when both folders exist", async () => {
    await writePreviousHome();
    await put(current, "config.json", '{"mine":true}');
    const before = await snapshot(previous);

    expect(await run()).toEqual({ outcome: "both-present" });

    expect(await snapshot(previous)).toEqual(before);
    expect(await snapshot(current)).toEqual({ "config.json": '{"mine":true}' });
  });

  test.each(["AMBLE_HOME", "LYRE_HOME", "PASEO_HOME"])("respects %s", async (name) => {
    await writePreviousHome();
    expect(await run({ env: { [name]: previous } })).toEqual({ outcome: "not-needed" });
    expect(existsSync(current)).toBe(false);
  });

  test("waits while an earlier daemon is running", async () => {
    await writePreviousHome();
    // The test runner's parent stands in for the running daemon.
    await put(
      previous,
      "lyre.pid",
      JSON.stringify({
        pid: process.ppid,
        startedAt: new Date().toISOString(),
        hostname: os.hostname(),
        uid: 0,
        listen: null,
      }),
    );

    expect(await run()).toEqual({ outcome: "deferred-running" });

    expect(existsSync(current)).toBe(false);
    expect(existsSync(path.join(previous, "lyre.pid"))).toBe(true);
  });

  test("rolls back when copying fails, and succeeds on the next start", async () => {
    await writePreviousHome();
    const before = await snapshot(previous);
    const diskFull = () => {
      throw Object.assign(new Error("SECRET-TOKEN"), { code: "ENOSPC" });
    };

    expect(await run({ onFileStaged: diskFull })).toEqual({
      outcome: "failed",
      reason: "ENOSPC",
    });
    expect(await readdir(userHome)).toEqual([".lyre-foundation"]);
    expect(await snapshot(previous)).toEqual(before);
    expect(messages.join("\n")).not.toContain("SECRET");

    expect(await run()).toMatchObject({ outcome: "migrated" });
  });

  test("does not switch to a copy that differs from its source", async () => {
    await writePreviousHome();

    const result = await run({
      onFileStaged: async (file) => {
        if (file === "config.json") await put(previous, "config.json", "changed underneath");
      },
    });

    expect(result).toEqual({ outcome: "failed", reason: "VERIFY_MISMATCH" });
    expect(existsSync(current)).toBe(false);
  });

  test("resumes what a killed attempt left behind", async () => {
    await writePreviousHome();
    const staging = path.join(userHome, HOME_MIGRATION_STAGING);
    await put(staging, "config.json", '{"version":1}');
    await put(staging, "paseo.db", "half");
    await put(staging, "since-removed.json", "stale");

    expect(await run()).toMatchObject({ outcome: "migrated" });

    expect(await readFile(path.join(current, "paseo.db"), "utf8")).toBe("database");
    expect(existsSync(path.join(current, "since-removed.json"))).toBe(false);
    expect(existsSync(staging)).toBe(false);
  });
});

test("new chats after the move keep using the chat folder earlier records point at", async () => {
  await writePreviousHome();
  await mkdir(path.join(previous, "chat-workspaces", "Chats"), { recursive: true });
  await run();

  const cwd = await provisionChatDirectory(
    current,
    async (directory) => directory,
    async () => true,
  );

  expect(await realpath(cwd)).toBe(await realpath(path.join(previous, "chat-workspaces", "Chats")));
});
