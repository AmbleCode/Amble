// A moved Bot's other folder widens what a saved conversation may be resumed from, so only the
// host's own Amble folder is believed, and never through a link.
import { randomUUID } from "node:crypto";
import { mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  claudeHomeKey,
  createClaudeContinuationResolver,
} from "../../../../server/agent/providers/claude/continuation.js";
import { claudeProjectDir } from "../../../../server/agent/providers/claude/project-dir.js";
import {
  codexHomeKey,
  createCodexContinuationResolver,
} from "../../../../server/agent/providers/codex/continuation.js";
import { botWorkspaceName } from "../../../../server/session/workspace-provisioning/bot-directory.js";
import { fileJournalStore } from "./journal.js";
import * as places from "./other-places/index.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const NAME = botWorkspaceName("demo-bot");
const THREAD = "12345678-1234-1234-1234-123456789abc";

let root: string;
/** The Amble folder of the host under test. */
let home: string;
/** A project that has nothing to do with the Bot. */
let unrelated: string;

beforeEach(async () => {
  root = await realpath(await createTempDir("bot-other-places-", { cleanup: "manual" }));
  home = path.join(root, "amble-home");
  unrelated = path.join(root, "unrelated-project");
  await mkdir(home);
  await mkdir(unrelated);
});

afterEach(async () => {
  await removeTempDir(root);
});

const folderLink = (target: string, at: string) =>
  symlink(target, at, process.platform === "win32" ? "junction" : "dir");

const journalSaysMoved = (amble: string) =>
  fileJournalStore(amble).save({
    version: 1,
    bots: {
      [NAME]: {
        state: "moved",
        direction: "forward",
        copied: {},
        updatedAt: "2026-11-30T00:00:00Z",
      },
    },
  });

/** Both resolvers as the host composes them: they know the host's own Amble folder. */
async function savedIn(startedIn: string) {
  const account = path.join(root, "account");
  const sessionId = randomUUID();
  const directory = await claudeProjectDir(startedIn, { configDir: account });
  await mkdir(directory, { recursive: true });
  await writeFile(
    path.join(directory, `${sessionId}.jsonl`),
    JSON.stringify({ type: "user", sessionId, cwd: startedIn }) + "\n",
  );
  const rollouts = path.join(root, "codex-account", "sessions");
  await mkdir(rollouts, { recursive: true });
  await writeFile(
    path.join(rollouts, `rollout-${THREAD}.jsonl`),
    JSON.stringify({ type: "session_meta", payload: { id: THREAD, cwd: startedIn } }) + "\n",
  );
  const known = places.botFolderPlaces?.(home);
  const claude = createClaudeContinuationResolver(() => [account], undefined, known);
  const codex = createCodexContinuationResolver(
    () => [path.join(root, "codex-account")],
    undefined,
    known,
  );
  return {
    claude: (cwd: string) => claude({ homeKey: claudeHomeKey(account), sessionId, cwd }),
    codex: (cwd: string) =>
      codex({ homeKey: codexHomeKey(path.join(root, "codex-account")), threadId: THREAD, cwd }),
  };
}

async function expectRefused(saved: Awaited<ReturnType<typeof savedIn>>, cwd: string) {
  await expect(saved.claude(cwd)).rejects.toThrow("CONTINUATION_UNAVAILABLE");
  await expect(saved.codex(cwd)).rejects.toThrow("CONTINUATION_UNAVAILABLE");
}

describe("only the host's own Amble folder is believed", () => {
  test("a hand-written journal in another folder tree reaches no other project", async () => {
    const forged = path.join(root, "some-project");
    const cwd = path.join(forged, "Bots", NAME);
    await mkdir(cwd, { recursive: true });
    await mkdir(path.join(forged, "bot", "Chords"), { recursive: true });
    await folderLink(unrelated, path.join(forged, "bot", "Chords", NAME));
    await journalSaysMoved(forged);

    await expectRefused(await savedIn(unrelated), cwd);
  });

  test("a look-alike tree gains nothing even with a real folder in it", async () => {
    const forged = path.join(root, "some-project");
    const cwd = path.join(forged, "Bots", NAME);
    const other = path.join(forged, "bot", "Chords", NAME);
    await mkdir(cwd, { recursive: true });
    await mkdir(other, { recursive: true });
    await journalSaysMoved(forged);

    await expectRefused(await savedIn(other), cwd);
  });
});

describe("the Bot's other folder is never reached through a link", () => {
  const current = () => path.join(home, "Bots", NAME);
  const earlier = () => path.join(home, "bot", "Chords", NAME);

  beforeEach(async () => {
    await mkdir(current(), { recursive: true });
    await journalSaysMoved(home);
  });

  test("the kept original replaced by a link", async () => {
    await mkdir(path.dirname(earlier()), { recursive: true });
    await folderLink(unrelated, earlier());

    await expectRefused(await savedIn(unrelated), current());
  });

  test("a folder above the kept original replaced by a link", async () => {
    await mkdir(path.join(home, "bot"), { recursive: true });
    await mkdir(path.join(unrelated, NAME));
    await folderLink(unrelated, path.join(home, "bot", "Chords"));

    await expectRefused(await savedIn(path.join(unrelated, NAME)), current());
  });

  test("the Bot's own folder replaced by a link gains no other place", async () => {
    await mkdir(earlier(), { recursive: true });
    await rm(current(), { recursive: true });
    await folderLink(unrelated, current());

    await expectRefused(await savedIn(earlier()), current());
  });

  test("a real kept original, and one that was deleted, still resume", async () => {
    await mkdir(earlier(), { recursive: true });
    const saved = await savedIn(earlier());
    await expect(saved.claude(current())).resolves.toMatchObject({ home: expect.any(String) });
    await expect(saved.codex(current())).resolves.toMatchObject({ home: expect.any(String) });
    await rm(earlier(), { recursive: true });
    await expect(saved.claude(current())).resolves.toMatchObject({ home: expect.any(String) });
    await expect(saved.codex(current())).resolves.toMatchObject({ home: expect.any(String) });
  });
});
