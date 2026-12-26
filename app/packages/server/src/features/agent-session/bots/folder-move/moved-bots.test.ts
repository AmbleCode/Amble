// What a Bot that already moved still needs: its saved conversations and checkpoints name the
// other folder, and the copy that put it there must not be led outside by a link or a stale file.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, symlinkSync, mkdirSync } from "node:fs";
import { cp, mkdir, readdir, realpath, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { lstat, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  createClaudeContinuationResolver,
  claudeHomeKey,
  findClaudeTranscript,
} from "../../../../server/agent/providers/claude/continuation.js";
import { claudeProjectDir } from "../../../../server/agent/providers/claude/project-dir.js";
import {
  codexHomeKey,
  createCodexContinuationResolver,
} from "../../../../server/agent/providers/codex/continuation.js";
import { botWorkspaceName } from "../../../../server/session/workspace-provisioning/bot-directory.js";
import { BotsCheckpointsService } from "../checkpoints/service.js";
import { assertCopyMatches, copyFolder, scanFolder, type CopiedFiles } from "./copy.js";
import { fileJournalStore, type BotFolderEntry } from "./journal.js";
import { moveBotFolders, type MovePorts } from "./move.js";
import { botFolderPlaces } from "./other-places/index.js";
import {
  createTempDir,
  createTempDirSync,
  removeTempDir,
  removeTempDirSync,
} from "../../../../test-utils/temp-dir.js";

const NAME = botWorkspaceName("demo-bot");
const THREAD = "12345678-1234-1234-1234-123456789abc";

let home: string;
let earlier: string;
let current: string;

beforeEach(async () => {
  home = await realpath(await createTempDir("bot-folder-moved-", { cleanup: "manual" }));
  earlier = path.join(home, "bot", "Chords", NAME);
  current = path.join(home, "Bots", NAME);
  await mkdir(earlier, { recursive: true });
  await mkdir(current, { recursive: true });
});

afterEach(async () => {
  await removeTempDir(home);
});

const journalSays = (state: BotFolderEntry["state"]) =>
  fileJournalStore(home).save({
    version: 1,
    bots: {
      [NAME]: { state, direction: "forward", copied: {}, updatedAt: "2026-11-29T00:00:00Z" },
    },
  });

async function claudeTranscript(startedIn: string) {
  const account = path.join(home, "account");
  const sessionId = randomUUID();
  const directory = await claudeProjectDir(startedIn, { configDir: account });
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, `${sessionId}.jsonl`);
  await writeFile(file, JSON.stringify({ type: "user", sessionId, cwd: startedIn }) + "\n");
  const resolve = createClaudeContinuationResolver(
    () => [account],
    undefined,
    botFolderPlaces(home),
  );
  return {
    account,
    sessionId,
    file,
    from: (cwd: string) => resolve({ homeKey: claudeHomeKey(account), sessionId, cwd }),
  };
}

async function codexRollout(startedIn: string) {
  const account = path.join(home, "codex-account");
  const directory = path.join(account, "sessions", "2026", "11", "29");
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, `rollout-2026-${THREAD}.jsonl`);
  await writeFile(
    file,
    JSON.stringify({ type: "session_meta", payload: { id: THREAD, cwd: startedIn } }) + "\n",
  );
  const resolve = createCodexContinuationResolver(
    () => [account],
    undefined,
    botFolderPlaces(home),
  );
  return {
    file,
    from: (cwd: string) => resolve({ homeKey: codexHomeKey(account), threadId: THREAD, cwd }),
  };
}

describe("a moved Bot reopens its conversation under another account", () => {
  test("Claude Code, also after the earlier copy is deleted", async () => {
    const saved = await claudeTranscript(earlier);
    await journalSays("moved");
    expect(await saved.from(current)).toMatchObject({ path: saved.file });
    expect(
      findClaudeTranscript(
        saved.account,
        saved.sessionId,
        current,
        await botFolderPlaces(home)(current),
      )?.filedUnder,
    ).toBe(earlier);
    await rm(earlier, { recursive: true });
    expect(await saved.from(current)).toMatchObject({ path: saved.file });
  });

  test("Claude Code, for a conversation started in the newer folder before a move back", async () => {
    const saved = await claudeTranscript(current);
    await journalSays("moved_back");
    await rm(current, { recursive: true });
    expect(await saved.from(earlier)).toMatchObject({ path: saved.file });
  });

  test("Codex, also after the earlier copy is deleted", async () => {
    const saved = await codexRollout(earlier);
    await journalSays("moved");
    expect(await saved.from(current)).toMatchObject({ path: await realpath(saved.file) });
    await rm(earlier, { recursive: true });
    expect(await saved.from(current)).toMatchObject({ path: await realpath(saved.file) });
  });

  test("a folder the journal does not record as switched gains nothing", async () => {
    const claude = await claudeTranscript(earlier);
    const codex = await codexRollout(earlier);
    for (const state of [null, "kept", "copying"] as const) {
      if (state) await journalSays(state);
      await expect(claude.from(current)).rejects.toThrow("CONTINUATION_UNAVAILABLE");
      await expect(codex.from(current)).rejects.toThrow("CONTINUATION_UNAVAILABLE");
    }
    await journalSays("moved");
    const other = path.join(home, "Bots", botWorkspaceName("another-bot"));
    await mkdir(other, { recursive: true });
    await expect(claude.from(other)).rejects.toThrow("CONTINUATION_UNAVAILABLE");
    await expect(codex.from(other)).rejects.toThrow("CONTINUATION_UNAVAILABLE");
  });
});

test("a checkpoint taken before the move can still be viewed and restored", async () => {
  await rm(current, { recursive: true });
  await writeFile(path.join(earlier, "plan.txt"), "before\n");
  let cwd = earlier;
  const service = new BotsCheckpointsService({
    shadowRoot: path.join(home, "checkpoints"),
    otherFolders: botFolderPlaces(home),
    readSettings: () => ({ enabled: true }),
    saveSettings: () => {},
    resolveBotWorkspace: async () => ({ workspaceId: "workspace", cwd }),
  });
  const taken = (await service.snapshot("demo-bot")).checkpoint!;
  await cp(earlier, current, { recursive: true });
  cwd = current;
  await expect(service.show("demo-bot", taken.id)).rejects.toMatchObject({
    code: "BOT_CHECKPOINTS_INVALID",
  });
  await journalSays("moved");
  await writeFile(path.join(current, "plan.txt"), "after\n");
  expect((await service.show("demo-bot", taken.id)).changes).toHaveLength(1);
  await service.restore("demo-bot", taken.id);
  expect(await readFile(path.join(current, "plan.txt"), "utf8")).toBe("before\n");
  expect(await readFile(path.join(earlier, "plan.txt"), "utf8")).toBe("before\n");
});

test("a file carried from an earlier start is read again before records change", async () => {
  const source = earlier;
  const staging = path.join(home, "staging");
  await writeFile(path.join(source, "plan.txt"), "right\n");
  const copied: CopiedFiles = {};
  const scan = await scanFolder(source);
  await copyFolder({ source, staging, scan, copied, checkTime: () => {} });
  const when = new Date(scan.entries[0]!.modifiedMs);
  await writeFile(path.join(staging, "plan.txt"), "wrong\n");
  await utimes(path.join(staging, "plan.txt"), when, when);

  const fresh = await copyFolder({ source, staging, scan, copied, checkTime: () => {} });
  const check = () =>
    assertCopyMatches({ source, staging, copied, fresh: fresh ?? new Set(), checkTime: () => {} });
  await expect(check()).rejects.toMatchObject({ reason: "locked_or_unreadable" });

  // Forgotten, so the next start copies it afresh.
  await copyFolder({ source, staging, scan, copied, checkTime: () => {} });
  expect(await readFile(path.join(staging, "plan.txt"), "utf8")).toBe("right\n");
});

const idlePorts: MovePorts = {
  workspaces: { list: async () => [], upsert: async () => {} },
  projects: { get: async () => null },
  agents: { list: async () => [], upsert: async () => {} },
  schedules: { list: async () => [], update: async () => {} },
  responsibilities: { load: async () => null, save: async () => {} },
  cannotResume: async () => null,
  prepareResume: async () => {},
  busy: async () => null,
};

const moveOnce = () =>
  moveBotFolders({
    home,
    ports: idlePorts,
    journal: fileJournalStore(home),
    deadline: Date.now() + 60_000,
    freeBytes: async () => Number.MAX_SAFE_INTEGER,
  });

test("a journal naming anything but a Bot folder is not used", async () => {
  const entry = { state: "moved", direction: "forward", copied: {}, updatedAt: "now" };
  const file = path.join(home, "bot", "bot-folders", "moves.json");
  await mkdir(path.dirname(file), { recursive: true });
  for (const bots of [{ "../../outside": entry }, { [NAME]: { ...entry, stamp: "../x" } }]) {
    await writeFile(file, JSON.stringify({ version: 1, bots }));
    await expect(fileJournalStore(home).load()).rejects.toThrow();
  }
});

const folderLink = (target: string, at: string) =>
  symlink(target, at, process.platform === "win32" ? "junction" : "dir");

describe("links in Amble's own copy folders are not followed", () => {
  async function outsideFolder() {
    await rm(current, { recursive: true });
    await writeFile(path.join(earlier, "plan.txt"), "plan\n");
    await mkdir(path.join(home, "Bots"), { recursive: true });
    await writeFile(path.join(home, "Bots", ".amble-bots"), "Amble\n");
    const outside = path.join(home, "outside");
    await mkdir(outside);
    await writeFile(path.join(outside, "mine.txt"), "mine\n");
    return outside;
  }

  test("a linked .moving folder keeps the Bot", async () => {
    const outside = await outsideFolder();
    await folderLink(outside, path.join(home, "Bots", ".moving"));
    expect((await moveOnce())[0]).toMatchObject({ state: "kept", reason: "link_outside" });
    expect(await readdir(outside)).toEqual(["mine.txt"]);
  });

  test("a linked staging folder is set aside and what it points at is untouched", async () => {
    const outside = await outsideFolder();
    await mkdir(path.join(home, "Bots", ".moving"));
    await folderLink(outside, path.join(home, "Bots", ".moving", NAME));
    expect((await moveOnce())[0]).toMatchObject({ state: "moved" });
    expect(await readdir(outside)).toEqual(["mine.txt"]);
    expect((await lstat(current)).isSymbolicLink()).toBe(false);
  });
});

/** Windows lets only some accounts make relative links. */
function canMakeRelativeLinks(): boolean {
  const root = createTempDirSync("link-probe-", { cleanup: "manual" });
  try {
    mkdirSync(path.join(root, "target"));
    symlinkSync("target", path.join(root, "link"), "dir");
    return true;
  } catch {
    return false;
  } finally {
    removeTempDirSync(root);
  }
}

describe.skipIf(!canMakeRelativeLinks())("relative links inside a Bot folder", () => {
  test("a folder link is recreated as a folder link", async () => {
    await mkdir(path.join(earlier, "notes"));
    await writeFile(path.join(earlier, "notes", "a.md"), "a\n");
    await symlink("notes", path.join(earlier, "latest"), "dir");
    const staging = path.join(home, "staging");
    const scan = await scanFolder(earlier);
    await copyFolder({ source: earlier, staging, scan, copied: {}, checkTime: () => {} });
    expect((await stat(path.join(staging, "latest"))).isDirectory()).toBe(true);
    expect(existsSync(path.join(staging, "latest", "a.md"))).toBe(true);
    expect(readFileSync(path.join(staging, "latest", "a.md"), "utf8")).toBe("a\n");
  });

  test("a link to nothing keeps the folder", async () => {
    await symlink("not-there", path.join(earlier, "broken"), "file");
    await expect(scanFolder(earlier)).rejects.toMatchObject({ reason: "link_outside" });
  });

  // Windows resolves `..` in a link before following what is in front of it.
  test.skipIf(process.platform === "win32")("a chain that leads outside is refused", async () => {
    await mkdir(path.join(earlier, "deep"));
    await symlink("..", path.join(earlier, "deep", "up"), "dir");
    await symlink("deep/up/..", path.join(earlier, "escape"), "dir");
    await expect(scanFolder(earlier)).rejects.toMatchObject({ reason: "link_outside" });
  });
});
