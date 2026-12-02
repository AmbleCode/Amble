import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import { realpath } from "node:fs/promises";
import { createRunGitCommand, type RunGitCommand } from "../../../utils/run-git-command.js";

const queues = new Map<string, Promise<unknown>>();
const activeMutation = new AsyncLocalStorage<{ common: string; active: boolean }>();
const runGit = createRunGitCommand("git-tools-mutation-queue");

/** Internal key is canonical common Git directory, shared by linked worktrees. */
export async function enqueueGitRepositoryMutation<T>(
  common: string,
  action: () => Promise<T>,
): Promise<T> {
  const inherited = activeMutation.getStore();
  // Awaited existing primitives may be composed inside a checkout mutation.
  if (inherited?.active && inherited.common === common) return action();
  const previous = queues.get(common) ?? Promise.resolve();
  const context = { common, active: true };
  const task = previous
    .catch(() => undefined)
    .then(() =>
      activeMutation.run(context, async () => {
        try {
          return await action();
        } finally {
          context.active = false;
        }
      }),
    );
  queues.set(common, task);
  try {
    return await task;
  } finally {
    if (queues.get(common) === task) queues.delete(common);
  }
}

/** Inject into existing Git owners; no filesystem/permission authority is granted. */
export async function runGitRepositoryMutation<T>(
  cwd: string,
  action: () => Promise<T>,
  runner: RunGitCommand = runGit,
): Promise<T> {
  const result = await runner(["rev-parse", "--git-common-dir"], { cwd, maxOutputBytes: 4096 });
  const common = await realpath(path.resolve(cwd, result.stdout.trim()));
  return enqueueGitRepositoryMutation(common, action);
}
