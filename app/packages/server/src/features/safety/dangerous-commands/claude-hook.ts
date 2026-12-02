import { assessCommand, describeVerdict, type FloorPolicy } from "./floor.js";

/** The slice of Claude's PreToolUse hook input the floor reads. */
interface PreToolUseInput {
  hook_event_name?: string;
  tool_name?: string;
  tool_input?: { command?: unknown };
}

/**
 * A PreToolUse hook for the Bash tool. For a floored command it answers `ask`, so Claude Code
 * hands the request to the permission callback even in a bypass mode. Anything else, and any
 * input it cannot read, returns an empty result and changes nothing.
 */
export function createFloorPreToolUseHook(
  getPolicy: () => FloorPolicy,
): (input: unknown) => Promise<Record<string, unknown>> {
  return async (raw) => {
    const input = raw as PreToolUseInput | null;
    if (input?.hook_event_name !== "PreToolUse" || input.tool_name !== "Bash") return {};
    const command = input.tool_input?.command;
    if (typeof command !== "string") return {};
    const verdict = assessCommand(command, getPolicy());
    if (verdict?.tier !== "hardline") return {};
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "ask",
        permissionDecisionReason: describeVerdict(verdict),
      },
    };
  };
}
