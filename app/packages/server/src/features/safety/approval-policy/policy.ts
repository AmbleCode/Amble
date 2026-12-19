// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { createHash } from "node:crypto";
import type {
  ApprovalEvaluation,
  ApprovalPolicyContext,
  ApprovalPolicySettings,
  ApprovalReason,
  ApprovalRequest,
  ApprovalRule,
  ApprovalRuleDecision,
  ApprovalRuleKind,
} from "./contracts.js";

export const ASK_TTL_MS = 30 * 60 * 1000;
export const MAX_RULE_ID_LENGTH = 128;
export const MAX_RULE_VALUE_LENGTH = 253;
export const MAX_TOOL_VALUE_LENGTH = 200;
export const MAX_SITE_INPUT_LENGTH = 1024;

export type ApprovalPolicyErrorCode =
  | "APPROVAL_POLICY_INVALID"
  | "APPROVAL_POLICY_LIMIT"
  | "APPROVAL_POLICY_UNAVAILABLE"
  | "APPROVAL_POLICY_BUSY";

export class ApprovalPolicyError extends Error {
  constructor(public readonly code: ApprovalPolicyErrorCode) {
    super(code);
    this.name = "ApprovalPolicyError";
  }
}

const HOSTNAME_PATTERN =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*$/;
const TOOL_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.:/-]*$/;
const RULE_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const RULE_FORBIDDEN_CHARS = /[?*()[\]{}|\\^$+\s"'\x60;,@#!%&<>=]/;

function normalizeHostname(candidate: string): string | null {
  let host = candidate;
  if (host.includes("://")) {
    if (!/^https?:\/\//i.test(host)) return null;
    try {
      const url = new URL(host);
      if (url.username || url.password) return null;
      host = url.hostname;
    } catch {
      return null;
    }
  } else {
    const pathStart = host.indexOf("/");
    if (pathStart >= 0) host = host.slice(0, pathStart);
    const portMatch = /^([^:]+):(\d{1,5})$/.exec(host);
    if (portMatch) host = portMatch[1] ?? "";
    if (host.includes(":")) return null;
  }
  host = host.toLowerCase();
  if (host.endsWith(".")) host = host.slice(0, -1);
  if (!host || host.length > MAX_RULE_VALUE_LENGTH) return null;
  return HOSTNAME_PATTERN.test(host) ? host : null;
}

/** Canonical lowercase hostname without scheme, path, query, or port. */
export function normalizeSite(input: string): string | null {
  if (typeof input !== "string") return null;
  const raw = input.trim();
  if (!raw || raw.length > MAX_SITE_INPUT_LENGTH) return null;
  if (RULE_FORBIDDEN_CHARS.test(raw)) return null;
  return normalizeHostname(raw);
}

/** Exact tool name or already-normalized hostname. Wildcards and regex syntax are rejected. */
export function validateRuleValue(kind: ApprovalRuleKind, value: string): boolean {
  if (typeof value !== "string" || value.length === 0) return false;
  if (kind === "tool") {
    return value.length <= MAX_TOOL_VALUE_LENGTH && TOOL_PATTERN.test(value);
  }
  if (kind === "site") {
    return value.length <= MAX_RULE_VALUE_LENGTH && normalizeSite(value) === value;
  }
  return false;
}

export function isApprovalExpired(askedAt: number, now: number): boolean {
  if (!Number.isFinite(askedAt) || !Number.isFinite(now)) return true;
  return now - askedAt >= ASK_TTL_MS;
}

export interface RuleFromDecisionInput {
  kind: ApprovalRuleKind;
  value: string;
  decision: ApprovalRuleDecision;
  id?: string;
  createdAt?: number;
  now?: number;
}

/** Create a canonical exact-match rule from an owner's allow/block decision. */
export function ruleFromDecision(input: RuleFromDecisionInput): ApprovalRule {
  const { kind, decision } = input;
  if (kind !== "tool" && kind !== "site") {
    throw new ApprovalPolicyError("APPROVAL_POLICY_INVALID");
  }
  if (decision !== "allow" && decision !== "block") {
    throw new ApprovalPolicyError("APPROVAL_POLICY_INVALID");
  }
  if (typeof input.value !== "string") {
    throw new ApprovalPolicyError("APPROVAL_POLICY_INVALID");
  }
  const value = kind === "site" ? normalizeSite(input.value) : input.value;
  if (value === null || !validateRuleValue(kind, value)) {
    throw new ApprovalPolicyError("APPROVAL_POLICY_INVALID");
  }
  const createdAt = input.createdAt ?? input.now ?? Date.now();
  if (!Number.isInteger(createdAt) || createdAt < 0) {
    throw new ApprovalPolicyError("APPROVAL_POLICY_INVALID");
  }
  const id =
    input.id ??
    "rule_" +
      createHash("sha256")
        .update(JSON.stringify([kind, value, decision, createdAt]))
        .digest("hex")
        .slice(0, 32);
  if (
    typeof id !== "string" ||
    id.length === 0 ||
    id.length > MAX_RULE_ID_LENGTH ||
    !RULE_ID_PATTERN.test(id)
  ) {
    throw new ApprovalPolicyError("APPROVAL_POLICY_INVALID");
  }
  return { id, kind, value, decision, createdAt };
}

export interface EvaluateApprovalInput {
  settings: ApprovalPolicySettings;
  request: ApprovalRequest;
  context: ApprovalPolicyContext;
  now: number;
  askedAt?: number;
}

export function evaluateApproval(input: EvaluateApprovalInput): ApprovalEvaluation {
  const { settings, request, context, now, askedAt } = input;
  const site = typeof request.site === "string" ? normalizeSite(request.site) : null;
  const matches = (rule: ApprovalRule): boolean =>
    rule.kind === "tool" ? rule.value === request.toolName : site !== null && rule.value === site;

  // Block always wins, including in never mode. Explicit allow wins unless blocked.
  const blocked = settings.block.find(matches);
  if (blocked) {
    return {
      decision: "block",
      reason: "block_rule",
      matchedRuleId: blocked.id,
      expired: false,
    };
  }
  const allowed = settings.allow.find(matches);
  if (allowed) {
    return {
      decision: "allow",
      reason: "allow_rule",
      matchedRuleId: allowed.id,
      expired: false,
    };
  }

  // Outside content never authorizes: without an explicit allow it must ask.
  if (!context.outsideText && settings.mode === "never") {
    return {
      decision: "allow",
      reason: "mode_never",
      matchedRuleId: null,
      expired: false,
    };
  }
  if (!context.outsideText && settings.mode === "auto") {
    return {
      decision: "allow",
      reason: "mode_auto",
      matchedRuleId: null,
      expired: false,
    };
  }

  const reason: ApprovalReason = context.outsideText ? "outside_text" : "mode_ask";
  const unattended = !context.attended;
  let expired = false;
  let expiresAt: number | undefined;
  if (askedAt !== undefined) {
    if (isApprovalExpired(askedAt, now)) {
      expired = true;
      expiresAt = unattended ? now + ASK_TTL_MS : undefined;
    } else {
      expiresAt = unattended ? askedAt + ASK_TTL_MS : undefined;
    }
  } else if (unattended) {
    expiresAt = now + ASK_TTL_MS;
  }

  const result: ApprovalEvaluation = {
    decision: "ask",
    reason,
    matchedRuleId: null,
    expired,
  };
  if (expiresAt !== undefined) result.expiresAt = expiresAt;
  return result;
}
