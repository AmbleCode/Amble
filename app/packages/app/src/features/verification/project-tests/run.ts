import type { DeclaredTestCommand } from "./detect";

export interface ProjectTestsClient<Terminal> {
  createTerminal(
    cwd: string,
    name?: string,
    requestId?: string,
    options?: { command?: string; args?: string[]; workspaceId?: string },
  ): Promise<{ terminal: Terminal | null; error: string | null }>;
}

export const PROJECT_TESTS_TERMINAL_NAME = "Tests";

/**
 * Start the project's declared tests in a new terminal. The daemon owns the
 * process and its lifecycle; this only opens the terminal, so stopping the run
 * reuses the existing terminal controls. A daemon refusal surfaces its own error
 * instead of a synthetic success.
 */
export async function runProjectTests<Terminal>(input: {
  client: ProjectTestsClient<Terminal>;
  cwd: string;
  workspaceId: string;
  declared: DeclaredTestCommand;
}): Promise<Terminal> {
  const created = await input.client.createTerminal(
    input.cwd,
    PROJECT_TESTS_TERMINAL_NAME,
    undefined,
    {
      command: input.declared.command,
      args: [...input.declared.args],
      workspaceId: input.workspaceId,
    },
  );
  if (!created.terminal) throw new Error(created.error ?? "PROJECT_TESTS_TERMINAL_UNAVAILABLE");
  return created.terminal;
}
