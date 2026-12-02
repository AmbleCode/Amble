import { NATIVE_FRESHNESS_FACTORY_SOURCE } from "./native-page-helpers.generated";

/**
 * Bounded playback freshness.
 *
 * A viewer can keep receiving media bytes while the decoder has stopped
 * producing new frames: the picture freezes while the connection looks healthy.
 * This monitor compares receive and decode counters, and recovers by re-attaching
 * the *existing* inbound stream to the element it is already playing. The host
 * session, its capture window and its peer connection are never restarted, so
 * recovery cannot desynchronize host-side input state.
 *
 * Two deliberate limits:
 *
 * - **No frame age.** Frame capture happens on the host, whose clock this
 *   process does not share. Everything here is a comparison of two counters
 *   read on this device plus this device's own elapsed time, so no value here
 *   can be mistaken for how old the picture on the host is.
 * - **Media must actually be arriving.** A screen nobody is touching decodes
 *   almost no frames and is not a stall. Prefer complete received frames: bytes
 *   also include retransmissions and do not prove that the decoder has work.
 *   Older reports without that counter retain the byte-based fallback. When
 *   nothing is arriving, transport state owns the problem.
 */

export type PlaybackFreshnessStatus = "fresh" | "stalled" | "recovering" | "exhausted";

export type FreshnessReason =
  | "baseline"
  | "reset"
  | "advancing"
  | "no-media"
  | "waiting"
  | "stalled"
  | "cooldown"
  | "guard"
  | "exhausted";

export interface PlaybackFreshnessUpdate {
  status: PlaybackFreshnessStatus;
  /** Recovery attempts already spent on this session. Bounded. */
  attempts: number;
  reason: FreshnessReason;
}

export interface PlaybackFreshnessSample {
  atMs: number;
  frames?: number;
  bytes?: number;
  receivedFrames?: number;
  /** Identity of the inbound track; a new track restarts the baseline. */
  streamKey?: number;
}

export interface FreshnessState {
  atMs: number;
  frames?: number;
  bytes?: number;
  receivedFrames?: number;
  streamKey?: number;
  /** Local time the current no-progress window opened. */
  stallSinceMs?: number;
  /**
   * Re-attaches already spent, and the time of the last one. Both are
   * session-scoped: one advancing frame, a missing report, a counter reset or a
   * read error never refills the budget, so rare frames cannot buy an unbounded
   * number of recoveries.
   */
  attempts: number;
  lastAttemptMs?: number;
}

export interface FreshnessLimits {
  staleMs: number;
  cooldownMs: number;
  maxAttempts: number;
}

export interface FreshnessDecision {
  status: PlaybackFreshnessStatus;
  attempts: number;
  reason: FreshnessReason;
  recover: boolean;
  state: FreshnessState;
}

const DEFAULT_LIMITS: FreshnessLimits = { staleMs: 8_000, cooldownMs: 15_000, maxAttempts: 2 };
const MIN_LIMITS: FreshnessLimits = { staleMs: 2_000, cooldownMs: 4_000, maxAttempts: 1 };
const MAX_ATTEMPTS = 4;

export function resolveFreshnessLimits(input?: Partial<FreshnessLimits>): FreshnessLimits {
  const requested = input ?? {};
  return {
    staleMs: bounded(requested.staleMs, DEFAULT_LIMITS.staleMs, MIN_LIMITS.staleMs, 60_000),
    cooldownMs: bounded(
      requested.cooldownMs,
      DEFAULT_LIMITS.cooldownMs,
      MIN_LIMITS.cooldownMs,
      120_000,
    ),
    maxAttempts: bounded(requested.maxAttempts, DEFAULT_LIMITS.maxAttempts, 0, MAX_ATTEMPTS),
  };
}

function bounded(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Reads the counters freshness needs from an already sanitized report. Like the
 * policy below it is self-contained, so the authored native page can embed the
 * same tested code instead of a second reader.
 */
export function readFreshnessSample(
  report: readonly unknown[],
  atMs: number,
): PlaybackFreshnessSample | null {
  if (!Number.isFinite(atMs)) return null;
  let inbound: Record<string, unknown> | null = null;
  for (const item of typeof report?.slice === "function" ? report.slice(0, 128) : []) {
    if (!item || typeof item !== "object") continue;
    const stat = item as Record<string, unknown>;
    if (
      stat.type === "inbound-rtp" &&
      (stat.kind === "video" || stat.mediaType === "video") &&
      stat.isRemote !== true
    ) {
      inbound = stat;
      break;
    }
  }
  if (!inbound) return { atMs };
  const sample: PlaybackFreshnessSample = { atMs };
  const counter = (value: unknown): number | undefined =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
  const frames = counter(inbound.framesDecoded);
  if (frames !== undefined) sample.frames = frames;
  const bytes = counter(inbound.bytesReceived);
  if (bytes !== undefined) sample.bytes = bytes;
  const receivedFrames = counter(inbound.framesReceived);
  if (receivedFrames !== undefined) sample.receivedFrames = receivedFrames;
  const streamKey = counter(inbound.streamKey);
  if (streamKey !== undefined) sample.streamKey = streamKey;
  return sample;
}

/**
 * Pure decision step so the recovery policy is testable without timers.
 *
 * `canRecover` is the caller's guard: the viewer passes visible, connected and
 * same-session conditions. A guard that is false never spends an attempt, so a
 * backgrounded or re-signed-in viewer resumes recovery instead of burning it.
 */
// oxlint-disable-next-line complexity -- The bounded policy is serialized into the native page without imported helpers.
export function nextFreshnessState(
  previous: FreshnessState | null,
  sample: PlaybackFreshnessSample,
  options: { limits: FreshnessLimits; canRecover: boolean },
): FreshnessDecision {
  const { limits } = options;
  const baseline: FreshnessState = {
    atMs: sample.atMs,
    frames: sample.frames,
    bytes: sample.bytes,
    receivedFrames: sample.receivedFrames,
    streamKey: sample.streamKey,
    attempts: 0,
  };
  if (!previous)
    return { status: "fresh", attempts: 0, reason: "baseline", recover: false, state: baseline };

  // Budget and cooldown survive every observation, including resets: only a new
  // session (a new monitor) starts over.
  const spent: Pick<FreshnessState, "attempts" | "lastAttemptMs"> = {
    attempts: previous.attempts,
    lastAttemptMs: previous.lastAttemptMs,
  };
  const streamChanged =
    previous.streamKey !== undefined &&
    sample.streamKey !== undefined &&
    previous.streamKey !== sample.streamKey;
  const counterReset =
    (previous.frames !== undefined &&
      sample.frames !== undefined &&
      sample.frames < previous.frames) ||
    (previous.bytes !== undefined && sample.bytes !== undefined && sample.bytes < previous.bytes) ||
    (previous.receivedFrames !== undefined &&
      sample.receivedFrames !== undefined &&
      sample.receivedFrames < previous.receivedFrames);
  const receiveCounterChanged =
    (previous.receivedFrames === undefined) !== (sample.receivedFrames === undefined);
  const clockRollback = sample.atMs < previous.atMs;
  if (streamChanged || counterReset || clockRollback || receiveCounterChanged) {
    return {
      status: "fresh",
      attempts: spent.attempts,
      reason: "reset",
      recover: false,
      state: { ...baseline, ...spent },
    };
  }

  const framesAdvanced =
    previous.frames !== undefined && sample.frames !== undefined && sample.frames > previous.frames;
  const bytesAdvanced =
    previous.bytes !== undefined && sample.bytes !== undefined && sample.bytes > previous.bytes;
  const mediaAdvanced =
    sample.receivedFrames !== undefined
      ? previous.receivedFrames !== undefined && sample.receivedFrames > previous.receivedFrames
      : bytesAdvanced;
  const state: FreshnessState = {
    atMs: sample.atMs,
    frames: sample.frames,
    bytes: sample.bytes,
    receivedFrames: sample.receivedFrames,
    streamKey: sample.streamKey,
    attempts: spent.attempts,
    lastAttemptMs: spent.lastAttemptMs,
    stallSinceMs: previous.stallSinceMs,
  };

  if (
    sample.frames === undefined ||
    (sample.receivedFrames === undefined && sample.bytes === undefined)
  )
    return {
      status: "fresh",
      attempts: state.attempts,
      reason: "baseline",
      recover: false,
      state: { ...state, stallSinceMs: undefined },
    };

  if (framesAdvanced) {
    return {
      status: "fresh",
      attempts: state.attempts,
      reason: "advancing",
      recover: false,
      state: { ...state, stallSinceMs: undefined },
    };
  }
  if (!mediaAdvanced) {
    // No complete frames arriving is a transport/source condition, even if
    // retransmissions keep the byte counter growing. Do not restart playback.
    return {
      status: "fresh",
      attempts: state.attempts,
      reason: "no-media",
      recover: false,
      state: { ...state, stallSinceMs: undefined },
    };
  }

  const stallSinceMs = state.stallSinceMs ?? sample.atMs;
  const stalledForMs = sample.atMs - stallSinceMs;
  state.stallSinceMs = stallSinceMs;
  if (stalledForMs < limits.staleMs)
    return { status: "fresh", attempts: state.attempts, reason: "waiting", recover: false, state };
  if (!options.canRecover)
    return { status: "stalled", attempts: state.attempts, reason: "guard", recover: false, state };
  if (
    state.lastAttemptMs !== undefined &&
    (sample.atMs < state.lastAttemptMs || sample.atMs - state.lastAttemptMs < limits.cooldownMs)
  )
    return {
      status: "stalled",
      attempts: state.attempts,
      reason: "cooldown",
      recover: false,
      state,
    };
  // The last attempt needs the same observation window as every earlier one.
  // Exhausting the budget is not proof that a just-started reattach failed.
  if (state.attempts >= limits.maxAttempts)
    return {
      status: "exhausted",
      attempts: state.attempts,
      reason: "exhausted",
      recover: false,
      state,
    };
  state.attempts += 1;
  state.lastAttemptMs = sample.atMs;
  return {
    status: "recovering",
    attempts: state.attempts,
    reason: "stalled",
    recover: true,
    state,
  };
}

/**
 * The whole monitor: poll, decide, re-attach, dispose. Self-contained on purpose
 * — no module-scope reference, no import, no closure — so the authored native
 * page can run the identical tested policy through `nativeFreshnessMonitorSource()`
 * instead of a hand-maintained copy.
 */
export function createFreshnessDriver(input: {
  readStats: () => Promise<readonly unknown[]>;
  /** Must re-attach the existing stream; must not open a new session. */
  reattach(): void | Promise<unknown>;
  /** Visible, connected and same-session, as the owner can see them. */
  canRecover(): boolean;
  onState(update: PlaybackFreshnessUpdate): void;
  nowMs?: () => number;
  intervalMs?: number;
  staleMs?: number;
  cooldownMs?: number;
  maxAttempts?: number;
}): { stop(): void; limits: FreshnessLimits } {
  const clampLimit = (value: number | undefined, fallback: number, min: number, max: number) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.min(max, Math.max(min, Math.round(value)))
      : fallback;
  const limits: FreshnessLimits = {
    staleMs: clampLimit(input.staleMs, 8_000, 2_000, 60_000),
    cooldownMs: clampLimit(input.cooldownMs, 15_000, 4_000, 120_000),
    maxAttempts: clampLimit(input.maxAttempts, 2, 0, 4),
  };
  const intervalMs = clampLimit(input.intervalMs, 2_000, 1_000, 10_000);
  const nowMs = input.nowMs ?? Date.now;
  let disposed = false;
  let state: FreshnessState | null = null;
  let current: PlaybackFreshnessUpdate = { status: "fresh", attempts: 0, reason: "baseline" };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancelRecovery: (() => void) | undefined;
  // A browser's play() promise can remain pending forever. Only the await is
  // canceled: the owner still controls its existing stream and player.
  const reattach = async () => {
    await input.reattach();
  };
  const recover = () => {
    let settle!: (result: "settled" | "failed" | "cancelled") => void;
    const completion = new Promise<"settled" | "failed" | "cancelled">((resolve) => {
      settle = resolve;
    });
    let finished = false;
    const finish = (result: "settled" | "failed" | "cancelled") => {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      cancelRecovery = undefined;
      settle(result);
    };
    const deadline = setTimeout(() => finish("failed"), 2_000);
    cancelRecovery = () => finish("cancelled");
    void reattach().then(
      () => finish("settled"),
      () => finish("failed"),
    );
    return completion;
  };
  const publish = (update: PlaybackFreshnessUpdate) => {
    if (disposed || !input.canRecover()) return;
    if (
      update.status === current.status &&
      update.attempts === current.attempts &&
      update.reason === current.reason
    )
      return;
    current = update;
    input.onState(update);
  };
  const tick = async () => {
    try {
      let report: readonly unknown[];
      try {
        report = await input.readStats();
      } catch {
        // An unreadable report is not a stall, and it never refills the budget.
        if (!disposed)
          publish({ status: "fresh", attempts: state?.attempts ?? 0, reason: "baseline" });
        return;
      }
      if (disposed) return;
      const sample = readFreshnessSample(report, nowMs());
      if (!sample) return;
      const decision = nextFreshnessState(state, sample, {
        limits,
        canRecover: input.canRecover(),
      });
      state = decision.state;
      publish({ status: decision.status, attempts: decision.attempts, reason: decision.reason });
      if (!decision.recover || disposed || !input.canRecover()) return;
      const result = await recover();
      if (result === "failed") {
        // A refused re-attach is an ordinary failed attempt. The attempt counter,
        // the cooldown and the attempt budget still bound the next one.
        if (!disposed && input.canRecover())
          publish({ status: "stalled", attempts: decision.attempts, reason: "stalled" });
      }
    } finally {
      if (!disposed) timer = setTimeout(() => void tick(), intervalMs);
    }
  };
  void tick();
  return {
    stop: () => {
      disposed = true;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      cancelRecovery?.();
    },
    limits,
  };
}

/**
 * Polls stats on a bounded interval and asks the owner to re-attach its own
 * stream when the decoder stops making progress. The returned function owns the
 * timer and drops late reads.
 */
export function startPlaybackFreshnessMonitor(input: {
  readStats?: () => Promise<readonly unknown[]>;
  reattach(): void | Promise<unknown>;
  canRecover(): boolean;
  onState(update: PlaybackFreshnessUpdate): void;
  nowMs?: () => number;
  intervalMs?: number;
  staleMs?: number;
  cooldownMs?: number;
  maxAttempts?: number;
}): () => void {
  if (!input.readStats) return () => {};
  return createFreshnessDriver(input as Parameters<typeof createFreshnessDriver>[0]).stop;
}

/**
 * Source text of a freshness monitor factory for the authored native page.
 *
 * Callers pass the same shape as `createFreshnessDriver`: `readStats` (the
 * bounded reader from `nativeStatsReaderSource`), `reattach` (re-attach the
 * page's own `MediaStream`), `canRecover` (visible, connected, same session) and
 * `onState`. It returns `{ stop, limits }` and owns its own timer.
 */
export function nativeFreshnessMonitorSource(): string {
  return NATIVE_FRESHNESS_FACTORY_SOURCE;
}
