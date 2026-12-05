const safeExecutionErrors = new Set([
  "WORKSPACE_SCRIPT_EXECUTIONS_UNAVAILABLE",
  "WORKSPACE_SCRIPT_WORKSPACE_NOT_FOUND",
  "WORKSPACE_SCRIPT_EXECUTION_NOT_FOUND",
]);

export function workspaceScriptExecutionErrorCode(error: unknown): string {
  if (error instanceof Error && safeExecutionErrors.has(error.message)) return error.message;
  return "WORKSPACE_SCRIPT_EXECUTIONS_UNAVAILABLE";
}
