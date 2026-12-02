import type { SongComputerWhatIf } from "@getpaseo/protocol/song-computer";
/**
 * Pure model for the "Computer rules" editor. COMPAT(botComputerPolicy): added in 0.2.0.
 *
 * The host owns evaluation and enforcement (server `song-computer-policy`). This module only
 * validates what a person types so the host never has to reject it, and keeps unsaved drafts.
 * `isValidRulePattern` mirrors the host's pattern grammar; `rules-model.test.ts` and the host's
 * `evaluator.test.ts` share the same accept/reject vectors so the two cannot drift silently.
 */
export const RULE_KINDS = [
  { id: "navigate", label: "Open pages" },
  { id: "interact", label: "Click and type" },
] as const;
export type RuleKind = (typeof RULE_KINDS)[number]["id"];
export type RuleEffect = "allow" | "deny";
export const RULE_LIMIT = 64;
export const RULE_PATTERN_MAX = 300;

export interface RuleDraft {
  /** Stable React key; never sent to the host. */
  key: string;
  effect: RuleEffect;
  kinds: RuleKind[];
  /** Kinds the host holds that this editor cannot show; kept verbatim on save. */
  hiddenKinds: string[];
  pattern: string;
}
export interface RulesDraft {
  /** The host revision this draft started from; a save over a newer one is refused. */
  baseRevision: number;
  rules: RuleDraft[];
  /** "allow" keeps the bot's current behavior for anything no rule mentions. */
  defaultEffect: RuleEffect;
  /** Dry run: the owner approves each page-changing action before it runs. */
  preview: boolean;
}
export interface RulesPolicyInput {
  rules: { effect: RuleEffect; kinds: string[]; pattern: string }[];
  defaultEffect?: RuleEffect;
  preview?: boolean;
}
export interface RulesPolicy extends RulesPolicyInput {
  revision: number;
}

function asciiHost(raw: string): string | null {
  if (!raw || /[\s@?#\\/%]/.test(raw)) return null;
  if (!raw.startsWith("[") && raw.includes(":")) return null;
  try {
    const url = new URL(`http://${raw}`);
    if (!url.hostname || url.username || url.password || url.port) return null;
    return url.hostname.replace(/\.$/, "");
  } catch {
    return null;
  }
}

/** Mirrors the host grammar: `*`, `host`, `*.host`, optional `:port`, optional `/path` or `/path/*`. */
export function isValidRulePattern(input: string): boolean {
  const raw = input.trim();
  if (!raw || raw.length > RULE_PATTERN_MAX) return false;
  if (raw === "*") return true;
  const slash = raw.indexOf("/");
  const hostPort = slash === -1 ? raw : raw.slice(0, slash);
  if (slash !== -1) {
    const path = raw.slice(slash);
    if (path.slice(0, -1).includes("*")) return false;
  }
  let hostText = hostPort;
  const portMatch = /^(.*?):(\d{1,5})$/.exec(hostPort);
  if (portMatch && !(hostPort.startsWith("[") && !hostPort.includes("]:"))) {
    const number = Number(portMatch[2]);
    if (number < 1 || number > 65535) return false;
    hostText = portMatch[1] ?? "";
  }
  let wildcard = false;
  if (hostText.startsWith("*.")) {
    wildcard = true;
    hostText = hostText.slice(2);
  }
  if (hostText.includes("*")) return false;
  const host = asciiHost(hostText);
  if (!host) return false;
  if (wildcard) {
    if (host.startsWith("[") || /^[\d.]+$/.test(host)) return false;
    if (host.split(".").length < 2) return false;
  }
  return true;
}

export type RulePatternError = "empty" | "invalid" | "duplicate";
export const RULE_PATTERN_ERROR_COPY: Record<RulePatternError, string> = {
  empty: "Enter a site, like example.com or *.example.com.",
  invalid:
    "Use a site like example.com, *.example.com, example.com:8443 or example.com/path/*. Wildcards only go at the start of the site or the end of the path.",
  duplicate: "Another rule already has this exact site and effect.",
};

export interface RulesValidation {
  valid: boolean;
  errors: Record<string, RulePatternError>;
  tooMany: boolean;
  noKinds: string[];
}
export function validateRules(draft: RulesDraft): RulesValidation {
  const errors: Record<string, RulePatternError> = {};
  const noKinds: string[] = [];
  const seen = new Set<string>();
  for (const rule of draft.rules) {
    const pattern = rule.pattern.trim();
    if (!pattern) errors[rule.key] = "empty";
    else if (!isValidRulePattern(pattern)) errors[rule.key] = "invalid";
    else {
      const id = `${rule.effect}\n${[...rule.kinds].sort().join(",")}\n${pattern.toLowerCase()}`;
      if (seen.has(id)) errors[rule.key] = "duplicate";
      seen.add(id);
    }
    if (!rule.kinds.length && !rule.hiddenKinds.length) noKinds.push(rule.key);
  }
  const tooMany = draft.rules.length > RULE_LIMIT;
  return {
    valid: !tooMany && noKinds.length === 0 && Object.keys(errors).length === 0,
    errors,
    tooMany,
    noKinds,
  };
}

let nextKey = 0;
const newKey = () => `rule-${(nextKey += 1)}`;
export function emptyRulesDraft(baseRevision = 0): RulesDraft {
  return { baseRevision, rules: [], defaultEffect: "allow", preview: false };
}
export function draftFromPolicy(policy: RulesPolicy | null): RulesDraft {
  if (!policy) return emptyRulesDraft();
  return {
    baseRevision: policy.revision,
    defaultEffect: policy.defaultEffect ?? "allow",
    preview: policy.preview === true,
    rules: policy.rules.map((rule) => ({
      key: newKey(),
      effect: rule.effect,
      pattern: rule.pattern,
      kinds: rule.kinds.filter(
        (kind): kind is RuleKind => kind === "navigate" || kind === "interact",
      ),
      hiddenKinds: rule.kinds.filter((kind) => kind !== "navigate" && kind !== "interact"),
    })),
  };
}
export function policyInputFromDraft(draft: RulesDraft): RulesPolicyInput {
  return {
    rules: draft.rules.map((rule) => ({
      effect: rule.effect,
      kinds: [...rule.kinds, ...rule.hiddenKinds],
      pattern: rule.pattern.trim(),
    })),
    ...(draft.defaultEffect === "deny" ? { defaultEffect: "deny" as const } : {}),
    ...(draft.preview ? { preview: true } : {}),
  };
}

export function addRule(draft: RulesDraft, effect: RuleEffect = "deny"): RulesDraft {
  if (draft.rules.length >= RULE_LIMIT) return draft;
  return {
    ...draft,
    rules: [
      ...draft.rules,
      { key: newKey(), effect, kinds: ["navigate", "interact"], hiddenKinds: [], pattern: "" },
    ],
  };
}
export function removeRule(draft: RulesDraft, key: string): RulesDraft {
  return { ...draft, rules: draft.rules.filter((rule) => rule.key !== key) };
}
export function updateRule(
  draft: RulesDraft,
  key: string,
  patch: Partial<Omit<RuleDraft, "key">>,
): RulesDraft {
  return {
    ...draft,
    rules: draft.rules.map((rule) => (rule.key === key ? { ...rule, ...patch } : rule)),
  };
}
export function toggleRuleKind(draft: RulesDraft, key: string, kind: RuleKind): RulesDraft {
  const rule = draft.rules.find((item) => item.key === key);
  if (!rule) return draft;
  const kinds = rule.kinds.includes(kind)
    ? rule.kinds.filter((item) => item !== kind)
    : [...rule.kinds, kind];
  return updateRule(draft, key, { kinds });
}
export function moveRule(draft: RulesDraft, key: string, direction: -1 | 1): RulesDraft {
  const index = draft.rules.findIndex((rule) => rule.key === key);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= draft.rules.length) return draft;
  const rules = [...draft.rules];
  const [moved] = rules.splice(index, 1);
  rules.splice(target, 0, moved!);
  return { ...draft, rules };
}
export function sameDraft(a: RulesDraft, b: RulesDraft): boolean {
  return JSON.stringify(policyInputFromDraft(a)) === JSON.stringify(policyInputFromDraft(b));
}

/** Unsaved drafts survive leaving the panel or switching bots. Memory-only, never persisted. */
const drafts = new Map<string, RulesDraft>();
export const rememberRulesDraft = (dotId: string, draft: RulesDraft) =>
  void drafts.set(dotId, draft);
export const recallRulesDraft = (dotId: string) => drafts.get(dotId) ?? null;
export const forgetRulesDraft = (dotId: string) => void drafts.delete(dotId);

/** One plain sentence about what the rules do, for the editor's summary line. */
export function describeRules(draft: RulesDraft): string {
  const deny = draft.rules.filter((rule) => rule.effect === "deny").length;
  const allow = draft.rules.length - deny;
  const base =
    draft.defaultEffect === "deny"
      ? "Sites not matched by an allow rule are blocked."
      : "Sites no rule mentions stay allowed.";
  if (!draft.rules.length) return `No rules. ${base}`;
  return `${deny} block, ${allow} allow. A block rule always wins over an allow rule. ${base}`;
}

/** Host port. Absent on hosts that do not store computer rules; the editor is then not shown. */
export type RulesSaveResult =
  | { status: "saved"; policy: RulesPolicy }
  | { status: "awaiting_owner_approval"; approvalId: string }
  | { status: "conflict"; revision: number };
/** COMPAT(botApprovalStanding, ADR-0160): the Owner's saved "Always allow here" answers. */
export interface StandingEntry {
  id: string;
  host: string;
  verb: string;
  kind: "delete" | "send" | "post";
  createdAt: number;
  lastUsedAt?: number;
}
export interface BotComputerRulesPort {
  load(): Promise<RulesPolicy | null>;
  save(policy: RulesPolicyInput, expectedRevision: number): Promise<RulesSaveResult>;
  /** "Would this be allowed": the host's own evaluator, nothing opened (ADR-0173). */
  check(input: RulesCheckInput): Promise<RulesCheckResult>;
  /** Control by control, what one described action would meet. Nothing is opened. */
  whatIf?(input: RulesWhatIfInput): Promise<SongComputerWhatIf>;
  /** Saved answers for this Bot. Absent when the host does not keep them. */
  standing?(): Promise<StandingEntry[]>;
  /** Turn one saved answer off. Returns the remaining list. */
  revokeStanding?(id: string): Promise<StandingEntry[]>;
}

export interface RulesWhatIfInput {
  step: "navigate" | "click" | "type";
  url: string;
  label?: string;
  policy?: RulesPolicyInput;
}

export interface RulesCheckInput {
  kind: RuleKind;
  url: string;
  /** The Owner's valid unsaved edits; absent means the saved rules. */
  policy?: RulesPolicyInput;
}
export interface RulesCheckResult {
  effect: RuleEffect;
  reason: "rule" | "default" | "unparseable_url";
  /** Index into the rules the host checked (draft order when edits were sent), or null. */
  ruleIndex: number | null;
}

/**
 * What the host is asked to evaluate. The engine needs an http(s) address; a bare site such as
 * `example.com/admin` is checked as `https://example.com/admin`, and anything with its own scheme
 * (`ftp:`, `javascript:`) is sent as typed so the host's answer for it is the real one.
 */
export function checkAddress(raw: string): string {
  const text = raw.trim();
  if (!text) return "";
  // `host:8443/path` looks like a scheme to a URL parser; a colon followed by digits is a port.
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/:]+:\d/.test(text);
  return hasScheme ? text : `https://${text}`;
}

/** The kinds the host enforces on the Bots browser today, for the "you also ask first" note. */
export const ENFORCED_CHECK_KINDS: readonly RuleKind[] = ["navigate", "interact"];
