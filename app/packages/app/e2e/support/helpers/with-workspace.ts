// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { execSync } from "node:child_process";
import path from "node:path";
import { inspect } from "node:util";
import type { Page } from "@playwright/test";
import type { E2EWorker } from "./e2e-worker";
import { waitForTabBar } from "./launcher";
import { selectWorkspaceInSidebar } from "./sidebar";
import { createTempGitRepo, resolveTempRoot } from "./workspace";
import { assertOwnedTempDirectory } from "./owned-temp";
import {
  connectWorkspaceSetupClient,
  openHomeWithProject,
  type WorkspaceSetupDaemonClient,
} from "./workspace-setup";

export interface CreatedWorkspace {
  workspaceId: string;
  repoPath: string;
  navigateTo(): Promise<void>;
}

export interface WithWorkspaceOptions {
  worktree?: boolean;
  prefix?: string;
}

export type WithWorkspace = (options?: WithWorkspaceOptions) => Promise<CreatedWorkspace>;

interface WorktreeRecord {
  repoPath: string;
  worktreePath: string;
}

export interface WithWorkspaceHandle {
  withWorkspace: WithWorkspace;
  cleanup: () => Promise<void>;
}

export function createWithWorkspace(
  page: Page,
  worker: Pick<E2EWorker, "deferCleanup">,
): WithWorkspaceHandle {
  let client: WorkspaceSetupDaemonClient | null = null;
  const repos: Array<{ cleanup: () => Promise<void> }> = [];
  const worktrees: WorktreeRecord[] = [];
  const projectIds = new Set<string>();

  const withWorkspace: WithWorkspace = async (options) => {
    if (!client) {
      client = await connectWorkspaceSetupClient();
    }
    const prefix = options?.prefix ?? (options?.worktree ? "wt-" : "ws-");
    const repo = await createTempGitRepo(prefix);
    repos.push(repo);

    let workspacePath = repo.path;
    if (options?.worktree) {
      const tempRoot = await resolveTempRoot();
      workspacePath = path.join(
        tempRoot,
        `paseo-wt-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      );
      const branchName = `paseo-wt-${Date.now()}`;
      execSync(
        `git worktree add ${JSON.stringify(workspacePath)} -b ${JSON.stringify(branchName)} main`,
        { cwd: repo.path, stdio: "ignore" },
      );
      worktrees.push({ repoPath: repo.path, worktreePath: workspacePath });
      // Register the parent project so the sidebar lists it before we navigate.
      const added = await client.addProject(repo.path);
      if (!added.project) {
        throw new Error(added.error ?? `Failed to add project ${repo.path}`);
      }
      projectIds.add(added.project.projectId);
    }

    const created = await client.createWorkspace({
      source: { kind: "directory", path: workspacePath },
    });
    if (!created.workspace) {
      throw new Error(created.error ?? `Failed to create workspace ${workspacePath}`);
    }
    const workspaceId = created.workspace.id;
    if (created.workspace.projectId) {
      projectIds.add(created.workspace.projectId);
    }

    return {
      workspaceId,
      repoPath: workspacePath,
      navigateTo: async () => {
        await openHomeWithProject(page, repo.path);
        await selectWorkspaceInSidebar(page, workspaceId);
        await waitForTabBar(page);
      },
    };
  };

  return {
    withWorkspace,
    cleanup: async () => {
      const errors: unknown[] = [];
      // The page owns live workspace file and change subscriptions. Close it
      // before asking the daemon to archive the project and release its files.
      if (!page.isClosed()) {
        try {
          await page.close();
        } catch (error) {
          errors.push(new Error("Workspace fixture page close failed", { cause: error }));
        }
      }
      if (client) {
        for (const projectId of projectIds) {
          try {
            await client.removeProject(projectId);
          } catch (error) {
            errors.push(
              new Error(`Workspace fixture project removal failed: ${projectId}`, { cause: error }),
            );
          }
        }
        try {
          await client.close();
        } catch (error) {
          errors.push(new Error("Workspace fixture client close failed", { cause: error }));
        }
      }
      // Leave the directories in place if daemon removal or client disposal failed.
      // A live watcher may still hold .git or SQLite files open on Windows.
      if (errors.length > 0)
        throw new AggregateError(errors, "Workspace fixture daemon cleanup failed");
      // The worker's daemon can still hold a Windows directory watcher after
      // the project removal response. Its shutdown is the ownership boundary
      // for deleting the repository and any Git worktrees.
      worker.deferCleanup(async () => {
        const directoryErrors: unknown[] = [];
        for (const { repoPath, worktreePath } of worktrees) {
          try {
            await assertOwnedTempDirectory(worktreePath, "paseo-wt-");
            execSync(`git worktree remove ${JSON.stringify(worktreePath)} --force`, {
              cwd: repoPath,
              stdio: "ignore",
            });
          } catch (error) {
            directoryErrors.push(
              new Error(`Workspace fixture worktree removal failed: ${worktreePath}`, {
                cause: error,
              }),
            );
          }
        }
        if (directoryErrors.length > 0)
          throw new AggregateError(directoryErrors, "Workspace fixture worktree cleanup failed");
        for (const repo of repos) {
          try {
            await repo.cleanup();
          } catch (error) {
            directoryErrors.push(
              new Error("Workspace fixture repository cleanup failed", { cause: error }),
            );
          }
        }
        if (directoryErrors.length > 0)
          throw new AggregateError(
            directoryErrors,
            `Workspace fixture directory cleanup failed:\n${directoryErrors
              .map((error, index) => `[${index}] ${inspect(error, { depth: Infinity })}`)
              .join("\n")}`,
          );
      });
    },
  };
}
