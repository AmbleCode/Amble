import {
  classifyProviderFailure,
  type ProviderFailureKind,
} from "../../../server/agent/providers/account-switching/classification.js";

/**
 * Recovery policy for one failed request on a pooled credential. Portions
 * Copyright (c) 2025 Nous Research (MIT; see legal/third-party-notices.txt).
 *
 * Pure: it takes the failure text and context and says what to do, never touches storage or
 * providers. Raw message text is consumed here and is never returned.
 *
 * Failure routes:
 *   - 429 rate limit        retry the same credential once, rotate on the second (1 h bench).
 *                           A "usage limit reached" shape cannot clear on retry, so it rotates.
 *   - 402 billing / quota   rotate immediately (1 h bench).
 *   - 401 authentication    refresh an OAuth grant first, rotate only if refresh fails (5 min).
 *   - terminal grant        invalid_grant, refresh_token_reused, revoked, suspended: `dead`,
 *                           removed from rotation until the person signs in again.
 *   - model entitlement     the account's plan lacks that model: bench (credential, model) only,
 *                           until the person resets it.
 *   - Anthropic generic 429 bench (credential, model) only; the account serves other models.
 *   - usage-window 402      bench (credential, model) only.
 *   - spent Claude plan     rotate at once. An account-wide window (`five_hour`, `seven_day`)
 *     window                benches the credential; a model-family window benches the model.
 *   - upstream throttling   an aggregator throttled its own upstream; another key from the same
 *                           aggregator hits the same wall, so no rotation (defer to fallback).
 *   - sole credential       a transient failure with nothing to rotate to benches for 60 s.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const YEAR = 365 * 24 * HOUR;

export const POOL_BENCH_MS = {
  authentication: 5 * MINUTE,
  default: HOUR,
  soleTransient: MINUTE,
  /** Billing the host could not verify as an account problem keeps only the short bench. */
  unverifiedBilling: 5 * MINUTE,
  /** A plan property, not a window: lasts until the person resets it. */
  entitlement: YEAR,
} as const;

export type PoolFailureScope = "credential" | "model";
export type PoolStatus = "exhausted" | "dead";

export type PoolRecovery =
  /** Try the same credential once more before benching it. */
  | { action: "retry-same" }
  /** Refresh the OAuth grant for this credential, then rotate only if refresh fails. */
  | { action: "refresh-then-rotate"; bench: PoolBench }
  | { action: "rotate"; bench: PoolBench }
  /** Another credential cannot help. Leave the pool alone and use the fallback provider. */
  | { action: "defer-fallback" }
  /** Not an account failure (overload, region, plain model error): the pool is untouched. */
  | { action: "none" };

export interface PoolBench {
  status: PoolStatus;
  scope: PoolFailureScope;
  /** Bench length. `null` for `dead`, which has no timed recovery. */
  ttlMs: number | null;
  reason: PoolFailureReason;
}

export type PoolFailureReason =
  | "rate"
  | "usage"
  | "billing"
  | "authentication"
  | "terminal-authentication"
  | "entitlement"
  | "upstream";

export interface PoolFailureInput {
  message: string;
  statusCode?: number;
  /** Service the credential belongs to, such as `anthropic` or `openai-codex`. */
  service?: string;
  /** Model the failed request ran on. A model-scoped bench needs it. */
  model?: string;
  /** Whether the credential is an OAuth grant that can be refreshed. */
  oauth?: boolean;
  /** An OAuth refresh was already tried for this episode. */
  refreshTried?: boolean;
  /** This credential already got its one same-key retry for this episode. */
  retriedSame?: boolean;
  /** The credential is the only usable one in the pool. */
  sole?: boolean;
  /** Provider-reported reset (epoch ms). Overrides the default bench when sooner than a week. */
  resetAt?: number | null;
  now?: number;
}

const TERMINAL_GRANT =
  /invalid_grant|refresh_token_reused|token_revoked|refresh token (?:has been |was |is )?(?:revoked|reused|invalid|expired)|invalid_token|(?:account|organization|workspace) (?:has been |was |is )?(?:suspended|deactivated|disabled|banned)|grant (?:has been )?revoked/i;

const MODEL_ENTITLEMENT =
  /not supported when using codex with a chatgpt account|model_not_entitled|(?:do(?:es)? not|don['’]t) have access to (?:the |this )?model|model[^\n]{0,60}(?:is )?not (?:included|available) (?:in|on|for) your (?:plan|subscription|account)|not available on your (?:current )?plan/i;

const UPSTREAM_THROTTLE =
  /temporarily rate-?limited upstream|upstream (?:provider |service )?(?:rate.?limit|throttl)|provider returned error[^\n]{0,80}\b429\b|upstream[^\n]{0,40}\b429\b/i;

/** ChatGPT/Codex "usage limit reached" cannot clear on a same-key retry. */
const QUOTA_SHAPED =
  /usage[_ ]limit[_ ](?:reached|exceeded)|you(?:['’]ve| have)? hit your usage limit/i;

const USAGE_WINDOW =
  /usage[_ ]window|per[- ]model (?:quota|limit)|model[- ]specific (?:quota|limit)/i;

/**
 * A rejected Claude plan window cannot clear on a same-key retry.
 * The window is read from the claim a provider body or the
 * Claude SDK names, or from the model family named in Claude's limit sentence.
 */
const PLAN_WINDOW_KEY = String.raw`(?:representative-claim|rateLimitType|subscription_window)["']?\s*[:=]\s*["']?`;
const MODEL_FAMILY = "(?:opus|sonnet|haiku|fable)";
const ACCOUNT_PLAN_WINDOW = new RegExp(
  String.raw`${PLAN_WINDOW_KEY}(?:five_hour|seven_day)(?![_a-z])`,
  "i",
);
const FAMILY_PLAN_WINDOW = new RegExp(
  [
    String.raw`${PLAN_WINDOW_KEY}seven_day_${MODEL_FAMILY}`,
    String.raw`\b(?:hit|reached) your ${MODEL_FAMILY}(?: (?:weekly|daily|usage))? limit\b`,
    String.raw`\b${MODEL_FAMILY}(?: (?:weekly|daily|usage))? limit reached\b`,
  ].join("|"),
  "i",
);

export function isTerminalGrantFailure(message: string): boolean {
  return TERMINAL_GRANT.test(message);
}

export function isModelEntitlementFailure(message: string): boolean {
  return MODEL_ENTITLEMENT.test(message);
}

export function isUpstreamThrottle(message: string): boolean {
  return UPSTREAM_THROTTLE.test(message);
}

function bounded(ttl: number, resetAt: number | null | undefined, now: number): number {
  if (!resetAt || resetAt <= now) return ttl;
  const hinted = resetAt - now;
  // A provider reset hint wins over the default, bounded to a week like the usage store.
  return Math.min(hinted, 7 * 24 * HOUR);
}

/** The rotation for a spent Claude plan window, or null when the failure names none. */
function planWindowRecovery(
  input: PoolFailureInput,
  resetAt: number | null | undefined,
  now: number,
): PoolRecovery | null {
  const accountWide = ACCOUNT_PLAN_WINDOW.test(input.message);
  if (!accountWide && !FAMILY_PLAN_WINDOW.test(input.message)) return null;
  const ttl = input.sole ? POOL_BENCH_MS.soleTransient : POOL_BENCH_MS.default;
  return {
    action: "rotate",
    bench: {
      status: "exhausted",
      scope: !accountWide && input.model ? "model" : "credential",
      ttlMs: bounded(ttl, resetAt, now),
      reason: "usage",
    },
  };
}

/**
 * What to do after a failed request. Grant/entitlement shapes that need
 * special handling come before the general status-code rules.
 */
export function planPoolRecovery(input: PoolFailureInput): PoolRecovery {
  const now = input.now ?? Date.now();
  const text = input.message;

  // Terminal grant: removed from rotation, never TTL-recovers.
  if (TERMINAL_GRANT.test(text)) {
    return {
      action: "rotate",
      bench: {
        status: "dead",
        scope: "credential",
        ttlMs: null,
        reason: "terminal-authentication",
      },
    };
  }

  // The account's plan lacks the model. Only that model is benched, until reset.
  if (MODEL_ENTITLEMENT.test(text)) {
    return {
      action: "rotate",
      bench: {
        status: "exhausted",
        scope: input.model ? "model" : "credential",
        ttlMs: POOL_BENCH_MS.entitlement,
        reason: "entitlement",
      },
    };
  }

  // Aggregator throttling its upstream: every key behind it hits the same wall.
  if (UPSTREAM_THROTTLE.test(text)) return { action: "defer-fallback" };

  const classified = classifyProviderFailure(text, now);
  const resetAt = input.resetAt ?? classified?.resetAt;
  const sole = input.sole === true;

  const spentWindow = planWindowRecovery(input, resetAt, now);
  if (spentWindow) return spentWindow;

  if (!classified) return { action: "none" };
  const kind: ProviderFailureKind = classified.kind;

  if (kind === "authentication") {
    const ttl = sole ? POOL_BENCH_MS.soleTransient : POOL_BENCH_MS.authentication;
    const bench: PoolBench = {
      status: "exhausted",
      scope: "credential",
      ttlMs: bounded(ttl, resetAt, now),
      reason: "authentication",
    };
    // A 401 on an OAuth grant first tries a refresh; only a failed refresh rotates.
    if (input.oauth && !input.refreshTried) return { action: "refresh-then-rotate", bench };
    return { action: "rotate", bench };
  }

  if (kind === "billing" || kind === "usage") {
    const windowed = USAGE_WINDOW.test(text) && Boolean(input.model);
    const ttl = sole ? POOL_BENCH_MS.soleTransient : POOL_BENCH_MS.default;
    return {
      action: "rotate",
      bench: {
        status: "exhausted",
        scope: windowed ? "model" : "credential",
        ttlMs: bounded(ttl, resetAt, now),
        reason: kind,
      },
    };
  }

  if (kind === "rate") {
    // The first 429 retries the same credential unless the text shows a quota that cannot clear.
    if (!input.retriedSame && !QUOTA_SHAPED.test(text) && !sole) return { action: "retry-same" };
    // Anthropic's generic 429 limits the requested model; the account keeps serving the others.
    const perModel = input.service === "anthropic" && Boolean(input.model);
    const ttl = sole ? POOL_BENCH_MS.soleTransient : POOL_BENCH_MS.default;
    return {
      action: "rotate",
      bench: {
        status: "exhausted",
        scope: perModel ? "model" : "credential",
        ttlMs: bounded(ttl, resetAt, now),
        reason: QUOTA_SHAPED.test(text) ? "usage" : "rate",
      },
    };
  }

  // overloaded, region, model: another credential cannot fix them.
  return { action: "none" };
}
