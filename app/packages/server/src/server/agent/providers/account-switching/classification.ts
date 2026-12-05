import { parseProviderResetHint } from "./reset-hint.js";
import type { ProviderLimitSignal } from "../../agent-sdk-types.js";

/**
 * Provider failure vocabulary shared by the account manager and native adapters.
 * Account-specific capacity, billing and authentication failures may switch to
 * another eligible connection. Provider-wide overload, region, model and request
 * failures must never switch accounts; they keep their existing recovery path.
 */
export type ProviderFailureKind =
  | "usage"
  | "rate"
  | "authentication"
  | "billing"
  | "overloaded"
  | "region"
  | "model";

export type ProviderFailureAction = "switch" | "retry" | "user-action";

export interface ProviderFailureClassification {
  kind: ProviderFailureKind;
  action: ProviderFailureAction;
  /** Provider-reported reset (epoch ms) when the text contains a bounded hint. */
  resetAt: number | null;
}

interface FailureRule {
  kind: ProviderFailureKind;
  pattern: RegExp;
}

/**
 * One ordered table. Earlier rows win, so an account-scoped explanation is kept
 * even when a broader status code appears beside it. Patterns are private: raw
 * provider text must never become chat copy or a log field.
 */
const FAILURE_RULES: readonly FailureRule[] = [
  // Region restrictions are provider-location scoped; another key cannot fix them.
  {
    kind: "region",
    pattern:
      /country,?\s*region,?\s*or territory not supported|not available in your (?:country|region)|unsupported (?:country|region)|(?:user )?location is not supported/i,
  },
  // A missing/unsupported model is a choice problem, not an account problem.
  {
    kind: "model",
    pattern:
      /model[_ ]not[_ ]found|model\b[^\n]{0,60}\b(?:does not exist|not found|not available|unsupported)\b|unsupported model/i,
  },
  // Billing capacity. 402/payment wording is distinct from a metered quota.
  {
    kind: "billing",
    pattern:
      /insufficient (?:credits?|balance|funds)|\b402\b[^\n]{0,60}\b(?:credit|billing|payment|balance|quota)\b|payment required|could not charge your card|card (?:was )?declined/i,
  },
  // Metered capacity: subscriptions, daily/weekly/monthly caps and credits.
  {
    kind: "usage",
    pattern:
      /usage.?limit|usage_limit_(?:reached|exceeded)|(?:^|[^a-z])quotas?(?:[^a-z]|$)|quota.?(?:exceeded|exhausted)|insufficient.?quota|exceeded_current_quota_error|exceeded (?:your|the|its) (?:current |monthly |daily )?quota|out of (?:extra )?usage|you(?:['’]ve| have)? (?:hit|reached) (?:your|the)?\s*(?:[a-z0-9-]+\s+){0,4}limit|\b(?:session|weekly|daily|monthly|hourly|5-hour|five-hour) (?:usage )?limit\b|credit(?:s)? (?:balance|limit)[^\n]{0,40}\b(?:low|zero|exhausted|depleted|empty)\b|billing.?hard.?limit|no (?:remaining )?credits|out of credits|used all available credits|monthly included credits|spending limit|(?:key|account) limit exceeded|premium request (?:quota|limit)|free usage (?:limit )?exceeded|free (?:tier|usage) (?:limit|exhausted)|subscribe to (?:go|zen)/i,
  },
  // Temporary request capacity. Switching still helps first; the reset hint is
  // only useful when no alternative connection remains.
  {
    kind: "rate",
    pattern:
      /\b429\b|rate.?limit|too.?many.?requests|resource_exhausted|throttl|\brequests? per (?:minute|second|day)\b|\btokens? per (?:minute|day)\b|rate_limit_(?:exceeded|error)|retry.?after\s*:?\s*\d|slow down/i,
  },
  // Authentication and authorization. Keep generic "permission denied" OUT: a
  // tool/file denial is not an account failure.
  {
    kind: "authentication",
    pattern:
      /\b401\b|\b403\b|invalid.?api.?key|api.?key (?:is |has |was |been )*(?:not valid|invalid|expired|revoked|disabled|deleted|deactivated|suspended)|api_?key_?(?:expired|revoked|invalid|disabled)|(?:create|generate) a new api key|incorrect api key|invalid x-api-key|authentication|authorization|\bauth\b|missing[^\n]{0,40}authentication|no auth(?:entication)? credentials|not authenticated|unauthenticated|unauthorized|forbidden|permission_error|permission_denied|invalid credentials|bad credentials|credentials? (?:expired|revoked)|token (?:has )?(?:expired|been revoked|revoked)|oauth token|invalid_grant|unauthorized_client|please (?:run )?\/?login|sign.?in|re-?authenticate|(?:account|organization) (?:has been )?(?:suspended|disabled|deactivated|blocked)/i,
  },
  // Provider-wide capacity. Another account does not create capacity.
  {
    kind: "overloaded",
    pattern:
      /\b(?:503|529)\b|overloaded|server is (?:busy|overloaded)|temporarily unavailable|service unavailable|capacity (?:exceeded|unavailable)/i,
  },
];

const ACTION_BY_KIND: Record<ProviderFailureKind, ProviderFailureAction> = {
  usage: "switch",
  billing: "switch",
  rate: "switch",
  authentication: "switch",
  overloaded: "retry",
  region: "user-action",
  model: "user-action",
};

/**
 * Detailed private classification for notices and tests. Raw message text is
 * consumed here and is never returned or persisted.
 */
export function classifyProviderFailure(
  message: string,
  now = Date.now(),
  signal?: ProviderLimitSignal | null,
): ProviderFailureClassification | null {
  if (signal) {
    return {
      kind: signal.kind,
      action: ACTION_BY_KIND[signal.kind],
      resetAt: signal.resetsAt ?? null,
    };
  }
  if (!message) return null;
  for (const rule of FAILURE_RULES) {
    if (!rule.pattern.test(message)) continue;
    return {
      kind: rule.kind,
      action: ACTION_BY_KIND[rule.kind],
      resetAt: parseProviderResetHint(message, now),
    };
  }
  return null;
}

/**
 * Legacy switch gate used by AgentManager and native adapters. Billing capacity
 * counts as usage because a funded second key can rescue the same request.
 */
export function classifyProviderAccountFailure(
  message: string,
  signal?: ProviderLimitSignal | null,
): "usage" | "rate" | "authentication" | null {
  const failure = classifyProviderFailure(message, Date.now(), signal);
  if (!failure) return null;
  if (failure.kind === "usage" || failure.kind === "billing") return "usage";
  if (failure.kind === "rate") return "rate";
  if (failure.kind === "authentication") return "authentication";
  return null;
}
