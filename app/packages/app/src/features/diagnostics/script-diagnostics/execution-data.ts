import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { ScriptExecutionViewData } from "./execution-view";

type ExecutionReply = Awaited<ReturnType<DaemonClient["getWorkspaceScriptExecution"]>>;
type ExecutionListReply = Awaited<ReturnType<DaemonClient["listWorkspaceScriptExecutions"]>>;

export function readScriptExecutionHistoryResponse(
  response: ExecutionListReply,
  identity: { workspaceId: string; scriptName: string },
) {
  if (
    response.workspaceId !== identity.workspaceId ||
    response.scriptName !== identity.scriptName ||
    response.executions.some(
      (entry) =>
        entry.workspaceId !== identity.workspaceId || entry.scriptName !== identity.scriptName,
    )
  ) {
    throw new Error("The host returned history for a different script.");
  }
  if (response.error) throw new Error(response.error);
  return response.executions;
}

/** Reject an unexpected identity before any project-authored transcript reaches a panel. */
export function readScriptExecutionResponse(
  response: ExecutionReply,
  identity: { workspaceId: string; scriptName: string; executionId: string },
): { view: ScriptExecutionViewData; terminalId: string | null; lifecycle: string } {
  if (
    response.workspaceId !== identity.workspaceId ||
    response.scriptName !== identity.scriptName ||
    response.executionId !== identity.executionId
  ) {
    throw new Error("The host returned a different script execution.");
  }
  if (response.error) throw new Error(response.error);
  const execution = response.execution;
  if (!execution) throw new Error("This script execution is no longer retained.");
  if (
    execution.workspaceId !== identity.workspaceId ||
    execution.scriptName !== identity.scriptName ||
    execution.executionId !== identity.executionId
  ) {
    throw new Error("The host returned a different script execution.");
  }
  return {
    terminalId: execution.terminalId,
    lifecycle: execution.lifecycle,
    view: {
      executionId: execution.executionId,
      scriptName: execution.scriptName,
      startedAt: execution.startedAt,
      endedAt: execution.endedAt,
      exitCode: execution.exitCode,
      events: execution.events.map((event) => ({
        at: event.at,
        label: event.kind === "started" ? "Started" : "Stopped",
        detail: event.message,
      })),
      transcript: execution.transcript,
      transcriptTruncated: execution.transcriptTruncated,
    },
  };
}
