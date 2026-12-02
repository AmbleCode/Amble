import type { RunGitCommand } from "../../../utils/run-git-command.js";

/** Proof that a native git tool admitted this rename; absent for ordinary callers. */
export interface BranchRenameProof {
  beforeSpawn(): void;
  confirm(): Promise<void>;
  runMutation?(beforeSpawn: () => void): Promise<void>;
}

export type BranchRenameAdmission = (
  previousBranch: string,
  repositoryCwd: string,
) => Promise<BranchRenameProof | undefined>;

const RESULT_UNKNOWN = "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED";

/**
 * Renames the current branch. Without an admission this is a plain `git branch -m`; with
 * one, the admitted mutation runs under the repository lease and an unknown outcome after launch
 * asks the caller to refresh.
 */
export async function renameBranchUnderAdmission(input: {
  cwd: string;
  newName: string;
  previousBranch: string;
  repositoryCwd: string;
  admission?: BranchRenameAdmission;
  runGitCommand: RunGitCommand;
  getCurrentBranch(cwd: string): Promise<string | null>;
}): Promise<string | null> {
  const { cwd, newName, previousBranch, runGitCommand, getCurrentBranch } = input;
  const proof = await input.admission?.(previousBranch, input.repositoryCwd);
  let launched = false;
  try {
    const beforeSpawn = () => {
      proof?.beforeSpawn();
      launched = true;
    };
    if (proof?.runMutation) await proof.runMutation(beforeSpawn);
    else
      await runGitCommand(
        proof ? ["branch", "-m", "--", previousBranch, newName] : ["branch", "-m", newName],
        {
          cwd,
          timeout: 120_000,
          beforeSpawn: proof ? beforeSpawn : undefined,
        },
      );
    const currentBranch = await getCurrentBranch(cwd);
    if (proof && currentBranch !== newName) throw new Error(RESULT_UNKNOWN);
    await proof?.confirm();
    return currentBranch;
  } catch (error) {
    if (proof && launched) throw new Error(RESULT_UNKNOWN, { cause: error });
    throw error;
  }
}
