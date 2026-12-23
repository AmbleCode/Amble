import { evaluateToolRules } from "./rules.js";
import { readToolRules } from "./store.js";
import { TOOL_RULES_UNAVAILABLE_MESSAGE } from "./seam.js";

/** The slice of Claude's PreToolUse hook input the rules read. */
interface PreToolUseInput {
  hook_event_name?: string;
  tool_name?: string;
  tool_input?: unknown;
}

/**
 * A PreToolUse hook for every Claude tool. A deny rule answers `deny` and an ask rule answers
 * `ask`, so a bypass or auto-allow mode cannot run the call without the rule being honoured; the
 * ask then reaches the permission callback, where the manager's seam shows it. An allow rule or no
 * rule returns an empty result. A rules file that cannot be read denies, as the seam does.
 */
export function createToolRulesPreToolUseHook(
  getHome: () => string,
): (input: unknown) => Promise<Record<string, unknown>> {
  return async (raw) => {
    const input = raw as PreToolUseInput | null;
    if (input?.hook_event_name !== "PreToolUse" || typeof input.tool_name !== "string") return {};
    const tool = input.tool_name;
    const read = readToolRules(getHome());
    if (read.fileState === "unreadable") {
      return decision("deny", TOOL_RULES_UNAVAILABLE_MESSAGE(tool));
    }
    if (read.rules.length === 0) return {};
    const evaluation = evaluateToolRules(read.rules, [tool], input.tool_input ?? {});
    if (evaluation.verb === "deny") {
      const rules = evaluation.deciding.map((rule) => `"${rule.key}"`).join(", ");
      return decision("deny", `This call matches the owner's approval deny rule ${rules}.`);
    }
    if (evaluation.verb === "ask") {
      const rules = evaluation.deciding.map((rule) => `"${rule.key}"`).join(", ");
      return decision("ask", `The owner's approval rule ${rules} asks before this call.`);
    }
    return {};
  };
}

function decision(permissionDecision: "deny" | "ask", reason: string): Record<string, unknown> {
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision,
      permissionDecisionReason: reason,
    },
  };
}
