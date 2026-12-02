import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";

// The host already caps the retained tail; cap it again so project-authored output cannot
// crowd the instructions out of the agent prompt.
const MAX_OUTPUT_TAIL_CHARS = 4_000;

export function boundOutputTail(output: string, maxChars = MAX_OUTPUT_TAIL_CHARS): string {
  if (output.length <= maxChars) return output;
  return `[earlier output omitted]\n${output.slice(-maxChars)}`;
}

/** A workspace-scoped repair request for one configured script. */
export function buildScriptFixPrompt(script: WorkspaceScriptPayload): string {
  const kind = (script.type ?? "service") === "service" ? "service" : "script";
  const state = [`lifecycle ${script.lifecycle}`];
  if (script.exitCode !== null && script.exitCode !== undefined) {
    state.push(`exit code ${script.exitCode}`);
  }
  if (script.health) {
    state.push(`health ${script.health}`);
  }
  const lines = [
    `Diagnose and fix the "${script.scriptName}" ${kind} for this workspace. It is a project command and is currently reporting ${state.join(", ")}.`,
    "Inspect the configured command, its script source, and the retained output below. Identify the root cause, make the smallest safe edits inside the approved workspace, and preserve existing behavior. Re-run the script and the relevant checks to verify the fix, and report the commands and outputs you used. Do not claim success without verification.",
  ];
  const tail = script.outputTail?.trim();
  if (tail) {
    lines.push(
      "",
      "Retained script output (most recent last):",
      "```text",
      boundOutputTail(tail),
      "```",
    );
  }
  return lines.join("\n");
}
