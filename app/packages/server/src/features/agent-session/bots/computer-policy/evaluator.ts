import { z } from "zod";
import { basicRefusesTarget } from "./basic-policy.js";

/**
 * Pure bot-computer policy evaluator. COMPAT(botComputerPolicy): added in 0.2.0.
 *
 * Semantics (stable, documented in docs/implementation/bot-computer-policy-20261119.md):
 * - A rule is `{ effect, kinds, pattern }`. The list is ordered; order picks which rule is
 *   reported, never the outcome.
 * - Deny wins: any matching deny rule denies, whatever its position.
 * - Otherwise a matching allow rule allows. With no match the policy default applies; the
 *   default is "allow" (the behavior before policies existed) unless the owner chose "deny".
 * - A request that carries a URL that cannot be parsed, or is not http(s), is denied once any
 *   policy exists. The check fails closed.
 * - Hosts are compared after WHATWG URL normalization (lowercase, punycode, numeric IPv4,
 *   trailing dot). Userinfo never counts: `https://good.com@evil.com` is evil.com.
 * - `example.com` matches exactly that host. `*.example.com` matches any subdomain depth but
 *   not the apex or lookalikes such as `evilexample.com`. `*` matches every target.
 * - A pattern without a port matches every port; `host:8443` matches that effective port only.
 * - A path suffix (`example.com/admin/*`) is matched case-insensitively after percent-decoding
 *   unreserved characters, `%2f`/`%5c` and collapsing repeated slashes. Query and fragment are
 *   ignored. A trailing `*` is a prefix match; otherwise the path must match exactly.
 */
export const COMPUTER_ACTION_KINDS = [
  "navigate",
  "interact",
  "download",
  "upload",
  "command",
  "file",
] as const;
export type ComputerActionKind = (typeof COMPUTER_ACTION_KINDS)[number];
/** Kinds the host can enforce today (the Bots browser). The rest are evaluable but unenforced. */
export const ENFORCED_COMPUTER_ACTION_KINDS: readonly ComputerActionKind[] = [
  "navigate",
  "interact",
];

export const COMPUTER_RULE_LIMIT = 64;
export const COMPUTER_PATTERN_MAX = 300;

export type ComputerRuleEffect = "allow" | "deny";
export interface ComputerRule {
  effect: ComputerRuleEffect;
  kinds: ComputerActionKind[];
  pattern: string;
}
export interface ComputerPolicy {
  revision: number;
  rules: ComputerRule[];
  /** Absent means "allow": no behavior change until the owner opts into an allow list. */
  defaultEffect?: ComputerRuleEffect;
  /** Dry run: state-changing browser actions need the owner's approval before they run. */
  preview?: boolean;
  /**
   * Host-built only (ADR-0250): marks the BASIC policy a Bot has while nothing is saved. Never
   * stored, never on the wire, and rejected by `parseComputerPolicy`.
   */
  basic?: { protectedLoopbackPorts: readonly number[] };
}

interface CompiledPattern {
  any: boolean;
  host: string;
  wildcard: boolean;
  port: string | null;
  path: string | null;
  pathPrefix: boolean;
}
interface Target {
  host: string;
  port: string;
  path: string;
}

const UNRESERVED = /%(?:4[1-9a-f]|5[0-9a]|6[1-9a-f]|7[0-9a]|3[0-9]|2d|2e|5f|7e)/gi;
function normalizePath(path: string): string {
  let value = path.replace(/\\/g, "/");
  value = value.replace(UNRESERVED, (match) => String.fromCharCode(parseInt(match.slice(1), 16)));
  value = value.replace(/%2f|%5c/gi, "/");
  value = value.replace(/\/{2,}/g, "/").toLowerCase();
  return value.length > 1 && value.endsWith("/") ? value.slice(0, -1) : value || "/";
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

export function compilePattern(input: string): CompiledPattern | null {
  const raw = input.trim();
  if (!raw || raw.length > COMPUTER_PATTERN_MAX) return null;
  if (raw === "*")
    return { any: true, host: "", wildcard: false, port: null, path: null, pathPrefix: false };
  const slash = raw.indexOf("/");
  const pathPart = slash === -1 ? null : compilePath(raw.slice(slash));
  if (slash !== -1 && !pathPart) return null;
  const hostPart = compileHostPort(slash === -1 ? raw : raw.slice(0, slash));
  if (!hostPart) return null;
  return {
    any: false,
    ...hostPart,
    path: pathPart?.path ?? null,
    pathPrefix: pathPart?.pathPrefix ?? false,
  };
}

function compilePath(raw: string): { path: string; pathPrefix: boolean } | null {
  if (raw.slice(0, -1).includes("*")) return null;
  const pathPrefix = raw.endsWith("*");
  return { path: normalizePath((pathPrefix ? raw.slice(0, -1) : raw) || "/"), pathPrefix };
}

function compileHostPort(
  hostPort: string,
): { host: string; wildcard: boolean; port: string | null } | null {
  let hostText = hostPort;
  let port: string | null = null;
  const portMatch = /^(.*?):(\d{1,5})$/.exec(hostPort);
  if (portMatch && !(hostPort.startsWith("[") && !hostPort.includes("]:"))) {
    const number = Number(portMatch[2]);
    if (number < 1 || number > 65535) return null;
    port = String(number);
    hostText = portMatch[1] ?? "";
  }
  const wildcard = hostText.startsWith("*.");
  if (wildcard) hostText = hostText.slice(2);
  if (hostText.includes("*")) return null;
  const host = asciiHost(hostText);
  if (!host) return null;
  // `*.com` would be an almost-global rule; require a registrable-looking base.
  if (wildcard && (host.startsWith("[") || /^[\d.]+$/.test(host) || host.split(".").length < 2))
    return null;
  return { host, wildcard, port };
}

export function isValidComputerPattern(pattern: string): boolean {
  return compilePattern(pattern) !== null;
}

function parseTarget(url: string): Target | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  const host = parsed.hostname.replace(/\.$/, "");
  if (!host) return null;
  const port = parsed.port || (parsed.protocol === "https:" ? "443" : "80");
  return { host, port, path: normalizePath(parsed.pathname) };
}

function patternMatches(pattern: CompiledPattern, target: Target | null): boolean {
  if (pattern.any) return true;
  if (!target) return false;
  if (pattern.port !== null && pattern.port !== target.port) return false;
  const hostOk = pattern.wildcard
    ? target.host.length > pattern.host.length + 1 && target.host.endsWith(`.${pattern.host}`)
    : target.host === pattern.host;
  if (!hostOk) return false;
  if (pattern.path === null) return true;
  if (!pattern.pathPrefix) return target.path === pattern.path;
  const base = pattern.path.length > 1 ? pattern.path.replace(/\/$/, "") : "";
  return target.path === (base || "/") || target.path.startsWith(`${base}/`);
}

export interface ComputerActionRequest {
  kind: ComputerActionKind;
  /** The page or resource the action touches; null for hostless actions (command, file). */
  url?: string | null;
}
export type ComputerDecisionReason = "rule" | "default" | "unparseable_url";
export interface ComputerDecision {
  effect: ComputerRuleEffect;
  reason: ComputerDecisionReason;
  /** Index into the policy's rule list, or null when no rule decided. */
  ruleIndex: number | null;
  /** Redirect chain evaluation only: the zero-based hop that decided. */
  hop?: number;
}

export function evaluateComputerAction(
  policy: ComputerPolicy | null | undefined,
  request: ComputerActionRequest,
): ComputerDecision {
  if (!policy) return { effect: "allow", reason: "default", ruleIndex: null };
  const hasUrl = typeof request.url === "string";
  const target = hasUrl ? parseTarget(request.url as string) : null;
  if (hasUrl && !target) return { effect: "deny", reason: "unparseable_url", ruleIndex: null };
  if (
    policy.basic &&
    target &&
    basicRefusesTarget(target.host, target.port, policy.basic.protectedLoopbackPorts)
  )
    return { effect: "deny", reason: "default", ruleIndex: null };
  let firstAllow: number | null = null;
  for (let index = 0; index < policy.rules.length; index += 1) {
    const rule = policy.rules[index]!;
    if (!rule.kinds.includes(request.kind)) continue;
    const compiled = compilePattern(rule.pattern);
    // A rule that cannot be compiled never matches. Deny rules cannot be written invalid because
    // `parseComputerPolicy` rejects them; this only guards hand-edited stores.
    if (!compiled || !patternMatches(compiled, target)) continue;
    if (rule.effect === "deny") return { effect: "deny", reason: "rule", ruleIndex: index };
    firstAllow ??= index;
  }
  if (firstAllow !== null) return { effect: "allow", reason: "rule", ruleIndex: firstAllow };
  return { effect: policy.defaultEffect ?? "allow", reason: "default", ruleIndex: null };
}

/**
 * Every hop of a redirect chain (and the final URL) must be allowed. The first denied hop wins
 * so an allowed start cannot launder a denied destination.
 */
export function evaluateComputerChain(
  policy: ComputerPolicy | null | undefined,
  kind: ComputerActionKind,
  urls: readonly string[],
): ComputerDecision {
  let last: ComputerDecision = { effect: "allow", reason: "default", ruleIndex: null };
  for (let hop = 0; hop < urls.length; hop += 1) {
    const decision = evaluateComputerAction(policy, { kind, url: urls[hop]! });
    if (decision.effect === "deny") return { ...decision, hop };
    last = { ...decision, hop };
  }
  return last;
}

const RuleSchema = z.strictObject({
  effect: z.enum(["allow", "deny"]),
  kinds: z.array(z.enum(COMPUTER_ACTION_KINDS)).min(1).max(COMPUTER_ACTION_KINDS.length),
  pattern: z
    .string()
    .max(COMPUTER_PATTERN_MAX)
    .refine((value) => isValidComputerPattern(value), "invalid pattern"),
});
export const ComputerPolicySchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  rules: z.array(RuleSchema).max(COMPUTER_RULE_LIMIT),
  defaultEffect: z.enum(["allow", "deny"]).optional(),
  preview: z.boolean().optional(),
});

/** Strict parse. Returns null for anything invalid so callers can fail closed or ignore. */
export function parseComputerPolicy(value: unknown): ComputerPolicy | null {
  const parsed = ComputerPolicySchema.safeParse(value);
  return parsed.success ? (parsed.data as ComputerPolicy) : null;
}

/** True when saving `next` over `previous` could let an action through that was blocked. */
export function wideningComputerPolicy(
  previous: ComputerPolicy | null,
  next: ComputerPolicy,
): boolean {
  // Nothing saved means the BASIC policy applies: a first policy loosens if it lets through what BASIC refuses.
  if (!previous) return !keepsBasicProtections(next);
  if ((previous.defaultEffect ?? "allow") === "deny" && (next.defaultEffect ?? "allow") === "allow")
    return true;
  if (previous.preview === true && next.preview !== true) return true;
  const denies = (policy: ComputerPolicy) =>
    new Set(
      policy.rules
        .filter((rule) => rule.effect === "deny")
        .flatMap((rule) =>
          rule.kinds.map((kind) => `${kind}\n${rule.pattern.trim().toLowerCase()}`),
        ),
    );
  const kept = denies(next);
  for (const entry of denies(previous)) if (!kept.has(entry)) return true;
  const allows = (policy: ComputerPolicy) =>
    new Set(
      policy.rules
        .filter((rule) => rule.effect === "allow")
        .flatMap((rule) =>
          rule.kinds.map((kind) => `${kind}\n${rule.pattern.trim().toLowerCase()}`),
        ),
    );
  const before = allows(previous);
  for (const entry of allows(next)) if (!before.has(entry)) return true;
  return false;
}

const BASIC_PROBES: ReadonlyArray<{ kind: ComputerActionKind; url?: string }> = [
  ...(["navigate", "interact", "download", "upload"] as const).flatMap((kind) =>
    [
      "http://192.168.1.1/",
      "http://10.0.0.1/",
      "http://172.16.0.1/",
      "http://169.254.169.254/",
      "http://[fd00::1]/",
      "http://printer.local/",
      "http://nas/",
      "http://localhost:6767/",
    ].map((url) => ({ kind, url })),
  ),
  { kind: "command" },
  { kind: "upload" },
];
/** True when `policy` still refuses everything the BASIC policy refuses (probe set, same evaluator). */
export function keepsBasicProtections(policy: ComputerPolicy): boolean {
  return BASIC_PROBES.every((probe) => evaluateComputerAction(policy, probe).effect === "deny");
}

export interface ComputerActionDescription {
  kind: ComputerActionKind;
  /** Host only (and port when it is not the scheme default); never path, query or credentials. */
  host: string | null;
  detail: string;
}
/** Owner-facing, redacted description of a planned action. Typed text is never included. */
export function describeComputerAction(input: {
  kind: ComputerActionKind;
  url?: string | null;
  verb: string;
  characters?: number;
}): ComputerActionDescription {
  const target = typeof input.url === "string" ? parseTarget(input.url) : null;
  const host = target ? target.host : null;
  const detail =
    input.characters === undefined
      ? input.verb
      : `${input.verb} (${input.characters} characters, text hidden)`;
  return { kind: input.kind, host, detail };
}
