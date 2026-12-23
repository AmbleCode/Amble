import type {
  ToolApprovalRuleEntry,
  ToolApprovalSaveStatus,
  ToolApprovalVerb,
} from "@getpaseo/protocol/tool-approval-rules";
import { TOOL_APPROVAL_RULES_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";

const STRICTEST_FIRST: Record<ToolApprovalVerb, number> = { deny: 0, ask: 1, allow: 2 };

/** Strictest first, the order the host decides in; rules of one kind stay alphabetical. */
export function sortRules(rules: readonly ToolApprovalRuleEntry[]): ToolApprovalRuleEntry[] {
  return [...rules].sort(
    (a, b) => STRICTEST_FIRST[a.verb] - STRICTEST_FIRST[b.verb] || a.rule.localeCompare(b.rule),
  );
}

/**
 * The arguments of a dry run, one `name=value` per line (the same shape a rule narrows by).
 * Returns null for a line that is not one.
 */
export function parseTestArgs(text: string): Record<string, string> | null {
  const args: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "") continue;
    const match = /^([A-Za-z_]\w*)\s*=(.*)$/s.exec(line);
    if (!match) return null;
    args[match[1]] = match[2].trim();
  }
  return args;
}

export type ApprovalRulesStatusKey = "loading" | "failed" | "unreadable" | "ready";

export function approvalRulesStatus(
  fileState: "missing" | "ok" | "unreadable" | null,
  failed: boolean,
): ApprovalRulesStatusKey {
  if (failed) return "failed";
  if (fileState === null) return "loading";
  return fileState === "unreadable" ? "unreadable" : "ready";
}

/** Rules can be changed only while the saved file can be read, so it is never overwritten. */
export function canEditRules(fileState: "missing" | "ok" | "unreadable" | null): boolean {
  return fileState === "missing" || fileState === "ok";
}

export function saveExpiredKey(status: ToolApprovalSaveStatus): string {
  return `toolApprovalRules.expired.status.${status}`;
}

const FAILURE_KEYS: Record<string, string> = {
  [TOOL_APPROVAL_RULES_DIAGNOSTIC_CODES.INVALID]: "toolApprovalRules.status.invalid",
  [TOOL_APPROVAL_RULES_DIAGNOSTIC_CODES.UNREADABLE]: "toolApprovalRules.status.unreadable",
  [TOOL_APPROVAL_RULES_DIAGNOSTIC_CODES.SAVE_FAILED]: "toolApprovalRules.status.saveFailed",
};

export function failureKey(code: unknown): string {
  return (
    (typeof code === "string" ? FAILURE_KEYS[code] : undefined) ?? "toolApprovalRules.status.failed"
  );
}
