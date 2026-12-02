import { BOT_APPROVAL_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { classifyHost, isMetadataHost } from "../computer-policy/basic-policy.js";
import {
  alwaysAsks,
  offeredAnswers,
  standingAllowed,
  type BotsActionKind,
  type BotsApprovalAnswer,
} from "./action-kind.js";
import { DEFAULT_PROTECTED_LOOPBACK_PORTS } from "../computer-policy/basic-policy.js";

/**
 * The one place the Bot approval order is written down and evaluated (owner decision 2026-11-25).
 *
 * Strictest first, and a later step never overrides an earlier one:
 *
 *  1. **Never allowed.** A fixed host floor nothing can override: no saved rule, standing answer,
 *     per-tool setting, Owner approval or reviewer can reach another computer's network, a
 *     link-local or cloud-metadata address, or the daemon's own API port. It is a hardline
 *     list. A refusal carries `BOT_ACTION_NEVER_ALLOWED`.
 *  2. **Always ask.** `pay`, `delete`, `send`, `share` and `post` always reach the Owner. A default
 *     rule, Ask-first turned off, a preview turned off or a reviewer cannot run them silently.
 *     `credential_change` on a website is never performed by a Bot: it is a hand-off.
 *  3. **Owner rules and standing answers.** A deny rule refuses. An Owner-created standing answer
 *     (`conversation` or `always`) is the Owner's own answer to the ask above; it is bound and
 *     revision-checked, and stale answers are ignored (the ask returns). Standing answers exist
 *     only for `delete`, `send` and `post`; `pay`, `share`, `credential_change` and `other` never
 *     get one.
 *  4. **Smart mode.** Design only and off. Nothing on this path may approve because a model said so:
 *     `smartApprovedLowRisk` is never honored and always falls back to the Owner's card.
 *  5. **Otherwise ask.** The surface's own default ask applies. When no Owner approval surface is
 *     reachable, the ask falls back to deny.
 *
 * `other` means "not classified", never "safe": it cannot create a standing answer and cannot
 * turn an existing ask into an allow.
 */
export const BOT_APPROVAL_LAYERS = [
  "never_allowed",
  "always_ask",
  "owner_answer",
  "smart",
  "default_ask",
] as const;
export type BotApprovalLayer = (typeof BOT_APPROVAL_LAYERS)[number];

export type BotApprovalSurface = "connection" | "computer";
export type BotApprovalOutcome = "never" | "deny" | "handoff" | "ask" | "allow";
export interface BotApprovalDecision {
  outcome: BotApprovalOutcome;
  layer: BotApprovalLayer;
  /** Always present: every refusal and every resolution has a diagnostic code. */
  code: string;
  /** The answers a card may offer, for `ask`. */
  answers: readonly BotsApprovalAnswer[];
  /** Which Owner answer let it through, for `allow`. */
  answeredBy?: BotsApprovalAnswer;
}

export interface BotApprovalRequest {
  surface: BotApprovalSurface;
  kind: BotsActionKind;
  /** Connection: server name. Computer: the normalized page host, or null for a hostless action. */
  host: string | null;
  /** A computer deny rule or a disabled connection tool already refuses this. */
  deniedByPolicy: boolean;
  /** The Owner's current standing answer for this exact action, if one exists and is not stale. */
  standing: "conversation" | "always" | null;
  /** The surface's own default would ask (Ask-first tool, preview, unknown tool). */
  defaultAsk: boolean;
  /** False when the caller cannot reach an Owner approval surface (Viewer, no session). */
  ownerCanAnswer: boolean;
  /** False when the host cannot keep standing answers: only `once` is offered. */
  standingAvailable?: boolean;
  /** Computer targets only: the URL and the host's fixed protected loopback ports. */
  target?: { url?: string | null; protectedPorts?: readonly number[] } | null;
  /** Design-only Smart mode input. Never honored; see the order above. */
  smartApprovedLowRisk?: boolean;
  /**
   * The credential hand-off already explained itself to the Owner. Kept so a caller can tell the
   * hand-off apart from a silent refusal without re-classifying.
   */
  handoff?: boolean;
}

function decision(
  outcome: BotApprovalOutcome,
  layer: BotApprovalLayer,
  code: string,
  answers: readonly BotsApprovalAnswer[] = ["once"],
  answeredBy?: BotsApprovalAnswer,
): BotApprovalDecision {
  return { outcome, layer, code, answers, ...(answeredBy ? { answeredBy } : {}) };
}

/**
 * The fixed floor. True when no Owner answer may let a Bot reach this address:
 *
 * - a cloud instance-metadata or account-credential endpoint, in every address and name form
 *   (including IPv6, IPv4-mapped, IPv4-compatible and NAT64 forms);
 * - the daemon's own API ports on loopback;
 * - a URL that carries credentials.
 *
 * Everything else is not on the floor. Private LAN, link-local (other than metadata), carrier NAT,
 * IPv6 unique-local and local names are refused by the BASIC policy and may be approved through the
 * Owner's site card, exactly as ADR-0250 built them. A non-http(s) or unparseable address is left to
 * the policy evaluator, which denies it as `unparseable_url` without a card (its behavior before
 * ADR-0160). A metadata name or address inside a local range is caught here first.
 */
export function neverAllowedComputerTarget(
  url: string | null | undefined,
  protectedPorts: readonly number[] = DEFAULT_PROTECTED_LOOPBACK_PORTS,
): boolean {
  if (!url) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    // The policy evaluator denies an address it cannot read; it is not a hardline target.
    return false;
  }
  if (parsed.username || parsed.password) return true;
  const host = parsed.hostname.replace(/\.$/, "");
  if (!host) return false;
  if (isMetadataHost(host)) return true;
  // `0.0.0.0` and `[::]` name this host on every interface; the daemon's ports stay closed there too.
  const loopback = classifyHost(host) === "loopback" || host === "0.0.0.0" || host === "[::]";
  if (!loopback) return false;
  const port = parsed.port || (parsed.protocol === "https:" ? "443" : "80");
  // The daemon's API ports stay closed. The default port is always in the set, so a caller cannot
  // widen the floor by passing a different list.
  return (
    DEFAULT_PROTECTED_LOOPBACK_PORTS.includes(Number(port)) || protectedPorts.includes(Number(port))
  );
}

/** Evaluate one action. Pure: no clock, no I/O, no model, no host state read. */
export function evaluateBotApproval(request: BotApprovalRequest): BotApprovalDecision {
  const standing = request.standing && standingAllowed(request.kind) ? request.standing : null;
  const standingAvailable = request.standingAvailable !== false;

  // 1. The fixed floor. Nothing below can touch this.
  if (
    request.surface === "computer" &&
    neverAllowedComputerTarget(request.target?.url, request.target?.protectedPorts)
  )
    return decision("never", "never_allowed", BOT_APPROVAL_DIAGNOSTIC_CODES.NEVER_ALLOWED, []);

  // A deny rule is the strictest Owner rule: it wins over an ask and over a standing answer.
  if (request.deniedByPolicy)
    return decision("deny", "owner_answer", BOT_APPROVAL_DIAGNOSTIC_CODES.DENIED, []);

  // 2. Kinds that always ask. Credentials on a website are a hand-off, not a Bot action.
  if (request.surface === "computer" && request.kind === "credential_change")
    return decision("handoff", "always_ask", BOT_APPROVAL_DIAGNOSTIC_CODES.CREDENTIAL_HANDOFF, []);
  if (alwaysAsks(request.kind) || request.kind === "credential_change") {
    // An Owner-created standing answer is the Owner's answer to this ask, not a bypass of it.
    if (standing)
      return decision(
        "allow",
        "owner_answer",
        BOT_APPROVAL_DIAGNOSTIC_CODES.STANDING_ALLOWED,
        ["once"],
        standing,
      );
    if (!request.ownerCanAnswer)
      return decision("deny", "default_ask", BOT_APPROVAL_DIAGNOSTIC_CODES.UI_UNREACHABLE, []);
    return decision(
      "ask",
      "always_ask",
      BOT_APPROVAL_DIAGNOSTIC_CODES.ASK_REQUIRED,
      offeredAnswers(request.kind, standingAvailable),
    );
  }

  // 3. Owner rules and standing answers. The deny rule above already won.
  if (standing)
    return decision(
      "allow",
      "owner_answer",
      BOT_APPROVAL_DIAGNOSTIC_CODES.STANDING_ALLOWED,
      ["once"],
      standing,
    );

  // 4. Smart mode is design-only. Even a caller that claims a low-risk approval is not honored:
  // the Owner's card is the decision, so this step can only fall through to asking.
  if (request.smartApprovedLowRisk)
    return decision(
      "ask",
      "smart",
      BOT_APPROVAL_DIAGNOSTIC_CODES.AUTOREVIEW_DISABLED,
      offeredAnswers(request.kind, standingAvailable),
    );

  // 5. The surface's own default, then ask or fall back to deny with no approval surface.
  if (request.defaultAsk) {
    if (!request.ownerCanAnswer)
      return decision("deny", "default_ask", BOT_APPROVAL_DIAGNOSTIC_CODES.UI_UNREACHABLE, []);
    return decision(
      "ask",
      "default_ask",
      BOT_APPROVAL_DIAGNOSTIC_CODES.REQUIRED,
      offeredAnswers(request.kind, standingAvailable),
    );
  }
  return decision("allow", "default_ask", BOT_APPROVAL_DIAGNOSTIC_CODES.ALLOWED, ["once"]);
}
