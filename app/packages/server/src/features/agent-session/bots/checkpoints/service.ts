import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, realpathSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  BOT_CHECKPOINT_LIMITS,
  type BotCheckpointSummary,
  type BotCheckpointTrigger,
} from "@getpaseo/protocol/song-bot-checkpoints";
import {
  BotCheckpointsError,
  type BotCheckpointChange,
  type BotCheckpointHostPorts,
  type BotCheckpointRecord,
  type BotCheckpointRestoreResult,
  type BotCheckpointWorkspace,
} from "./contracts.js";
import { noOtherBotFolders } from "../folder-move/other-places/index.js";
import { nulList, runGit } from "./git.js";

const MARKER = "amble-checkpoint:";
const COMMITTER_NAME = "Amble checkpoints";
const COMMITTER_EMAIL = "checkpoints@amble.invalid";

const normalize = (value: string) =>
  (process.platform === "win32" ? value.toLowerCase() : value).replace(/[\\/]+$/u, "");

function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/**
 * ADR-0319. Undo convenience only: a shadow git repository per Bot snapshots its workspace before
 * a turn. It refuses filesystem roots, the home directory and the shadow tree's own parentage, it
 * is bounded, and it never discovers or writes the project's `.git`.
 */
export class BotsCheckpointsService {
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(private readonly ports: BotCheckpointHostPorts) {}

  settings() {
    return {
      enabled: this.ports.readSettings()?.enabled === true,
      limits: {
        maxFiles: BOT_CHECKPOINT_LIMITS.maxFiles,
        maxBytes: BOT_CHECKPOINT_LIMITS.maxBytes,
      },
    };
  }

  saveSettings(enabled: boolean) {
    this.ports.saveSettings({ enabled });
    return this.settings();
  }

  /** Turn hook: no caller and no reply. A failure is logged and never blocks the turn. */
  async snapshotOnTurnStart(botId: string): Promise<BotCheckpointSummary | null> {
    if (!this.settings().enabled) return null;
    try {
      const workspace = await this.workspace(botId);
      const result = await this.serial(botId, () =>
        this.snapshotWorkspace(botId, workspace, "turn_start"),
      );
      return result.checkpoint;
    } catch (error) {
      this.ports.log?.("SONG_BOT_CHECKPOINTS_UNAVAILABLE", {
        botId,
        reason: error instanceof Error ? error.message : "unknown",
      });
      return null;
    }
  }

  /**
   * Today's saved copy, when checkpoints are on and none was taken yet today (host local time).
   * The last `dailyKept` are kept. Daily copies have no parent commit, so removing one frees it.
   */
  async dailyCopy(botId: string): Promise<BotCheckpointRecord | null> {
    if (!this.settings().enabled) return null;
    const workspace = await this.workspace(botId);
    return this.serial(botId, async () => {
      const repo = this.repoDir(botId);
      const day = localDay(this.ports.now?.() ?? Date.now());
      const kept = await this.dailyRecords(repo, botId);
      if (kept.some((row) => row.day === day)) return null;
      const staged = await this.stage(botId, workspace);
      if (staged.files === 0) return null;
      const options = { gitDir: repo, cwd: repo };
      const message = marker(botId, "daily", staged, { day });
      const tree = (await runGit(["write-tree"], options)).stdout.trim();
      const id = (await runGit(["commit-tree", tree, "-m", message], options)).stdout.trim();
      this.assertSafeCheckpointId(id);
      await runGit(["update-ref", `refs/daily/${id}`, id], options);
      const expired = [...kept]
        .sort((a, b) => (b.day ?? "").localeCompare(a.day ?? ""))
        .slice(BOT_CHECKPOINT_LIMITS.dailyKept - 1);
      for (const row of expired)
        await runGit(["update-ref", "-d", `refs/daily/${row.id}`], options);
      if (expired.length > 0)
        await runGit(["prune", "--expire=now"], { ...options, allowFailure: true });
      return this.readCheckpoint(repo, id);
    });
  }

  async list(botId: string): Promise<BotCheckpointRecord[]> {
    await this.workspace(botId);
    const repo = this.repoDir(botId);
    if (!existsSync(path.join(repo, "HEAD"))) return [];
    // `--all` includes the branch and every `refs/checkpoints/*` ref, so a safety snapshot stays
    // listed after `reset --hard` rewinds the branch. Records are newline-separated; a trailing
    // NUL field separator would leave the next id prefixed with the previous record's newline.
    const result = await runGit(
      ["log", "--all", "--glob=refs/checkpoints/*", "--format=%H%x00%ct%x00%s", "-n", "400"],
      { gitDir: repo },
    ).catch(() => null);
    if (!result) return [];
    const rows: BotCheckpointRecord[] = [];
    for (const line of result.stdout.split("\n")) {
      if (!line) continue;
      const [id, createdAt, ...subject] = line.split("\0");
      if (!id || createdAt === undefined) continue;
      const record = parseMarker(subject.join("\0"), id, Number(createdAt) * 1000);
      if (!record || record.botId !== botId) continue;
      rows.push(record);
    }
    // Daily copies are always listed, however many turn checkpoints are newer.
    const daily = await this.dailyRecords(repo, botId);
    const dailyIds = new Set(daily.map((row) => row.id));
    const newest = (a: BotCheckpointRecord, b: BotCheckpointRecord) =>
      b.createdAt - a.createdAt || a.id.localeCompare(b.id);
    const others = rows.filter((row) => !dailyIds.has(row.id)).sort(newest);
    return [...daily, ...others.slice(0, BOT_CHECKPOINT_LIMITS.listLimit - daily.length)].sort(
      newest,
    );
  }

  private async dailyRecords(repo: string, botId: string) {
    if (!existsSync(path.join(repo, "HEAD"))) return [];
    const refs = await runGit(["for-each-ref", "--format=%(objectname)", "refs/daily/"], {
      gitDir: repo,
    });
    const records: BotCheckpointRecord[] = [];
    for (const id of refs.stdout.split("\n").filter(Boolean)) {
      const record = await this.readCheckpoint(repo, id);
      if (record.botId === botId) records.push(record);
    }
    return records;
  }

  async show(botId: string, checkpointId: string) {
    const workspace = await this.workspace(botId);
    this.assertSafeCheckpointId(checkpointId);
    const repo = this.repoDir(botId);
    const record = await this.readCheckpoint(repo, checkpointId);
    if (record.botId !== botId) throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_NOT_FOUND");
    await this.assertSameWorkspace(record, workspace);
    const changes = await this.changesAgainst(repo, workspace.cwd, checkpointId);
    return {
      checkpoint: summarize(record),
      changes: changes.changes,
      truncated: changes.truncated,
    };
  }

  /** Explicit snapshot from the owner UI. Off means no new snapshot, but old ones stay readable. */
  async snapshot(botId: string) {
    if (!this.settings().enabled) throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_DENIED");
    return this.serial(botId, async () => {
      const workspace = await this.workspace(botId);
      return this.snapshotWorkspace(botId, workspace, "manual");
    });
  }

  /**
   * Restore working files from a checkpoint. A safety snapshot is taken first, so the restore can
   * itself be undone. Untracked and ignored files are left in place; only paths the shadow index
   * knows are rewritten or removed.
   */
  async restore(botId: string, checkpointId: string): Promise<BotCheckpointRestoreResult> {
    const workspace = await this.workspace(botId);
    this.assertSafeCheckpointId(checkpointId);
    const repo = this.repoDir(botId);
    const record = await this.readCheckpoint(repo, checkpointId);
    if (record.botId !== botId) throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_NOT_FOUND");
    await this.assertSameWorkspace(record, workspace);
    return this.serial(botId, async () => {
      const before = await this.countChanges(repo, workspace.cwd, checkpointId);
      const safety = await this.snapshotWorkspace(botId, workspace, "before_restore");
      // A daily copy has no parent, so it is checked out without moving the branch onto it.
      const checkout =
        record.trigger === "daily"
          ? ["read-tree", "--reset", "-u", checkpointId]
          : ["reset", "--hard", "--quiet", checkpointId];
      await runGit(checkout, {
        gitDir: repo,
        workTree: workspace.cwd,
        cwd: repo,
      }).catch(() => {
        throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_UNAVAILABLE");
      });
      return {
        restored: true as const,
        safetyCheckpointId: safety.checkpoint?.id ?? (await this.latestId(repo)) ?? checkpointId,
        changedFiles: before,
      };
    });
  }

  private serial<T>(botId: string, run: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(botId) ?? Promise.resolve();
    const next = previous.then(run, run);
    this.locks.set(
      botId,
      next.catch(() => undefined),
    );
    return next.finally(() => {
      if (this.locks.get(botId) === next) this.locks.delete(botId);
    });
  }

  private repoDir(botId: string): string {
    const digest = createHash("sha256").update(botId).digest("hex");
    return path.join(this.ports.shadowRoot, digest);
  }

  private async workspace(botId: string): Promise<BotCheckpointWorkspace> {
    if (!botId || botId.length > 200) throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_INVALID");
    const workspace = await this.ports.resolveBotWorkspace(botId);
    if (!workspace) throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_NOT_FOUND");
    return workspace;
  }

  private assertSafeCheckpointId(id: string): void {
    if (!/^[a-f0-9]{7,64}$/u.test(id))
      throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_INVALID");
  }

  private async assertSameWorkspace(
    record: BotCheckpointRecord,
    workspace: BotCheckpointWorkspace,
  ) {
    // A checkpoint taken before the Bot's folder moved names its other place. Contents are saved
    // by relative path, so they apply to wherever the Bot works now.
    const others = await (this.ports.otherFolders ?? noOtherBotFolders)(workspace.cwd);
    const places = [workspace.cwd, ...others].map(normalize);
    if (!places.includes(normalize(record.workspace)))
      throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_INVALID");
  }

  private async ensureRepo(repo: string): Promise<void> {
    if (existsSync(path.join(repo, "HEAD"))) return;
    mkdirSync(repo, { recursive: true, mode: 0o700 });
    const created = lstatSync(repo);
    if (!created.isDirectory() || created.isSymbolicLink())
      throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_UNAVAILABLE");
    await runGit(["init", "--quiet", "--initial-branch=checkpoints"], {
      gitDir: repo,
      cwd: repo,
    });
    for (const [key, value] of [
      ["core.bare", "false"],
      ["core.hooksPath", ""],
      ["user.name", COMMITTER_NAME],
      ["user.email", COMMITTER_EMAIL],
      ["commit.gpgSign", "false"],
      ["gc.auto", "0"],
    ] as const)
      await runGit(["config", key, value], { gitDir: repo, cwd: repo });
  }

  /** Stages the work tree into the shadow index, refusing one over the file or byte bound. */
  private async stage(botId: string, workspace: BotCheckpointWorkspace) {
    const cwd = this.assertSafeWorkingRoot(workspace.cwd);
    const repo = this.repoDir(botId);
    await this.ensureRepo(repo);
    const options = { gitDir: repo, workTree: cwd, cwd: repo };
    await runGit(["add", "-A", "--", "."], options).catch(() => {
      throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_UNAVAILABLE");
    });
    const staged = nulList(await runGit(["ls-files", "-z"], options).then((r) => r.stdout));
    let bytes = 0;
    for (const relative of staged) {
      const size = sizeOf(path.join(cwd, relative));
      if (size === null) continue;
      bytes += size;
      if (
        staged.length > BOT_CHECKPOINT_LIMITS.maxFiles ||
        bytes > BOT_CHECKPOINT_LIMITS.maxBytes
      ) {
        const reset = await runGit(["reset", "--quiet"], { ...options, allowFailure: true });
        // A first snapshot that is refused has no HEAD to reset to; empty the index instead.
        if (reset.code !== 0)
          await runGit(["read-tree", "--empty"], options).catch(() => undefined);
        throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_LIMIT");
      }
    }
    return { cwd, files: staged.length, bytes };
  }

  private async snapshotWorkspace(
    botId: string,
    workspace: BotCheckpointWorkspace,
    trigger: BotCheckpointTrigger,
  ) {
    const staged = await this.stage(botId, workspace);
    const { cwd, files, bytes } = staged;
    const repo = this.repoDir(botId);
    const options = { gitDir: repo, workTree: cwd, cwd: repo };
    if (files === 0) return { created: false, checkpoint: null };
    const changed = await runGit(["diff", "--cached", "--quiet"], {
      ...options,
      allowFailure: true,
    });
    if (changed.code === 0) return { created: false, checkpoint: null };
    const message = marker(botId, trigger, staged);
    await runGit(["commit", "--quiet", "--no-verify", "-m", message], options).catch(() => {
      throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_UNAVAILABLE");
    });
    const id = (await runGit(["rev-parse", "HEAD"], options)).stdout.trim();
    this.assertSafeCheckpointId(id);
    await runGit(["update-ref", `refs/checkpoints/${id}`, id], options);
    const createdAt = this.ports.now?.() ?? Date.now();
    return {
      created: true,
      checkpoint: {
        id,
        botId,
        createdAt,
        trigger,
        files,
        bytes,
        workspace: cwd,
      } satisfies BotCheckpointRecord,
    };
  }

  private async latestId(repo: string): Promise<string | null> {
    const result = await runGit(["rev-parse", "--verify", "--quiet", "HEAD"], {
      gitDir: repo,
      allowFailure: true,
    });
    return result.code === 0 ? result.stdout.trim() : null;
  }

  private async readCheckpoint(repo: string, id: string): Promise<BotCheckpointRecord> {
    const info = await runGit(["show", "-s", "--format=%ct%x00%B", id], {
      gitDir: repo,
      allowFailure: true,
    });
    if (info.code !== 0) throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_NOT_FOUND");
    const separator = info.stdout.indexOf("\0");
    if (separator < 0) throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_NOT_FOUND");
    const createdAt = Number(info.stdout.slice(0, separator)) * 1000;
    const record = parseMarker(info.stdout.slice(separator + 1).trim(), id, createdAt);
    if (!record) throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_NOT_FOUND");
    return record;
  }

  private async changesAgainst(repo: string, cwd: string, id: string) {
    const diff = await runGit(["diff", "--name-status", "--no-renames", id, "--", "."], {
      gitDir: repo,
      workTree: cwd,
      cwd: repo,
      allowFailure: true,
    });
    const changes = new Map<string, BotCheckpointChange>();
    for (const line of diff.stdout.split("\n")) {
      if (!line) continue;
      const [status, ...rest] = line.split("\t");
      const file = rest.join("\t");
      if (!file || !status) continue;
      const kind = status.startsWith("A")
        ? "added"
        : status.startsWith("D")
          ? "deleted"
          : "modified";
      changes.set(file, { path: file, status: kind, bytes: sizeOf(path.join(cwd, file)) ?? 0 });
    }
    const untracked = nulList(
      (
        await runGit(["ls-files", "--others", "--exclude-standard", "-z"], {
          gitDir: repo,
          workTree: cwd,
          cwd: repo,
          allowFailure: true,
        })
      ).stdout,
    );
    for (const file of untracked)
      changes.set(file, {
        path: file,
        status: "added",
        bytes: sizeOf(path.join(cwd, file)) ?? 0,
      });
    const all = [...changes.values()].sort((a, b) => a.path.localeCompare(b.path));
    return {
      changes: all.slice(0, BOT_CHECKPOINT_LIMITS.restoreChangeLimit),
      truncated: all.length > BOT_CHECKPOINT_LIMITS.restoreChangeLimit,
      total: all.length,
    };
  }

  private async countChanges(repo: string, cwd: string, id: string): Promise<number> {
    return (await this.changesAgainst(repo, cwd, id)).total;
  }

  /**
   * Refuse a directory that is a filesystem root, the home directory, a parent of home, a
   * symlink, or the shadow tree itself. `realpath` resolves junctions before the comparison.
   */
  private assertSafeWorkingRoot(cwd: string): string {
    if (!cwd || !path.isAbsolute(cwd))
      throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_UNSAFE_ROOT");
    let real: string;
    try {
      real = realpathSync.native(cwd);
    } catch {
      throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_NOT_FOUND");
    }
    const info = lstatSync(real);
    if (!info.isDirectory()) throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_UNSAFE_ROOT");
    const target = normalize(real);
    if (target === normalize(path.parse(real).root))
      throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_UNSAFE_ROOT");
    const home = normalize(os.homedir());
    if (target === home || target === normalize(path.dirname(home)))
      throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_UNSAFE_ROOT");
    const shadow = normalize(path.resolve(this.ports.shadowRoot));
    if (isInside(target, shadow) || isInside(shadow, target))
      throw new BotCheckpointsError("SONG_BOT_CHECKPOINTS_UNSAFE_ROOT");
    return real;
  }
}

function marker(
  botId: string,
  trigger: BotCheckpointTrigger,
  staged: { cwd: string; files: number; bytes: number },
  extra: { day?: string } = {},
): string {
  return `${MARKER}${JSON.stringify({
    v: 1,
    botId,
    trigger,
    workspace: staged.cwd,
    files: staged.files,
    bytes: staged.bytes,
    ...extra,
  })}`;
}

/** The host's calendar day, which is what "once a day" means to the person using it. */
function localDay(at: number): string {
  const date = new Date(at);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

function sizeOf(file: string): number | null {
  try {
    const info = lstatSync(file);
    return info.isFile() && !info.isSymbolicLink() ? info.size : 0;
  } catch {
    return null;
  }
}

function parseMarker(message: string, id: string, createdAt: number): BotCheckpointRecord | null {
  const trimmed = message.trim();
  if (!trimmed.startsWith(MARKER)) return null;
  try {
    const parsed = JSON.parse(trimmed.slice(MARKER.length)) as {
      botId?: unknown;
      trigger?: unknown;
      workspace?: unknown;
      files?: unknown;
      bytes?: unknown;
      day?: unknown;
    };
    if (
      typeof parsed.botId !== "string" ||
      typeof parsed.workspace !== "string" ||
      typeof parsed.files !== "number" ||
      typeof parsed.bytes !== "number" ||
      (parsed.trigger !== "turn_start" &&
        parsed.trigger !== "manual" &&
        parsed.trigger !== "before_restore" &&
        parsed.trigger !== "daily")
    )
      return null;
    return {
      id,
      botId: parsed.botId,
      createdAt: Number.isFinite(createdAt) ? createdAt : 0,
      trigger: parsed.trigger,
      files: parsed.files,
      bytes: parsed.bytes,
      workspace: parsed.workspace,
      ...(typeof parsed.day === "string" ? { day: parsed.day } : {}),
    };
  } catch {
    return null;
  }
}

function summarize(record: BotCheckpointRecord): BotCheckpointSummary {
  return {
    id: record.id,
    botId: record.botId,
    createdAt: record.createdAt,
    trigger: record.trigger,
    files: record.files,
    bytes: record.bytes,
  };
}
