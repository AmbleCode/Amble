import type { AgentTimelineItem } from "../../../../server/agent/agent-sdk-types.js";
import type { BotsComputerService } from "../computer-actions/index.js";

const ACTIONS = new Map<string, "files_read" | "files_write" | "files_list" | "shell">([
  ["bash", "shell"],
  ["exec_command", "shell"],
  ["shell_command", "shell"],
  ["run_shell_command", "shell"],
  ["read", "files_read"],
  ["read_file", "files_read"],
  ["read_text_file", "files_read"],
  ["write", "files_write"],
  ["write_file", "files_write"],
  ["edit", "files_write"],
  ["apply_patch", "files_write"],
  ["ls", "files_list"],
  ["list_files", "files_list"],
  ["list_directory", "files_list"],
]);
export type CanonicalBotsComputerObservation = Parameters<
  BotsComputerService["observeCanonicalAction"]
>[2] & { agentId: string };
/** A redacted projection of committed canonical events, never tool input or executable authority. */
export function canonicalComputerObservation(
  agentId: string,
  item: AgentTimelineItem,
  timestamp: number,
): CanonicalBotsComputerObservation | null {
  if (item.type !== "tool_call" || !Number.isSafeInteger(timestamp) || timestamp < 0) return null;
  const leaf =
    item.name
      .split(/__|[.:/]/)
      .pop()
      ?.toLowerCase() ?? "";
  const action = ACTIONS.get(leaf);
  if (!action) return null;
  // A conflicting structured detail is evidence this is a different operation.
  if (item.detail.type === "shell" && action !== "shell") return null;
  if (["read", "edit", "write"].includes(item.detail.type) && action === "shell") return null;
  let status: CanonicalBotsComputerObservation["status"] = "working";
  if (item.status === "canceled") status = "interrupted";
  else if (item.status === "failed") status = "failed";
  else if (item.status === "completed") status = "succeeded";
  if (
    item.detail.type === "shell" &&
    typeof item.detail.exitCode === "number" &&
    item.detail.exitCode !== 0
  )
    status = "failed";
  return { agentId, callId: item.callId, action, status, at: timestamp };
}
