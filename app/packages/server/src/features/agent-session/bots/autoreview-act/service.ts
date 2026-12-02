import { evaluateComputerAction } from "../computer-policy/evaluator.js";
import {
  DAY_MS,
  SHADOW_BAR_ACTIONS,
  SHADOW_BAR_DAYS,
  isDecisionRecord,
  type ShadowLogRecord,
} from "../autoreview-shadow/contracts.js";
import type { BotsAutoReviewLogPort } from "../autoreview-shadow/service.js";
import { shadowDecide } from "../autoreview-shadow/verdict.js";
import {
  ACT_DECIDE_TIMEOUT_MS,
  ACT_LOW_RISK_KINDS,
  ACT_MAX_UNATTENDED_STREAK,
  ACT_RECENT_MAX,
  ActLimitsSchema,
  BotsAutoReviewActError,
  type ActDecisionInput,
  type ActLimits,
  type ActSetting,
  type BotsAutoReviewActDecider,
} from "./contracts.js";
import { readActSignoff } from "./signoff.js";
import { FileActSettingsStore } from "./store.js";

export interface BotsAutoReviewActPorts {
  /** The auto-review folder on the host (holds `act-signoff.json`, `settings.json`). */
  directory: string;
  /** The shadow log. Undefined when the shadow flag is off: there is then no history and nothing can act. */
  log?: BotsAutoReviewLogPort;
  now?(): number;
}

export interface ActStatus {
  signedOff: boolean;
  setting: ActSetting | null;
  shadow: {
    chainOk: boolean;
    observed: number;
    days: number;
    needDays: number;
    needActions: number;
    complete: boolean;
  } | null;
  used: { hour: number; day: number } | null;
  recent: Array<{
    at: number;
    event: "allow" | "enabled" | "disabled" | "killed";
    kind: "navigate" | "interact" | "download" | "upload" | "command" | "file" | null;
    digest: string | null;
  }>;
}

export interface BotsAutoReviewAct extends BotsAutoReviewActDecider {
  /** Owner paths. The host RPC checks the Owner before calling these; they are not reachable from an agent. */
  status(botId: string): Promise<ActStatus>;
  enable(botId: string, limits: ActLimits): Promise<void>;
  disable(botId: string): Promise<void>;
  killAll(): Promise<void>;
}

const SAFE_ID = /^[A-Za-z0-9._:-]{1,128}$/;
const HOUR_MS = 60 * 60 * 1000;

/** The work, or `fallback` if it throws, rejects or takes too long (then `expire` marks it so it cannot act late). */
async function withTimeout<T>(work: Promise<T>, fallback: T, expire: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      expire();
      resolve(fallback);
    }, ACT_DECIDE_TIMEOUT_MS);
  });
  try {
    return await Promise.race([work, late]);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

/** The cheap, synchronous shape checks of gate 1. */
const wellFormed = (input: ActDecisionInput): boolean =>
  SAFE_ID.test(input.botId) &&
  ACT_LOW_RISK_KINDS.includes(input.kind) &&
  typeof input.url === "string" &&
  input.url.length > 0 &&
  input.residentUrl === null &&
  /^[0-9a-f]{16,64}$/.test(input.digest);

/**
 * Auto-review act (ADR-0183). `tryAutoAllow` is called from the preview hold, where the engine was about to
 * ask the Owner. It returns `true` only when EVERY gate holds, in this order (cheap first); anything else,
 * including any error, is `false` and the Owner is asked exactly as before:
 *
 *  1. a low-risk kind (opening a page) with a real address and a well-formed digest;
 *  2. the Owner enabled it for this Bot and has not revoked it or used the kill switch;
 *  3. the Bot is not on an unattended streak of automatic approvals;
 *  4. the threat-model sign-off record is present and valid right now;
 *  5. the policy itself already allows this exact action by a named, specific allow rule and would
 *     have asked only because of the dry-run flag (a deny, an unparseable address, a blanket `*` allow or a
 *     default allow all ask);
 *  6. the hash-chained log verifies right now, and this Bot has finished the shadow period (7 days AND
 *     100 observed actions) in it, and the per-hour and per-day limits have room, counted from the same chain;
 *  7. the decision is appended to the chain (with the action's digest) BEFORE it takes effect. A failed
 *     append asks the Owner.
 *
 * It holds no port to the browser, the connections, the approvals or the Bot's agent: a decision is not an
 * action by the Bot and cannot start one. Decisions are not shadow observations, so they never count toward
 * the shadow bar.
 */
export function createBotsAutoReviewAct(ports: BotsAutoReviewActPorts): BotsAutoReviewAct {
  const now = ports.now ?? Date.now;
  const store = new FileActSettingsStore(ports.directory);
  const streak = new Map<string, number>();
  // In-memory revocations take effect even when the disk write fails (until this process restarts, when the
  // disk is the truth). No clocks: a clock that moves backwards cannot bring a revoked Bot back.
  const revoked = new Set<string>();
  const reenabled = new Set<string>();
  let killed = false;
  let gate: Promise<unknown> = Promise.resolve();
  const exclusive = <T>(work: () => Promise<T>): Promise<T> => {
    const next = gate.then(work);
    gate = next.catch(() => undefined);
    return next;
  };

  const effective = async (botId: string): Promise<ActSetting | null> => {
    const setting = await store.get(botId);
    if (!setting) return null;
    if (revoked.has(botId) || (killed && !reenabled.has(botId))) return null;
    return setting;
  };

  const eligibility = (records: readonly ShadowLogRecord[], botId: string, at: number) => {
    let observed = 0;
    let first = Number.POSITIVE_INFINITY;
    let hour = 0;
    let day = 0;
    for (const record of records) {
      if (record.botId !== botId) continue;
      if (isDecisionRecord(record)) {
        if (record.event === "allow") {
          if (record.at > at - HOUR_MS) hour += 1;
          if (record.at > at - DAY_MS) day += 1;
        }
      } else {
        observed += 1;
        first = Math.min(first, record.at);
      }
    }
    const days = observed === 0 ? 0 : Math.max(0, Math.floor((at - first) / DAY_MS));
    return {
      observed,
      days,
      hour,
      day,
      complete: days >= SHADOW_BAR_DAYS && observed >= SHADOW_BAR_ACTIONS,
    };
  };

  /** Rule 5 (see the list above). Pure: re-runs the existing evaluator, never widens it. */
  const policyAllows = (input: ActDecisionInput): { hostHash: string | null } | null => {
    const { policy, kind, url, residentUrl } = input;
    if (policy.preview !== true || url === null) return null;
    // What the real engine does now: it must be about to ask because of the dry run, nothing else.
    const real = shadowDecide({ kind, url, residentUrl, policy });
    if (real.verdict !== "would_ask" || real.decidedBy !== "preview") return null;
    // What it would say without the dry run: allow, by a named allow rule.
    const open = shadowDecide({ kind, url, residentUrl, policy: { ...policy, preview: false } });
    if (open.verdict !== "would_allow" || open.decidedBy !== "rule" || open.ruleIndex === null)
      return null;
    const rule = policy.rules[open.ruleIndex];
    if (!rule || rule.effect !== "allow" || !rule.kinds.includes(kind)) return null;
    if (rule.pattern.trim() === "*") return null;
    // Belt and braces: the evaluator itself, with no dry run, must say allow for the address.
    if (evaluateComputerAction({ ...policy, preview: false }, { kind, url }).effect !== "allow")
      return null;
    return { hostHash: open.hostHash };
  };

  const decide = async (input: ActDecisionInput, token: { expired: boolean }): Promise<boolean> => {
    if (!ports.log || !wellFormed(input)) return false;
    if (!(await effective(input.botId))) return false;
    if ((streak.get(input.botId) ?? 0) >= ACT_MAX_UNATTENDED_STREAK) return false;
    if (!(await readActSignoff(ports.directory))) return false;
    const matched = policyAllows(input);
    if (!matched) return false;
    const setting = await effective(input.botId);
    if (!setting) return false;
    const snapshot = await ports.log.snapshot();
    if (!snapshot.integrity.ok) return false;
    const at = Math.max(0, Math.trunc(now()));
    const counts = eligibility(snapshot.records, input.botId, at);
    if (!counts.complete) return false;
    if (counts.hour >= setting.maxPerHour || counts.day >= setting.maxPerDay) return false;
    // A decision that already timed out must not be recorded or applied late.
    if (token.expired) return false;
    const outcome = await ports.log.append({
      at,
      botId: input.botId,
      type: "auto_decision",
      event: "allow",
      kind: input.kind,
      digest: input.digest,
      policyRevision: Math.max(0, Math.trunc(input.policy.revision)),
      hostHash: matched.hostHash,
    });
    if (outcome.status !== "appended") return false;
    // The Owner may have revoked while the append was in flight: one last look before it takes effect.
    if (token.expired || !(await effective(input.botId))) return false;
    streak.set(input.botId, (streak.get(input.botId) ?? 0) + 1);
    return true;
  };

  const audit = async (
    botId: string,
    event: "enabled" | "disabled" | "killed",
    at: number,
  ): Promise<boolean> => {
    if (!ports.log) return false;
    const outcome = await ports.log.append({
      at,
      botId,
      type: "auto_decision",
      event,
      kind: null,
      digest: null,
      policyRevision: 0,
      hostHash: null,
    });
    return outcome.status === "appended";
  };

  return {
    tryAutoAllow(input) {
      // One decision at a time, so two cannot both pass a limit before either is recorded. The timeout is
      // inside the gate, so a stuck decision cannot hold up the next one.
      return exclusive(() => {
        const token = { expired: false };
        return withTimeout(
          decide(input, token).then((value) => value === true),
          false,
          () => {
            token.expired = true;
          },
        );
      });
    },
    noteOwnerAnswered(botId) {
      streak.delete(botId);
    },
    async status(botId) {
      const signedOff = await readActSignoff(ports.directory);
      const empty: ActStatus = { signedOff, setting: null, shadow: null, used: null, recent: [] };
      // Hidden until the sign-off exists: nothing else is revealed.
      if (!signedOff) return empty;
      let setting: ActSetting | null = null;
      try {
        setting = await effective(botId);
      } catch {
        throw new BotsAutoReviewActError("SONG_COMPUTER_AUTOREVIEW_UNAVAILABLE");
      }
      if (!ports.log) return { ...empty, setting };
      try {
        const snapshot = await ports.log.snapshot();
        if (!snapshot.integrity.ok)
          return {
            ...empty,
            setting,
            shadow: {
              chainOk: false,
              observed: 0,
              days: 0,
              needDays: SHADOW_BAR_DAYS,
              needActions: SHADOW_BAR_ACTIONS,
              complete: false,
            },
          };
        const at = now();
        const counts = eligibility(snapshot.records, botId, at);
        const recent = snapshot.records
          .filter(
            (record): record is Extract<ShadowLogRecord, { type: "auto_decision" }> =>
              isDecisionRecord(record) && (record.botId === botId || record.botId === "*"),
          )
          .slice(-ACT_RECENT_MAX)
          .toReversed()
          .map((record) => ({
            at: record.at,
            event: record.event,
            kind: record.kind,
            digest: record.digest,
          }));
        return {
          signedOff,
          setting,
          shadow: {
            chainOk: true,
            observed: counts.observed,
            days: counts.days,
            needDays: SHADOW_BAR_DAYS,
            needActions: SHADOW_BAR_ACTIONS,
            complete: counts.complete,
          },
          used: { hour: counts.hour, day: counts.day },
          recent,
        };
      } catch {
        throw new BotsAutoReviewActError("SONG_COMPUTER_AUTOREVIEW_UNAVAILABLE");
      }
    },
    async enable(botId, limits) {
      if (!SAFE_ID.test(botId)) throw new BotsAutoReviewActError("SONG_COMPUTER_INVALID");
      const parsed = ActLimitsSchema.safeParse(limits);
      if (!parsed.success || parsed.data.maxPerDay < parsed.data.maxPerHour)
        throw new BotsAutoReviewActError("SONG_COMPUTER_INVALID");
      // Enabling needs the sign-off and an audit trail; without either it does not turn on.
      if (!(await readActSignoff(ports.directory)) || !ports.log)
        throw new BotsAutoReviewActError("SONG_COMPUTER_DENIED");
      const at = Math.max(0, Math.trunc(now()));
      try {
        await store.put(botId, { ...parsed.data, enabledAt: at });
        if (!(await audit(botId, "enabled", at))) {
          await store.remove(botId).catch(() => revoked.add(botId));
          throw new Error("AUDIT");
        }
      } catch {
        throw new BotsAutoReviewActError("SONG_COMPUTER_AUTOREVIEW_UNAVAILABLE");
      }
      revoked.delete(botId);
      reenabled.add(botId);
      streak.delete(botId);
    },
    async disable(botId) {
      if (!SAFE_ID.test(botId)) throw new BotsAutoReviewActError("SONG_COMPUTER_INVALID");
      // In force first, in memory, then on disk, then the trail.
      const at = Math.max(0, Math.trunc(now()));
      revoked.add(botId);
      reenabled.delete(botId);
      streak.delete(botId);
      try {
        await store.remove(botId);
      } catch {
        throw new BotsAutoReviewActError("SONG_COMPUTER_AUTOREVIEW_UNAVAILABLE");
      } finally {
        await audit(botId, "disabled", at).catch(() => false);
      }
    },
    async killAll() {
      killed = true;
      reenabled.clear();
      revoked.clear();
      streak.clear();
      try {
        await store.clear();
      } catch {
        throw new BotsAutoReviewActError("SONG_COMPUTER_AUTOREVIEW_UNAVAILABLE");
      } finally {
        await audit("*", "killed", Math.max(0, Math.trunc(now()))).catch(() => false);
      }
    },
  };
}
export type { ActLimits };
