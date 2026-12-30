import {
  LIVE_HELP_TTL_MS,
  LiveBrowserError,
  type LiveBrowserAuditAction,
  type LiveBrowserAuditPort,
  type LiveBrowserControlState,
  type LiveBrowserHoldStore,
  type LiveRequestStatus,
} from "./contracts.js";
import type { BotsRunInitiator } from "../run-audit/index.js";

export interface LiveBrowserControlOptions {
  audit: LiveBrowserAuditPort;
  store: LiveBrowserHoldStore;
  now?: () => number;
  /** Re-checked after the audit await, so a grant revoked meanwhile never yields a hold. */
  grantActive?(botId: string): Promise<boolean>;
  /** Called after control returns to the bot without a person's release. */
  onInterrupted?(botId: string): void;
}

const REASON_MAX = 200;

interface Internal extends LiveBrowserControlState {
  /** Bumps on every take, release and interrupt; an action that spans a bump is stale. */
  epoch: number;
  /** Connection that took control, so a closed connection can end its hold. */
  sessionId: string | null;
  remote: boolean;
}

function fresh(botId: string): Internal {
  return {
    botId,
    holder: "bot",
    heldBy: null,
    request: null,
    resumeSnapshotRequired: false,
    recoveryRequired: false,
    epoch: 0,
    sessionId: null,
    remote: false,
  };
}

/** Per-bot control state machine. Bot actions are refused, never queued, while a human holds. */
export class LiveBrowserControl {
  private readonly states = new Map<string, Internal>();
  private readonly now: () => number;
  private readonly listeners = new Set<() => void>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(private readonly options: LiveBrowserControlOptions) {
    this.now = options.now ?? Date.now;
  }

  /** A hold that survived a restart means a person may have left the page mid-task. */
  async init(): Promise<void> {
    const held = await this.options.store.load();
    for (const botId of held) {
      const state = fresh(botId);
      state.recoveryRequired = true;
      state.request = {
        status: "interrupted",
        reason: "",
        requestedAt: this.now(),
        expiresAt: this.now(),
      };
      this.states.set(botId, state);
    }
    if (held.length > 0) await this.options.store.save([]);
  }

  get(botId: string): LiveBrowserControlState {
    const state = this.states.get(botId) ?? fresh(botId);
    this.expire(state);
    const { epoch: _epoch, sessionId: _sessionId, remote: _remote, ...pub } = state;
    return { ...pub, request: state.request ? { ...state.request } : null };
  }

  /** Changes on every take, release or interrupt. */
  epoch(botId: string): number {
    return this.states.get(botId)?.epoch ?? 0;
  }

  heldBotIds(): string[] {
    return [...this.states.values()].filter((s) => s.holder === "human").map((s) => s.botId);
  }

  heldPrincipal(botId: string): string | null {
    const state = this.states.get(botId);
    return state?.holder === "human" ? state.heldBy : null;
  }

  holdsSession(botId: string, sessionId: string): boolean {
    const state = this.states.get(botId);
    return state?.holder === "human" && state.sessionId === sessionId;
  }

  remoteHolds(): Array<{ botId: string; epoch: number }> {
    return [...this.states.values()]
      .filter((state) => state.holder === "human" && state.remote)
      .map(({ botId, epoch }) => ({ botId, epoch }));
  }

  requestHelp(botId: string, initiator: BotsRunInitiator, reason: string): Promise<void> {
    return this.serial(botId, async () => {
      const state = this.mutable(botId);
      const busy = () => state.holder === "human" || state.request?.status === "waiting";
      if (busy()) return;
      await this.record("help_requested", botId, initiator);
      // Re-validate: a person may have taken control during the audit await.
      if (busy()) return;
      const at = this.now();
      state.request = {
        status: "waiting",
        reason: Array.from(reason, (c) => (c.charCodeAt(0) < 32 ? " " : c))
          .join("")
          .slice(0, REASON_MAX),
        requestedAt: at,
        expiresAt: at + LIVE_HELP_TTL_MS,
      };
      this.armExpiry(botId, LIVE_HELP_TTL_MS);
      this.notify();
    });
  }

  /**
   * Resolves with the final status once the current request is no longer waiting or taken:
   * completed (person handed back), expired, cancelled or interrupted. Rejects if aborted.
   * `onStatus` reports each change, so a caller can clear its attention when a person takes over.
   */
  waitForOutcome(
    botId: string,
    signal?: AbortSignal,
    onStatus?: (status: LiveRequestStatus) => void,
  ): Promise<LiveRequestStatus> {
    return new Promise((resolve, reject) => {
      let reported: LiveRequestStatus | null = null;
      const check = () => {
        const status = this.get(botId).request?.status;
        if (status && status !== reported) {
          reported = status;
          onStatus?.(status);
        }
        if (status && status !== "waiting" && status !== "taken") {
          cleanup();
          resolve(status);
        }
      };
      const onAbort = () => {
        cleanup();
        reject(new LiveBrowserError("BOT_LIVE_UNAVAILABLE"));
      };
      const cleanup = () => {
        this.listeners.delete(check);
        signal?.removeEventListener("abort", onAbort);
      };
      if (signal?.aborted) return onAbort();
      this.listeners.add(check);
      signal?.addEventListener("abort", onAbort, { once: true });
      check();
    });
  }

  take(
    botId: string,
    principalId: string,
    sessionId?: string,
    remote = false,
    assertCanTake?: () => Promise<void>,
  ): Promise<LiveBrowserControlState> {
    return this.serial(botId, async () => {
      const state = this.mutable(botId);
      if (state.holder === "human") {
        if (state.heldBy !== principalId) throw new LiveBrowserError("BOT_LIVE_HELD_BY_OTHER");
        await assertCanTake?.();
        if (sessionId !== undefined && (state.sessionId !== sessionId || state.remote !== remote)) {
          state.sessionId = sessionId;
          state.remote = remote;
          state.epoch += 1;
          this.notify();
        }
        return this.get(botId);
      }
      // Audit first: if the row cannot be written, control does not change.
      await this.record("control_taken", botId, { kind: "person", sourceId: principalId });
      if ((await this.options.grantActive?.(botId)) === false)
        throw new LiveBrowserError("BOT_LIVE_REVOKED");
      await assertCanTake?.();
      state.holder = "human";
      state.heldBy = principalId;
      state.sessionId = sessionId ?? null;
      state.remote = remote;
      state.epoch += 1;
      // A person looking at the page is the check a restart or revoke required.
      state.recoveryRequired = false;
      if (state.request?.status === "waiting") state.request.status = "taken";
      await this.persist();
      this.notify();
      return this.get(botId);
    });
  }

  /**
   * Any Owner may hand back, so a hold left on a closed device can be released elsewhere.
   *
   * `expectedEpoch` is the epoch the caller's view was built from. When it no longer matches, the
   * hold the caller saw has already ended and another has begun (a hand-back and a re-take), so
   * the release is ignored and the real state is returned: a stale view must not undo a newer
   * take-over. Omitted, the release applies to whatever hold exists, as before. Nothing on the
   * wire carries it yet; see docs/analysis/hermes-bot-mode-20261121/proposal.md (P2).
   */
  release(
    botId: string,
    principalId: string,
    expectedEpoch?: number,
  ): Promise<LiveBrowserControlState> {
    return this.serial(botId, async () => {
      const state = this.mutable(botId);
      // A stale view is overtaken, not an error: report the real state and change nothing (ADR-0167).
      if (expectedEpoch !== undefined && expectedEpoch !== state.epoch) return this.get(botId);
      if (state.holder !== "human") throw new LiveBrowserError("BOT_LIVE_NOT_HOLDER");
      // Never trap the person: a failed audit write does not block handing back.
      await this.record("control_released", botId, { kind: "person", sourceId: principalId }).catch(
        () => undefined,
      );
      state.holder = "bot";
      state.heldBy = null;
      state.sessionId = null;
      state.epoch += 1;
      state.resumeSnapshotRequired = true;
      if (state.request?.status === "taken") state.request.status = "completed";
      await this.persist();
      this.notify();
      return this.get(botId);
    });
  }

  /** The agent stopped waiting (aborted turn): the request must not stay open for the person. */
  cancel(botId: string): void {
    const state = this.states.get(botId);
    if (state?.request?.status === "waiting") state.request.status = "cancelled";
    this.notify();
  }

  async acknowledgeRecovery(botId: string): Promise<void> {
    const state = this.mutable(botId);
    state.recoveryRequired = false;
    state.resumeSnapshotRequired = true;
  }

  /** Revoke, pause, role downgrade, closed connection or host stop: the hold ends. */
  interrupt(botId: string, expectedEpoch?: number): Promise<void> {
    return this.serial(botId, async () => {
      const state = this.states.get(botId);
      if (!state || state.holder !== "human") return;
      if (expectedEpoch !== undefined && expectedEpoch !== state.epoch) return;
      state.holder = "bot";
      state.heldBy = null;
      state.sessionId = null;
      state.epoch += 1;
      state.recoveryRequired = true;
      if (state.request) state.request.status = "interrupted";
      await this.persist();
      this.notify();
      this.options.onInterrupted?.(botId);
    });
  }

  /** Ends every hold taken by one connection, whatever the channel can do. */
  async interruptSession(sessionId: string): Promise<void> {
    for (const state of Array.from(this.states.values()))
      if (state.holder === "human" && state.sessionId === sessionId)
        await this.interrupt(state.botId, state.epoch);
  }

  /**
   * A snapshot counts only if it started after the latest hand-back (`startedEpoch` is the epoch
   * read before the snapshot ran); an older one may show the page before the person changed it.
   */
  noteFreshSnapshot(botId: string, startedEpoch?: number): void {
    const state = this.states.get(botId);
    if (!state) return;
    if (startedEpoch !== undefined && startedEpoch !== state.epoch) return;
    state.resumeSnapshotRequired = false;
  }

  /** Throws when the bot may not act. `observe` actions are allowed once control is back. */
  assertBotMayAct(botId: string, kind: "observe" | "input"): void {
    const state = this.states.get(botId);
    if (!state) return;
    if (state.holder === "human") throw new LiveBrowserError("BOT_LIVE_HUMAN_HAS_CONTROL");
    if (state.recoveryRequired) throw new LiveBrowserError("BOT_LIVE_RECOVERY_REQUIRED");
    if (kind === "input" && state.resumeSnapshotRequired)
      throw new LiveBrowserError("BOT_LIVE_SNAPSHOT_REQUIRED");
  }

  private serial<T>(botId: string, run: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(botId) ?? Promise.resolve();
    const next = previous.then(run, run);
    const tail = next.catch(() => undefined);
    this.locks.set(botId, tail);
    void tail.then(() => {
      if (this.locks.get(botId) === tail) this.locks.delete(botId);
      return undefined;
    });
    return next;
  }

  private mutable(botId: string): Internal {
    let state = this.states.get(botId);
    if (!state) {
      state = fresh(botId);
      this.states.set(botId, state);
    }
    this.expire(state);
    return state;
  }

  private expire(state: Internal): void {
    if (state.request?.status === "waiting" && this.now() >= state.request.expiresAt)
      state.request.status = "expired";
  }

  private armExpiry(botId: string, ms: number): void {
    clearTimeout(this.timers.get(botId));
    const timer = setTimeout(() => {
      this.timers.delete(botId);
      this.get(botId);
      this.notify();
    }, ms);
    (timer as unknown as { unref?: () => void }).unref?.();
    this.timers.set(botId, timer);
  }

  private notify(): void {
    for (const listener of Array.from(this.listeners)) listener();
  }

  private async record(
    action: LiveBrowserAuditAction,
    botId: string,
    initiator: BotsRunInitiator,
  ): Promise<void> {
    try {
      await this.options.audit.startRun({
        botId,
        initiator,
        action: `live_browser.${action}`,
        secretRequested: false,
      });
    } catch {
      throw new LiveBrowserError("BOT_LIVE_AUDIT_UNAVAILABLE");
    }
  }

  private async persist(): Promise<void> {
    await this.options.store.save(this.heldBotIds());
  }
}
