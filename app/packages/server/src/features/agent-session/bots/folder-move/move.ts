// Moves Bot folders from the earlier place to `<home>/Bots`: copy, verify, switch records, keep
// the original. It runs while nothing else does, within a time limit. It never deletes a folder a
// Bot has used, and only ever clears a staging folder that it made itself.
import { randomUUID } from "node:crypto";
import { lstat, mkdir, readdir, rename, statfs } from "node:fs/promises";
import path from "node:path";
import type { StoredAgentRecord } from "../../../../server/agent/agent-storage.js";
import { claimBotsFolder } from "../../../../server/session/workspace-provisioning/song-bot-directory.js";
import { areEquivalentPaths } from "../../../../utils/path.js";
import {
  assertCopyMatches,
  type CopiedFiles,
  copyFolder,
  FolderMoveStop,
  isUntouchedCopy,
  scanFolder,
} from "./copy.js";
import {
  BOT_FOLDER_NAME,
  type BotFolderEntry,
  type BotFolderJournal,
  type JournalStore,
} from "./journal.js";
import { agentsIn, assertApprovalsReadable, switchRecords, type RecordPorts } from "./records.js";

/** Why a Bot stays where it is. It keeps working, and the next start looks again. */
export type KeptReason =
  | "too_large"
  | "link_outside"
  | "git_worktree"
  | "python_environment"
  | "special_file"
  | "locked_or_unreadable"
  | "disk_space"
  | "name_taken"
  | "bots_folder_in_use"
  | "unfinished_work"
  | "agent_software"
  | "could_not_switch"
  | "time_limit";

export interface MovePorts extends RecordPorts {
  /** Null when this saved conversation resumes with full history from another folder. */
  cannotResume(record: StoredAgentRecord): Promise<string | null>;
  /** Copies provider state that is filed by folder. Never changes or removes the original. */
  prepareResume(records: readonly StoredAgentRecord[], from: string, to: string): Promise<void>;
  /** A reason in plain words when unfinished, scheduled or queued work still uses this folder. */
  busy(folder: string, records: readonly StoredAgentRecord[]): Promise<string | null>;
}

export interface MoveOptions {
  home: string;
  ports: MovePorts;
  journal: JournalStore;
  /** Epoch milliseconds after which no more is copied this start. */
  deadline: number;
  now?(): number;
  freeBytes?(folder: string): Promise<number>;
  limits?: { bytes: number; entries: number };
  /** Test seam: called before each step of a switch so a start can be cut off there. */
  step?(name: string): Promise<void> | void;
}

export interface MoveOutcome {
  folder: string;
  state: BotFolderEntry["state"];
  reason?: string;
  detail?: string;
}

const SPARE_BYTES = 500 * 1024 * 1024;
/** Copy progress is saved this often, so a large folder does not rewrite the journal constantly. */
const PROGRESS_SAVE_MS = 2000;
/** A person writes this empty file to move every moved Bot back at the next start. */
export const MOVE_BACK_REQUEST = "move-back";

const places = (home: string, name: string) => ({
  earlier: path.join(home, "song", "Chords", name),
  current: path.join(home, "Bots", name),
});
const stagingFor = (target: string) =>
  path.join(path.dirname(target), ".moving", path.basename(target));

async function present(file: string): Promise<boolean> {
  return lstat(file).then(
    () => true,
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return false;
      throw error;
    },
  );
}

/**
 * Which folder this is, kept across a rename. Null when there is no real folder there or the file
 * system cannot say, and then nothing is assumed about who made it.
 */
async function identity(folder: string): Promise<string | null> {
  try {
    const stat = await lstat(folder, { bigint: true });
    return stat.isDirectory() && stat.ino > 0n ? String(stat.ino) : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function defaultFreeBytes(folder: string): Promise<number> {
  const disk = await statfs(folder);
  return disk.bavail * disk.bsize;
}

interface Run extends MoveOptions {
  state: BotFolderJournal;
  clock(): number;
}

class Keep extends Error {
  constructor(
    readonly reason: KeptReason,
    readonly detail: string,
  ) {
    super(reason);
  }
}

/** The `.moving` folder must be a folder of its own: a link there would lead writes elsewhere. */
async function ensureHoldingFolder(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const stat = await lstat(folder);
  if (!stat.isDirectory() || stat.isSymbolicLink())
    throw new Keep("link_outside", "The folder used for copying is a link.");
}

/** Takes a folder out of the way under a name never used again. Nothing in it is deleted. */
async function setAside(run: Run, folder: string, target: string): Promise<void> {
  const holding = path.dirname(stagingFor(target));
  await ensureHoldingFolder(holding);
  const name = `${path.basename(target)}.set-aside-${run.clock()}-${randomUUID().slice(0, 8)}`;
  await rename(folder, path.join(holding, name));
}

/**
 * Takes the copy a switch put at `to` out of the way. One that still holds exactly what was copied
 * goes back to staging for the next try, so a switch that fails at every start keeps one copy.
 * Anything else may hold the Bot's work and is set aside whole.
 */
async function withdraw(run: Run, from: string, to: string, copied: CopiedFiles): Promise<void> {
  const staging = stagingFor(to);
  await ensureHoldingFolder(path.dirname(staging));
  if (!(await present(staging)) && (await isUntouchedCopy(from, to, copied)))
    await rename(to, staging);
  else await setAside(run, to, to);
}

async function save(run: Run, name: string, entry: Partial<BotFolderEntry>): Promise<void> {
  const previous: Omit<BotFolderEntry, "updatedAt"> = run.state.bots[name] ?? {
    state: "copying",
    direction: "forward",
    copied: {},
  };
  const next: BotFolderEntry = {
    ...previous,
    reason: undefined,
    detail: undefined,
    ...entry,
    updatedAt: new Date(run.clock()).toISOString(),
  };
  // Memory only moves on once the journal has, so a failed save is not taken for a done step.
  await run.journal.save({ ...run.state, bots: { ...run.state.bots, [name]: next } });
  run.state.bots[name] = next;
}

const auditRebinding = (run: Run, from: string, to: string) => async (rebinding: object) =>
  run.journal.audit({
    at: new Date(run.clock()).toISOString(),
    action: "responsibility_rebound",
    reason: "bot_folder_move",
    fromFolder: from,
    toFolder: to,
    ...rebinding,
  });

/** What a finished or taken-back switch no longer needs to remember. */
const SETTLED = { copied: {}, staged: undefined, published: undefined, stamp: undefined };

/**
 * Takes back a switch that did not finish, so the Bot works from where it did before. Only the
 * copy that switch put in place is ever moved away, and nothing in it is cleared unless it still
 * holds only what was copied. Safe to run again after stopping anywhere.
 */
async function recover(run: Run, name: string): Promise<void> {
  const entry = run.state.bots[name]!;
  const { earlier, current } = places(run.home, name);
  const back = entry.direction === "back";
  const from = back ? current : earlier;
  const to = back ? earlier : current;
  if (
    back &&
    !(await present(current)) &&
    (await present(`${current}.moved-back-${entry.stamp}`))
  ) {
    // The last step, setting the newer folder aside, had already happened.
    await save(run, name, { state: "moved_back", direction: "back", ...SETTLED });
    return;
  }
  const published = entry.published !== undefined && (await identity(to)) === entry.published;
  if (published) {
    if (!(await present(from))) throw new Error("The folder this Bot was leaving is missing.");
    await switchRecords(run.ports, to, from, auditRebinding(run, to, from));
    await run.step?.("recover");
    await withdraw(run, from, to, entry.copied);
  }
  if (back) {
    const original = `${earlier}.original-${entry.stamp}`;
    if ((await present(original)) && !(await present(earlier))) await rename(original, earlier);
  }
  // A copy that never reached its place, or came back untouched, is carried on from.
  const stagingLeft = (await identity(stagingFor(to))) === entry.published;
  await save(run, name, {
    state: back ? "moved" : "copying",
    direction: back ? "back" : "forward",
    ...(stagingLeft ? { published: undefined, stamp: undefined } : SETTLED),
  });
}

async function assertIdle(run: Run, folder: string): Promise<StoredAgentRecord[]> {
  const records = await agentsIn(run.ports, folder);
  for (const record of records) {
    const unfinished =
      record.restartRecovery !== undefined ||
      record.resumeOnStartup === true ||
      record.lastStatus === "running" ||
      record.lastStatus === "initializing";
    if (unfinished && !record.archivedAt)
      throw new Keep("unfinished_work", "It was in the middle of work.");
    if (record.managedGoal && !record.archivedAt)
      throw new Keep("unfinished_work", "It has a goal that is still saved.");
    const refusal = await run.ports.cannotResume(record);
    if (refusal) throw new Keep("agent_software", refusal);
  }
  const busy = await run.ports.busy(folder, records);
  if (busy) throw new Keep("unfinished_work", busy);
  // A switch that cannot read an approval could not be taken back either, so it never starts.
  await assertApprovalsReadable(run.ports, records).catch(() => {
    throw new Keep("could_not_switch", "Its saved approvals could not be read.");
  });
  return records;
}

/**
 * Copies `from` into a staging folder beside `to`, proves it and leaves it ready to switch. A
 * folder already in staging is used, and cleared of stale files, only when this move made it.
 */
async function stage(
  run: Run,
  name: string,
  from: string,
  to: string,
  direction: BotFolderEntry["direction"],
): Promise<string> {
  const checkTime = () => {
    if (run.clock() > run.deadline) throw new FolderMoveStop("time_limit", name);
  };
  const scan = await scanFolder(from, run.limits, checkTime);
  const staging = stagingFor(to);
  await ensureHoldingFolder(path.dirname(staging));
  const entry = run.state.bots[name];
  const ours =
    entry?.direction === direction &&
    entry.staged !== undefined &&
    (await identity(staging)) === entry.staged;
  if (!ours) {
    if (await present(staging)) await setAside(run, staging, to);
    await mkdir(staging, { mode: 0o700 });
  }
  const copied = ours ? entry.copied : {};
  await save(run, name, {
    state: direction === "forward" ? "copying" : "moved",
    direction,
    copied,
    staged: (await identity(staging)) ?? undefined,
  });
  const alreadyCopied = Object.values(copied).reduce((total, file) => total + file.size, 0);
  const free = await (run.freeBytes ?? defaultFreeBytes)(path.dirname(to));
  if (free < Math.max(0, scan.bytes - alreadyCopied) + SPARE_BYTES)
    throw new Keep("disk_space", "There is not enough free disk space for a second copy.");
  let savedAt = run.clock();
  try {
    const fresh = await copyFolder({
      source: from,
      staging,
      scan,
      copied,
      checkTime,
      record: async () => {
        if (run.clock() - savedAt < PROGRESS_SAVE_MS) return;
        savedAt = run.clock();
        await save(run, name, { copied });
      },
    });
    await assertCopyMatches({ source: from, staging, copied, fresh, checkTime });
  } finally {
    await save(run, name, { copied });
  }
  return staging;
}

/** Thrown by a test's step seam to stand for the process ending: nothing is cleaned up. */
export class Interrupted extends Error {}

/** Runs a switch. A failure is taken back at once, and the entry stays marked until that works. */
async function switching(run: Run, name: string, steps: () => Promise<void>): Promise<void> {
  try {
    await steps();
  } catch (error) {
    if (error instanceof Interrupted) throw error;
    await recover(run, name).catch((recoveryError: unknown) => {
      if (recoveryError instanceof Interrupted) throw recoveryError;
    });
    throw new Keep("could_not_switch", error instanceof Error ? error.message : String(error));
  }
}

/** Journals which folder is about to be put in place, so recovery can never take another. */
async function startSwitch(
  run: Run,
  name: string,
  direction: BotFolderEntry["direction"],
  staging: string,
): Promise<string> {
  const published = await identity(staging);
  if (!published)
    throw new Keep("could_not_switch", "This disk cannot tell one folder from another.");
  const stamp = String(Math.trunc(run.clock()));
  await save(run, name, { state: "switching", direction, published, stamp });
  return stamp;
}

async function moveForward(run: Run, name: string): Promise<void> {
  const { earlier, current } = places(run.home, name);
  const folder = path.dirname(current);
  const claimed = await claimBotsFolder(folder, async (candidate) =>
    (await run.ports.workspaces.list()).some((workspace) =>
      areEquivalentPaths(workspace.cwd, candidate),
    ),
  );
  if (!claimed)
    throw new Keep("bots_folder_in_use", "The Bots folder holds files Amble did not make.");
  if (await present(current))
    throw new Keep("name_taken", "A folder with this Bot's name is already in the Bots folder.");
  const records = await assertIdle(run, earlier);
  const staging = await stage(run, name, earlier, current, "forward");
  await run.ports.prepareResume(records, earlier, current);
  await startSwitch(run, name, "forward", staging);
  await switching(run, name, async () => {
    await run.step?.("rename");
    await rename(staging, current);
    await run.step?.("records");
    await switchRecords(run.ports, earlier, current, auditRebinding(run, earlier, current));
    await run.step?.("finish");
    await save(run, name, { state: "moved", direction: "forward", ...SETTLED });
  });
}

/** Undo: the newer folder's present contents go back; both older copies are kept under new names. */
async function moveBack(run: Run, name: string): Promise<void> {
  const { earlier, current } = places(run.home, name);
  await assertIdle(run, current);
  const staging = await stage(run, name, current, earlier, "back");
  await run.ports.prepareResume(await agentsIn(run.ports, current), current, earlier);
  const stamp = await startSwitch(run, name, "back", staging);
  await switching(run, name, async () => {
    await run.step?.("rename");
    if (await present(earlier)) await rename(earlier, `${earlier}.original-${stamp}`);
    await run.step?.("publish");
    await rename(staging, earlier);
    await run.step?.("records");
    await switchRecords(run.ports, current, earlier, auditRebinding(run, current, earlier));
    await run.step?.("finish");
    await rename(current, `${current}.moved-back-${stamp}`);
    await save(run, name, { state: "moved_back", direction: "back", ...SETTLED });
  });
}

function describeFailure(error: unknown): { reason: KeptReason; detail: string } {
  const limit = (text: string) => text.slice(0, 1000);
  if (error instanceof Keep || error instanceof FolderMoveStop)
    return { reason: error.reason, detail: limit(error.detail) };
  const full = (error as NodeJS.ErrnoException).code === "ENOSPC";
  return {
    reason: full ? "disk_space" : "locked_or_unreadable",
    detail: limit(error instanceof Error ? error.message : String(error)),
  };
}

async function attempt(
  run: Run,
  name: string,
  back: boolean,
  action: () => Promise<void>,
): Promise<void> {
  try {
    await action();
  } catch (error) {
    if (error instanceof Interrupted) throw error;
    // A switch that could not be taken back stays marked, so a later start takes it back. A Bot
    // whose undo could not finish is still a moved Bot.
    let state: BotFolderEntry["state"] = back ? "moved" : "kept";
    if (run.state.bots[name]?.state === "switching") state = "switching";
    await save(run, name, { state, ...describeFailure(error) });
  }
}

/** One Bot that cannot be taken back yet does not hold up the others. */
async function recoverInterrupted(run: Run, touched: Set<string>): Promise<void> {
  for (const [name, entry] of Object.entries(run.state.bots)) {
    if (entry.state !== "switching") continue;
    try {
      await recover(run, name);
    } catch (error) {
      if (error instanceof Interrupted) throw error;
      touched.add(name);
      await save(run, name, {
        reason: "could_not_switch",
        detail: describeFailure(error).detail,
      });
    }
  }
}

async function earlierFolders(home: string): Promise<string[]> {
  const root = path.join(home, "song", "Chords");
  try {
    const entries = await readdir(root, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory() && BOT_FOLDER_NAME.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

async function moveAllBack(run: Run, request: string, touched: Set<string>): Promise<void> {
  for (const [name, entry] of Object.entries(run.state.bots)) {
    if (entry.state !== "moved") continue;
    touched.add(name);
    await attempt(run, name, true, () => moveBack(run, name));
  }
  // Kept until everything is back, so an undo cut short by the time limit carries on.
  const unfinished = Object.values(run.state.bots).some(
    (entry) => entry.state === "moved" || entry.state === "switching",
  );
  if (!unfinished) await rename(request, `${request}.done-${run.clock()}`);
}

async function moveAllForward(run: Run, touched: Set<string>): Promise<void> {
  for (const name of await earlierFolders(run.home)) {
    const state = run.state.bots[name]?.state;
    if (state === "moved" || state === "moved_back" || state === "switching") continue;
    touched.add(name);
    await attempt(run, name, false, () => moveForward(run, name));
  }
}

export async function moveBotFolders(options: MoveOptions): Promise<MoveOutcome[]> {
  const run: Run = {
    ...options,
    state: await options.journal.load(),
    clock: options.now ?? Date.now,
  };
  const touched = new Set<string>();
  await recoverInterrupted(run, touched);

  const request = path.join(run.home, "song", "bot-folders", MOVE_BACK_REQUEST);
  if (await present(request)) await moveAllBack(run, request, touched);
  else await moveAllForward(run, touched);

  return [...touched].map((name) => {
    const entry = run.state.bots[name]!;
    return { folder: name, state: entry.state, reason: entry.reason, detail: entry.detail };
  });
}
