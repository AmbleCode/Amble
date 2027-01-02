import { readFile } from "node:fs/promises";
import path from "node:path";
import { isQuietHoursAt, type QuietHours } from "@getpaseo/protocol/notification-preferences";
import { writePrivateFileAtomic } from "../../../../server/private-files.js";
import { PROACTIVITY_TOOL } from "./guidance.js";
import type { LookLog } from "./look-log.js";
import type { LookEvery, LookSlot, ProactivitySettings } from "./settings.js";

/** Local-time windows in which a slot's look may start. Outside every window nothing starts. */
export const LOOK_WINDOWS: Record<LookSlot, { from: number; to: number }> = {
  morning: { from: 8, to: 12 },
  afternoon: { from: 13, to: 17 },
  evening: { from: 18, to: 22 },
};

/** How long after a Bot's last look the next one may start, for a repeating schedule. */
export const LOOK_EVERY_MS: Record<LookEvery, number> = {
  "15m": 15 * 60_000,
  "30m": 30 * 60_000,
  hourly: 60 * 60_000,
  daily: 24 * 60 * 60_000,
};

/**
 * The longest a Bot goes without a repeating look while nothing the host can see has changed; it
 * may still find something in files or on the web. The wake rules (first run, something changed,
 * settings changed, longest silence) are adapted from core/ruby/wake.py in
 * AtlasOmnia/ruby-for-hermes at 4c9c5d9, Copyright (c) 2026 Ruby for Hermes contributors, MIT
 * (legal/licenses/ruby-for-hermes-MIT.txt).
 */
export const MAX_QUIET_MS = 3 * 60 * 60_000;
const TICK_MS = 10 * 60_000;
/** How often a Bot looks while the person ignores what it brings up. */
const IGNORED_EVERY_MS = 24 * 60 * 60_000;
/** The longest a look waits for the person to stop chatting. */
const MAX_CHAT_WAIT_MS = 3 * 60 * 60_000;
/** Bots woken per tick, so a host with many Bots spreads a slot over its window. */
const PER_TICK = 3;
/** The ledger entry counting the looks started today, as `<day>=<count>`. */
const COUNT_KEY = "#today";
const MAX_LEDGER = 2000;
export const LOOK_AUDIT_ACTION = "proactive.look";
export const LOOK_PREFIX = "[PROACTIVE LOOK]";

export function currentSlot(now: Date): LookSlot | null {
  const hour = now.getHours();
  for (const slot of Object.keys(LOOK_WINDOWS) as LookSlot[]) {
    const { from, to } = LOOK_WINDOWS[slot];
    if (hour >= from && hour < to) return slot;
  }
  return null;
}

const dayKey = (now: Date) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

export function lookPrompt(
  when: LookSlot | "scheduled",
  muted: readonly string[] = [],
  reactions: readonly { title: string; reaction: string }[] = [],
): string {
  return [
    `${LOOK_PREFIX} This is your ${when === "scheduled" ? "scheduled" : when} look. The person is not waiting on you.`,
    `Call ${PROACTIVITY_TOOL} (action "get") first and follow it.`,
    "Look at what changed since your last look: their messages, the things you track, their apps, the",
    "world. Find the one thing most worth their attention now, or nothing. Prefer doing the work to",
    "suggesting it, so that only their yes is missing. Do not repeat anything they have already heard,",
    "do not nag about an offer they did not answer, and say nothing about topics they cancelled.",
    "If nothing earns a message, end your turn without writing anything.",
    ...(muted.length
      ? [`The person asked not to hear about these again for now: ${JSON.stringify(muted)}`]
      : []),
    ...(reactions.length
      ? [
          `What became of your recent notes, newest first. Learn from it: ${JSON.stringify(reactions)}`,
        ]
      : []),
  ].join("\n");
}

export interface ProactiveLooksPorts {
  readSettings(): Promise<ProactivitySettings>;
  /** Ids of Bots that exist and are not archived. */
  listBotIds(): Promise<readonly string[]>;
  /** Throws when the Bots runtime is paused or unavailable. */
  assertRuntimeRunning(): Promise<void>;
  authorize(agentId: string): Promise<boolean>;
  /** False when the Bot is busy or cannot take a turn now. */
  canAdmitTurn(agentId: string): Promise<boolean>;
  audit: {
    startRun(binding: {
      botId: string;
      initiator: { kind: "agent"; sourceId: string };
      action: string;
    }): Promise<string>;
    failRun(runId: string, reason: unknown): Promise<void>;
  };
  sendTurn(input: { agentId: string; prompt: string; clientMessageId: string }): Promise<void>;
  /** The person's quiet hours, or null when none are set. No look starts inside them. */
  quietHours(): QuietHours | null;
  /** When the host last saw something happen. Absent means never skip. */
  lastActivityAt?(): number;
  /** True when the Bot can look somewhere the host cannot watch (apps, a browser). */
  hasOutsideSources?(botId: string): Promise<boolean>;
  mutedTopics?(botId: string): Promise<readonly string[]>;
  /** The record of recent looks; a failure to write it never stops a look. */
  log?: Pick<LookLog, "started" | "failed">;
  /** What happened to this Bot's recent nudges and look notes. */
  reactions?(botId: string): Promise<readonly { title: string; reaction: string }[]>;
  /** True after several ignored in a row; the Bot then looks once a day at most. */
  ignored?(botId: string): Promise<boolean>;
  /** True while the person is chatting; looks wait. */
  personChatting?(): boolean;
  now(): Date;
  diagnostic(code: string, detail?: Record<string, unknown>): void;
}

export interface ProactiveLooks {
  /** Runs one pass now. Never throws. Returns how many Bots were woken. */
  tick(): Promise<number>;
  start(): void;
  dispose(): void;
}

/** What one pass is looking for: the window or interval it is in, and the mark each Bot gets. */
interface LookPlan {
  slot: LookSlot | null;
  every: LookEvery | null;
  stamp: string;
}

/** Either a repeating schedule or the times of day the person chose, never both; null when none applies now. */
function planFor(settings: ProactivitySettings, now: Date): LookPlan | null {
  if (!settings.enabled) return null;
  if (settings.lookEvery)
    return { slot: null, every: settings.lookEvery, stamp: `t:${now.getTime()}` };
  const slot = currentSlot(now);
  if (!slot || !settings.lookTimes.includes(slot)) return null;
  return { slot, every: null, stamp: `${dayKey(now)}:${slot}` };
}

function isDue(mark: string | undefined, plan: LookPlan, now: Date): boolean {
  if (!plan.every) return mark !== plan.stamp;
  const last = mark?.startsWith("t:") ? Number(mark.slice(2)) : Number.NaN;
  return !Number.isFinite(last) || now.getTime() - last >= LOOK_EVERY_MS[plan.every];
}

/** How many looks have started on `day`. */
function startedOn(marks: Record<string, string>, day: string): number {
  const [at, count] = marks[COUNT_KEY]?.split("=") ?? [];
  return at === day ? Number(count) || 0 : 0;
}

/**
 * Starts a look on each Bot at most once per day and slot, inside that slot's window, when the
 * person has left looks on. A look is one ordinary turn on the Bot's own conversation, audited and
 * admitted like any other prompt; it needs the person's settings to name the slot and never wakes a
 * Bot that is busy, unauthorized or while the Bots runtime is paused. Quiet hours skip the pass, and
 * the person's daily limit, when they set one, ends the day's looks across all Bots.
 */
export function createProactiveLooks(
  ports: ProactiveLooksPorts,
  options: { directory: string },
): ProactiveLooks {
  const file = path.join(options.directory, "looks.json");
  let ledger: Record<string, string> | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let disposed = false;
  let running = false;
  let waitingSince: number | null = null;

  async function load(): Promise<Record<string, string>> {
    if (ledger) return ledger;
    try {
      const raw = JSON.parse(await readFile(file, "utf8")) as Record<string, string>;
      ledger = raw && typeof raw === "object" ? raw : {};
    } catch {
      ledger = {};
    }
    return ledger;
  }

  async function save(): Promise<void> {
    const entries = Object.entries(ledger ?? {}).slice(-MAX_LEDGER);
    await writePrivateFileAtomic(file, JSON.stringify(Object.fromEntries(entries)), {
      ownerOnlyAcl: true,
    });
  }

  /** Starts one audited look on a Bot. False when it could not be started. */
  async function look(botId: string, plan: LookPlan): Promise<boolean> {
    const sourceId = `look:${plan.stamp}:${botId}`;
    let auditId: string | null = null;
    try {
      auditId = await ports.audit.startRun({
        botId,
        initiator: { kind: "agent", sourceId },
        action: LOOK_AUDIT_ACTION,
      });
      const muted = (await ports.mutedTopics?.(botId)) ?? [];
      const reactions = (await ports.reactions?.(botId)) ?? [];
      await ports.log
        ?.started({
          id: sourceId,
          agentId: botId,
          at: ports.now().getTime(),
          when: plan.slot ?? "scheduled",
        })
        .catch(() => undefined);
      await ports.sendTurn({
        agentId: botId,
        prompt: lookPrompt(plan.slot ?? "scheduled", muted, reactions),
        clientMessageId: sourceId,
      });
      return true;
    } catch (error) {
      if (auditId) await ports.audit.failRun(auditId, error).catch(() => undefined);
      await ports.log?.failed(sourceId).catch(() => undefined);
      ports.diagnostic("BOT_PROACTIVE_LOOK_FAILED", { botId });
      return false;
    }
  }

  /**
   * True only when all of these hold: the last look was under MAX_QUIET_MS ago and on the same
   * day, the settings are unchanged, the host saw nothing happen since, and the Bot has no source
   * the host cannot watch. Anything unknown wakes the Bot.
   */
  async function nothingHappened(
    botId: string,
    woke: string | undefined,
    signature: string,
    now: Date,
  ): Promise<boolean> {
    if (!ports.lastActivityAt || !ports.hasOutsideSources || !woke) return false;
    const [at, day, ...rest] = woke.split("|");
    const since = Number(at);
    if (!Number.isFinite(since) || now.getTime() - since >= MAX_QUIET_MS) return false;
    if (day !== dayKey(now) || rest.join("|") !== signature) return false;
    if (ports.lastActivityAt() >= since) return false;
    return !(await ports.hasOutsideSources(botId).catch(() => true));
  }

  /**
   * Waits while the person is chatting, without marking any Bot. Not past MAX_CHAT_WAIT_MS, nor
   * past the end of a time-of-day window, so a look is put off and never lost.
   */
  function waitForQuietChat(plan: LookPlan, now: Date): boolean {
    if (!ports.personChatting?.()) {
      waitingSince = null;
      return false;
    }
    waitingSince ??= now.getTime();
    if (now.getTime() - waitingSince >= MAX_CHAT_WAIT_MS) return false;
    return !plan.slot || currentSlot(new Date(now.getTime() + TICK_MS)) === plan.slot;
  }

  /** True while the person ignores this Bot and it already looked within the last day. */
  async function slowedDown(botId: string, woke: string | undefined, now: Date): Promise<boolean> {
    const since = Number(woke?.split("|")[0]);
    if (!Number.isFinite(since) || now.getTime() - since >= IGNORED_EVERY_MS) return false;
    return (await ports.ignored?.(botId)) ?? false;
  }

  async function tick(): Promise<number> {
    if (disposed || running) return 0;
    running = true;
    let woken = 0;
    try {
      const now = ports.now();
      const quiet = ports.quietHours();
      if (quiet && isQuietHoursAt(quiet, now)) return 0;
      const settings = await ports.readSettings();
      const plan = planFor(settings, now);
      if (!plan || waitForQuietChat(plan, now)) return 0;
      await ports.assertRuntimeRunning();
      const marks = await load();
      const day = dayKey(now);
      const limit = settings.dailyLookLimit ?? Number.POSITIVE_INFINITY;
      for (const botId of await ports.listBotIds()) {
        if (disposed || woken >= PER_TICK || startedOn(marks, day) >= limit) break;
        if (!isDue(marks[botId], plan, now)) continue;
        if (!(await ports.authorize(botId)) || !(await ports.canAdmitTurn(botId))) continue;
        const signature = JSON.stringify(settings);
        const wokeKey = `woke:${botId}`;
        if (await slowedDown(botId, marks[wokeKey], now)) continue;
        // A skipped Bot keeps its mark, so the next pass checks again.
        if (
          settings.skipQuietLooks !== false &&
          (await nothingHappened(botId, marks[wokeKey], signature, now))
        )
          continue;
        marks[botId] = plan.stamp;
        marks[wokeKey] = `${now.getTime()}|${dayKey(now)}|${signature}`;
        await save();
        if (await look(botId, plan)) {
          woken += 1;
          marks[COUNT_KEY] = `${day}=${startedOn(marks, day) + 1}`;
          await save();
        }
      }
    } catch (error) {
      ports.diagnostic("BOT_PROACTIVE_LOOK_SKIPPED", { error: String(error) });
    } finally {
      running = false;
    }
    return woken;
  }

  return {
    tick,
    start() {
      if (timer || disposed) return;
      timer = setInterval(() => void tick(), TICK_MS);
      (timer as unknown as { unref?: () => void }).unref?.();
    },
    dispose() {
      disposed = true;
      if (timer) clearInterval(timer);
      timer = undefined;
    },
  };
}
