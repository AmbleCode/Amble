import { readFile } from "node:fs/promises";
import path from "node:path";
import { writePrivateFileAtomic } from "../../../../server/private-files.js";
import { PROACTIVITY_TOOL } from "./guidance.js";
import type { LookSlot, ProactivitySettings } from "./settings.js";

/** Local-time windows in which a slot's look may start. Outside every window nothing starts. */
export const LOOK_WINDOWS: Record<LookSlot, { from: number; to: number }> = {
  morning: { from: 8, to: 12 },
  afternoon: { from: 13, to: 17 },
  evening: { from: 18, to: 22 },
};

const TICK_MS = 10 * 60_000;
/** Bots woken per tick, so a host with many Bots spreads a slot over its window. */
const PER_TICK = 3;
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

export function lookPrompt(slot: LookSlot): string {
  return [
    `${LOOK_PREFIX} This is your ${slot} look. The person is not waiting on you.`,
    `Call ${PROACTIVITY_TOOL} (action "get") first and follow it.`,
    "Look at what changed since your last look: their messages, the things you track, their apps, the",
    "world. Find the one thing most worth their attention now, or nothing. Prefer doing the work to",
    "suggesting it, so that only their yes is missing. Do not repeat anything they have already heard,",
    "do not nag about an offer they did not answer, and say nothing about topics they cancelled.",
    "If nothing earns a message, reply with the single line: Nothing new.",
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
  /** True while the person's quiet hours are on. Optional. */
  inQuietHours?(): boolean;
  now(): Date;
  diagnostic(code: string, detail?: Record<string, unknown>): void;
}

export interface ProactiveLooks {
  /** Runs one pass now. Never throws. Returns how many Bots were woken. */
  tick(): Promise<number>;
  start(): void;
  dispose(): void;
}

/**
 * Starts a look on each Bot at most once per day and slot, inside that slot's window, when the
 * person has left looks on. A look is one ordinary turn on the Bot's own conversation, audited and
 * admitted like any other prompt; it needs the person's settings to name the slot and never wakes a
 * Bot that is busy, unauthorized or while the Bots runtime is paused. Quiet hours skip the pass.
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

  async function tick(): Promise<number> {
    if (disposed || running) return 0;
    running = true;
    let woken = 0;
    try {
      const now = ports.now();
      const slot = currentSlot(now);
      if (!slot || ports.inQuietHours?.()) return 0;
      const settings = await ports.readSettings();
      if (!settings.enabled || !settings.lookTimes.includes(slot)) return 0;
      await ports.assertRuntimeRunning();
      const marks = await load();
      const stamp = `${dayKey(now)}:${slot}`;
      for (const botId of await ports.listBotIds()) {
        if (disposed || woken >= PER_TICK) break;
        if (marks[botId] === stamp) continue;
        if (!(await ports.authorize(botId)) || !(await ports.canAdmitTurn(botId))) continue;
        marks[botId] = stamp;
        await save();
        const sourceId = `look:${stamp}:${botId}`;
        let auditId: string | null = null;
        try {
          auditId = await ports.audit.startRun({
            botId,
            initiator: { kind: "agent", sourceId },
            action: LOOK_AUDIT_ACTION,
          });
          await ports.sendTurn({
            agentId: botId,
            prompt: lookPrompt(slot),
            clientMessageId: sourceId,
          });
          woken += 1;
        } catch (error) {
          if (auditId) await ports.audit.failRun(auditId, error).catch(() => undefined);
          ports.diagnostic("BOT_PROACTIVE_LOOK_FAILED", { botId });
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
