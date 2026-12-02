import type { RunGitCommand } from "../../../utils/run-git-command.js";
import { readFileGitStatus } from "./read.js";
import { createFileGitStatusSource } from "./source.js";

/** What the workspace git service lends the file status source: its watchers and git runner. */
export interface WorkspaceFileStatusHost {
  runGitCommand: RunGitCommand;
  registerWorkspace(params: { cwd: string }, listener: () => void): { unsubscribe(): void };
  requestWorkingTreeWatch(cwd: string, onChange: () => void): Promise<{ unsubscribe(): void }>;
}

/** Builds the file status source over the workspace git service's existing watchers. */
export function createWorkspaceFileStatusSource(host: WorkspaceFileStatusHost) {
  return createFileGitStatusSource({
    read: (cwd) => readFileGitStatus(cwd, host.runGitCommand),
    watch: async (cwd, changed) => {
      const workspace = host.registerWorkspace({ cwd }, changed);
      try {
        const working = await host.requestWorkingTreeWatch(cwd, changed);
        return {
          unsubscribe: () => {
            working.unsubscribe();
            workspace.unsubscribe();
          },
        };
      } catch (error) {
        workspace.unsubscribe();
        throw error;
      }
    },
  });
}
