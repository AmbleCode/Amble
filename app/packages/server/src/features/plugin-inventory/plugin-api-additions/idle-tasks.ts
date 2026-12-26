/**
 * Idle-scheduled plugin jobs, written for Amble's plugin process.
 *
 * The scheduler lives inside the plugin's own process, so the existing gates apply unchanged:
 * it runs only while the plugin is installed, trusted and enabled (`pluginsEnabled`), and stops
 * when the plugin stops. The task receives plain data only and reaches host APIs through its own
 * closure, so it gains no authority beyond what the plugin already has.
 */
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const HOUR_MS = 3_600_000;
export const IDLE_TASK_MIN_INTERVAL_HOURS = 1;
const TASK_NAME = /^[a-z][a-z0-9_-]{0,63}$/;

export interface PluginIdleTaskInfo {
  name: string;
  idleForSeconds: number;
  /** ISO time of the previous finished run, or null. */
  lastRunAt: string | null;
  runCount: number;
}

export interface PluginIdleTask {
  /** Lowercase letters, digits, `-` and `_`; unique within the plugin. */
  name: string;
  /** Returns an optional one-line summary, recorded in the task's state file. */
  run(info: PluginIdleTaskInfo): void | string | Promise<void | string>;
  /** Minimum time between runs. Values under one hour are raised to one hour. */
  intervalHours: number;
  /** The host must have shown no activity for this long first. Default 2. */
  minIdleHours?: number;
  /** `defer` (default): the first observation waits one interval. `immediate`: eligible at once. */
  firstRun?: "defer" | "immediate";
}

interface IdleTaskState {
  lastRunAt: string | null;
  runCount: number;
  /** Set by the owner editing the state file. A paused task never runs. */
  paused: boolean;
  lastSummary: string | null;
  lastStatus: "ok" | "error" | null;
  lastError: string | null;
}

export interface IdleTaskSchedulerOptions {
  /** The plugin's data directory. State is `<dir>/idle-tasks/<name>.json`. */
  dataDirectory: string;
  /** Epoch ms of the latest host activity the plugin process observed. */
  lastActivityAt(): number;
  now?: () => number;
  /** How often to look for due tasks. Default 5 minutes. */
  pollMs?: number;
  onError?: (name: string, error: unknown) => void;
}

const EMPTY: IdleTaskState = {
  lastRunAt: null,
  runCount: 0,
  paused: false,
  lastSummary: null,
  lastStatus: null,
  lastError: null,
};

export class IdleTaskScheduler {
  private readonly tasks = new Map<string, PluginIdleTask>();
  private readonly running = new Set<string>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  private readonly now: () => number;
  private readonly options: IdleTaskSchedulerOptions;

  // No parameter property: the plugin process loads this file with Node's type stripping.
  constructor(options: IdleTaskSchedulerOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
  }

  register(task: PluginIdleTask): () => void {
    if (this.stopped) throw new Error("Idle tasks are stopped");
    if (!task || typeof task.run !== "function") throw new Error("Idle task must provide run()");
    if (typeof task.name !== "string" || !TASK_NAME.test(task.name)) {
      throw new Error(`Invalid idle task name: ${String(task.name)}`);
    }
    if (!Number.isFinite(task.intervalHours) || task.intervalHours <= 0) {
      throw new Error("Idle task intervalHours must be a positive number");
    }
    if (this.tasks.has(task.name)) throw new Error(`Idle task already registered: ${task.name}`);
    this.tasks.set(task.name, task);
    if (!this.timer) {
      this.timer = setInterval(() => void this.tick(), this.options.pollMs ?? 5 * 60_000);
      this.timer.unref?.();
    }
    return () => {
      if (this.tasks.get(task.name) === task) this.tasks.delete(task.name);
    };
  }

  stop(): void {
    this.stopped = true;
    this.tasks.clear();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Runs every due task once. Exposed for tests and for the poll timer. */
  async tick(): Promise<void> {
    for (const task of this.tasks.values()) {
      if (this.stopped) return;
      if (this.tasks.get(task.name) !== task) continue;
      try {
        await this.consider(task);
      } catch (error) {
        this.options.onError?.(task.name, error);
      }
    }
  }

  private stateFile(name: string): string {
    return path.join(this.options.dataDirectory, "idle-tasks", `${name}.json`);
  }

  private async load(name: string): Promise<IdleTaskState | null> {
    try {
      const parsed: unknown = JSON.parse(await readFile(this.stateFile(name), "utf8"));
      if (typeof parsed !== "object" || parsed === null) return null;
      const value = parsed as Partial<IdleTaskState>;
      return {
        lastRunAt: typeof value.lastRunAt === "string" ? value.lastRunAt : null,
        runCount: typeof value.runCount === "number" ? value.runCount : 0,
        paused: value.paused === true,
        lastSummary: typeof value.lastSummary === "string" ? value.lastSummary : null,
        lastStatus:
          value.lastStatus === "ok" || value.lastStatus === "error" ? value.lastStatus : null,
        lastError: typeof value.lastError === "string" ? value.lastError : null,
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      // Unreadable state is treated as paused rather than rerun blindly.
      return { ...EMPTY, paused: true, lastStatus: "error", lastError: "state unreadable" };
    }
  }

  private async save(name: string, state: IdleTaskState): Promise<void> {
    const file = this.stateFile(name);
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    const temp = `${file}.${process.pid}.tmp`;
    await writeFile(temp, JSON.stringify(state), { mode: 0o600 });
    await rename(temp, file);
  }

  private async consider(task: PluginIdleTask): Promise<void> {
    if (this.running.has(task.name)) return;
    const now = this.now();
    const intervalMs = Math.max(task.intervalHours, IDLE_TASK_MIN_INTERVAL_HOURS) * HOUR_MS;
    let state = await this.load(task.name);
    if (state?.paused) return;
    if (!state) {
      // First observation seeds the clock; a deferred task waits one interval from now.
      const immediate = task.firstRun === "immediate";
      state = { ...EMPTY, lastRunAt: immediate ? null : new Date(now).toISOString() };
      await this.save(task.name, state);
      if (!immediate) return;
    }
    const last = state.lastRunAt ? Date.parse(state.lastRunAt) : null;
    if (last !== null && Number.isFinite(last) && now - last < intervalMs) return;
    const idleMs = now - this.options.lastActivityAt();
    const minIdleMs = (task.minIdleHours ?? 2) * HOUR_MS;
    if (idleMs < minIdleMs) return;

    // Claim file: a second process for the same plugin never overlaps this run.
    const claim = `${this.stateFile(task.name)}.claim`;
    let handle;
    try {
      await mkdir(path.dirname(claim), { recursive: true, mode: 0o700 });
      handle = await open(claim, "wx", 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") {
        // A stale claim older than a day is a crashed run; clear it and wait for the next tick.
        const age = await this.claimAge(claim);
        if (age !== null && age > 24 * HOUR_MS) await rm(claim, { force: true });
        return;
      }
      throw error;
    }
    this.running.add(task.name);
    try {
      await handle.close();
      const next: IdleTaskState = { ...state };
      try {
        const summary = await task.run({
          name: task.name,
          idleForSeconds: Math.floor(idleMs / 1000),
          lastRunAt: state.lastRunAt,
          runCount: state.runCount,
        });
        next.lastStatus = "ok";
        next.lastError = null;
        next.lastSummary = typeof summary === "string" ? summary.slice(0, 500) : null;
      } catch (error) {
        // Recorded, never raised into the scheduler.
        next.lastStatus = "error";
        next.lastError = (error instanceof Error ? error.message : String(error)).slice(0, 500);
        this.options.onError?.(task.name, error);
      }
      next.lastRunAt = new Date(this.now()).toISOString();
      next.runCount = state.runCount + 1;
      await this.save(task.name, next);
    } finally {
      this.running.delete(task.name);
      await rm(claim, { force: true });
    }
  }

  private async claimAge(claim: string): Promise<number | null> {
    try {
      return this.now() - (await stat(claim)).mtimeMs;
    } catch {
      return null;
    }
  }
}
