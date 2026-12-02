import { FileShadowLog } from "./log.js";
import { shadowDecide } from "./verdict.js";
import {
  BotsAutoReviewShadowError,
  DAY_MS,
  SHADOW_BAR_ACTIONS,
  SHADOW_BAR_DAYS,
  SHADOW_ID_MAX,
  SHADOW_MAX_BOTS,
  SHADOW_MAX_PENDING,
  SHADOW_READ_MAX_RECENT,
  type BotsAutoReviewShadowAccess,
  type BotsAutoReviewShadowObserver,
  type ShadowBotStatus,
  type ShadowComputerObservation,
  type ShadowReadResult,
  type ShadowLogDraft,
  type ShadowRecord,
  isDecisionRecord,
} from "./contracts.js";
import type { ShadowAppendOutcome, ShadowLogSnapshot } from "./log.js";

export interface BotsAutoReviewShadowPorts {
  /** The host flag. False means: no directory touched, no observer, every read reports disabled. */
  enabled: boolean;
  directory: string;
  now?(): number;
}

interface Counter {
  first: number;
  observed: number;
  wouldAllow: number;
  wouldDeny: number;
  wouldAsk: number;
}

const SAFE_ID = new RegExp(`^[A-Za-z0-9._:-]{1,${SHADOW_ID_MAX}}$`);

/**
 * HOST-INTERNAL port to the same chained log, for the act slice (ADR-0185). Not reachable from any
 * request or agent tool: only composition hands it to the act service.
 */
export interface BotsAutoReviewLogPort {
  /** Wait for queued observations, then read and verify the whole chain from disk, now. */
  snapshot(): Promise<ShadowLogSnapshot>;
  append(draft: ShadowLogDraft): Promise<ShadowAppendOutcome>;
}

export interface BotsAutoReviewShadow {
  readonly enabled: boolean;
  /** Undefined when the shadow flag is off: the act slice then has no history and can never act. */
  readonly log?: BotsAutoReviewLogPort;
  /** Undefined when disabled, so a disabled host passes nothing to the action path. */
  readonly observer?: BotsAutoReviewShadowObserver;
  /** Owner only. A Viewer, an agent or an unpaired caller is refused before any file is read. */
  read(access: BotsAutoReviewShadowAccess): Promise<ShadowReadResult>;
  /** Wait for queued writes. For tests and orderly shutdown. */
  flush(): Promise<void>;
  /** Stop accepting observations and wait for queued writes. Owns no timer or listener. */
  dispose(): Promise<void>;
}

/**
 * Auto-review shadow recorder (ADR-0180). The observer is fire-and-forget: it computes a verdict
 * synchronously with the existing evaluator, queues one append, and returns. It never awaits, throws,
 * or holds a timer, so the action path is not delayed by it and cannot be changed by it.
 */
export function createBotsAutoReviewShadow(ports: BotsAutoReviewShadowPorts): BotsAutoReviewShadow {
  if (!ports.enabled) {
    return {
      enabled: false,
      async read(access) {
        if (access.actor !== "owner" || !access.ownerAllowed())
          throw new BotsAutoReviewShadowError("BOT_AUTOREVIEW_DENIED");
        throw new BotsAutoReviewShadowError("BOT_AUTOREVIEW_DISABLED");
      },
      flush: async () => undefined,
      dispose: async () => undefined,
    };
  }
  const now = ports.now ?? Date.now;
  const log = new FileShadowLog(ports.directory);
  const counters = new Map<string, Counter>();
  let tail: Promise<unknown> = Promise.resolve();
  let pending = 0;
  let dropped = 0;
  let full = false;
  let loaded = false;
  let disposed = false;

  const count = (record: ShadowRecord) => {
    let counter = counters.get(record.botId);
    if (!counter) {
      counter = { first: record.at, observed: 0, wouldAllow: 0, wouldDeny: 0, wouldAsk: 0 };
      counters.set(record.botId, counter);
    }
    counter.observed += 1;
    if (record.verdict === "would_allow") counter.wouldAllow += 1;
    else if (record.verdict === "would_deny") counter.wouldDeny += 1;
    else counter.wouldAsk += 1;
  };
  const load = async () => {
    if (loaded) return;
    const snapshot = await log.open();
    loaded = true;
    if (snapshot.integrity.ok)
      for (const record of snapshot.records) if (!isDecisionRecord(record)) count(record);
  };

  const write = async (draft: Omit<ShadowRecord, "seq">) => {
    await load();
    if (!counters.has(draft.botId) && counters.size >= SHADOW_MAX_BOTS) {
      dropped += 1;
      return;
    }
    const outcome = await log.append(draft);
    if (outcome.status === "appended") {
      if (!isDecisionRecord(outcome.record)) count(outcome.record);
    } else {
      dropped += 1;
      if (outcome.status === "full") full = true;
    }
  };

  const observer: BotsAutoReviewShadowObserver = {
    observeComputerAction(input: ShadowComputerObservation): void {
      try {
        if (disposed) return;
        if (!SAFE_ID.test(input.botId)) return;
        if (pending >= SHADOW_MAX_PENDING) {
          dropped += 1;
          return;
        }
        const decision = shadowDecide(input);
        const draft = {
          at: Math.max(0, Math.trunc(now())),
          botId: input.botId,
          actor: input.actor,
          kind: input.kind,
          verdict: decision.verdict,
          decidedBy: decision.decidedBy,
          ruleIndex: decision.ruleIndex,
          policyRevision: Math.max(0, Math.trunc(input.policy.revision)),
          hostHash: decision.hostHash,
        };
        pending += 1;
        tail = tail
          .then(() => write(draft))
          .catch(() => {
            dropped += 1;
          })
          .finally(() => {
            pending -= 1;
          });
      } catch {
        // Silent by design: the observer must never affect the action.
      }
    },
  };

  const status = (botId: string, counter: Counter, at: number): ShadowBotStatus => {
    const daysElapsed = Math.max(0, Math.floor((at - counter.first) / DAY_MS));
    return {
      botId,
      observed: counter.observed,
      wouldAllow: counter.wouldAllow,
      wouldDeny: counter.wouldDeny,
      wouldAsk: counter.wouldAsk,
      firstObservedAt: counter.first,
      daysElapsed,
      meetsBar: daysElapsed >= SHADOW_BAR_DAYS && counter.observed >= SHADOW_BAR_ACTIONS,
    };
  };

  return {
    enabled: true,
    observer,
    log: {
      async snapshot() {
        await tail;
        await load();
        return log.snapshot();
      },
      async append(draft) {
        await tail;
        await load();
        return log.append(draft);
      },
    },
    async read(access) {
      // Authorization first, before any file is touched and before the flag is revealed.
      if (access.actor !== "owner" || !access.ownerAllowed())
        throw new BotsAutoReviewShadowError("BOT_AUTOREVIEW_DENIED");
      try {
        await tail;
        await load();
        const snapshot = await log.snapshot();
        const at = now();
        return {
          integrity: snapshot.integrity,
          bar: { days: SHADOW_BAR_DAYS, actions: SHADOW_BAR_ACTIONS },
          bots: [...counters].map(([botId, counter]) => status(botId, counter, at)),
          recent: snapshot.records
            .filter((r): r is ShadowRecord => !isDecisionRecord(r))
            .slice(-SHADOW_READ_MAX_RECENT),
          dropped,
          full,
        };
      } catch {
        throw new BotsAutoReviewShadowError("BOT_AUTOREVIEW_UNAVAILABLE");
      }
    },
    async flush() {
      await tail;
    },
    async dispose() {
      disposed = true;
      await tail;
    },
  };
}
