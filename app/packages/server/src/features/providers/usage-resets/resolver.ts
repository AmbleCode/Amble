import { MAX_COOLDOWN_MS, MAX_MONTHLY_RESET_MS } from "../../routing/amble-routing/usage-store.js";

/** Two readings of one window whose ends differ by no more than this are the same window. */
export const SAME_WINDOW_TOLERANCE_MS = 60_000;
/**
 * A reset further ahead than routing's longest cooldown is not believed, except for a monthly
 * window, which is believed for up to a month.
 */
export const MAX_RESET_AHEAD_MS = MAX_COOLDOWN_MS;

export type UsageResetSource = "provider-error" | "live-window" | "usage-source";

/** When a connection has usage again, and which of the three readings said so. */
export interface ResolvedUsageReset {
  /** Epoch milliseconds. */
  resetsAt: number;
  source: UsageResetSource;
  /** The usage window, such as `five_hour` or `weekly`, when one is known. */
  window?: string;
}

/** The fields of a usage window this reads; the usage sources' own window shape fits. */
export interface UsageWindowReading {
  id: string;
  usedPct?: number | null;
  /** ISO time the window ends. */
  resetsAt?: string | null;
  /** Full length of the window, when the provider reports it. */
  durationSeconds?: number;
  /** ISO time the provider itself forecasts the window runs out. */
  runsOutAt?: string | null;
}

/** The fullest live window on a connection, for showing used, "runs out at" and "back at". */
export interface LiveConnectionUsage {
  window: string;
  usedPct: number | null;
  /** Epoch milliseconds the window ends. */
  resetsAt: number;
  /** Epoch milliseconds the window is forecast to run out, when that is before it resets. */
  runsOutAt: number | null;
  /** Epoch milliseconds of the reading. */
  observedAt: number;
}

export interface UsageResetResolverOptions {
  now?: () => number;
  /**
   * The windows the usage registry last reported for the account a chat runs under. Read-only:
   * it answers from what the registry already holds and never contacts a provider. Asked only
   * for a known chat, after the failure and the live windows had no answer.
   */
  usageSource?: (query: {
    connectionId: string;
    agentId: string;
  }) => Promise<readonly UsageWindowReading[] | null>;
}

export interface ResolveUsageResetInput {
  /** The connection (provider id) the chat ran on when it hit the limit. */
  connectionId: string;
  agentId?: string;
  failure?: {
    message: string;
    /** The time the failure text or headers carried, already parsed. */
    resetsAt?: number;
  };
}

/** How a newly read window end relates to the end already held for that window. */
export function reconcileReset(
  anchor: number | undefined,
  observed: number,
): { resetsAt: number; change: "first" | "same" | "rollover" | "revised" } {
  if (anchor === undefined) return { resetsAt: observed, change: "first" };
  if (Math.abs(observed - anchor) <= SAME_WINDOW_TOLERANCE_MS)
    return { resetsAt: anchor, change: "same" };
  // A materially later end means the old window already reset and a new one started.
  if (observed > anchor) return { resetsAt: observed, change: "rollover" };
  // A materially earlier end is the provider revising the window: follow it.
  return { resetsAt: observed, change: "revised" };
}

const NAMED_WINDOWS: readonly [RegExp, string][] = [
  [/\b(?:5|five)[- ]hour\b|\bsession (?:usage )?limit\b/i, "five_hour"],
  [/\bweekly\b|\b(?:7|seven)[- ]day\b/i, "weekly"],
  [/\bmonthly\b/i, "monthly"],
];

/** The window a limit failure blames, in the usage sources' window ids. */
export function failureWindow(message: string): string | undefined {
  for (const [pattern, id] of NAMED_WINDOWS) if (pattern.test(message)) return id;
  return undefined;
}

interface HeldWindow {
  resetsAt: number;
  usedPct?: number;
  observedAt?: number;
  durationSeconds?: number;
  runsOutAt?: number;
}

/**
 * Answers "when does this connection have usage again?" from, in order: the failure's own hint,
 * the live window the provider last reported while a turn ran on that connection (Claude's
 * `rate_limit_event`, Codex's rate-limit update), and the usage registry's report. Holds only
 * window ends and percentages in memory; no credential and no provider text.
 */
export class UsageResetResolver {
  private readonly now: () => number;
  private readonly live = new Map<string, Map<string, HeldWindow>>();

  constructor(private readonly options: UsageResetResolverOptions = {}) {
    this.now = options.now ?? Date.now;
  }

  /** Usage a turn on this connection reported. Small jitter in a window's end is ignored. */
  observe(connectionId: string, windows: readonly UsageWindowReading[]): void {
    let held = this.live.get(connectionId);
    for (const window of windows) {
      const usedPct = finitePct(window.usedPct);
      const observed = this.believable(parseInstant(window.resetsAt), window);
      const previous = held?.get(window.id);
      if (observed === undefined) {
        // Usage moved but the reading carries no end: keep the end already known.
        if (previous && usedPct !== undefined) {
          previous.usedPct = usedPct;
          previous.observedAt = this.now();
        }
        continue;
      }
      const duration = window.durationSeconds;
      const runsOutAt = parseInstant(window.runsOutAt);
      held ??= new Map();
      held.set(window.id, {
        resetsAt: reconcileReset(this.current(window.id, previous)?.resetsAt, observed).resetsAt,
        observedAt: this.now(),
        ...(usedPct !== undefined ? { usedPct } : {}),
        ...(typeof duration === "number" && Number.isFinite(duration) && duration > 0
          ? { durationSeconds: duration }
          : {}),
        ...(runsOutAt !== undefined ? { runsOutAt } : {}),
      });
    }
    if (held?.size) this.live.set(connectionId, held);
  }

  /**
   * The fullest window a turn on this connection last reported, with a "runs out at" forecast.
   * Read-only and synchronous: it answers from memory and never asks the usage source.
   */
  liveConnections(): string[] {
    return [...this.live.keys()];
  }

  liveUsage(connectionId: string): LiveConnectionUsage | null {
    const windows = [...(this.live.get(connectionId) ?? [])].flatMap(([id, window]) => {
      const current = this.current(id, window);
      return current ? [{ id, ...current }] : [];
    });
    const chosen = this.pick(windows, undefined);
    const window = chosen ? windows.find((candidate) => candidate.id === chosen.window) : undefined;
    if (!window) return null;
    const observedAt = window.observedAt ?? this.now();
    return {
      window: window.id,
      usedPct: window.usedPct ?? null,
      resetsAt: window.resetsAt,
      runsOutAt: forecastRunsOut(window, observedAt),
      observedAt,
    };
  }

  /** Null when none of the three readings has a believable time ahead. */
  async resolve(input: ResolveUsageResetInput): Promise<ResolvedUsageReset | null> {
    const named = input.failure ? failureWindow(input.failure.message) : undefined;
    const hinted = this.believable(input.failure?.resetsAt, named ? { id: named } : undefined);
    if (hinted !== undefined)
      return { resetsAt: hinted, source: "provider-error", ...(named ? { window: named } : {}) };
    const live = this.pick(
      [...(this.live.get(input.connectionId) ?? [])].flatMap(([id, window]) => {
        const current = this.current(id, window);
        return current ? [{ id, ...current }] : [];
      }),
      named,
    );
    if (live) return { ...live, source: "live-window" };
    if (!input.agentId || !this.options.usageSource) return null;
    let reported: readonly UsageWindowReading[] | null;
    try {
      reported = await this.options.usageSource({
        connectionId: input.connectionId,
        agentId: input.agentId,
      });
    } catch {
      return null;
    }
    const fromSource = this.pick(
      (reported ?? []).flatMap((window) => {
        const resetsAt = this.believable(parseInstant(window.resetsAt), window);
        if (resetsAt === undefined) return [];
        const usedPct = finitePct(window.usedPct);
        return [{ id: window.id, resetsAt, ...(usedPct !== undefined ? { usedPct } : {}) }];
      }),
      named,
    );
    return fromSource ? { ...fromSource, source: "usage-source" } : null;
  }

  /**
   * The window the failure names; otherwise the latest end among full windows, since the
   * account cannot run until all of them reset; otherwise the most used window.
   */
  private pick(
    windows: readonly ({ id: string } & HeldWindow)[],
    named: string | undefined,
  ): { resetsAt: number; window: string } | null {
    const choose = (window: { id: string; resetsAt: number }) => ({
      resetsAt: window.resetsAt,
      window: window.id,
    });
    const blamed = named ? windows.find((window) => window.id === named) : undefined;
    if (blamed) return choose(blamed);
    const full = windows.filter((window) => (window.usedPct ?? 0) >= 100);
    if (full.length)
      return choose(
        full.reduce((latest, next) => (next.resetsAt > latest.resetsAt ? next : latest)),
      );
    let best: ({ id: string } & HeldWindow) | undefined;
    for (const window of windows) {
      if (
        !best ||
        (window.usedPct ?? -1) > (best.usedPct ?? -1) ||
        ((window.usedPct ?? -1) === (best.usedPct ?? -1) && window.resetsAt > best.resetsAt)
      )
        best = window;
    }
    return best ? choose(best) : null;
  }

  /** A held window whose end already passed has reset: it no longer says anything. */
  private current(id: string, window: HeldWindow | undefined): HeldWindow | undefined {
    if (!window) return undefined;
    const length = { id, durationSeconds: window.durationSeconds };
    return this.believable(window.resetsAt, length) !== undefined ? window : undefined;
  }

  private believable(
    at: number | undefined,
    window?: Pick<UsageWindowReading, "id" | "durationSeconds">,
  ): number | undefined {
    if (at === undefined || !Number.isFinite(at)) return undefined;
    const now = this.now();
    const ahead = window && isMonthly(window) ? MAX_MONTHLY_RESET_MS : MAX_RESET_AHEAD_MS;
    return at > now && at <= now + ahead ? at : undefined;
  }
}

/** A window named for a month, or reported as longer than routing's longest cooldown. */
function isMonthly(window: Pick<UsageWindowReading, "id" | "durationSeconds">): boolean {
  return /month/i.test(window.id) || (window.durationSeconds ?? 0) * 1_000 > MAX_COOLDOWN_MS;
}

/**
 * When a window runs out at its average pace so far, if that is before it resets. A provider's own
 * forecast wins. Too early in the window, or with nothing used, there is no forecast.
 */
export function forecastRunsOut(
  window: Pick<HeldWindow, "resetsAt" | "usedPct" | "durationSeconds" | "runsOutAt">,
  observedAt: number,
): number | null {
  const used = window.usedPct;
  if (used === undefined || used <= 0 || used >= 100) return null;
  if (window.runsOutAt !== undefined)
    return window.runsOutAt < window.resetsAt ? window.runsOutAt : null;
  if (!window.durationSeconds) return null;
  const duration = window.durationSeconds * 1_000;
  const elapsed = observedAt - (window.resetsAt - duration);
  // Wait for an initial sample without holding back multi-day forecasts for several hours.
  const minimumElapsed = Math.max(60_000, Math.min(duration * 0.01, 3_600_000));
  if (!Number.isFinite(elapsed) || elapsed < minimumElapsed || observedAt >= window.resetsAt)
    return null;
  if ((used / elapsed) * duration <= 100) return null;
  return Math.round(observedAt + ((100 - used) / used) * elapsed);
}

function parseInstant(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : at;
}

function finitePct(value: number | null | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
