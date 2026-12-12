import type { AgentAttachment } from "@getpaseo/protocol/messages";
import type { CreateScheduleInput, StoredSchedule } from "@getpaseo/protocol/schedule/types";
import type { Logger } from "pino";
import type { LimitPolicy } from "@getpaseo/protocol/limit-policy";
import { formatResetTime } from "../amble-routing/index.js";
import { chooseRestart, type LimitedAccount } from "./plan.js";
import {
  AUTO_RESTART_NAME_PREFIX,
  AUTO_RESTART_PROMPT,
  buildContinuationAttachment,
  continuationChildren,
  isAutoRestartSchedule,
  isNotSentAutoRestart,
  type ContinuationChildFacts,
} from "./schedule.js";
import type { AutoRestartStore, PendingRestart } from "./store.js";

/** Continuations sent in a row that each hit a limit again before Amble stops trying. */
export const MAX_CONSECUTIVE_RESTARTS = 5;

export const AUTO_RESTART_DIAGNOSTIC_CODES = {
  FAILED: "AUTO_RESTART_SCHEDULE_FAILED",
  STOPPED: "AUTO_RESTART_STOPPED",
} as const;

/** The parts of the schedule service that hold and fire the continuation. */
export interface AutoRestartSchedules {
  create(input: CreateScheduleInput): Promise<StoredSchedule>;
  list(): Promise<StoredSchedule[]>;
  delete(id: string): Promise<void>;
}

/**
 * What the person is told outside the chat. The host words it; it never carries message text.
 * `waiting` and `continued` are news; `not-sent` and `stopped` ask the person to look.
 */
export type AutoRestartAlert =
  | { kind: "waiting"; when: string }
  | { kind: "continued" }
  | { kind: "not-sent" }
  | { kind: "stopped"; attempts: number };

export interface AutoRestartRequest {
  agentId: string;
  /** The connection the chat is left on. */
  providerId: string;
  source: PendingRestart["source"];
  accounts: readonly LimitedAccount[];
  /** False once the request that hit the limit has been replaced. */
  isCurrent: () => boolean;
}

/** The facts about a chat its "When a limit is hit" policy is looked up from. */
export interface LimitPolicyChat {
  labels: Readonly<Record<string, string>>;
  workspaceId?: string | null;
  /** Whether the chat has a switching list (Amble Routing or Automatic switching). */
  switching: boolean;
}

/** What the account-switching coordinator needs from Auto Restart. */
export interface AutoRestartPort {
  plan(request: AutoRestartRequest): Promise<void>;
  /**
   * The chat's "When a limit is hit" policy. Null while the owner has not turned Auto Restart on,
   * and for a chat without a switching list that no one chose a policy for. A port without it
   * keeps the original behaviour: switching chats switch, then wait.
   */
  limitPolicy?(chat: LimitPolicyChat): LimitPolicy | null;
  /** The chat moved on: a message, an account switch or a completed turn. */
  cancel(agentId: string): Promise<void>;
}

export interface AutoRestartServiceOptions {
  store: AutoRestartStore;
  schedules: AutoRestartSchedules;
  /** The host setting; off until the owner turns it on. */
  enabled: () => boolean;
  /** See `AutoRestartPort.limitPolicy`; consulted only while `enabled`. */
  limitPolicy?: (chat: LimitPolicyChat) => LimitPolicy | null;
  /** Whether the chat still exists on the connection and switching list it was waiting on. */
  stillApplies(agentId: string, pending: PendingRestart): Promise<boolean>;
  /** This chat's unfinished child chats, for the continuation attachment. */
  children?: (
    agentId: string,
  ) => Promise<readonly ContinuationChildFacts[]> | readonly ContinuationChildFacts[];
  notify(agentId: string, level: "info" | "warning", message: string): Promise<unknown>;
  /** A push or in-app notification for the person; delivery follows their notification settings. */
  alert?(agentId: string, alert: AutoRestartAlert): void;
  logger: Pick<Logger, "warn">;
  now?: () => number;
  timeZone?: string;
}

/**
 * One pending continuation per chat, as an ordinary one-time schedule on the chat. It adds no
 * timer and no authority: the schedule service fires it as a normal message in the chat's own
 * permission mode, and waits while the chat is busy or an approval is pending.
 */
export class AutoRestartService implements AutoRestartPort {
  private readonly now: () => number;
  /** Per-chat work runs in order so two failures never leave two schedules. */
  private readonly lanes = new Map<string, Promise<unknown>>();
  /** Bumped synchronously by every cancel, so work already queued sees it. */
  private readonly generations = new Map<string, number>();
  /** Not-sent continuations already announced by this process, so a tick never repeats one. */
  private readonly announcedNotSent = new Set<string>();

  constructor(private readonly options: AutoRestartServiceOptions) {
    this.now = options.now ?? Date.now;
  }

  limitPolicy(chat: LimitPolicyChat): LimitPolicy | null {
    if (!this.options.enabled()) return null;
    return this.options.limitPolicy?.(chat) ?? (chat.switching ? "switch-then-wait" : null);
  }

  /** Never rejects: a failure to schedule is reported in the chat. */
  plan(request: AutoRestartRequest): Promise<void> {
    const { agentId } = request;
    const generation = this.generation(agentId);
    const current = () =>
      this.options.enabled() && generation === this.generation(agentId) && request.isCurrent();
    return this.inLane(agentId, async () => {
      try {
        await this.schedule(request, current);
      } catch (error) {
        this.options.logger.warn(
          { agentId, code: AUTO_RESTART_DIAGNOSTIC_CODES.FAILED, err: error },
          "agent.auto_restart_schedule_failed",
        );
        await this.options
          .notify(
            agentId,
            "warning",
            `${AUTO_RESTART_DIAGNOSTIC_CODES.FAILED}: Amble could not schedule this chat to continue. Send a message after the limit resets.`,
          )
          .catch(() => {});
      }
    });
  }

  cancel(agentId: string): Promise<void> {
    this.generations.set(agentId, this.generation(agentId) + 1);
    if (!this.options.store.get(agentId)) return Promise.resolve();
    return this.inLane(agentId, async () => {
      try {
        this.options.store.set(agentId, { attempts: 0 });
        await this.removeSchedules(agentId);
      } catch (error) {
        // The schedule is checked again before it is sent, so a failed removal cannot send it.
        this.options.logger.warn({ agentId, err: error }, "agent.auto_restart_cancel_failed");
      }
    });
  }

  /** The setting was turned off. Other schedules are untouched. */
  async cancelAll(): Promise<void> {
    const chats = new Set(this.options.store.pendingChats());
    for (const schedule of await this.options.schedules.list())
      if (isAutoRestartSchedule(schedule) && schedule.target.type === "agent")
        chats.add(schedule.target.agentId);
    for (const agentId of chats) {
      await this.cancel(agentId);
      await this.inLane(agentId, () => this.removeSchedules(agentId));
    }
  }

  /**
   * Asked by the schedule service before a due schedule is sent. False removes it: it was
   * cancelled, the setting is off, or the chat is no longer waiting on the same accounts.
   */
  async admitDueRun(schedule: StoredSchedule): Promise<boolean> {
    if (!isAutoRestartSchedule(schedule) || schedule.target.type !== "agent") return true;
    const { agentId } = schedule.target;
    try {
      const pending = this.options.store.get(agentId)?.pending;
      if (!this.options.enabled() || pending?.scheduleId !== schedule.id) return false;
      const applies = await this.options.stillApplies(agentId, pending);
      // Read again: a message may have cancelled it during the check.
      const state = this.options.store.get(agentId);
      if (state?.pending?.scheduleId !== schedule.id) return false;
      if (!applies) {
        this.options.store.set(agentId, { attempts: state.attempts });
        return false;
      }
      // Counted once, however many ticks it waits for a busy chat.
      if (!state.pending.sent)
        this.options.store.set(agentId, {
          attempts: state.attempts + 1,
          pending: { ...state.pending, sent: true },
        });
      if (!state.pending.sent) this.alert(agentId, { kind: "continued" });
      return true;
    } catch (error) {
      this.options.logger.warn({ agentId, err: error }, "agent.auto_restart_check_failed");
      return false;
    }
  }

  /**
   * The attachment a due auto-restart send carries: what was interrupted, when usage returns, and
   * the parent's unfinished child chats. Null for any other schedule, or when this schedule no
   * longer owns the chat. Children that already wait keep their own continuation; none is created.
   */
  async continuationAttachment(
    schedule: StoredSchedule,
    scheduledFor?: string | null,
  ): Promise<AgentAttachment | null> {
    if (!isAutoRestartSchedule(schedule) || schedule.target.type !== "agent") return null;
    const agentId = schedule.target.agentId;
    const pending = this.options.store.get(agentId)?.pending;
    if (!pending || pending.scheduleId !== schedule.id) return null;
    const facts = (await this.options.children?.(agentId)) ?? [];
    const waiting = new Map<string, string | null>();
    if (facts.length > 0) {
      const schedules = await this.options.schedules.list();
      for (const fact of facts) {
        const childPending = this.options.store.get(fact.agentId)?.pending;
        if (!childPending) continue;
        const child = schedules.find((entry) => entry.id === childPending.scheduleId);
        const due = child
          ? (child.nextRunAt ?? (child.cadence.type === "at" ? child.cadence.at : null))
          : null;
        waiting.set(fact.agentId, due);
      }
    }
    return buildContinuationAttachment({
      version: 1,
      interruptedAt: new Date(pending.plannedAt ?? this.now()).toISOString(),
      resetsAt:
        pending.resetsAt !== undefined
          ? new Date(pending.resetsAt).toISOString()
          : (scheduledFor ?? null),
      source: pending.source,
      children: continuationChildren({ facts, waiting }),
    });
  }

  /**
   * Host start. Schedules the service no longer tracks, and finished ones, are removed; a tracked
   * chat whose schedule is gone is forgotten. Pending ones keep their time, and fire on the next
   * tick when that passed while the computer was off or asleep. A continuation the host claimed
   * but stopped before sending is kept as "Not sent" for the owner to send again, never retried.
   */
  async recover(): Promise<void> {
    if (!this.options.enabled()) return this.cancelAll();
    const live = new Set<string>();
    for (const schedule of await this.options.schedules.list()) {
      if (!isAutoRestartSchedule(schedule) || schedule.target.type !== "agent") continue;
      const agentId = schedule.target.agentId;
      const pending = this.options.store.get(agentId)?.pending;
      if (schedule.status === "active" && pending?.scheduleId === schedule.id) {
        live.add(agentId);
      } else if (!isNotSentAutoRestart(schedule)) {
        await this.options.schedules.delete(schedule.id);
      } else if (!this.announcedNotSent.has(schedule.id)) {
        // A not-sent continuation stays for the owner; the loop below clears its association.
        this.announcedNotSent.add(schedule.id);
        this.alert(agentId, { kind: "not-sent" });
      }
    }
    for (const agentId of this.options.store.pendingChats()) {
      const state = this.options.store.get(agentId);
      if (state && !live.has(agentId))
        this.options.store.set(agentId, { attempts: state.attempts });
    }
  }

  private async schedule(request: AutoRestartRequest, current: () => boolean): Promise<void> {
    const { agentId, providerId, source } = request;
    if (!current()) return;
    const now = this.now();
    const restart = chooseRestart(request.accounts, now);
    if (!restart) {
      // A chat waiting on its own account has no other way to continue: say so.
      if (
        source === "same-account" &&
        request.accounts.some((account) => account.reason === "usage")
      )
        await this.options.notify(
          agentId,
          "info",
          `${AUTO_RESTART_NAME_PREFIX}the provider did not say when usage returns, so this chat will not continue on its own. Send a message after the limit resets.`,
        );
      return;
    }
    const attempts = this.options.store.get(agentId)?.attempts ?? 0;
    this.options.store.set(agentId, { attempts });
    await this.removeSchedules(agentId);
    if (attempts >= MAX_CONSECUTIVE_RESTARTS) {
      await this.options.notify(
        agentId,
        "warning",
        `${AUTO_RESTART_DIAGNOSTIC_CODES.STOPPED}: This chat was continued ${attempts} times in a row and hit a limit each time, so Auto Restart stopped. Send a message to continue.`,
      );
      this.alert(agentId, { kind: "stopped", attempts });
      return;
    }
    if (!current()) return;
    const when = formatResetTime(restart.at, { now, timeZone: this.options.timeZone });
    const summary = `will continue at ${when} on ${restart.account}`;
    const schedule = await this.options.schedules.create({
      name: `${AUTO_RESTART_NAME_PREFIX}${summary}`,
      prompt: AUTO_RESTART_PROMPT,
      cadence: { type: "at", at: new Date(restart.at).toISOString() },
      target: { type: "agent", agentId },
      maxRuns: 1,
    });
    if (!current()) {
      await this.options.schedules.delete(schedule.id);
      return;
    }
    this.options.store.set(agentId, {
      attempts,
      pending: {
        scheduleId: schedule.id,
        providerId,
        source,
        plannedAt: now,
        resetsAt: restart.resetsAt,
      },
    });
    await this.options.notify(
      agentId,
      "info",
      `${AUTO_RESTART_NAME_PREFIX}${summary}. Choose Cancel above the message box to stop it.`,
    );
    this.alert(agentId, { kind: "waiting", when });
  }

  /** Every continuation of this chat except one being sent right now. */
  private async removeSchedules(agentId: string): Promise<void> {
    for (const schedule of await this.options.schedules.list()) {
      if (
        !isAutoRestartSchedule(schedule) ||
        schedule.target.type !== "agent" ||
        schedule.target.agentId !== agentId ||
        schedule.runs.some((run) => run.status === "running")
      )
        continue;
      await this.options.schedules.delete(schedule.id);
    }
  }

  /** Never throws and never waits: a notification must not hold up or fail a continuation. */
  private alert(agentId: string, alert: AutoRestartAlert): void {
    try {
      this.options.alert?.(agentId, alert);
    } catch (error) {
      this.options.logger.warn({ agentId, err: error }, "agent.auto_restart_alert_failed");
    }
  }

  private generation(agentId: string): number {
    return this.generations.get(agentId) ?? 0;
  }

  private inLane<T>(agentId: string, task: () => Promise<T>): Promise<T> {
    const next = (this.lanes.get(agentId) ?? Promise.resolve()).catch(() => {}).then(task);
    this.lanes.set(agentId, next);
    return next;
  }
}
