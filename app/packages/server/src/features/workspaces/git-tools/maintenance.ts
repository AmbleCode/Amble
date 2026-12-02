import { lstat, readdir, realpath } from "node:fs/promises";
import path from "node:path";
import type { GitToolsMaintenance } from "@getpaseo/protocol/git-tools";
import type { GitCommandOptions, GitCommandResult } from "../../../utils/run-git-command.js";
import { assertGitMetadataChildren, GitMetadataAuthorityError } from "./metadata-authority.js";
import { measureGitMetadata, type GitMetadataMeasure } from "./metadata-measure.js";

export class GitMaintenanceError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

/**
 * The only maintenance Amble will run. Each entry is an exact argument vector; there is no
 * caller-supplied argument. None of them deletes a branch, tag, stash, reflog entry,
 * worktree or any worktree's files. `gc`, `--aggressive` and `--prune` are not allowed.
 */
export const GIT_MAINTENANCE_STEPS: readonly (readonly string[])[] = Object.freeze([
  Object.freeze(["pack-refs", "--all"]),
  Object.freeze(["worktree", "prune"]),
  Object.freeze(["maintenance", "run", "--task=loose-objects", "--task=incremental-repack"]),
]);
export const GIT_MAINTENANCE_COMMANDS: readonly string[] = Object.freeze(
  GIT_MAINTENANCE_STEPS.map((args) => `git ${args.join(" ")}`),
);

const STEP_TIMEOUT_MS = 15 * 60_000;
// Elevated bounds for the pre-maintenance security walk. Running maintenance on metadata
// that cannot be fully checked is refused, so the walk is never skipped.
const PRECHECK_LIMITS = {
  maxEntries: 1_000_000,
  maxObjectEntries: 10_000_000,
  maxMilliseconds: 120_000,
};

export interface GitMaintenancePorts {
  authorize(workspaceId: string, write: boolean): Promise<boolean>;
  resolveWorkspace(
    workspaceId: string,
  ): Promise<{ cwd: string; repositoryRoot: string; worktreeRoot?: string | null } | null>;
  runGit(args: string[], options: GitCommandOptions): Promise<GitCommandResult>;
  signal?: AbortSignal;
}

type Steps = GitToolsMaintenance["steps"];

interface Job {
  state: GitToolsMaintenance["state"];
  steps: Steps;
  before: GitMetadataMeasure | null;
  after: GitMetadataMeasure | null;
  failureCode?: string;
  controller: AbortController;
  settled: Promise<void>;
}

// One job per repository across every session in this host process.
const jobs = new Map<string, Job>();

async function hasPack(metadata: string): Promise<boolean> {
  const entries = await readdir(path.join(metadata, "objects", "pack")).catch(() => []);
  return entries.some((name) => name.endsWith(".pack"));
}

export interface GitMaintenanceQuery {
  action: "plan" | "run" | "status" | "cancel";
  confirmation?: { repositoryPath: string; commands: string[] };
}

export class RepositoryMaintenance {
  private readonly owned = new Set<Job>();
  constructor(private readonly ports: GitMaintenancePorts) {}

  /** Cancels this handler's running jobs (session teardown). */
  async dispose(): Promise<void> {
    for (const job of this.owned) job.controller.abort();
    await Promise.allSettled([...this.owned].map((job) => job.settled));
  }

  async handle(workspaceId: string, query: GitMaintenanceQuery): Promise<GitToolsMaintenance> {
    await this.authority(workspaceId);
    const { key, repositoryRoot, metadata } = await this.target(workspaceId);
    // Authority may have been revoked while the target was resolved.
    await this.authority(workspaceId);
    const job = jobs.get(key);
    if (query.action === "cancel") {
      if (job?.state === "running") job.controller.abort();
      return this.view(repositoryRoot, job);
    }
    if (query.action === "status") return this.view(repositoryRoot, job);
    if (query.action === "plan") {
      if (job?.state === "running") return this.view(repositoryRoot, job);
      const before = await measureGitMetadata(metadata, this.ports.signal);
      const prunableWorktrees = await this.countPrunable(repositoryRoot);
      return {
        ...this.view(repositoryRoot, undefined),
        before,
        ...(prunableWorktrees === undefined ? {} : { prunableWorktrees }),
      };
    }
    const confirmation = query.confirmation;
    if (
      confirmation?.repositoryPath !== repositoryRoot ||
      confirmation.commands.length !== GIT_MAINTENANCE_COMMANDS.length ||
      confirmation.commands.some((command, i) => command !== GIT_MAINTENANCE_COMMANDS[i])
    )
      throw new GitMaintenanceError("GIT_TOOLS_CONFIRM_REQUIRED");
    if (job?.state === "running") return this.view(repositoryRoot, job);
    await this.precheck(metadata);
    // Authority is rechecked after the slow security walk and before any child starts.
    await this.authority(workspaceId);
    return this.view(repositoryRoot, this.start(key, repositoryRoot, metadata));
  }

  private async authority(workspaceId: string): Promise<void> {
    if (this.ports.signal?.aborted || !(await this.ports.authorize(workspaceId, true)))
      throw new GitMaintenanceError("GIT_TOOLS_DENIED");
  }

  private async target(workspaceId: string) {
    const workspace = await this.ports.resolveWorkspace(workspaceId);
    if (!workspace) throw new GitMaintenanceError("GIT_TOOLS_WORKSPACE_UNAVAILABLE");
    const repositoryRoot = await realpath(workspace.repositoryRoot);
    const metadataPath = path.join(repositoryRoot, ".git");
    const stat = await lstat(metadataPath).catch(() => {
      throw new GitMaintenanceError("GIT_TOOLS_METADATA_DENIED");
    });
    // A linked-worktree gitfile or a symlinked .git is not the repository's own metadata.
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw new GitMaintenanceError("GIT_TOOLS_METADATA_DENIED");
    const metadata = await realpath(metadataPath);
    return { key: metadata, repositoryRoot, metadata };
  }

  private async precheck(metadata: string): Promise<void> {
    try {
      await assertGitMetadataChildren(metadata, this.ports.signal, PRECHECK_LIMITS);
    } catch (error) {
      throw new GitMaintenanceError(
        error instanceof GitMetadataAuthorityError ? error.code : "GIT_TOOLS_METADATA_DENIED",
      );
    }
  }

  /** Registered linked worktrees whose folder is missing; undefined when it cannot be read. */
  private async countPrunable(repositoryRoot: string): Promise<number | undefined> {
    try {
      const { stdout } = await this.ports.runGit(["worktree", "list", "--porcelain"], {
        cwd: repositoryRoot,
        timeout: 30_000,
        maxOutputBytes: 4_194_304,
        signal: this.ports.signal,
        ownProcessTree: false,
      });
      return stdout.split("\n").filter((line) => /^prunable(?: |\r?$)/u.test(line)).length;
    } catch {
      return undefined;
    }
  }

  private view(repositoryRoot: string, job: Job | undefined): GitToolsMaintenance {
    return {
      purpose: "repository-maintenance",
      state: job?.state ?? "idle",
      repositoryPath: repositoryRoot,
      commands: [...GIT_MAINTENANCE_COMMANDS],
      steps: job ? job.steps.map((step) => ({ ...step })) : [],
      before: job?.before ?? null,
      after: job?.after ?? null,
      ...(job?.failureCode ? { failureCode: job.failureCode } : {}),
    };
  }

  private start(key: string, repositoryRoot: string, metadata: string): Job {
    const controller = new AbortController();
    const parent = this.ports.signal;
    const onParentAbort = () => controller.abort();
    parent?.addEventListener("abort", onParentAbort, { once: true });
    const job: Job = {
      state: "running",
      steps: GIT_MAINTENANCE_COMMANDS.map((command) => ({ command, status: "pending" as const })),
      before: null,
      after: null,
      controller,
      settled: Promise.resolve(),
    };
    jobs.set(key, job);
    this.owned.add(job);
    job.settled = this.execute(job, repositoryRoot, metadata).finally(() => {
      parent?.removeEventListener("abort", onParentAbort);
      this.owned.delete(job);
    });
    return job;
  }

  private async execute(job: Job, repositoryRoot: string, metadata: string): Promise<void> {
    const signal = job.controller.signal;
    const setStep = (index: number, status: Steps[number]["status"]) => {
      job.steps = job.steps.map((step, i) => (i === index ? { ...step, status } : step));
    };
    try {
      job.before = await measureGitMetadata(metadata, signal);
      for (let index = 0; index < GIT_MAINTENANCE_STEPS.length; index++) {
        if (signal.aborted) break;
        setStep(index, "running");
        // incremental-repack refuses a repository that has never had a pack.
        const noPacksBefore =
          index === GIT_MAINTENANCE_STEPS.length - 1 && !(await hasPack(metadata));
        try {
          await this.ports.runGit(["-c", "core.fsmonitor=false", ...GIT_MAINTENANCE_STEPS[index]], {
            cwd: repositoryRoot,
            timeout: STEP_TIMEOUT_MS,
            maxOutputBytes: 1_048_576,
            signal,
            ownProcessTree: true,
            envOverlay: {
              GIT_DIR: undefined,
              GIT_COMMON_DIR: undefined,
              GIT_WORK_TREE: undefined,
              GIT_INDEX_FILE: undefined,
              GIT_OBJECT_DIRECTORY: undefined,
              GIT_ALTERNATE_OBJECT_DIRECTORIES: undefined,
              GIT_CONFIG_PARAMETERS: undefined,
              GIT_CONFIG_COUNT: undefined,
              GIT_TERMINAL_PROMPT: "0",
              GIT_EDITOR: "true",
            },
          });
          setStep(index, "ok");
        } catch {
          if (noPacksBefore && !signal.aborted) {
            // Not applicable here, so the run still succeeds and reports its counts.
            setStep(index, "skipped");
            continue;
          }
          setStep(index, signal.aborted ? "skipped" : "failed");
          if (!signal.aborted) {
            job.failureCode = "GIT_TOOLS_MAINTENANCE_FAILED";
            break;
          }
        }
      }
      job.steps = job.steps.map((step) =>
        step.status === "pending" || step.status === "running"
          ? { ...step, status: "skipped" as const }
          : step,
      );
      // Measure even after a partial run so the user can see what changed.
      job.after = await measureGitMetadata(metadata);
      if (signal.aborted) job.state = "cancelled";
      else job.state = job.failureCode ? "failed" : "completed";
    } catch {
      job.failureCode ??= "GIT_TOOLS_MAINTENANCE_FAILED";
      job.state = signal.aborted ? "cancelled" : "failed";
    }
  }
}
