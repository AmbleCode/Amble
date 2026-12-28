// The permission seam for per-tool rules. Based on Hermes Agent approval/tool_policy.py
// `tool_policy_block`, `explain_tool_call` and `_unavailable_message` (MIT, Copyright (c) 2025
// Nous Research), changed for Amble's permission requests.
//
// The decision is this code's, never a model's: no text the model reads can change it.
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "../../../server/agent/agent-sdk-types.js";
import type { ToolApprovalTestResult } from "@getpaseo/protocol/tool-approval-rules";
import { dangerousCommandOf, isOneTimeAction } from "../dangerous-commands/floor.js";
import { redactSecrets } from "../secret-redaction/index.js";
import {
  evaluateToolRules,
  ruleMatches,
  type ToolRule,
  type ToolRulesEvaluation,
} from "./rules.js";
import { readToolRules } from "./store.js";

const DISPLAY_ARGS_CHARS = 600;

export interface ToolRuleMetadata {
  verdict: "ask";
  rules: string[];
}

/** The names a rule's tool glob is tried against for one request. */
export function toolNamesOf(request: Pick<AgentPermissionRequest, "name" | "mcp">): string[] {
  const names = [request.name];
  if (request.mcp) names.push(`mcp__${request.mcp.server}__${request.mcp.tool}`);
  return names;
}

/** The dispatcher call that carried a request, when its name and mcp show the tool it runs. */
export interface ToolWrapperCall {
  name: string;
  input: Record<string, unknown>;
}

export function toolWrapperOf(
  request: Pick<AgentPermissionRequest, "metadata">,
): ToolWrapperCall | undefined {
  return request.metadata?.toolWrapper as ToolWrapperCall | undefined;
}

/**
 * The rules for one request. A deny or ask rule written for the dispatcher still applies to what it
 * carries. An allow rule for the dispatcher never covers the tool underneath.
 */
export function evaluateRequestRules(
  rules: readonly ToolRule[],
  toolNames: readonly string[],
  input: unknown,
  wrapper?: ToolWrapperCall,
): ToolRulesEvaluation {
  const own = evaluateToolRules(rules, toolNames, input);
  if (!wrapper) return own;
  const matched = rules.filter(
    (rule) =>
      own.matched.includes(rule) ||
      (rule.verb !== "allow" && ruleMatches(rule, [wrapper.name], wrapper.input)),
  );
  if (matched.length === 0) return own;
  let verb: ToolRule["verb"] = "allow";
  if (matched.some((rule) => rule.verb === "deny")) verb = "deny";
  else if (matched.some((rule) => rule.verb === "ask")) verb = "ask";
  return { verb, deciding: matched.filter((rule) => rule.verb === verb), matched };
}

export function toolRuleMetadataOf(request: AgentPermissionRequest): ToolRuleMetadata | null {
  const value = request.metadata?.toolApprovalRule as ToolRuleMetadata | undefined;
  return value && value.verdict === "ask" && Array.isArray(value.rules) ? value : null;
}

/** The call as a prompt shows it: serialized, credential-masked, then cut. */
export function displayInvocation(tool: string, args: unknown): string {
  const text = redactSecrets(stableJson(args));
  const shown =
    text.length > DISPLAY_ARGS_CHARS
      ? `${text.slice(0, DISPLAY_ARGS_CHARS)}... (${text.length} chars)`
      : text;
  return `${tool} ${shown}`;
}

function stableJson(value: unknown): string {
  const sorted = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(sorted);
    if (input && typeof input === "object") {
      return Object.fromEntries(
        Object.entries(input as Record<string, unknown>)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([k, v]) => [k, sorted(v)]),
      );
    }
    return input;
  };
  return JSON.stringify(sorted(value)) ?? "null";
}

const ruleList = (rules: readonly ToolRule[]) => rules.map((rule) => `"${rule.key}"`).join(", ");

export const TOOL_RULES_UNAVAILABLE_MESSAGE = (tool: string): string =>
  `BLOCKED: '${tool}' was not run because the owner's per-tool approval rules could not be read. ` +
  "Do NOT retry; ask the person to check the approval rules file.";

export type ToolRuleDecision =
  | { kind: "none" }
  | {
      kind: "respond";
      response: AgentPermissionResponse;
      verdict: "allow" | "deny" | "unavailable";
    }
  | { kind: "ask" };

export interface ApplyToolRulesOptions {
  home: string;
  /** False in a shared chat and in a Cloud Bot run: a rule may ask or deny there, never answer allow. */
  mayAutoAllow: boolean;
}

/**
 * Applies the owner's rules to one permission request. An `ask` verdict is annotated in place: it
 * removes the ways to remember the answer, so an approval covers only this call. Only tool
 * requests are judged; plans, questions and Amble's own prompts are never answered by a rule.
 */
export function applyToolApprovalRules(
  request: AgentPermissionRequest,
  options: ApplyToolRulesOptions,
): ToolRuleDecision {
  if (request.kind !== "tool") return { kind: "none" };
  const read = readToolRules(options.home);
  if (read.fileState === "unreadable") {
    return {
      kind: "respond",
      verdict: "unavailable",
      response: { behavior: "deny", message: TOOL_RULES_UNAVAILABLE_MESSAGE(request.name) },
    };
  }
  if (read.rules.length === 0) return { kind: "none" };
  let evaluation: ToolRulesEvaluation;
  try {
    evaluation = evaluateRequestRules(
      read.rules,
      toolNamesOf(request),
      request.input ?? {},
      toolWrapperOf(request),
    );
  } catch {
    return {
      kind: "respond",
      verdict: "unavailable",
      response: { behavior: "deny", message: TOOL_RULES_UNAVAILABLE_MESSAGE(request.name) },
    };
  }
  if (evaluation.verb === null) return { kind: "none" };
  const rules = ruleList(evaluation.deciding);
  if (evaluation.verb === "deny") {
    return {
      kind: "respond",
      verdict: "deny",
      response: {
        behavior: "deny",
        message:
          `BLOCKED: this '${request.name}' call matches the owner's approval deny rule ${rules}. ` +
          "It cannot run. Do NOT retry it, and do not reach the same target another way.",
      },
    };
  }
  if (evaluation.verb === "allow") {
    // The dangerous-command floor outranks an allow rule: a flagged command is still shown.
    if (!options.mayAutoAllow || dangerousCommandOf(request)) return { kind: "none" };
    const once = request.actions?.find((a) => a.behavior === "allow" && isOneTimeAction(a));
    return {
      kind: "respond",
      verdict: "allow",
      response: { behavior: "allow", ...(once ? { selectedActionId: once.id } : {}) },
    };
  }
  annotateAsk(request, evaluation.deciding);
  return { kind: "ask" };
}

function annotateAsk(request: AgentPermissionRequest, deciding: readonly ToolRule[]): void {
  const note = `Your approval rule ${ruleList(deciding)} asks before this call. Approving covers only this call.`;
  request.description = request.description ? `${note}\n\n${request.description}` : note;
  request.metadata = {
    ...request.metadata,
    toolApprovalRule: {
      verdict: "ask",
      rules: deciding.map((rule) => rule.key),
    } satisfies ToolRuleMetadata,
  };
  delete request.suggestions;
  if (request.actions) request.actions = request.actions.filter(isOneTimeAction);
}

/** Narrows an answer to an ask-rule request to a one-time allow, like the floor does. */
export function clampToolRuleResponse(
  request: AgentPermissionRequest,
  response: AgentPermissionResponse,
): AgentPermissionResponse {
  if (!toolRuleMetadataOf(request) || response.behavior !== "allow") return response;
  const { updatedPermissions: _dropped, ...rest } = response;
  void _dropped;
  if (rest.selectedActionId) {
    const chosen = request.actions?.find((action) => action.id === rest.selectedActionId);
    if (!chosen || !isOneTimeAction(chosen)) {
      const once = request.actions?.find((a) => a.behavior === "allow" && isOneTimeAction(a));
      if (once) rest.selectedActionId = once.id;
      else delete rest.selectedActionId;
    }
  }
  return rest;
}

/** Dry-run preview for one call (`amble permit test`): never prompts, persists or runs anything. */
export function explainToolCall(
  home: string,
  tool: string,
  args: Record<string, unknown>,
): ToolApprovalTestResult {
  const invocation = displayInvocation(tool, args);
  const read = readToolRules(home);
  if (read.fileState === "unreadable") {
    return {
      tool,
      invocation,
      verdict: "deny",
      decidingRules: [],
      matched: [],
      detail: `blocked: the rules file could not be read (${read.reason})`,
    };
  }
  const evaluation = evaluateToolRules(read.rules, [tool], args);
  const verdict = evaluation.verb ?? "allow";
  const detail = {
    allow:
      "no rule stops it; other guards still apply, and a provider mode that never prompts is not checked here",
    ask: "asks a person every time; an approval covers only this call",
    deny: "blocked, in every permission mode of a provider that supports a pre-tool check",
  }[verdict];
  return {
    tool,
    invocation,
    verdict,
    decidingRules: evaluation.deciding.map((rule) => rule.key),
    matched: evaluation.matched.map((rule) => ({ rule: rule.key, verb: rule.verb })),
    detail,
  };
}
