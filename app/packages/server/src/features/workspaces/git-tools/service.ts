import type {
  GitToolsProjectGitPolicy,
  GitToolsRemoteProtection,
  GitToolsRemoteProtectionResult,
  GitToolsRemoteBranchCleanup,
  GitToolsRemoteBranchCleanupResult,
  GitToolsRemoteBranchDeletion,
  GitToolsRemoteBranchDeletionResult,
  GitToolsRemoteTagProtection,
  GitToolsRemoteTagDeletion,
} from "@getpaseo/protocol/git-tools";

import { freezeGitToolsQualification, type GitToolsQualification } from "./release-scope.js";

import { RemoteBranchDeletion } from "./remote-branch-deletion.js";

import { RemoteBranchCleanup } from "./remote-branch-cleanup.js";

import type { GitSettingsLifecycle } from "./settings-lifecycle.js";

import type { ProjectGitPolicyStore } from "./project-policy-store.js";

import { RemoteProtection, type RemoteProtectionStore } from "./remote-protection.js";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import { realpath, lstat, readlink, readFile } from "node:fs/promises";
import { readBoundedExplorerFile } from "../../../server/file-explorer/service.js";
import {
  GitToolsOperationSchema,
  GitToolsQuerySchema,
  GitToolsSnapshotSchema,
  GitToolsPathSchema,
  type GitToolsOperation,
  type GitToolsQuery,
  type GitToolsSnapshot,
  type GitToolsDiff,
} from "@getpaseo/protocol/git-tools";
import {
  createRunGitCommand,
  runGitCommandBytes,
  resolveGitCommandEnvironment,
  type GitCommandOptions,
  type GitCommandResult,
  type RunGitCommand,
} from "../../../utils/run-git-command.js";
import { enqueueGitRepositoryMutation } from "./mutation-queue.js";
import { parsePatch, selectedLinePatch } from "./patch-selection.js";
import { RepositoryReads, type RepositoryReadPorts } from "./repository-reads.js";
import { CommitDetails } from "./commit-details.js";
import { ReplayRuntime, type ReplayContext } from "./replay-runtime.js";
import { ReplayReadiness } from "./replay-readiness.js";
import { ConflictVersions } from "./conflict-versions.js";
import { installedReplayEditorRuntime, type TrustedReplayEditorRuntime } from "./replay-editor.js";
import { assertGitMetadataChildren, GitMetadataAuthorityError } from "./metadata-authority.js";
import { stashCreateAffectedPaths, stashRestoreAffectedPaths } from "./stash-paths.js";
import { StashDetails } from "./stash-details.js";
import { StashRecovery } from "./stash-recovery.js";
import { RefDetails } from "./refs-details.js";
import { SubmoduleRuntime } from "./submodule-runtime.js";
import { LfsRuntime, type LfsContext } from "./lfs-runtime.js";
import { RepositorySettings, type RepositorySettingsContext } from "./repository-settings.js";
import { RemotePublication, type RemotePublicationContext } from "./remote-publication.js";
import type { SubmoduleLifecycle } from "./submodule-lifecycle.js";
import type { WorktreeLifecycle } from "./worktree-lifecycle.js";
import { remoteCommandEnvironmentIdentity } from "./remote-command-environment.js";
import { gitToolsReleaseAllows } from "./release-scope.js";
import type { SubmoduleContext, SubmoduleSelection } from "./submodule-details.js";
import type {
  GitToolsSubmodulesDetails,
  GitToolsWorktreesDetails,
  GitToolsLfsDetails,
  GitToolsRepositorySettings,
  GitToolsRemotePublication,
  GitToolsRemotePublicationResult,
} from "@getpaseo/protocol/git-tools";
import {
  WorktreeDetails,
  type RegisteredGitWorktree,
  type WorktreeContext,
  type AdmittedWorktreeTarget,
} from "./worktree-details.js";
import type { GitToolsBranchProtection } from "@getpaseo/protocol/git-tools";
import {
  GitToolsStashRecoverySchema,
  type GitToolsStashRecovery,
} from "@getpaseo/protocol/git-tools";
import {
  readCompoundMarkers,
  planCompoundPaths,
  type CompoundOperation,
} from "./compound-paths.js";

export class GitToolsError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}
export interface GitToolsPorts {
  settingsLifecycle?: GitSettingsLifecycle;

  projectPolicyStore?: ProjectGitPolicyStore;

  remoteProtectionStore?: RemoteProtectionStore;

  /** Host-owned qualified candidate selection; absent means all expansion remains off. */
  qualification?: GitToolsQualification;

  submoduleLifecycle?: SubmoduleLifecycle;
  worktreeLifecycle?: WorktreeLifecycle;
  authorize(workspaceId: string, write: boolean): Promise<boolean>;
  resolveWorkspace(
    workspaceId: string,
  ): Promise<{ cwd: string; repositoryRoot: string; worktreeRoot?: string | null } | null>;
  authorizePath?(workspaceId: string, relativePath: string, write: boolean): Promise<boolean>;
  /** Selected directory placement only; never substitutes for child file permission. */
  authorizeDirectory?(workspaceId: string, relativePath: string, write: boolean): Promise<boolean>;
  authorizeHistoricalPath?(
    workspaceId: string,
    relativePath: string,
    write: boolean,
  ): Promise<boolean>;
  replayHome?: string;
  trustedReplayRuntime?(): Promise<TrustedReplayEditorRuntime>;
  authorizeRuntime?(): Promise<boolean>;
  runtimeReadinessChanged?(available: boolean): void;
  maxDiffBytes?: number;
  canManageNetwork?(workspaceId: string): Promise<boolean>;
  /** Live authenticated source policy; never a client/presentation/Git-derived flag. */
  requiresSourcePathAdmission?(): Promise<boolean>;
  classifyCommit?(
    workspaceId: string,
    oid: string,
  ): Promise<{ isOnBase?: boolean; isOnRemote?: boolean }>;
  branchProtection?(
    workspaceId: string,
    ref: { ref: string; oid: string; baseOid: string | null },
  ): Promise<GitToolsBranchProtection>;
  registeredWorktrees?(workspaceId: string): Promise<RegisteredGitWorktree[]>;
  invalidate(cwd: string): Promise<void>;
  runGit?: RunGitCommand;
  runGitBytes?: typeof runGitCommandBytes;
  /** Trusted environment identity must match any injected Git command owner. */
  resolveGitEnvironment?: typeof resolveGitCommandEnvironment;
  signal?: AbortSignal;
  remoteTagProtectionStore?: RemoteProtectionStore;
}
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
interface SettingsPreservation {
  inventory: { index: string; paths: string[] };
  files: [string, string][];
  indices: { root: string; name: string; identity: string }[];
}
function redactRemote(value: string): string {
  try {
    const u = new URL(value);
    u.password = "";
    if (u.protocol !== "ssh:") u.username = "";
    u.search = "";
    u.hash = "";
    return u.toString();
  } catch {
    const clean = value.split(/[?#]/, 1)[0]!;
    return /^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:[^\s]+$/.test(clean)
      ? clean
      : "[local or unsupported remote]";
  }
}
function redactSubject(value: string): string {
  return value
    .replace(/\b(?:https?|ssh|git|ftp):\/\/[^\s]+/g, redactRemote)
    .replace(/\b[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:[^\s]+/g, redactRemote);
}
function parseHunks(text: string) {
  const start = /^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/m.exec(text)?.index ?? -1;
  if (start < 0)
    return { prefix: text, hunks: [] as { id: string; header: string; text: string }[] };
  const prefix = text.slice(0, start);
  const parts = text
    .slice(start)
    .split(/(?=^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@)/m)
    .filter(Boolean);
  return {
    prefix,
    hunks: parts.map((part, i) => ({
      id: hash(`${i}\0${part}`),
      header: part.split("\n")[0]!,
      text: part,
    })),
  };
}
function splitNewFileHunks(text: string): string {
  const parsed = parseHunks(text);
  if (!/^new file mode /m.test(parsed.prefix) || parsed.hunks.length !== 1) return text;
  const lines = parsed.hunks[0]!.text.split("\n")
    .slice(1)
    .filter((line) => line !== "");
  const additions = lines.filter((line) => line.startsWith("+"));
  const size = Math.max(1, Math.ceil(additions.length / 1000));
  let result = parsed.prefix;
  for (let offset = 0; offset < additions.length; offset += size) {
    const chunk = additions.slice(offset, offset + size);
    result += `@@ -0,0 +${offset + 1},${chunk.length} @@\n` + chunk.join("\n") + "\n";
    if (offset + size >= additions.length && lines.some((line) => line.startsWith("\\ No newline")))
      result += "\\ No newline at end of file\n";
  }
  return result;
}
export class GitToolsService {
  private readonly qualification: GitToolsQualification;

  private readonly submoduleReadContexts = new WeakMap<
    GitToolsSubmodulesDetails,
    SubmoduleContext
  >();
  private readonly worktreeReadContexts = new WeakMap<GitToolsWorktreesDetails, WorktreeContext>();
  private readonly lfsReadFences = new WeakMap<
    GitToolsLfsDetails,
    { workspaceId: string; assertCurrent(): void }
  >();
  private readonly worktreeEffectFences = new WeakMap<
    GitToolsSnapshot,
    { workspaceId: string; assertCurrent(): void }
  >();
  private readonly policyReadProofs = new WeakMap<
    GitToolsProjectGitPolicy,
    Awaited<ReturnType<ProjectGitPolicyStore["read"]>>
  >();

  private readonly settingsReadContexts = new WeakMap<
    GitToolsRepositorySettings,
    RepositorySettingsContext
  >();

  private readonly snapshotPolicyFences = new WeakMap<GitToolsSnapshot, () => void>();

  private readonly repositorySnapshotTokens = new WeakMap<GitToolsSnapshot, string>();

  private readonly sourceKey = randomBytes(32);
  private readonly repositoryReads: RepositoryReads;
  private readonly commitDetails: CommitDetails;
  private readonly stashDetails: StashDetails;
  private readonly stashRecovery: StashRecovery;
  private readonly refDetails: RefDetails;
  private readonly snapshotContent = new WeakMap<
    GitToolsSnapshot,
    { index: string; working: string; paths: Map<string, string[]> }
  >();
  private readonly replayRuntime?: ReplayRuntime;
  private readonly worktreeDetails: WorktreeDetails;
  private readonly submodules: SubmoduleRuntime;
  private readonly lfs: LfsRuntime;
  private readonly settings: RepositorySettings;
  private readonly remotePublication: RemotePublication;

  private readonly remoteBranchDeletion: RemoteBranchDeletion;

  private readonly remoteBranchCleanup: RemoteBranchCleanup;

  private readonly remoteProtection: RemoteProtection;

  private readonly settingsPreservation = new WeakMap<
    RepositorySettingsContext,
    SettingsPreservation
  >();
  private readonly settingsInspection = new AsyncLocalStorage<boolean>();
  private readonly replayReadiness?: ReplayReadiness;
  private readonly conflictVersions: ConflictVersions;
  private readonly run: RunGitCommand;
  private readonly lifetime = new AbortController();
  private readonly pending = new Set<Promise<unknown>>();
  private cleanupUnconfirmed = false;
  private readonly repositoryContext = new AsyncLocalStorage<{
    cwd: string;
    common: string;
    gitDir: string;
  }>();
  private readonly networkContext = new AsyncLocalStorage<AbortSignal>();
  private readonly registeredNetworkSource = new AsyncLocalStorage<{
    workspaceId: string;
    assertCurrent(): void;
    effectStarted: boolean;
  }>();
  private readonly submoduleInspection = new AsyncLocalStorage<SubmoduleContext>();
  private readonly lfsInspection = new AsyncLocalStorage<{
    workspaceId: string;
    assertCurrent(): void;
  }>();
  private readonly networkControllers = new Set<AbortController>();
  private readonly abortFromPort = () => this.lifetime.abort();
  constructor(private readonly ports: GitToolsPorts) {
    this.qualification = freezeGitToolsQualification(ports.qualification);
    this.run = ports.runGit ?? createRunGitCommand("git-tools");
    const readPorts: RepositoryReadPorts = {
      maxResponseBytes: ports.maxDiffBytes ?? 1048576,
      authorize: async (context) => {
        await this.authority(context.workspaceId, false);
        return this.repositoryContext.getStore()?.cwd === context.cwd;
      },
      authorizePath: async (context, p) => {
        await this.authority(context.workspaceId, false);
        await this.safePath(context.cwd, p);
        return !ports.authorizePath || (await ports.authorizePath(context.workspaceId, p, false));
      },
      // read() has already admitted the shared canonical repository lease.
      withRepositoryRead: async (_context, read) => read(),
      git: (context, args, maxBytes) =>
        this.command(
          context.cwd,
          args,
          undefined,
          undefined,
          false,
          !args.includes("diff") && !args.includes("diff-tree"),
          Math.min(maxBytes, ports.maxDiffBytes ?? 1048576),
        ),
      classify: ports.classifyCommit
        ? (context, oid) => ports.classifyCommit!(context.workspaceId, oid)
        : undefined,
    };
    this.repositoryReads = new RepositoryReads(readPorts);
    this.commitDetails = new CommitDetails(readPorts);
    this.settings = new RepositorySettings({
      signal: this.lifetime.signal,
      authorize: async (context, write) => {
        await this.submoduleAuthority(context, write);
        const source = await this.captureSettingsLifecycle(context.workspaceId);
        if (source.token !== context.lifecycleToken)
          throw new GitToolsError("GIT_TOOLS_SETTINGS_STALE");
        this.assertLocalPolicyFences([source.assertCurrent]);
        const held = this.repositoryContext.getStore();
        if (
          !held ||
          held.cwd !== context.cwd ||
          held.common !== context.common ||
          held.gitDir !== context.gitDir
        )
          throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
        if (write) await this.settingsMetadata(context, true);
      },
      git: (context, args, maxBytes, codes, beforeSpawn) =>
        this.runCommand(
          this.ports.runGitBytes ?? runGitCommandBytes,
          context.cwd,
          args,
          undefined,
          codes,
          false,
          !args.includes("--replace-all") && !args.includes("--unset-all"),
          maxBytes,
          undefined,
          undefined,
          beforeSpawn ? () => this.assertLocalPolicyFences([beforeSpawn]) : undefined,
        ),
      admitLaunch: async (context) => {
        await this.authority(context.workspaceId, true);
        const source = await this.captureSettingsLifecycle(context.workspaceId);
        if (source.token !== context.lifecycleToken)
          throw new GitToolsError("GIT_TOOLS_SETTINGS_STALE");
        return source.assertCurrent;
      },
      beforeWrite: (context) => this.captureMutationPreservation(context),
      afterWrite: (context) => this.confirmMutationPreservation(context),
    });
    this.remotePublication = new RemotePublication({
      signal: this.lifetime.signal,
      authorize: (context, write) => this.remoteAuthority(context, write),
      configEnvironmentIdentity: (context) => {
        if ((this.ports.runGit || this.ports.runGitBytes) && !this.ports.resolveGitEnvironment)
          throw new GitToolsError("GIT_TOOLS_REMOTE_PUBLICATION_CONFIG_UNAVAILABLE");
        return remoteCommandEnvironmentIdentity(
          { envOverlay: this.commandEnvironment(context.cwd, ["config"], false) },
          this.ports.resolveGitEnvironment ?? resolveGitCommandEnvironment,
        );
      },
      git: (context, args, maximum, codes) =>
        this.command(context.cwd, args, undefined, codes, false, true, maximum),
      networkGit: async (context, args, maximum, beforeSpawn) => {
        await this.remoteAuthority(context, true);
        return this.command(
          context.cwd,
          args,
          undefined,
          undefined,
          false,
          false,
          maximum,
          undefined,
          undefined,
          beforeSpawn,
        );
      },
      beforeWrite: (context) => this.captureMutationPreservation(context),
      afterWrite: (context) => this.confirmMutationPreservation(context),
    });
    this.remoteProtection = new RemoteProtection(
      this.remotePublication,
      ports.remoteProtectionStore,
      (context, write) => this.remoteAuthority(context, write),
    );
    this.remoteBranchDeletion = new RemoteBranchDeletion(
      this.remotePublication,
      ports.remoteProtectionStore,
      (context, write) => this.remoteAuthority(context, write),
    );
    this.remoteTagProtection = new RemoteProtection(
      this.remotePublication,
      ports.remoteTagProtectionStore,
      (context, write) => this.remoteAuthority(context, write),
      "tag",
    );
    this.remoteTagDeletion = new RemoteBranchDeletion(
      this.remotePublication,
      ports.remoteTagProtectionStore,
      (context, write) => this.remoteAuthority(context, write),
      "tag",
    );
    this.remoteBranchCleanup = new RemoteBranchCleanup(
      this.remoteBranchDeletion,
      this.remotePublication,
      {
        git: async (context, args, maximum, codes) => {
          await this.remoteAuthority(context, false);
          return this.command(
            context.cwd,
            args,
            undefined,
            codes,
            false,
            true,
            maximum,
            undefined,
            undefined,
            undefined,
            true,
          );
        },
      },
    );
    this.lfs = new LfsRuntime({
      signal: this.lifetime.signal,
      authorize: (context) => this.submoduleAuthority(context, false),
      path: (context, relative) => this.submodulePath(context, relative, false),
      attributes: (context, relative) => this.lfsAttributes(context, relative),
      git: async (context, args, maximum) => {
        await this.lfsMetadata(context);
        const bytes = await this.runCommand(
          this.ports.runGitBytes ?? runGitCommandBytes,
          context.cwd,
          args,
          undefined,
          undefined,
          false,
          true,
          maximum,
        );
        await this.lfsMetadata(context);
        return bytes;
      },
      finalAuthority: async (context, paths, attributes) => {
        await this.lfsMetadata(context);
        for (const relative of attributes) await this.lfsAttributes(context, relative);
        await this.lfsAttributes(context, null);
        for (const relative of paths) await this.submodulePath(context, relative, false);
        await this.submoduleAuthority(context, false);
      },
    });
    this.submodules = new SubmoduleRuntime({
      signal: this.lifetime.signal,
      maxResponseBytes: ports.maxDiffBytes ?? 1048576,
      authorize: (context, write) => this.submoduleAuthority(context, write),
      path: (context, relative, write) => this.submodulePath(context, relative, write),
      placement: (context, relative, write) => this.submodulePlacement(context, relative, write),
      parentGit: async (context, args, accepted) => {
        await this.submoduleAuthority(context, false);
        let exitCode: number | null = null;
        const stdout = await this.command(
          context.cwd,
          ["--no-lazy-fetch", "--no-replace-objects", ...args],
          undefined,
          accepted,
          false,
          true,
          1048576,
          undefined,
          (code) => {
            exitCode = code;
          },
        );
        await this.submoduleAuthority(context, false);
        return { stdout, exitCode };
      },
      childGit: async (context, metadata, args, write, accepted, input) => {
        await this.submoduleAuthority(context, write);
        return this.repositoryContext.run({ ...metadata, common: metadata.gitDir }, async () => {
          let exitCode: number | null = null;
          const stdout = await this.command(
            metadata.cwd,
            args,
            input,
            accepted,
            false,
            !write,
            1048576,
            undefined,
            (code) => {
              exitCode = code;
            },
            write
              ? () =>
                  this.assertLocalPolicyFences(context.assertCurrent ? [context.assertCurrent] : [])
              : undefined,
          );
          return { stdout, exitCode };
        });
      },
      beforeWrite: async (context) => {
        const fresh = await this.snapshot(context.workspaceId, context.cwd, true);
        if (fresh.head !== context.head || fresh.stateToken !== context.sourceGeneration)
          throw new GitToolsError("GIT_TOOLS_STALE_STATE");
      },
      finalAuthority: (context, selections, write) =>
        this.submoduleDelivery(context, selections, write),
    });
    this.worktreeDetails = new WorktreeDetails({
      maxResponseBytes: ports.maxDiffBytes ?? 1048576,
      authorize: async (context, write) => {
        await this.authority(context.workspaceId, write);
        const source = this.repositoryContext.getStore();
        if (
          !source ||
          source.cwd !== context.cwd ||
          source.common !== context.common ||
          source.gitDir !== context.gitDir
        )
          throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
      },
      registered: (context) => this.registeredWorktreeTargets(context),
      observe: (context) => this.command(context.cwd, ["worktree", "list", "--porcelain", "-z"]),
      target: (context, id, write) => this.admittedWorktreeTarget(context, id, write),
      validateTarget: (context, target, write) =>
        this.validateWorktreeTargetDelivery(context, target, write),
      validateTargetSet: (context, targets, write) =>
        this.validateWorktreeRegistrationSet(context, targets, write),
      beforeWrite: async (context) => {
        const snapshot = await this.snapshot(context.workspaceId, context.cwd);
        if (snapshot.stateToken !== context.sourceGeneration)
          throw new GitToolsError("GIT_TOOLS_STALE_STATE");
      },
      changeLock: async (context, target, locked) => {
        const current = await this.admittedWorktreeTarget(context, target.workspaceId, true);
        if (
          current.cwd !== target.cwd ||
          current.common !== target.common ||
          current.gitDir !== target.gitDir ||
          current.stateToken !== target.stateToken
        )
          throw new GitToolsError("GIT_TOOLS_STALE_WORKTREES");
        try {
          await this.command(
            context.cwd,
            [
              "worktree",
              locked ? "lock" : "unlock",
              ...(locked ? ["--reason", "Locked from Amble"] : []),
              "--",
              current.cwd,
            ],
            undefined,
            undefined,
            false,
            false,
            undefined,
            undefined,
            undefined,
            () =>
              this.assertLocalPolicyFences([
                () => context.assertCurrent?.(),
                () => target.assertCurrent?.(),
                () => current.assertCurrent?.(),
              ]),
          );
        } catch (error) {
          if (
            error instanceof GitToolsError &&
            ["GIT_TOOLS_COMMAND_FAILED", "GIT_TOOLS_OUTPUT_LIMIT"].includes(error.code)
          )
            throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
          throw error;
        }
      },
    });
    this.refDetails = new RefDetails({
      ...readPorts,
      sanitizeMetadata: redactSubject,
      authorizeWrite: async (context) => {
        await this.authority(context.workspaceId, true);
        return this.repositoryContext.getStore()?.cwd === context.cwd;
      },
      beforeWrite: async (context) => {
        const fresh = await this.snapshot(context.workspaceId, context.cwd);
        if (fresh.head !== context.head || fresh.stateToken !== context.sourceGeneration)
          throw new GitToolsError("GIT_TOOLS_STALE_STATE");
      },
      writeGit: async (context, args) => {
        await this.command(context.cwd, args, undefined, undefined, false, false);
      },
      reflogExists: async (context, ref) => {
        let code: number | null = null;
        await this.command(
          context.cwd,
          ["--no-replace-objects", "reflog", "exists", ref],
          undefined,
          [0, 1],
          false,
          true,
          256,
          undefined,
          (exit) => {
            code = exit;
          },
        );
        return code === 0;
      },
      mergeBases: async (context, left, right) => {
        let code: number | null = null;
        const raw = await this.command(
          context.cwd,
          ["--no-replace-objects", "merge-base", "--all", left, right],
          undefined,
          [0, 1],
          false,
          true,
          8192,
          undefined,
          (exit) => {
            code = exit;
          },
        );
        if (code === 1 && raw.trim()) throw new GitToolsError("GIT_TOOLS_INVALID_READ_RESULT");
        return raw.trim().split("\n").filter(Boolean);
      },
      protection: (context, ref) => this.refProtection(context.workspaceId, ref),
    });
    const stashReadPorts = {
      ...readPorts,
      sanitizeMetadata: redactSubject,
      authorizePath: async (
        context: Parameters<RepositoryReadPorts["authorizePath"]>[0],
        candidate: string,
      ) => {
        await this.authority(context.workspaceId, false);
        await this.safePath(context.cwd, candidate);
        const admit = ports.authorizeHistoricalPath ?? ports.authorizePath;
        return !admit || (await admit(context.workspaceId, candidate, false));
      },
    };
    this.stashDetails = new StashDetails(stashReadPorts);
    this.stashRecovery = new StashRecovery(stashReadPorts);
    const authorizeReplay = async (context: ReplayContext, write: boolean) => {
      await this.authority(context.workspaceId, write);
      const resolved = await this.resolve(context.workspaceId, write);
      if (
        resolved.cwd !== context.cwd ||
        resolved.gitDir !== context.gitDir ||
        resolved.common !== context.common
      )
        throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
    };
    const historical = async (workspaceId: string, cwd: string, p: string, write: boolean) => {
      await this.authority(workspaceId, write);
      await this.safePath(cwd, p);
      const authorize = ports.authorizeHistoricalPath ?? ports.authorizePath;
      if (authorize && !(await authorize(workspaceId, p, write)))
        throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    };
    this.conflictVersions = new ConflictVersions({
      maxBytes: ports.maxDiffBytes ?? 1048576,
      authorize: async (context, p, write) => {
        const repository = this.repositoryContext.getStore();
        if (!repository || repository.cwd !== context.cwd)
          throw new GitToolsError("GIT_TOOLS_DENIED");
        await authorizeReplay(
          { ...repository, workspaceId: context.workspaceId, stateToken: context.stateToken },
          write,
        );
        await historical(context.workspaceId, context.cwd, p, write);
      },
      git: (context, args, maxBytes) =>
        this.command(context.cwd, args, undefined, undefined, false, true, maxBytes),
    });
    if (ports.replayHome && ports.authorizeRuntime)
      this.replayReadiness = new ReplayReadiness({
        home: ports.replayHome,
        signal: this.lifetime.signal,
        authorize: async () => !this.lifetime.signal.aborted && (await ports.authorizeRuntime!()),
        trustedRuntime: ports.trustedReplayRuntime,
        gitVersion: () =>
          this.command(ports.replayHome!, ["--version"], undefined, undefined, true, true, 4096),
        changed: ports.runtimeReadinessChanged,
      });
    if (ports.replayHome)
      this.replayRuntime = new ReplayRuntime({
        home: ports.replayHome,
        signal: this.lifetime.signal,
        maxBytes: ports.maxDiffBytes ?? 1048576,
        authorize: authorizeReplay,
        authorizePath: (context, p, write) =>
          historical(context.workspaceId, context.cwd, p, write),
        snapshot: (context) => this.snapshot(context.workspaceId, context.cwd),
        git: (context, args, options) =>
          this.command(
            context.cwd,
            args,
            options?.input,
            undefined,
            false,
            !options?.write,
            options?.maxBytes ?? 1048576,
            options?.env,
          ),
        trustedRuntime: async () => {
          if (!gitToolsReleaseAllows("replayStart"))
            throw new GitToolsError("GIT_TOOLS_REPLAY_UNAVAILABLE");
          if (this.replayReadiness) return this.replayReadiness.trustedRuntime();
          return (ports.trustedReplayRuntime ?? installedReplayEditorRuntime)();
        },
        sanitizeMetadata: redactSubject,
      });
    ports.signal?.addEventListener("abort", this.abortFromPort, { once: true });
    if (ports.signal?.aborted) this.lifetime.abort();
  }
  async dispose(): Promise<void> {
    this.lifetime.abort();
    this.stashRecovery.dispose();
    this.refDetails.dispose();
    this.worktreeDetails.dispose();
    this.submodules.details.dispose();
    this.settings.dispose();
    this.remotePublication.dispose();
    this.remoteBranchCleanup.dispose();
    this.remoteBranchDeletion.dispose();
    this.remoteTagDeletion.dispose();
    await this.remoteProtection.dispose();
    await this.remoteTagProtection.dispose();
    this.ports.projectPolicyStore?.dispose();
    this.ports.settingsLifecycle?.dispose();
    this.ports.submoduleLifecycle?.dispose();
    this.ports.worktreeLifecycle?.dispose();
    this.ports.signal?.removeEventListener("abort", this.abortFromPort);
    await Promise.allSettled(this.pending);
    await this.replayRuntime?.dispose();
    await this.replayReadiness?.dispose();
    if (this.cleanupUnconfirmed) throw new GitToolsError("GIT_TOOLS_CLEANUP_UNCONFIRMED");
  }
  replayRuntimeAvailable(): boolean {
    return gitToolsReleaseAllows("replayStart") && (this.replayReadiness?.available ?? false);
  }
  refreshReplayReadiness(): Promise<boolean> {
    if (!gitToolsReleaseAllows("replayStart")) return Promise.resolve(false);
    return this.replayReadiness?.refresh() ?? Promise.resolve(false);
  }
  revokeNetwork(): void {
    for (const controller of this.networkControllers) controller.abort();
  }
  private async authority(id: string, write: boolean) {
    if (this.networkContext.getStore()?.aborted)
      throw new GitToolsError("GIT_TOOLS_OWNER_REQUIRED");
    if (
      this.lifetime.signal.aborted ||
      !(await this.ports.authorize(id, write)) ||
      this.lifetime.signal.aborted
    )
      throw new GitToolsError("GIT_TOOLS_DENIED");
  }
  private async resolve(id: string, write: boolean, legacyBranchRename = false) {
    await this.authority(id, write);
    const workspace = await this.ports.resolveWorkspace(id);
    if (!workspace) throw new GitToolsError("GIT_TOOLS_WORKSPACE_UNAVAILABLE");
    const registeredCwd = await realpath(workspace.cwd);
    const cwd = legacyBranchRename
      ? await realpath(workspace.worktreeRoot ?? workspace.cwd)
      : registeredCwd;
    const withinCheckout = path.relative(cwd, registeredCwd);
    if (
      withinCheckout === ".." ||
      withinCheckout.startsWith(".." + path.sep) ||
      path.isAbsolute(withinCheckout)
    )
      throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
    await this.authority(id, write);
    // Registry authority is injected, never inferred from this checkout's gitfile.
    const repositoryRoot = await realpath(workspace.repositoryRoot);
    const metadata = path.join(repositoryRoot, ".git");
    const metadataStat = await lstat(metadata).catch(() => {
      throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
    });
    if (!metadataStat.isDirectory() || metadataStat.isSymbolicLink())
      throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
    const metadataRoot = await realpath(metadata);
    try {
      await assertGitMetadataChildren(
        metadataRoot,
        this.networkContext.getStore() ?? this.lifetime.signal,
      );
    } catch (error) {
      throw new GitToolsError(
        error instanceof GitMetadataAuthorityError ? error.code : "GIT_TOOLS_METADATA_DENIED",
      );
    }
    const common = path.resolve(
      cwd,
      (
        await this.command(cwd, ["rev-parse", "--git-common-dir"], undefined, undefined, true)
      ).trim(),
    );
    const gitDir = path.resolve(
      cwd,
      (
        await this.command(cwd, ["rev-parse", "--absolute-git-dir"], undefined, undefined, true)
      ).trim(),
    );
    for (const requested of [common, gitDir]) {
      const relative = path.relative(metadataRoot, await realpath(requested));
      if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative))
        throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
    }
    if (path.relative(metadataRoot, await realpath(common)) !== "")
      throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
    const canonicalGitDir = await this.canonicalGitPlacement(
      cwd,
      repositoryRoot,
      metadataRoot,
      gitDir,
    );
    // A directory beneath a repository is not authority over its parent checkout.
    const root = (
      await this.command(cwd, ["rev-parse", "--show-toplevel"], undefined, undefined, true)
    ).trim();
    if (path.relative(cwd, await realpath(root)) !== "")
      throw new GitToolsError("GIT_TOOLS_ROOT_REQUIRED");
    return { cwd, common: await realpath(common), gitDir: canonicalGitDir };
  }
  private async submoduleAuthority(context: SubmoduleContext, write: boolean) {
    context.assertCurrent?.();
    this.lfsInspection.getStore()?.assertCurrent();
    await this.authority(context.workspaceId, write);
    const registered = await this.ports.resolveWorkspace(context.workspaceId);
    if (
      !registered ||
      (await realpath(registered.cwd)) !== context.cwd ||
      (await realpath(path.join(registered.repositoryRoot, ".git"))) !== context.common
    )
      throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
    await this.authority(context.workspaceId, write);
    context.assertCurrent?.();
    this.lfsInspection.getStore()?.assertCurrent();
  }
  private async captureWorktreeContext(context: WorktreeContext): Promise<WorktreeContext> {
    const selected = await this.ports.worktreeLifecycle?.capture(context.workspaceId);
    const assertCurrent = () =>
      this.assertLocalPolicyFences(selected ? [selected.assertCurrent] : []);
    assertCurrent();
    return { ...context, lifecycleToken: selected?.token, assertCurrent };
  }
  confirmWorktreeDelivery(workspaceId: string, page: GitToolsWorktreesDetails) {
    this.worktreeDetails.confirmDelivery(workspaceId, page);
  }
  confirmWorktreeEffectDelivery(workspaceId: string, snapshot: GitToolsSnapshot) {
    const fence = this.worktreeEffectFences.get(snapshot);
    if (!fence) return;
    try {
      if (fence.workspaceId !== workspaceId) throw new GitToolsError("GIT_TOOLS_STALE_WORKTREES");
      fence.assertCurrent();
    } catch {
      throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
    }
  }
  private retainWorktreeEffectFence(
    workspaceId: string,
    snapshot: GitToolsSnapshot,
    finish: { assertCurrent(): void } | undefined,
  ) {
    if (!finish) return;
    try {
      finish.assertCurrent();
    } catch {
      throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
    }
    this.worktreeEffectFences.set(snapshot, { workspaceId, assertCurrent: finish.assertCurrent });
  }
  private async captureSubmoduleContext(context: SubmoduleContext): Promise<SubmoduleContext> {
    const selected = await this.ports.submoduleLifecycle?.capture(context.workspaceId);
    const assertCurrent = () =>
      this.assertLocalPolicyFences(selected ? [selected.assertCurrent] : []);
    assertCurrent();
    return { ...context, lifecycleToken: selected?.token, assertCurrent };
  }
  private assertSubmoduleResult(page: GitToolsSubmodulesDetails | undefined) {
    if (!page) return;
    const context = this.submoduleReadContexts.get(page);
    if (!context) throw new GitToolsError("GIT_TOOLS_SUBMODULE_STALE_SELECTION");
    context.assertCurrent?.();
  }
  /** Synchronous originating proof at Session's final, post-authorization projection. */
  confirmSubmoduleDelivery(
    workspaceId: string,
    page: GitToolsSubmodulesDetails,
    effected: boolean,
  ) {
    try {
      const context = this.submoduleReadContexts.get(page);
      if (!context || context.workspaceId !== workspaceId)
        throw new GitToolsError("GIT_TOOLS_SUBMODULE_STALE_SELECTION");
      this.assertSubmoduleResult(page);
    } catch (error) {
      if (effected) throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
      throw error;
    }
  }
  private async lfsMetadata(context: LfsContext) {
    const current = await this.resolve(context.workspaceId, false);
    if (
      current.cwd !== context.cwd ||
      current.common !== context.common ||
      current.gitDir !== context.gitDir
    )
      throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
    if ((await this.head(context.cwd)) !== context.head)
      throw new GitToolsError("GIT_TOOLS_STALE_READ");
    await this.submoduleAuthority(context, false);
  }
  private async settingsMetadata(context: RepositorySettingsContext, write: boolean) {
    const current = await this.resolve(context.workspaceId, write);
    if (
      current.cwd !== context.cwd ||
      current.common !== context.common ||
      current.gitDir !== context.gitDir
    )
      throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
    if ((await this.head(context.cwd)) !== context.head)
      throw new GitToolsError("GIT_TOOLS_STALE_STATE");
    await this.submoduleAuthority(context, write);
  }
  private async captureMutationPreservation(context: RepositorySettingsContext) {
    await this.settingsMetadata(context, true);
    const current = await this.snapshot(context.workspaceId, context.cwd);
    if (current.head !== context.head || current.stateToken !== context.sourceGeneration)
      throw new GitToolsError("GIT_TOOLS_STALE_STATE");
    const revision = await this.settingsParentRevision(context);
    const final = await this.snapshot(context.workspaceId, context.cwd);
    if (
      final.head !== context.head ||
      final.stateToken !== context.sourceGeneration ||
      JSON.stringify(revision) !== JSON.stringify(await this.settingsParentRevision(context))
    )
      throw new GitToolsError("GIT_TOOLS_STALE_STATE");
    const earlier = this.settingsPreservation.get(context);
    if (earlier && JSON.stringify(earlier) !== JSON.stringify(revision))
      throw new GitToolsError("GIT_TOOLS_STALE_STATE");
    // Repeated pre-dispatch checks retain the first admitted state, never adopt intervening changes.
    if (!earlier) this.settingsPreservation.set(context, revision);
  }
  private async confirmMutationPreservation(context: RepositorySettingsContext) {
    await this.settingsMetadata(context, true);
    await this.assertSettingsPreservation(context);
  }
  private async remoteAuthority(context: RemotePublicationContext, write: boolean) {
    await this.submoduleAuthority(context, write);
    const network = this.networkContext.getStore(),
      held = this.repositoryContext.getStore();
    if (!network || network.aborted || !(await this.ports.canManageNetwork?.(context.workspaceId)))
      throw new GitToolsError("GIT_TOOLS_OWNER_REQUIRED");
    if (
      !held ||
      held.cwd !== context.cwd ||
      held.common !== context.common ||
      held.gitDir !== context.gitDir
    )
      throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
    const registered = await this.ports.resolveWorkspace(context.workspaceId);
    if (!registered) throw new GitToolsError("GIT_TOOLS_WORKSPACE_UNAVAILABLE");
    const metadata = await this.canonicalGitPlacement(
      context.cwd,
      await realpath(registered.repositoryRoot),
      context.common,
      context.gitDir,
    );
    if (metadata !== context.gitDir) throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
    // This final admission performs no Git observation after the helper's preservation fence.
    await this.submoduleAuthority(context, write);
    if (network.aborted || !(await this.ports.canManageNetwork?.(context.workspaceId)))
      throw new GitToolsError("GIT_TOOLS_OWNER_REQUIRED");
  }
  private async settingsFileRevision(cwd: string, relative: string) {
    if (!GitToolsPathSchema.safeParse(relative).success)
      throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    await this.safePath(cwd, relative);
    try {
      // Private identity facts only: settings never read protected source contents.
      // Terminal links are observed themselves, never followed into their targets.
      const stats = await lstat(path.join(cwd, relative), { bigint: true });
      return [
        stats.dev,
        stats.ino,
        stats.mode,
        stats.nlink,
        stats.size,
        stats.mtimeNs,
        stats.ctimeNs,
      ].join(":");
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return "absent";
      throw error;
    }
  }
  private async settingsInventory(context: RepositorySettingsContext) {
    const run = (args: string[]) =>
      this.runCommand(
        this.ports.runGitBytes ?? runGitCommandBytes,
        context.cwd,
        ["--no-lazy-fetch", "--no-replace-objects", "ls-files", ...args, "-z"],
        undefined,
        undefined,
        false,
        true,
        1048576,
      );
    const index = await run(["--stage"]);
    // Include ignored ordinary files; the fixed list does not recurse into submodule repositories.
    const bytes = await run(["--cached", "--others"]);
    let raw: string;
    try {
      raw = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
      throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    }
    if (raw && !raw.endsWith("\0")) throw new GitToolsError("GIT_TOOLS_OUTPUT_LIMIT");
    const paths = [...new Set(raw ? raw.slice(0, -1).split("\0") : [])].sort();
    if (paths.length > 10000) throw new GitToolsError("GIT_TOOLS_OUTPUT_LIMIT");
    return { index: createHash("sha256").update(index).digest("hex"), paths };
  }
  private async settingsParentRevision(context: RepositorySettingsContext) {
    await this.submoduleAuthority(context, false);
    const before = await this.settingsInventory(context);
    const files: [string, string][] = [];
    const indices = await this.settingsIndexIdentities(context);
    for (const relative of before.paths)
      files.push([relative, await this.settingsFileRevision(context.cwd, relative)]);
    const after = await this.settingsInventory(context);
    if (JSON.stringify(before) !== JSON.stringify(after))
      throw new GitToolsError("GIT_TOOLS_STALE_STATE");
    for (const [relative, revision] of files)
      if (revision !== (await this.settingsFileRevision(context.cwd, relative!)))
        throw new GitToolsError("GIT_TOOLS_STALE_STATE");
    const retained = { inventory: before, files, indices };
    await this.settingsPhysicalPreservation(context, retained);
    return retained;
  }
  private async assertSettingsPreservation(context: RepositorySettingsContext) {
    const before = this.settingsPreservation.get(context);
    if (
      !before ||
      JSON.stringify(before) !== JSON.stringify(await this.settingsParentRevision(context))
    )
      throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
  }
  private async settingsIndexFile(root: string, name: string) {
    const file = path.join(root, name);
    if ((await realpath(root)) !== root || (await lstat(root)).isSymbolicLink())
      throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
    let before;
    try {
      before = await lstat(file, { bigint: true });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return "absent";
      throw error;
    }
    if (
      !before.isFile() ||
      before.isSymbolicLink() ||
      before.nlink !== 1n ||
      before.size > 1048576n ||
      (await realpath(file)) !== file
    )
      throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
    const revision = (stats: typeof before) =>
      [
        stats.dev,
        stats.ino,
        stats.mode,
        stats.nlink,
        stats.size,
        stats.mtimeNs,
        stats.ctimeNs,
      ].join(":");
    const bytes = await readBoundedExplorerFile({ root, relativePath: name }, 1048576);
    if (
      revision(before) !== revision(await lstat(file, { bigint: true })) ||
      (await realpath(file)) !== file
    )
      throw new GitToolsError("GIT_TOOLS_REPOSITORY_CHANGED");
    // Git freshens an admitted shared index's timestamps when reading it. Keep
    // full revision checks within each read; across reads preserve its actual
    // placement, file identity and bytes. The mutable main index stays stricter.
    const retainedIdentity = /^sharedindex\.(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(name)
      ? [before.dev, before.ino, before.mode, before.nlink, before.size].join(":")
      : revision(before);
    return retainedIdentity + ":" + createHash("sha256").update(bytes).digest("hex");
  }
  private async settingsIndexIdentities(context: RepositorySettingsContext) {
    const index = {
      root: context.gitDir,
      name: "index",
      identity: await this.settingsIndexFile(context.gitDir, "index"),
    };
    const shared = (
      await this.command(context.cwd, [
        "rev-parse",
        "--path-format=absolute",
        "--shared-index-path",
      ])
    ).trim();
    const indices = [index];
    if (shared) {
      const file = path.resolve(context.cwd, shared),
        root = path.dirname(file),
        name = path.basename(file);
      if (
        ![context.gitDir, context.common].includes(root) ||
        !/^sharedindex\.(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(name)
      )
        throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
      const identity = await this.settingsIndexFile(root, name);
      if (identity === "absent") throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
      indices.push({ root, name, identity });
    }
    return indices;
  }
  private async settingsPhysicalPreservation(
    context: RepositorySettingsContext,
    retained: SettingsPreservation,
  ) {
    // Re-admit retained files after the last Git observation; no filters or processes run here.
    for (const file of retained.indices)
      if (file.identity !== (await this.settingsIndexFile(file.root, file.name)))
        throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
    for (const [relative, identity] of retained.files)
      if (identity !== (await this.settingsFileRevision(context.cwd, relative)))
        throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
    await this.submoduleAuthority(context, false);
  }
  private async lfsAttributes(context: LfsContext, relative: string | null) {
    await this.submoduleAuthority(context, false);
    if (relative !== null) {
      if (
        path.posix.basename(relative) !== ".gitattributes" ||
        !GitToolsPathSchema.safeParse(relative).success
      )
        throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
      const directory = path.posix.dirname(relative);
      if (directory !== ".") await this.submodulePlacement(context, directory, false);
    }
    // Only these fixed private structured sources may bypass content-extension
    // eligibility; their ancestor placement never grants requested file access.
    const root = relative === null ? context.common : context.cwd;
    const name = relative ?? "info/attributes";
    const parts = name.split("/");
    for (let count = 1; count <= parts.length; count++) {
      const candidate = path.join(root, ...parts.slice(0, count));
      try {
        const stat = await lstat(candidate);
        if (
          stat.isSymbolicLink() ||
          (await realpath(candidate)) !== candidate ||
          (count < parts.length ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1)
        )
          throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
      } catch (error) {
        if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
        break;
      }
    }
    await this.submoduleAuthority(context, false);
  }
  private async captureRegisteredSource(id: string) {
    try {
      const selected = await this.ports.worktreeLifecycle?.capture(id);
      const assertCurrent = () => {
        try {
          this.assertLocalPolicyFences(selected ? [selected.assertCurrent] : []);
        } catch (error) {
          if (error instanceof GitToolsError && error.code === "GIT_TOOLS_STALE_WORKTREES")
            throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
          throw error;
        }
      };
      assertCurrent();
      return { workspaceId: id, assertCurrent };
    } catch (error) {
      if (error instanceof Error && error.message === "GIT_TOOLS_STALE_WORKTREES")
        throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
      if (error instanceof GitToolsError) throw error;
      throw new GitToolsError(
        error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)
          ? error.message
          : "GIT_TOOLS_DENIED",
      );
    }
  }
  /** Original LFS identity at the existing final post-authorization projection. */
  confirmLfsDelivery(workspaceId: string, result: GitToolsLfsDetails) {
    const source = this.lfsReadFences.get(result);
    if (!source || source.workspaceId !== workspaceId)
      throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
    source.assertCurrent();
  }
  private async readLfs(
    id: string,
    repository: { cwd: string; common: string; gitDir: string },
    paths: string[],
    source: { workspaceId: string; assertCurrent(): void },
  ) {
    source.assertCurrent();
    return this.lfsInspection.run(source, async () => {
      const head = await this.head(repository.cwd);
      const context: LfsContext = {
        ...repository,
        workspaceId: id,
        head,
        sourceGeneration: hash(
          JSON.stringify([id, repository.cwd, repository.gitDir, repository.common, head]),
        ),
      };
      try {
        const read = await this.lfs.read(context, paths);
        await this.lfsMetadata(context);
        await read.confirmDelivery();
        source.assertCurrent();
        this.lfsReadFences.set(read.result, source);
        return read.result;
      } catch (error) {
        if (error instanceof GitToolsError) throw error;
        throw new GitToolsError(
          error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)
            ? error.message
            : "GIT_TOOLS_INVALID_READ_RESULT",
        );
      }
    });
  }
  private async submodulePath(context: SubmoduleContext, relative: string, write: boolean) {
    if (!GitToolsPathSchema.safeParse(relative).success)
      throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    await this.safePath(context.cwd, relative);
    if (
      this.ports.authorizeHistoricalPath &&
      !(await this.ports.authorizeHistoricalPath(context.workspaceId, relative, write))
    )
      throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    let present = false;
    try {
      await lstat(path.join(context.cwd, relative));
      present = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    }
    if (
      (present || !this.ports.authorizeHistoricalPath) &&
      this.ports.authorizePath &&
      !(await this.ports.authorizePath(context.workspaceId, relative, write))
    )
      throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    await this.authority(context.workspaceId, write);
  }
  private async submodulePlacement(context: SubmoduleContext, relative: string, write: boolean) {
    await this.submoduleAuthority(context, write);
    if (!GitToolsPathSchema.safeParse(relative).success)
      throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    await this.safePath(context.cwd, relative);
    try {
      const target = path.join(context.cwd, relative),
        stat = await lstat(target);
      if (!stat.isDirectory() || stat.isSymbolicLink() || (await realpath(target)) !== target)
        throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
    }
    if (this.ports.authorizeDirectory) {
      if (!(await this.ports.authorizeDirectory(context.workspaceId, relative, write)))
        throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    } else if (this.ports.authorizePath || this.ports.authorizeHistoricalPath) {
      throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    }
    await this.submoduleAuthority(context, write);
  }
  private async submoduleDelivery(
    context: SubmoduleContext,
    selections: readonly SubmoduleSelection[],
    write: boolean,
  ) {
    for (const selection of selections) {
      await this.submodulePlacement(context, selection.observation.path, write);
      for (const relative of selection.child.paths)
        await this.submodulePath(context, `${selection.observation.path}/${relative}`, false);
      for (const relative of selection.affectedPaths ?? [])
        await this.submodulePath(context, `${selection.observation.path}/${relative}`, write);
    }
    await this.submoduleAuthority(context, write);
  }
  private async registeredWorktreeTargets(
    context: WorktreeContext,
  ): Promise<RegisteredGitWorktree[]> {
    await this.authority(context.workspaceId, false);
    if (!this.ports.registeredWorktrees) throw new GitToolsError("GIT_TOOLS_UNSUPPORTED");
    const registered = await this.ports.registeredWorktrees(context.workspaceId);
    if (registered.length > 1000) throw new GitToolsError("GIT_TOOLS_OUTPUT_LIMIT");
    const result: RegisteredGitWorktree[] = [];
    for (const row of registered) {
      await this.authority(row.workspaceId, false);
      const workspace = await this.ports.resolveWorkspace(row.workspaceId);
      if (!workspace || workspace.cwd !== row.cwd)
        throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
      const metadata = path.join(workspace.repositoryRoot, ".git");
      const stat = await lstat(metadata);
      if (!stat.isDirectory() || stat.isSymbolicLink())
        throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
      const common = await realpath(metadata);
      if (common !== context.common) throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
      let cwd: string;
      try {
        cwd = await realpath(workspace.cwd);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw new GitToolsError("GIT_TOOLS_WORKSPACE_UNAVAILABLE");
      }
      // A corrupt backpointer can relocate Git's observed row. Present registered
      // targets must pass their own metadata authority before any list matching.
      const admitted = await this.resolve(row.workspaceId, false);
      if (admitted.cwd !== cwd || admitted.common !== context.common)
        throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
      await this.authority(row.workspaceId, false);
      result.push({ ...row, cwd });
    }
    await this.authority(context.workspaceId, false);
    return result;
  }
  private async admittedWorktreeTarget(
    context: WorktreeContext,
    id: string,
    write: boolean,
  ): Promise<AdmittedWorktreeTarget> {
    context.assertCurrent?.();
    const selected = await this.ports.worktreeLifecycle?.capture(id);
    selected?.assertCurrent();
    const registered = await this.registeredWorktreeTargets(context);
    const member = registered.find((row) => row.workspaceId === id);
    if (!member) throw new GitToolsError("GIT_TOOLS_DENIED");
    const registration = await this.ports.resolveWorkspace(id);
    if (!registration) throw new GitToolsError("GIT_TOOLS_DENIED");
    const target = await this.resolve(id, write);
    if (target.common !== context.common || target.cwd !== member.cwd)
      throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
    const snapshot = await this.repositoryContext.run(target, () => this.snapshot(id, target.cwd));
    await this.authority(id, write);
    await this.authority(context.workspaceId, false);
    const result = {
      ...target,
      workspaceId: id,
      head: snapshot.head,
      stateToken: snapshot.stateToken,
      dirty: snapshot.files.length > 0,
      registeredCwd: registration.cwd,
      repositoryRoot: registration.repositoryRoot,
      lifecycleToken: selected?.token,
      assertCurrent: () => this.assertLocalPolicyFences(selected ? [selected.assertCurrent] : []),
    };
    await this.validateWorktreeTargetDelivery(context, result, write);
    context.assertCurrent?.();
    result.assertCurrent();
    return result;
  }
  private async validateWorktreeTargetDelivery(
    context: WorktreeContext,
    target: AdmittedWorktreeTarget,
    write: boolean,
  ) {
    context.assertCurrent?.();
    target.assertCurrent?.();
    const registered = await this.registeredWorktreeTargets(context);
    const member = registered.find((row) => row.workspaceId === target.workspaceId);
    if (!member || member.cwd !== target.cwd) throw new GitToolsError("GIT_TOOLS_DENIED");
    const current = await this.resolve(target.workspaceId, write);
    if (
      current.cwd !== target.cwd ||
      current.common !== target.common ||
      current.gitDir !== target.gitDir
    )
      throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
    const finalRegistration = (await this.registeredWorktreeTargets(context)).find(
      (row) => row.workspaceId === target.workspaceId,
    );
    if (!finalRegistration || finalRegistration.cwd !== target.cwd)
      throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
    await this.authority(target.workspaceId, write);
    await this.authority(context.workspaceId, write);
    context.assertCurrent?.();
    target.assertCurrent?.();
  }
  private async validateWorktreeRegistrationSet(
    context: WorktreeContext,
    targets: readonly AdmittedWorktreeTarget[],
    write: boolean,
  ) {
    if (!this.ports.registeredWorktrees) throw new GitToolsError("GIT_TOOLS_UNSUPPORTED");
    // Session's registry callback has no Git discovery. After all target metadata
    // IO, re-admit the complete delivered set rather than only the last target.
    const registrations = await this.ports.registeredWorktrees(context.workspaceId);
    for (const target of targets) {
      const row = registrations.find((item) => item.workspaceId === target.workspaceId);
      const live = await this.ports.resolveWorkspace(target.workspaceId);
      if (
        !row ||
        !live ||
        row.cwd !== target.registeredCwd ||
        live.cwd !== target.registeredCwd ||
        live.repositoryRoot !== target.repositoryRoot
      )
        throw new GitToolsError("GIT_TOOLS_DENIED");
      await this.authority(target.workspaceId, write);
    }
    await this.authority(context.workspaceId, write);
    context.assertCurrent?.();
    for (const target of targets) target.assertCurrent?.();
  }
  private async command(
    cwd: string,
    args: string[],
    input?: string,
    acceptExitCodes?: number[],
    discovery = false,
    readOnly = true,
    maxOutputBytes = 1048576,
    editorEnvironment?: Readonly<NodeJS.ProcessEnv>,
    observeExitCode?: (code: number | null) => void,
    beforeSpawn?: () => void,
    canonicalAncestry = false,
  ) {
    return this.runCommand(
      this.run,
      cwd,
      args,
      input,
      acceptExitCodes,
      discovery,
      readOnly,
      maxOutputBytes,
      editorEnvironment,
      observeExitCode,
      beforeSpawn,
      canonicalAncestry,
    );
  }
  private lfsBeforeSpawn(beforeSpawn?: () => void) {
    const source = this.lfsInspection.getStore();
    if (!source) return beforeSpawn;
    source.assertCurrent();
    return () => {
      source.assertCurrent();
      beforeSpawn?.();
    };
  }
  private sourceBeforeSpawn(beforeSpawn: (() => void) | undefined, readOnly: boolean) {
    const source = this.registeredNetworkSource.getStore();
    if (!source) return this.lfsBeforeSpawn(beforeSpawn);
    source.assertCurrent();
    return this.lfsBeforeSpawn(() => {
      source.assertCurrent();
      beforeSpawn?.();
      if (!readOnly) source.effectStarted = true;
    });
  }
  private assertReadSources() {
    this.lfsInspection.getStore()?.assertCurrent();
    this.registeredNetworkSource.getStore()?.assertCurrent();
  }
  private async runCommand<Output>(
    runner: (args: string[], options: GitCommandOptions) => Promise<GitCommandResult<Output>>,
    cwd: string,
    args: string[],
    input?: string,
    acceptExitCodes?: number[],
    discovery = false,
    readOnly = true,
    maxOutputBytes = 1048576,
    editorEnvironment?: Readonly<NodeJS.ProcessEnv>,
    observeExitCode?: (code: number | null) => void,
    beforeSpawn?: () => void,
    canonicalAncestry = false,
  ): Promise<Output> {
    if (this.networkContext.getStore()?.aborted)
      throw new GitToolsError("GIT_TOOLS_OWNER_REQUIRED");
    if (this.lifetime.signal.aborted) throw new GitToolsError("GIT_TOOLS_DENIED");
    const admittedBeforeSpawn = this.sourceBeforeSpawn(beforeSpawn, readOnly);
    const childCapableRead = this.childCapableRead(args);
    const submodules = this.submoduleInspection.getStore();
    if (submodules?.cwd === cwd && childCapableRead)
      await this.submodules.beforeParentInspection(submodules);
    try {
      const command = runner(
        [
          "-c",
          "core.fsmonitor=false",
          "-c",
          "core.editor=true",
          "-c",
          "sequence.editor=true",
          ...args,
        ],
        {
          cwd,
          input,
          acceptExitCodes,
          timeout: 120000,
          maxOutputBytes,
          envOverlay: this.commandEnvironment(
            cwd,
            args,
            discovery,
            editorEnvironment,
            canonicalAncestry,
          ),
          signal: this.networkContext.getStore() ?? this.lifetime.signal,
          // Status/diff can spawn submodule Git children; fixed metadata/hash reads cannot.
          ownProcessTree: !readOnly || childCapableRead,
          beforeSpawn: admittedBeforeSpawn,
        },
      );
      this.pending.add(command);
      let r: Awaited<typeof command>;
      try {
        r = await command;
      } finally {
        this.pending.delete(command);
      }
      if (r.truncated) throw new GitToolsError("GIT_TOOLS_OUTPUT_LIMIT");
      observeExitCode?.(r.exitCode);
      this.assertReadSources();
      return r.stdout;
    } catch (e) {
      if ((e as { code?: string })?.code === "GIT_PROCESS_CLEANUP_UNCONFIRMED") {
        this.cleanupUnconfirmed = true;
        throw new GitToolsError("GIT_TOOLS_CLEANUP_UNCONFIRMED");
      }
      if (e instanceof GitToolsError) throw e;
      throw this.commandFailure();
    }
  }
  private async safePath(cwd: string, relative: string) {
    if (
      process.platform === "win32" &&
      relative
        .split("/")
        .some(
          (part) =>
            /[<>:"|?*]/.test(part) ||
            /[. ]$/.test(part) ||
            /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),
        )
    )
      throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    // Reject symlink ancestors. Git stages symlinks themselves, never their target.
    const segments = relative.split("/");
    for (let i = 1; i < segments.length; i++) {
      try {
        if ((await lstat(path.join(cwd, ...segments.slice(0, i)))).isSymbolicLink())
          throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
      } catch (e) {
        if (e instanceof GitToolsError) throw e;
        if ((e as NodeJS.ErrnoException).code !== "ENOENT")
          throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
      }
    }
    // Existing aliases must not reach Git metadata (including Windows short names).
    try {
      const stat = await lstat(path.join(cwd, relative));
      if (!stat.isSymbolicLink()) {
        const canonical = path.relative(cwd, await realpath(path.join(cwd, relative)));
        if (
          canonical.startsWith("..") ||
          path.isAbsolute(canonical) ||
          canonical.split(path.sep).some((part) => part.toLowerCase() === ".git")
        )
          throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
      }
    } catch (e) {
      if (e instanceof GitToolsError) throw e;
      if ((e as NodeJS.ErrnoException).code !== "ENOENT")
        throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    }
  }
  private async head(cwd: string) {
    const value = (
      await this.command(cwd, ["rev-parse", "--verify", "HEAD"], undefined, [0, 128])
    ).trim();
    return /^[a-f0-9]{40,64}$/.test(value) ? value : null;
  }
  private async inProgress(cwd: string): Promise<GitToolsSnapshot["inProgress"]> {
    if (this.lifetime.signal.aborted) throw new GitToolsError("GIT_TOOLS_DENIED");
    const admitted = this.repositoryContext.getStore();
    const gitDir =
      admitted?.cwd === cwd
        ? admitted.gitDir
        : path.resolve(cwd, (await this.command(cwd, ["rev-parse", "--absolute-git-dir"])).trim());
    for (const [name, files] of [
      ["rebase", ["rebase-merge", "rebase-apply"]],
      ["merge", ["MERGE_HEAD"]],
      ["cherry-pick", ["CHERRY_PICK_HEAD"]],
      ["revert", ["REVERT_HEAD"]],
    ] as const) {
      for (const file of files) {
        if (this.lifetime.signal.aborted) throw new GitToolsError("GIT_TOOLS_DENIED");
        try {
          await lstat(path.join(gitDir, file));
          return name;
        } catch {
          /* absent marker */
        }
      }
    }
    return null;
  }
  private async snapshot(
    id: string,
    cwd: string,
    admitSubmodules = false,
  ): Promise<GitToolsSnapshot> {
    const admittedRepository = this.repositoryContext.getStore();
    if (!admittedRepository || admittedRepository.cwd !== cwd)
      throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
    if (admitSubmodules) {
      return this.submoduleInspection.run(
        {
          ...admittedRepository,
          workspaceId: id,
          head: await this.head(cwd),
          sourceGeneration: "",
        },
        () => this.snapshot(id, cwd),
      );
    }
    const policy = await this.snapshotProjectPolicy(id);
    const markers = await readCompoundMarkers(admittedRepository.gitDir);
    if (this.lifetime.signal.aborted) throw new GitToolsError("GIT_TOOLS_DENIED");
    const [
      status,
      head,
      branchText,
      refs,
      stashText,
      remoteText,
      historyText,
      reflogText,
      inProgress,
      index,
    ] = await Promise.all([
      this.command(cwd, ["status", "--porcelain=v1", "-z", "--untracked-files=all"]),
      this.head(cwd),
      this.command(cwd, ["symbolic-ref", "--quiet", "--short", "HEAD"], undefined, [0, 1]),
      this.command(cwd, [
        "for-each-ref",
        "--format=%(refname)%00%(objectname)%00%(HEAD)%00%(worktreepath)",
        "refs/heads",
        "refs/remotes",
        "refs/tags",
      ]),
      this.command(cwd, ["stash", "list", "--format=%H%x00%s", "-n", "500"]),
      this.command(cwd, ["remote", "-v"]),
      this.command(
        cwd,
        ["log", "--no-show-signature", "-n", "100", "--format=%H%x00%P%x00%s"],
        undefined,
        [0, 128],
      ),
      this.command(
        cwd,
        ["reflog", "--no-show-signature", "-n", "100", "--format=%H%x00%gD%x00%gs"],
        undefined,
        [0, 128],
      ),
      this.inProgress(cwd),
      this.snapshotIndex(cwd),
    ]);
    const files = this.snapshotFiles(status);
    const branch = branchText.trim() || null;
    const { branches, tags } = this.snapshotRefs(cwd, refs);
    const stashes = stashText
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l, stashIndex) => {
        const [oid, subject] = l.split("\0");
        return { index: stashIndex, oid: oid!, subject: redactSubject(subject!) };
      });
    const remotes = this.snapshotRemotes(remoteText);
    const history = head
      ? historyText
          .trim()
          .split("\n")
          .filter(Boolean)
          .map((l) => {
            const [oid, parents, subject] = l.split("\0");
            return {
              oid: oid!,
              parents: parents ? parents.split(" ") : [],
              subject: redactSubject(subject!),
            };
          })
      : [];
    const reflog = head
      ? reflogText
          .trim()
          .split("\n")
          .filter(Boolean)
          .map((l) => {
            const [oid, selector, subject] = l.split("\0");
            return { oid: oid!, selector: selector!, subject: redactSubject(subject!) };
          })
      : [];
    const { working, workingPaths, fingerprints } = await this.snapshotWorking(cwd, files);
    const [finalStatus, finalHead, finalRefs, finalIndex] = await Promise.all([
      this.command(cwd, ["status", "--porcelain=v1", "-z", "--untracked-files=all"]),
      this.head(cwd),
      this.command(cwd, [
        "for-each-ref",
        "--format=%(refname)%00%(objectname)%00%(HEAD)%00%(worktreepath)",
        "refs/heads",
        "refs/remotes",
        "refs/tags",
      ]),
      this.snapshotIndex(cwd),
    ]);
    if (status !== finalStatus || head !== finalHead || refs !== finalRefs || index !== finalIndex)
      throw new GitToolsError("GIT_TOOLS_REPOSITORY_CHANGED");
    if ((await readCompoundMarkers(admittedRepository.gitDir)).digest !== markers.digest)
      throw new GitToolsError("GIT_TOOLS_REPOSITORY_CHANGED");
    for (const [relative, before] of fingerprints) {
      try {
        const stat = await lstat(path.join(cwd, relative));
        if (before !== `${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.ino}`)
          throw new GitToolsError("GIT_TOOLS_REPOSITORY_CHANGED");
      } catch {
        throw new GitToolsError("GIT_TOOLS_REPOSITORY_CHANGED");
      }
    }
    const repositoryToken = createHmac("sha256", this.sourceKey)
      .update(
        JSON.stringify({
          workspaceId: id,
          cwd,
          repository: this.repositoryContext.getStore(),
          status,
          head,
          refs,
          stashText,
          remoteText,
          inProgress,
          markerDigest: markers.digest,
          index,
          working,
        }),
      )
      .digest("hex");
    const stateToken = this.policySnapshotToken(repositoryToken, policy);
    const snapshot = GitToolsSnapshotSchema.parse({
      workspaceId: id,
      head,
      branch,
      stateToken,
      canManageNetwork: (await this.ports.canManageNetwork?.(id)) ?? false,
      files,
      stagedCount: files.filter(
        (f) => !f.conflict && f.indexStatus !== " " && f.indexStatus !== "?",
      ).length,
      branches,
      tags,
      stashes,
      remotes,
      history,
      reflog,
      inProgress,
    });
    this.snapshotContent.set(snapshot, {
      index: hash(index),
      paths: workingPaths,
      working: hash(JSON.stringify([status, working])),
    });
    this.bindPolicySnapshot(snapshot, repositoryToken, policy);
    return snapshot;
  }

  private async snapshotIndex(cwd: string) {
    // The complete staged inventory supplies only a private state fingerprint.
    // Use the existing Git runner's bounded 20 MiB resource ceiling here; public
    // reads/diffs retain their independent 1 MiB or stricter Developer limits.
    // Git resolves split indexes and ignores harmless stat-cache refreshes.
    return hash(
      await this.command(
        cwd,
        ["ls-files", "--stage", "-z"],
        undefined,
        undefined,
        false,
        true,
        20 * 1024 * 1024,
      ),
    );
  }

  private bindPolicySnapshot(
    snapshot: GitToolsSnapshot,
    repositoryToken: string,
    policy: Awaited<ReturnType<GitToolsService["snapshotProjectPolicy"]>>,
  ) {
    this.repositorySnapshotTokens.set(snapshot, repositoryToken);
    if (policy) {
      const assertCurrent = () => this.assertLocalPolicyFences([policy.assertCurrent]);
      assertCurrent();
      this.snapshotPolicyFences.set(snapshot, assertCurrent);
    }
  }

  private policySnapshotToken(
    repositoryToken: string,
    policy: Awaited<ReturnType<GitToolsService["snapshotProjectPolicy"]>>,
  ) {
    if (!policy) return repositoryToken;
    return createHmac("sha256", this.sourceKey)
      .update(JSON.stringify([repositoryToken, policy.sourceToken, policy.page.revision]))
      .digest("hex");
  }

  private snapshotProjectPolicy(id: string) {
    if (this.qualification.projectGitPolicy === true && this.ports.projectPolicyStore)
      return this.remoteProtectionRequest(() => this.projectPolicy().read(id));
    return undefined;
  }

  private async refProtection(
    id: string,
    ref: Parameters<NonNullable<GitToolsPorts["branchProtection"]>>[1],
  ): Promise<GitToolsBranchProtection> {
    if (this.qualification.projectGitPolicy === true)
      return this.projectPolicy().protection(id, ref.ref);
    return (
      this.ports.branchProtection?.(id, ref) ?? { status: "unknown", source: null, revision: null }
    );
  }

  private async diff(
    id: string,
    cwd: string,
    query: Extract<GitToolsQuery, { kind: "diff" }>,
  ): Promise<GitToolsDiff> {
    if (this.ports.authorizePath && !(await this.ports.authorizePath(id, query.path, false)))
      throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    await this.safePath(cwd, query.path);
    const tracked = await this.command(
      cwd,
      ["ls-files", "--error-unmatch", "--", query.path],
      undefined,
      [0, 1],
    );
    let text: string;
    if (!tracked && query.side === "working") {
      text = splitNewFileHunks(
        await this.command(
          cwd,
          [
            "diff",
            "--no-index",
            "--no-ext-diff",
            "--no-textconv",
            "--src-prefix=a/",
            "--dst-prefix=b/",
            "/dev/null",
            "--",
            query.path,
          ],
          undefined,
          [0, 1],
        ),
      );
    } else
      text = splitNewFileHunks(
        await this.command(cwd, [
          "diff",
          ...(query.side === "staged" ? ["--cached"] : []),
          "--no-ext-diff",
          "--no-textconv",
          "--no-renames",
          "--src-prefix=a/",
          "--dst-prefix=b/",
          "--",
          query.path,
        ]),
      );
    if (Buffer.byteLength(text) > (this.ports.maxDiffBytes ?? 1048576))
      throw new GitToolsError("GIT_TOOLS_OUTPUT_LIMIT");
    if (this.ports.authorizePath && !(await this.ports.authorizePath(id, query.path, false)))
      throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    await this.authority(id, false);
    return {
      workspaceId: id,
      path: query.path,
      side: query.side,
      text,
      diffToken: hash(text),
      hunks: parsePatch(text).hunks.map(({ id: hunkId, header, lines }) => {
        if (lines.length <= 10000)
          return { id: hunkId, header, lines: lines.flatMap((l) => (l.change ? [l.change] : [])) };
        return { id: hunkId, header };
      }),
    };
  }
  async read(id: string, input: GitToolsQuery) {
    await this.authority(id, false);
    this.assertReleaseOperation(input);
    await this.admitRemoteProtection(input, id);
    await this.admitProjectPolicy(input, id);
    this.admitSettings(input);
    const initial = await this.resolve(id, false);
    const { cwd, common } = initial;
    const query = GitToolsQuerySchema.parse(input);
    const lfsSource =
      query.kind === "lfsDetails" ? await this.captureRegisteredSource(id) : undefined;
    const read = () =>
      enqueueGitRepositoryMutation(common, async () => {
        const current = await this.resolve(id, false);
        if (current.cwd !== cwd || current.common !== common || current.gitDir !== initial.gitDir)
          throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
        return this.repositoryContext.run(current, async () => {
          await this.authority(id, false);
          if (query.kind === "lfsDetails")
            return this.readLfs(id, current, query.paths, lfsSource!);
          if (query.kind === "repositorySettings")
            return this.readQualifiedSettings(id, current, query);
          if (query.kind !== "snapshot" && query.kind !== "diff") {
            return this.readExtended(id, current, query);
          }
          const result =
            query.kind === "snapshot"
              ? await this.snapshot(id, cwd)
              : await this.diff(id, cwd, query);
          if (query.kind === "snapshot" && "stagedCount" in result)
            result.canManageNetwork = (await this.ports.canManageNetwork?.(id)) ?? false;
          await this.authority(id, false);
          if (query.kind === "snapshot" && "stagedCount" in result)
            this.snapshotPolicyFences.get(result)?.();
          return result;
        });
      });
    if (this.isRemotePolicyQuery(query))
      return this.remoteProtectionRequest(() =>
        this.withNetwork(id, () => this.settingsInspection.run(true, read)),
      );
    if (query.kind === "remotePublicationPreview")
      return this.withNetwork(id, () => this.settingsInspection.run(true, read));
    return this.qualification.projectGitPolicy === true
      ? this.remoteProtectionRequest(read)
      : read();
  }
  async execute(
    id: string,
    input: GitToolsOperation,
    expectedHead: string | null,
    expectedState: string,
  ) {
    await this.authority(id, true);
    this.assertReleaseOperation(input);
    await this.admitRemoteProtection(input, id);
    await this.admitProjectPolicy(input, id);
    this.admitSettings(input);
    const operation = GitToolsOperationSchema.parse(input);
    if (
      operation.kind === "remoteBranchDeleteReviewed" ||
      operation.kind === "remoteTagDeleteReviewed" ||
      operation.kind === "remoteBranchCleanupDelete"
    ) {
      return this.remoteProtectionRequest(async () => {
        const release = this.reserveRemoteBranchEffect(id, operation);
        try {
          return await this.withNetwork(id, () =>
            this.settingsInspection.run(true, () =>
              this.executeAuthorized(id, operation, expectedHead, expectedState),
            ),
          );
        } finally {
          release();
        }
      });
    }
    if (operation.kind === "repositorySettingSet")
      return this.remoteProtectionRequest(() =>
        this.settingsInspection.run(true, () =>
          this.executeAuthorized(id, operation, expectedHead, expectedState),
        ),
      );
    if (operation.kind === "remoteProtectionSet" || operation.kind === "remoteTagProtectionSet") {
      return this.remoteProtectionRequest(async () => {
        const policy =
          operation.kind === "remoteTagProtectionSet"
            ? this.remoteTagProtection
            : this.remoteProtection;
        policy.reserve(id, operation);
        try {
          return await this.withNetwork(id, () =>
            this.settingsInspection.run(true, () =>
              this.executeAuthorized(id, operation, expectedHead, expectedState),
            ),
          );
        } finally {
          policy.release(operation);
        }
      });
    }
    if (this.isPublicationOperation(operation))
      return this.withNetwork(id, () =>
        this.settingsInspection.run(true, () =>
          this.executeAuthorized(id, operation, expectedHead, expectedState),
        ),
      );
    const execute = () => {
      if (!["fetch", "remoteAdd", "remoteSet", "remoteRemove"].includes(operation.kind))
        return this.executeAuthorized(id, operation, expectedHead, expectedState);
      return this.withRegisteredNetwork(id, () =>
        this.executeAuthorized(id, operation, expectedHead, expectedState),
      );
    };
    return this.qualification.projectGitPolicy === true
      ? this.remoteProtectionRequest(execute)
      : execute();
  }

  private reserveRemoteBranchEffect(
    id: string,
    operation: Extract<
      GitToolsOperation,
      {
        kind:
          | "remoteBranchDeleteReviewed"
          | "remoteBranchCleanupDelete"
          | "remoteTagDeleteReviewed";
      }
    >,
  ) {
    if (operation.kind === "remoteBranchCleanupDelete") {
      this.remoteBranchCleanup.reserve(id, operation);
      return () => this.remoteBranchCleanup.release(operation);
    }
    if (operation.kind === "remoteTagDeleteReviewed") {
      this.remoteTagDeletion.reserve(id, operation);
      return () => this.remoteTagDeletion.release(operation);
    }
    this.remoteBranchDeletion.reserve(id, operation);
    return () => this.remoteBranchDeletion.release(operation);
  }

  private assertReleaseOperation(input: unknown) {
    if (
      input &&
      typeof input === "object" &&
      "kind" in input &&
      typeof input.kind === "string" &&
      !gitToolsReleaseAllows(
        input.kind,
        this.qualification,
        "action" in input ? input.action : undefined,
      )
    )
      throw new GitToolsError("GIT_TOOLS_UNSUPPORTED");
  }

  /** The retained checkout rename owner uses the same host policy without changing its wire format. */
  async prepareLocalBranchRename(
    id: string,
    previousBranch: string,
    newName: string,
    repositoryCwd: string,
  ) {
    if (this.qualification.projectGitPolicy !== true) return undefined;
    await this.authority(id, true);
    const repository = await this.resolve(id, true, true);
    if ((await realpath(repositoryCwd)) !== repository.cwd)
      throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
    const guards = await this.localBranchGuards(id, {
      kind: "branchRename",
      name: previousBranch,
      newName,
    });
    const fences = await Promise.all(guards.map((guard) => guard.confirm()));
    await this.authority(id, true);
    return {
      runMutation: async (beforeSpawn: () => void) => {
        await this.repositoryContext.run(repository, () =>
          this.command(
            repository.cwd,
            ["branch", "-m", "--", previousBranch, newName],
            undefined,
            undefined,
            false,
            false,
            1048576,
            undefined,
            undefined,
            beforeSpawn,
          ),
        );
      },
      beforeSpawn: () => {
        this.assertLocalPolicyFences(fences);
      },
      confirm: async () => {
        await this.authority(id, true);
        const live = await this.resolve(id, true, true);
        if (JSON.stringify(live) !== JSON.stringify(repository))
          throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
        const current = await Promise.all(guards.map((guard) => guard.confirm()));
        current.forEach((fence) => fence());
      },
    };
  }

  private assertLocalPolicyFences(fences: (() => void)[]) {
    if (this.lifetime.signal.aborted) throw new GitToolsError("GIT_TOOLS_DENIED");
    try {
      fences.forEach((fence) => fence());
    } catch (error) {
      const code =
        error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)
          ? error.message
          : "GIT_TOOLS_DENIED";
      throw new GitToolsError(code);
    }
  }

  private async confirmLocalBranchDelivery(
    guards: Awaited<ReturnType<GitToolsService["localBranchGuards"]>>,
  ) {
    try {
      const fences = await Promise.all(guards.map((guard) => guard.confirm()));
      fences.forEach((fence) => fence());
    } catch {
      throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
    }
  }

  private replayOutcome(replay: Awaited<ReturnType<GitToolsService["executeReplay"]>>) {
    return replay?.phase === "conflicts" ? ("conflicts" as const) : ("completed" as const);
  }

  private refPreservationRequired(
    operation: GitToolsOperation,
    guards: Awaited<ReturnType<GitToolsService["localBranchGuards"]>>,
  ) {
    return this.isRefOnlyOperation(operation) || guards.length > 0;
  }

  private async localBranchGuards(id: string, operation: GitToolsOperation) {
    if (
      this.qualification.projectGitPolicy !== true ||
      (operation.kind !== "branchRename" && operation.kind !== "branchDelete")
    )
      return [];
    const names =
      operation.kind === "branchRename" ? [operation.name, operation.newName] : [operation.name];
    return Promise.all(
      names.map((name) => this.projectPolicy().admitBranchMutation(id, `refs/heads/${name}`)),
    );
  }

  private async executeProjectPolicy(
    id: string,
    repository: { cwd: string; common: string; gitDir: string },
    current: GitToolsSnapshot,
    operation: Extract<GitToolsOperation, { kind: "projectGitPolicySet" }>,
  ) {
    return this.remoteProtectionRequest(async () => {
      const context = {
        ...repository,
        workspaceId: id,
        head: current.head,
        sourceGeneration: current.stateToken,
        stateToken: current.stateToken,
      };
      const selected = await this.executePolicyEffect(context, () =>
        this.projectPolicy().set(id, operation, async () => {
          await this.authority(id, true);
          await this.admitProjectPolicy(operation, id);
          const live = await this.resolve(id, true);
          if (JSON.stringify(live) !== JSON.stringify(repository))
            throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
          const fresh = await this.snapshot(id, repository.cwd);
          // CAS admits the policy revision; this fence preserves the complete Git state
          // even after the registry asks for authorization following our own policy write.
          if (
            fresh.head !== current.head ||
            this.repositorySnapshotTokens.get(fresh) !== this.repositorySnapshotTokens.get(current)
          )
            throw new GitToolsError("GIT_TOOLS_STALE_STATE");
        }),
      );
      try {
        const snapshot = await this.snapshot(id, repository.cwd);
        this.assertRefOnlyPreservation(current, snapshot);
        await this.authority(id, true);
        await this.admitProjectPolicy(operation, id);
        const fence = await this.projectPolicy().confirm(id, selected);
        fence();
        return this.executionResult(
          snapshot,
          "completed",
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          selected.page,
        );
      } catch {
        throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
      }
    });
  }

  private async admitProjectPolicy(input: unknown, id: string) {
    if (
      !input ||
      typeof input !== "object" ||
      !("kind" in input) ||
      (input.kind !== "projectGitPolicy" && input.kind !== "projectGitPolicySet")
    )
      return;
    if (!(await this.ports.canManageNetwork?.(id)))
      throw new GitToolsError("GIT_TOOLS_OWNER_REQUIRED");
    this.projectPolicy();
  }

  private async readRepositorySettings(context: RepositorySettingsContext) {
    const selected = {
      ...context,
      lifecycleToken: (await this.captureSettingsLifecycle(context.workspaceId)).token,
    };
    await this.settingsMetadata(selected, false);
    const page = await this.settings.details(selected);
    this.settingsReadContexts.set(page, selected);
    return page;
  }

  private readQualifiedSettings(
    id: string,
    repository: { cwd: string; common: string; gitDir: string },
    query: Extract<GitToolsQuery, { kind: "repositorySettings" }>,
  ) {
    return this.remoteProtectionRequest(async () => {
      const fence = await this.captureSettingsLifecycle(id);
      const result = await this.settingsInspection.run(true, () =>
        this.readExtended(id, repository, query),
      );
      this.assertLocalPolicyFences([fence.assertCurrent]);
      return result;
    });
  }

  private captureSettingsLifecycle(id: string) {
    if (!this.ports.settingsLifecycle) throw new GitToolsError("GIT_TOOLS_SETTINGS_DENIED");
    return this.remoteProtectionRequest(() => this.ports.settingsLifecycle!.capture(id));
  }

  private admitSettings(input: unknown) {
    if (
      input &&
      typeof input === "object" &&
      "kind" in input &&
      (input.kind === "repositorySettings" || input.kind === "repositorySettingSet") &&
      !this.ports.settingsLifecycle
    )
      throw new GitToolsError("GIT_TOOLS_SETTINGS_DENIED");
  }

  private projectPolicy() {
    if (!this.ports.projectPolicyStore)
      throw new GitToolsError("GIT_TOOLS_PROJECT_POLICY_UNAVAILABLE");
    return this.ports.projectPolicyStore;
  }

  private async admitRemoteProtection(input: unknown, id: string) {
    if (
      !input ||
      typeof input !== "object" ||
      !("kind" in input) ||
      typeof input.kind !== "string" ||
      ![
        "remoteProtectionPreview",
        "remoteProtectionSet",
        "remoteTagProtectionPreview",
        "remoteTagProtectionSet",
        "remoteTagDeletionPreview",
        "remoteTagDeleteReviewed",
        "remoteBranchDeletionPreview",
        "remoteBranchCleanupPreview",
        "remoteBranchCleanupDelete",
        "remoteBranchDeleteReviewed",
      ].includes(input.kind)
    )
      return;
    if (!(await this.ports.canManageNetwork?.(id)))
      throw new GitToolsError("GIT_TOOLS_OWNER_REQUIRED");
    if (input.kind.startsWith("remoteTag")) {
      if (this.ports.remoteTagProtectionStore) return;
      throw new GitToolsError(
        input.kind.startsWith("remoteTagProtection")
          ? "GIT_TOOLS_REMOTE_PROTECTION_UNAVAILABLE"
          : "GIT_TOOLS_REMOTE_DELETION_UNAVAILABLE",
      );
    }
    if (this.ports.remoteProtectionStore) return;
    if (input.kind.startsWith("remoteBranchCleanup"))
      throw new GitToolsError("GIT_TOOLS_REMOTE_CLEANUP_UNAVAILABLE");
    if (input.kind.startsWith("remoteBranch"))
      throw new GitToolsError("GIT_TOOLS_REMOTE_DELETION_UNAVAILABLE");
    throw new GitToolsError("GIT_TOOLS_REMOTE_PROTECTION_UNAVAILABLE");
  }

  private async withNetwork<Result>(id: string, run: () => Promise<Result>): Promise<Result> {
    if (!(await this.ports.canManageNetwork?.(id)))
      throw new GitToolsError("GIT_TOOLS_OWNER_REQUIRED");
    const controller = new AbortController();
    const revoke = () => controller.abort();
    this.lifetime.signal.addEventListener("abort", revoke, { once: true });
    if (this.lifetime.signal.aborted) controller.abort();
    this.networkControllers.add(controller);
    try {
      return await this.networkContext.run(controller.signal, run);
    } finally {
      this.networkControllers.delete(controller);
      this.lifetime.signal.removeEventListener("abort", revoke);
    }
  }
  private withRegisteredNetwork<Result extends { snapshot: GitToolsSnapshot }>(
    id: string,
    run: () => Promise<Result>,
  ): Promise<Result> {
    return this.withNetwork(id, async () => {
      const selected = await this.captureRegisteredSource(id);
      const signal = this.networkContext.getStore()!;
      const source = {
        workspaceId: id,
        effectStarted: false,
        assertCurrent: () => {
          selected.assertCurrent();
          if (signal.aborted) throw new GitToolsError("GIT_TOOLS_OWNER_REQUIRED");
        },
      };
      source.assertCurrent();
      return this.registeredNetworkSource.run(source, async () => {
        try {
          const result = await run();
          this.retainWorktreeEffectFence(id, result.snapshot, source);
          return result;
        } catch (error) {
          if (source.effectStarted)
            throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
          throw error;
        }
      });
    });
  }
  private async executeAuthorized(
    id: string,
    operation: GitToolsOperation,
    expectedHead: string | null,
    expectedState: string,
  ) {
    const initial = await this.resolve(id, true);
    const { cwd, common } = initial;
    return enqueueGitRepositoryMutation(common, async () => {
      if (
        [
          "fetch",
          "remoteAdd",
          "remoteSet",
          "remoteRemove",
          "tagPublish",
          "remoteBranchDelete",
          "remoteBranchDeleteReviewed",
          "remoteBranchCleanupDelete",
        ].includes(operation.kind) &&
        !(await this.ports.canManageNetwork?.(id))
      )
        throw new GitToolsError("GIT_TOOLS_OWNER_REQUIRED");
      const currentRepository = await this.resolve(id, true);
      if (
        currentRepository.cwd !== cwd ||
        currentRepository.common !== common ||
        currentRepository.gitDir !== initial.gitDir
      )
        throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
      return this.repositoryContext.run(currentRepository, async () => {
        const current = await this.initialExecutionSnapshot(
          id,
          cwd,
          operation,
          expectedHead,
          expectedState,
        );
        if (operation.kind === "projectGitPolicySet")
          return this.executeProjectPolicy(id, currentRepository, current, operation);
        if (this.isRemotePolicyDecision(operation))
          return this.executeRemotePolicyDecision(
            {
              ...currentRepository,
              workspaceId: id,
              head: current.head,
              sourceGeneration: current.stateToken,
              stateToken: current.stateToken,
            },
            current,
            operation,
          );
        let outcome: "completed" | "conflicts" = "completed";
        let replay;
        let stashRecovery: GitToolsStashRecovery | undefined;
        let settingsEffect:
          | {
              context: RepositorySettingsContext;
              page: GitToolsRepositorySettings;
              assertCurrent(): void;
            }
          | undefined;
        let remoteEffect:
          | { context: RemotePublicationContext; result: GitToolsRemotePublicationResult }
          | undefined;
        let confirmWorktreeDelivery:
          | ((() => Promise<void>) & { assertCurrent(): void })
          | undefined;
        let confirmSubmoduleDelivery:
          | ((context: SubmoduleContext) => Promise<GitToolsSubmodulesDetails>)
          | undefined;
        let changedSubmodulePath: string | undefined;
        const localGuards = await this.localBranchGuards(id, operation);
        const tracking = this.refPreservationRequired(operation, localGuards);
        try {
          if (operation.kind.startsWith("replay")) {
            replay = await this.executeReplay(id, currentRepository, current, operation);
            outcome = this.replayOutcome(replay);
          } else if (
            operation.kind === "branchTrackingSet" ||
            operation.kind === "branchTrackingClear"
          ) {
            await this.refDetails.tracking(
              { workspaceId: id, cwd, head: current.head, sourceGeneration: current.stateToken },
              operation,
            );
          } else if (this.isWorktreeLockOperation(operation)) {
            confirmWorktreeDelivery = await this.worktreeDetails.lock(
              await this.captureWorktreeContext({
                ...currentRepository,
                workspaceId: id,
                sourceGeneration: current.stateToken,
              }),
              operation,
            );
          } else if (operation.kind === "repositorySettingSet") {
            const source = await this.captureSettingsLifecycle(id);
            const context = {
              ...currentRepository,
              workspaceId: id,
              head: current.head,
              sourceGeneration: current.stateToken,
              lifecycleToken: source.token,
            };
            settingsEffect = {
              context,
              page: await this.settings.set(context, operation),
              assertCurrent: source.assertCurrent,
            };
          } else if (this.isPublicationOperation(operation)) {
            const context = {
              ...currentRepository,
              workspaceId: id,
              head: current.head,
              sourceGeneration: current.stateToken,
              stateToken: current.stateToken,
            };
            remoteEffect = {
              context,
              result: await this.remotePublication.execute(context, operation),
            };
          } else if (operation.kind === "submoduleCheckout") {
            const context = await this.captureSubmoduleContext({
              ...currentRepository,
              workspaceId: id,
              head: current.head,
              sourceGeneration: current.stateToken,
            });
            changedSubmodulePath = this.submodules.details.selectedPath(
              context,
              operation.modulesToken,
              operation.moduleId,
            );
            const finish = await this.submodules.details.checkout(context, operation);
            confirmSubmoduleDelivery = async (delivered) => {
              context.assertCurrent?.();
              const selected = await this.captureSubmoduleContext(delivered);
              const page = await finish(selected);
              this.submoduleReadContexts.set(page, selected);
              return page;
            };
          } else if (operation.kind === "stashRecover") {
            stashRecovery = await this.recoverStash(id, cwd, current, operation);
          } else if (operation.kind === "conflictUseVersion")
            await this.conflictVersions.use(
              {
                workspaceId: id,
                cwd,
                stateToken: current.stateToken,
                operation: current.inProgress,
              },
              operation,
            );
          else {
            await this.mutateManaged(id, cwd, currentRepository, current, operation, localGuards);
          }
        } catch (e) {
          outcome = await this.mutationFailure(cwd, operation, e);
        } finally {
          await this.invalidateAfterOperation(cwd, operation);
        }
        let snapshot: GitToolsSnapshot;
        try {
          snapshot = await this.snapshot(id, cwd, operation.kind === "submoduleCheckout");
        } catch {
          throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
        }
        await this.admitEffectDelivery(
          id,
          [
            localGuards.length,
            confirmWorktreeDelivery,
            confirmSubmoduleDelivery,
            settingsEffect,
            remoteEffect,
          ].some(Boolean),
        );
        if (tracking) this.assertRefOnlyPreservation(current, snapshot);
        if (stashRecovery) this.assertStashProjection(current, snapshot, stashRecovery);
        try {
          await confirmWorktreeDelivery?.();
        } catch {
          throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
        }
        let submodules: GitToolsSubmodulesDetails | undefined;
        if (confirmSubmoduleDelivery) {
          submodules = await this.confirmSubmoduleOutcome(
            id,
            currentRepository,
            current,
            snapshot,
            changedSubmodulePath,
            confirmSubmoduleDelivery,
          );
        }
        const repositorySettings = await this.confirmSettingsOutcome(settingsEffect, snapshot);
        const remotePublication = await this.confirmRemoteOutcome(remoteEffect, current, snapshot);
        await this.confirmLocalBranchDelivery(localGuards);
        this.assertSettingsEffectDelivery(settingsEffect);
        try {
          this.assertSubmoduleResult(submodules);
        } catch {
          throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
        }
        this.retainWorktreeEffectFence(id, snapshot, confirmWorktreeDelivery);
        return this.executionResult(
          snapshot,
          outcome,
          replay,
          stashRecovery,
          submodules,
          repositorySettings,
          remotePublication,
          undefined,
        );
      });
    });
  }
  private async admitStashPaths(id: string, cwd: string, paths: readonly string[]) {
    for (const relative of paths) {
      if (!GitToolsPathSchema.safeParse(relative).success)
        throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
      await this.safePath(cwd, relative);
      const historical = this.ports.authorizeHistoricalPath;
      if (historical && !(await historical(id, relative, true)))
        throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
      let present = false;
      try {
        await lstat(path.join(cwd, relative));
        present = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT")
          throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
      }
      if (
        (present || !historical) &&
        this.ports.authorizePath &&
        !(await this.ports.authorizePath(id, relative, true))
      )
        throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    }
  }
  private async guardStashPaths(
    id: string,
    cwd: string,
    operation: Extract<GitToolsOperation, { kind: "stashCreate" | "stashApply" | "stashPop" }>,
    current: GitToolsSnapshot,
  ) {
    const paths =
      operation.kind === "stashCreate"
        ? stashCreateAffectedPaths(current.files, operation.includeUntracked === true)
        : await stashRestoreAffectedPaths(operation.oid, {
            git: (args, maxBytes) =>
              this.command(
                cwd,
                args,
                undefined,
                undefined,
                false,
                true,
                Math.min(maxBytes, this.ports.maxDiffBytes ?? 1048576),
              ),
          });
    await this.admitStashPaths(id, cwd, paths);
    await this.authority(id, true);
    const live = await this.resolve(id, true);
    const admitted = this.repositoryContext.getStore();
    if (
      !admitted ||
      live.cwd !== admitted.cwd ||
      live.common !== admitted.common ||
      live.gitDir !== admitted.gitDir
    )
      throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
    const fresh = await this.snapshot(id, cwd);
    if (fresh.head !== current.head || fresh.stateToken !== current.stateToken)
      throw new GitToolsError("GIT_TOOLS_STALE_STATE");
    if (
      operation.kind !== "stashCreate" &&
      fresh.stashes.find((stash) => stash.index === operation.index)?.oid !== operation.oid
    )
      throw new GitToolsError("GIT_TOOLS_STALE_STASH");
    await this.admitStashPaths(id, cwd, paths);
    await this.authority(id, true);
  }
  private async mutate(
    id: string,
    cwd: string,
    o: GitToolsOperation,
    current: GitToolsSnapshot,
    localGuards: Awaited<ReturnType<GitToolsService["localBranchGuards"]>> = [],
  ) {
    let compoundRestricted: boolean | undefined;
    const run = async (args: string[], input?: string) => {
      await this.authority(id, true);
      if (compoundRestricted === false && (await this.ports.requiresSourcePathAdmission?.()))
        throw new GitToolsError("GIT_TOOLS_DENIED");
      if (
        ["fetch", "remoteAdd", "remoteSet", "remoteRemove"].includes(o.kind) &&
        !(await this.ports.canManageNetwork?.(id))
      )
        throw new GitToolsError("GIT_TOOLS_OWNER_REQUIRED");
      if (!localGuards.length) return this.command(cwd, args, input, undefined, false, false);
      const fresh = await this.snapshot(id, cwd);
      if (fresh.head !== current.head || fresh.stateToken !== current.stateToken)
        throw new GitToolsError("GIT_TOOLS_STALE_STATE");
      const fences = await Promise.all(localGuards.map((selected) => selected.confirm()));
      await this.authority(id, true);
      let admitted = false;
      try {
        const result = await this.command(
          cwd,
          args,
          input,
          undefined,
          false,
          false,
          1048576,
          undefined,
          undefined,
          () => {
            this.assertLocalPolicyFences(fences);
            admitted = true;
          },
        );
        await this.authority(id, true);
        await Promise.all(localGuards.map((selected) => selected.confirm()));
        return result;
      } catch (error) {
        if (admitted) throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
        if (error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message))
          throw new GitToolsError(error.message);
        throw error;
      }
    };
    const clean = () => {
      if (current.files.length) throw new GitToolsError("GIT_TOOLS_CLEAN_TREE_REQUIRED");
    };
    const compound = async (operation: CompoundOperation) => {
      compoundRestricted = (await this.ports.requiresSourcePathAdmission?.()) ?? false;
      if (!compoundRestricted || (operation.kind === "reset" && operation.mode === "soft")) return;
      const admitted = this.repositoryContext.getStore();
      if (!admitted) throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
      const markers = await readCompoundMarkers(admitted.gitDir);
      const plan = await planCompoundPaths(operation, current, markers, {
        git: (args, maxBytes) =>
          this.command(
            cwd,
            args,
            undefined,
            undefined,
            false,
            true,
            Math.min(maxBytes ?? 1048576, this.ports.maxDiffBytes ?? 1048576),
          ),
      });
      await this.admitStashPaths(id, cwd, plan.paths);
      const live = await this.resolve(id, true);
      if (
        live.cwd !== admitted.cwd ||
        live.common !== admitted.common ||
        live.gitDir !== admitted.gitDir
      )
        throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
      const fresh = await this.snapshot(id, cwd);
      if (
        fresh.head !== current.head ||
        fresh.stateToken !== current.stateToken ||
        (await readCompoundMarkers(admitted.gitDir)).digest !== plan.markerDigest
      )
        throw new GitToolsError("GIT_TOOLS_STALE_STATE");
      for (const ref of plan.refs) {
        const actual = (
          await this.command(
            cwd,
            ["rev-parse", "--verify", "--end-of-options", `${ref.ref}^{commit}`],
            undefined,
            undefined,
            false,
            true,
            4096,
          )
        ).trim();
        if (actual !== ref.oid) throw new GitToolsError("GIT_TOOLS_STALE_STATE");
      }
      await this.admitStashPaths(id, cwd, plan.paths);
      if ((await readCompoundMarkers(admitted.gitDir)).digest !== plan.markerDigest)
        throw new GitToolsError("GIT_TOOLS_STALE_STATE");
      await this.authority(id, true);
    };
    if (
      current.inProgress &&
      ![
        "stage",
        "unstage",
        "stageHunks",
        "unstageHunks",
        "stageLines",
        "unstageLines",
        "commit",
        "continue",
        "abort",
      ].includes(o.kind)
    )
      throw new GitToolsError("GIT_TOOLS_OPERATION_IN_PROGRESS");
    if (await this.mutateSelectedPaths(id, cwd, o, current, run)) return;
    if (await this.mutateSelectedLines(id, cwd, o, current, run)) return;
    if (await this.mutateSelectedHunks(id, cwd, o, run)) return;
    if (await this.mutateCommit(id, o, current, run)) return;
    if (await this.mutateNamedRefs(o, current, run)) return;
    if (await this.mutateRemote(o, run)) return;
    if (await this.mutateCompound(cwd, o, current, run, clean, compound)) return;
    if (await this.mutateStash(id, cwd, o, current, run)) return;
  }
  private async mutateSelectedPaths(
    id: string,
    cwd: string,
    o: GitToolsOperation,
    current: GitToolsSnapshot,
    run: (args: string[], input?: string) => Promise<string>,
  ): Promise<boolean> {
    switch (o.kind) {
      case "stage":
      case "unstage":
        for (const p of o.paths) {
          await this.safePath(cwd, p);
          if (this.ports.authorizePath && !(await this.ports.authorizePath(id, p, true)))
            throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
          if (!current.files.some((file) => file.path === p || file.originalPath === p))
            throw new GitToolsError("GIT_TOOLS_FILE_SELECTION_REQUIRED");
        }
        const paths = [
          ...new Set(
            o.paths.flatMap((p) => {
              const file = current.files.find((f) => f.path === p);
              return file?.originalPath ? [p, file.originalPath] : [p];
            }),
          ),
        ];
        for (const p of paths) {
          await this.safePath(cwd, p);
          if (this.ports.authorizePath && !(await this.ports.authorizePath(id, p, true)))
            throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
        }
        if (o.kind === "stage") await run(["add", "--", ...paths]);
        else if (current.head) await run(["reset", "--quiet", "HEAD", "--", ...paths]);
        else await run(["rm", "--cached", "--force", "--ignore-unmatch", "--", ...paths]);
        return true;
    }
    return false;
  }
  private async mutateSelectedLines(
    id: string,
    cwd: string,
    o: GitToolsOperation,
    current: GitToolsSnapshot,
    run: (args: string[], input?: string) => Promise<string>,
  ): Promise<boolean> {
    switch (o.kind) {
      case "stageLines":
      case "unstageLines":
      case "discardLines":
      case "discardFile": {
        const discard = o.kind === "discardLines" || o.kind === "discardFile";
        if (current.files.some((f) => f.path === o.path && f.conflict))
          throw new GitToolsError("GIT_TOOLS_UNMERGED_PATH");
        await this.safePath(cwd, o.path);
        if (this.ports.authorizePath && !(await this.ports.authorizePath(id, o.path, true)))
          throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
        const diff = await this.diff(id, cwd, {
          kind: "diff",
          path: o.path,
          side: o.kind === "unstageLines" ? "staged" : "working",
        });
        if (diff.diffToken !== o.diffToken) throw new GitToolsError("GIT_TOOLS_STALE_DIFF");
        if (this.ports.authorizePath && !(await this.ports.authorizePath(id, o.path, true)))
          throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
        if (o.kind === "discardFile") {
          await this.discardSelectedFile(current, o.path, diff, run);
        } else {
          let patch: string;
          try {
            patch = selectedLinePatch(diff.text, o.lineIds, o.kind !== "stageLines");
          } catch (error) {
            throw new GitToolsError(
              error instanceof Error ? error.message : "GIT_TOOLS_INVALID_LINE",
            );
          }
          if (Buffer.byteLength(patch) > 64 * 1024)
            throw new GitToolsError("GIT_TOOLS_PATCH_TOO_LARGE");
          await run(
            [
              "apply",
              ...(!discard ? ["--cached"] : []),
              "--unidiff-zero",
              "--recount",
              "--whitespace=nowarn",
              "-",
            ],
            patch,
          );
        }
        return true;
      }
    }
    return false;
  }
  private async mutateSelectedHunks(
    id: string,
    cwd: string,
    o: GitToolsOperation,
    run: (args: string[], input?: string) => Promise<string>,
  ): Promise<boolean> {
    switch (o.kind) {
      case "stageHunks":
      case "unstageHunks": {
        if (this.ports.authorizePath && !(await this.ports.authorizePath(id, o.path, true)))
          throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
        const diff = await this.diff(id, cwd, {
          kind: "diff",
          path: o.path,
          side: o.kind === "stageHunks" ? "working" : "staged",
        });
        if (diff.diffToken !== o.diffToken) throw new GitToolsError("GIT_TOOLS_STALE_DIFF");
        const parsed = parseHunks(diff.text);
        this.assertHunkDiffSupported(diff.text);
        const selected = parsed.hunks.filter((h) => o.hunkIds.includes(h.id));
        if (selected.length !== new Set(o.hunkIds).size || !selected.length)
          throw new GitToolsError("GIT_TOOLS_INVALID_HUNK");
        let patch = parsed.prefix + selected.map((h) => h.text).join("");
        if (/^new file mode /m.test(parsed.prefix) && o.kind === "stageHunks") {
          const lines = selected.flatMap((h) =>
            h.text
              .split("\n")
              .slice(1)
              .filter((line) => line.startsWith("+") || line.startsWith("\\ No newline")),
          );
          patch =
            parsed.prefix +
            `@@ -0,0 +1,${lines.filter((l) => l.startsWith("+")).length} @@\n` +
            lines.join("\n") +
            "\n";
        }
        let reverse = o.kind === "unstageHunks";
        if (/^new file mode /m.test(parsed.prefix) && reverse) {
          const full = parsed.hunks.flatMap((h) =>
            h.text
              .split("\n")
              .slice(1)
              .filter((line) => line.startsWith("+") || line.startsWith("\\ No newline")),
          );
          const remaining = parsed.hunks
            .filter((h) => !o.hunkIds.includes(h.id))
            .flatMap((h) =>
              h.text
                .split("\n")
                .slice(1)
                .filter((line) => line.startsWith("+") || line.startsWith("\\ No newline")),
            );
          if (!remaining.length)
            patch =
              parsed.prefix +
              `@@ -0,0 +1,${full.filter((l) => l.startsWith("+")).length} @@\n` +
              full.join("\n") +
              "\n";
          else {
            const destination = /^\+\+\+ (.+)$/m.exec(parsed.prefix)?.[1];
            if (!destination) throw new GitToolsError("GIT_TOOLS_HUNK_UNSUPPORTED");
            const source = destination.startsWith('"b/')
              ? '"a/' + destination.slice(3)
              : destination.replace(/^b\//, "a/");
            const prefix = parsed.prefix
              .replace(/^new file mode .*\n/m, "")
              .replace(/^index .*\n/m, "")
              .replace(/^--- \/dev\/null$/m, `--- ${source}`);
            patch =
              prefix +
              `@@ -1,${full.filter((l) => l.startsWith("+")).length} +1,${remaining.filter((l) => l.startsWith("+")).length} @@\n` +
              full.map((line) => (line.startsWith("+") ? "-" + line.slice(1) : line)).join("\n") +
              "\n" +
              remaining.join("\n") +
              "\n";
            reverse = false;
          }
        }
        if (Buffer.byteLength(patch) > 64 * 1024)
          throw new GitToolsError("GIT_TOOLS_PATCH_TOO_LARGE");
        await run(
          [
            "apply",
            "--cached",
            ...(reverse ? ["--reverse"] : []),
            "--recount",
            "--whitespace=nowarn",
            "-",
          ],
          patch,
        );
        return true;
      }
    }
    return false;
  }
  private async mutateCommit(
    id: string,
    o: GitToolsOperation,
    current: GitToolsSnapshot,
    run: (args: string[], input?: string) => Promise<string>,
  ): Promise<boolean> {
    switch (o.kind) {
      case "commit":
        if (current.inProgress && current.inProgress !== "merge")
          throw new GitToolsError("GIT_TOOLS_CONTINUE_REQUIRED");
        if (!current.stagedCount && !o.amend) throw new GitToolsError("GIT_TOOLS_NOTHING_STAGED");
        if (o.amend && current.inProgress)
          throw new GitToolsError("GIT_TOOLS_OPERATION_IN_PROGRESS");
        await this.admitCommitPaths(id, current);
        await run(
          ["commit", ...(o.amend ? ["--amend"] : []), "--file=-"],
          o.summary + (o.body ? "\n\n" + o.body : "") + "\n",
        );
        return true;
    }
    return false;
  }
  private async mutateNamedRefs(
    o: GitToolsOperation,
    current: GitToolsSnapshot,
    run: (args: string[], input?: string) => Promise<string>,
  ): Promise<boolean> {
    switch (o.kind) {
      case "branchCreate":
        await run(["branch", "--no-track", "--", o.name, o.startPoint ?? "HEAD"]);
        return true;
      case "branchRename":
        await run(["branch", "-m", "--", o.name, o.newName]);
        return true;
      case "branchDelete":
        if (o.force && !o.confirm) throw new GitToolsError("GIT_TOOLS_CONFIRM_REQUIRED");
        await run(["branch", o.force ? "-D" : "-d", "--", o.name]);
        return true;
      case "tagCreate":
        await run(
          ["tag", ...(o.message ? ["-a", "--file=-"] : []), "--", o.name, o.ref ?? "HEAD"],
          o.message,
        );
        return true;
      case "tagDelete":
        await run(["tag", "-d", "--", o.name]);
        return true;
      case "reflogRestore":
        if (!current.reflog.some((r) => r.oid === o.oid))
          throw new GitToolsError("GIT_TOOLS_REFLOG_ENTRY_UNAVAILABLE");
        await run(["branch", "--no-track", "--", o.branch, o.oid]);
        return true;
    }
    return false;
  }
  private async mutateRemote(
    o: GitToolsOperation,
    run: (args: string[], input?: string) => Promise<string>,
  ): Promise<boolean> {
    switch (o.kind) {
      case "fetch":
        await run([
          "fetch",
          "--no-recurse-submodules",
          ...(o.prune ? ["--prune"] : []),
          "--",
          o.remote ?? "origin",
        ]);
        return true;
      case "remoteAdd":
        await run(["remote", "add", "--", o.name, o.url]);
        return true;
      case "remoteSet":
        await run(["remote", "set-url", "--", o.name, o.url]);
        return true;
      case "remoteRemove":
        await run(["remote", "remove", "--", o.name]);
        return true;
    }
    return false;
  }
  private async mutateCompound(
    cwd: string,
    o: GitToolsOperation,
    current: GitToolsSnapshot,
    run: (args: string[], input?: string) => Promise<string>,
    clean: () => void,
    compound: (operation: CompoundOperation) => Promise<void>,
  ): Promise<boolean> {
    switch (o.kind) {
      case "merge":
        clean();
        await compound(o);
        await run(["merge", "--no-edit", "--", o.ref]);
        return true;
      case "rebase":
        clean();
        await compound(o);
        await run(["rebase", "--", o.ref]);
        return true;
      case "cherryPick":
      case "revert": {
        clean();
        const commit = (
          await this.command(cwd, ["rev-parse", "--verify", `${o.ref}^{commit}`])
        ).trim();
        const parents = (
          await this.command(cwd, ["rev-list", "--parents", "-n", "1", commit, "--"])
        )
          .trim()
          .split(" ")
          .slice(1);
        if (parents.length > 1 && !o.mainline)
          throw new GitToolsError("GIT_TOOLS_MAINLINE_REQUIRED");
        if (o.mainline && (parents.length < 2 || o.mainline > parents.length))
          throw new GitToolsError("GIT_TOOLS_INVALID_MAINLINE");
        await compound(o);
        await run([
          o.kind === "cherryPick" ? "cherry-pick" : "revert",
          ...(o.kind === "revert" ? ["--no-edit"] : []),
          ...(o.mainline ? ["--mainline", String(o.mainline)] : []),
          "--",
          commit,
        ]);
        return true;
      }
      case "continue":
      case "abort":
        if (current.inProgress !== o.operation)
          throw new GitToolsError("GIT_TOOLS_NO_MATCHING_OPERATION");
        if (o.kind === "continue" && current.files.some((file) => file.conflict))
          throw new GitToolsError("GIT_TOOLS_UNRESOLVED_CONFLICTS");
        await compound(o);
        await run([o.operation, o.kind === "continue" ? "--continue" : "--abort"]);
        return true;
      case "reset":
        await compound(o);
        await run(["reset", `--${o.mode}`, o.ref, "--"]);
        return true;
    }
    return false;
  }
  private async mutateStash(
    id: string,
    cwd: string,
    o: GitToolsOperation,
    current: GitToolsSnapshot,
    run: (args: string[], input?: string) => Promise<string>,
  ): Promise<boolean> {
    switch (o.kind) {
      case "stashCreate":
        await this.guardStashPaths(id, cwd, o, current);
        await run([
          "stash",
          "push",
          ...(o.includeUntracked ? ["--include-untracked"] : []),
          ...(o.message ? ["--message", o.message] : []),
          "--",
        ]);
        return true;
      case "stashApply":
      case "stashPop":
      case "stashDrop": {
        if (current.stashes.find((s) => s.index === o.index)?.oid !== o.oid)
          throw new GitToolsError("GIT_TOOLS_STALE_STASH");
        if (o.kind !== "stashDrop") await this.guardStashPaths(id, cwd, o, current);
        await run(["stash", this.stashVerb(o.kind), `stash@{${o.index}}`]);
        return true;
      }
    }
    return false;
  }

  private snapshotFiles(status: string): GitToolsSnapshot["files"] {
    const records = status.split("\0");
    const files: GitToolsSnapshot["files"] = [];
    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      if (!record) continue;
      const x = record[0]!,
        y = record[1]!;
      const originalPath =
        x === "R" || x === "C" || y === "R" || y === "C" ? records[++i] : undefined;
      files.push({
        path: record.slice(3),
        originalPath,
        indexStatus: x,
        workingStatus: y,
        conflict: ["DD", "AU", "UD", "UA", "DU", "AA", "UU"].includes(x + y),
      });
    }

    return files;
  }
  private snapshotRefs(cwd: string, refs: string) {
    const branches: GitToolsSnapshot["branches"] = [],
      tags: GitToolsSnapshot["tags"] = [];
    for (const line of refs.trim().split("\n").filter(Boolean)) {
      const [name, oid, current, worktree] = line.split("\0");
      if (name!.startsWith("refs/tags/")) tags.push({ name: name!.slice(10), oid: oid! });
      else
        branches.push({
          name: name!.replace(/^refs\/(heads|remotes)\//, ""),
          oid: oid!,
          current: current === "*",
          remote: name!.startsWith("refs/remotes/"),
          checkedOutElsewhere: !!worktree && path.relative(cwd, path.resolve(worktree)) !== "",
        });
    }

    return { branches, tags };
  }
  private snapshotRemotes(remoteText: string) {
    const remoteMap = new Map<string, GitToolsSnapshot["remotes"][number]>();
    for (const line of remoteText.split("\n")) {
      const match = /^([^\t]+)\t(.*) \((fetch|push)\)$/.exec(line);
      if (!match) continue;
      const [, name, url, direction] = match;
      const remote = remoteMap.get(name!) ?? { name: name!, fetchUrl: "", pushUrl: "" };
      if (direction === "fetch") remote.fetchUrl = redactRemote(url!);
      else remote.pushUrl = redactRemote(url!);
      remoteMap.set(name!, remote);
    }
    const remotes = [...remoteMap.values()];

    return remotes;
  }
  private async snapshotWorking(cwd: string, files: GitToolsSnapshot["files"]) {
    const working: string[] = [];
    const workingPaths = new Map<string, string[]>();
    const fingerprints = new Map<string, string>();
    const regularFiles: string[] = [];
    for (const file of files) {
      const components = [JSON.stringify(file)];
      workingPaths.set(file.path, components);
      // Pin content, index blob IDs and modes without serializing global patches.
      await this.safePath(cwd, file.path);
      const absolute = path.join(cwd, file.path);
      try {
        const stat = await lstat(absolute);
        fingerprints.set(file.path, `${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.ino}`);
        working.push(`${file.path}\0${stat.mode}`);
        components.push(String(stat.mode));
        if (stat.isSymbolicLink()) {
          const target = hash(await readlink(absolute));
          working.push(target);
          components.push(target);
        } else if (stat.isFile()) regularFiles.push(file.path);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") {
          working.push(`${file.path}\0deleted`);
          components.push("deleted");
        } else throw new GitToolsError("GIT_TOOLS_PATH_UNAVAILABLE");
      }
    }
    for (let offset = 0; offset < regularFiles.length; offset += 200) {
      const content = await this.command(cwd, [
        "hash-object",
        "--no-filters",
        "--",
        ...regularFiles.slice(offset, offset + 200),
      ]);
      working.push(content);
      const fileHashes = content.trimEnd().split("\n");
      const selected = regularFiles.slice(offset, offset + 200);
      if (fileHashes.length !== selected.length)
        throw new GitToolsError("GIT_TOOLS_INVALID_READ_RESULT");
      selected.forEach((relative, i) => workingPaths.get(relative)!.push(fileHashes[i]!));
    }

    return { working, workingPaths, fingerprints };
  }
  private async canonicalGitPlacement(
    cwd: string,
    repositoryRoot: string,
    metadataRoot: string,
    gitDir: string,
  ) {
    const canonicalGitDir = await realpath(gitDir);
    if (path.relative(metadataRoot, canonicalGitDir) === "") {
      if (path.relative(repositoryRoot, cwd) !== "")
        throw new GitToolsError("GIT_TOOLS_ROOT_REQUIRED");
    } else {
      const placement = path.relative(metadataRoot, canonicalGitDir).split(path.sep);
      if (placement.length !== 2 || placement[0] !== "worktrees")
        throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
      const backPointer = path.join(canonicalGitDir, "gitdir");
      const stat = await lstat(backPointer);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4096)
        throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
      const registeredGitFile = path.join(cwd, ".git");
      if (
        path.relative(
          registeredGitFile,
          path.resolve(canonicalGitDir, (await readFile(backPointer, "utf8")).trim()),
        ) !== ""
      )
        throw new GitToolsError("GIT_TOOLS_METADATA_DENIED");
    }

    return canonicalGitDir;
  }
  private async readQuery(
    context: { workspaceId: string; cwd: string; sourceGeneration: string },
    current: { cwd: string; common: string; gitDir: string },
    before: GitToolsSnapshot,
    query: GitToolsQuery,
  ) {
    const id = context.workspaceId,
      cwd = context.cwd;
    if (this.isRemotePolicyQuery(query))
      return this.readRemotePolicyQuery(
        { ...context, ...current, head: before.head, stateToken: before.stateToken },
        query,
      );
    switch (query.kind) {
      case "history":
        return await this.repositoryReads.history(context, query);
      case "blame":
        return await this.repositoryReads.blame(context, query);
      case "compare":
        return await this.repositoryReads.compare(context, query);
      case "compareDiff":
        return await this.repositoryReads.compareDiff(context, query);
      case "commitFiles":
        return await this.commitDetails.list(context, query);
      case "commitFileDiff":
        return await this.commitDetails.diff(context, query);
      case "stashDetails":
        return await this.stashDetails.details(context, query);
      case "stashFileDiff":
        return await this.stashDetails.diff(context, query);
      case "stashRecoveryCandidates":
        return await this.stashRecovery.read(context, query);
      case "refsDetails":
        return await this.refDetails.details({ ...context, head: before.head }, query);
      case "reflogDetails":
        return await this.refDetails.reflog({ ...context, head: before.head }, query);
      case "worktreesDetails": {
        const selected = await this.captureWorktreeContext({ ...context, ...current });
        const page = await this.worktreeDetails.details(selected, query);
        this.worktreeReadContexts.set(page, selected);
        return page;
      }
      case "submodulesDetails": {
        const selected = await this.captureSubmoduleContext({
          ...context,
          ...current,
          head: before.head,
        });
        const page = await this.submodules.details.details(selected, query);
        this.submoduleReadContexts.set(page, selected);
        return page;
      }
      case "repositorySettings":
        return await this.readRepositorySettings({ ...context, ...current, head: before.head });
      case "remotePublicationPreview":
        return await this.remotePublication.preview(
          { ...context, ...current, head: before.head, stateToken: before.stateToken },
          query,
        );
      case "replayPreview":
        return await this.requireReplayRuntime().preview(
          { ...current, workspaceId: id, stateToken: before.stateToken },
          query,
        );
      case "replayInspect":
        return await this.requireReplayRuntime().inspect(
          { ...current, workspaceId: id, stateToken: before.stateToken },
          query.planId,
        );
      case "conflictVersions":
        return await this.conflictVersions.read(
          {
            workspaceId: id,
            cwd,
            stateToken: before.stateToken,
            operation: before.inProgress,
          },
          query.path,
        );
    }
  }
  private requireReplayRuntime() {
    if (!this.replayRuntime) throw new GitToolsError("GIT_TOOLS_REPLAY_UNAVAILABLE");
    return this.replayRuntime;
  }

  private async confirmProjectPolicyRead(
    query: GitToolsQuery,
    id: string,
    result: NonNullable<Awaited<ReturnType<GitToolsService["readWithProjectPolicy"]>>>,
  ) {
    if (query.kind !== "projectGitPolicy" || !("entries" in result)) return;
    await this.admitProjectPolicy(query, id);
    const selected = this.policyReadProofs.get(result as GitToolsProjectGitPolicy);
    if (!selected) throw new GitToolsError("GIT_TOOLS_PROJECT_POLICY_STALE");
    (await this.projectPolicy().confirm(id, selected))();
  }

  private async readWithProjectPolicy(
    context: { workspaceId: string; cwd: string; sourceGeneration: string },
    current: { cwd: string; common: string; gitDir: string },
    before: GitToolsSnapshot,
    query: GitToolsQuery,
  ) {
    if (query.kind !== "projectGitPolicy") return this.readQuery(context, current, before, query);
    const selected = await this.projectPolicy().read(context.workspaceId);
    this.policyReadProofs.set(selected.page, selected);
    return selected.page;
  }

  private assertSubmoduleRead(
    query: GitToolsQuery,
    result: NonNullable<Awaited<ReturnType<GitToolsService["readWithProjectPolicy"]>>>,
  ) {
    if (query.kind === "submodulesDetails" && "modulesToken" in result)
      this.assertSubmoduleResult(result);
  }
  private readOutgoingPaths(
    query: GitToolsQuery,
    result: NonNullable<Awaited<ReturnType<GitToolsService["readWithProjectPolicy"]>>>,
  ) {
    const paths: string[] = [];
    if ("path" in query) {
      if (query.path) paths.push(query.path);
    } else if ((query.kind === "compare" || query.kind === "commitFiles") && "files" in result) {
      for (const file of result.files) {
        paths.push(file.path);
        if (file.originalPath) paths.push(file.originalPath);
      }
    } else if (query.kind === "stashDetails" && "components" in result) {
      for (const component of result.components)
        for (const file of component.files) {
          paths.push(file.path);
          if (file.originalPath) paths.push(file.originalPath);
        }
    }
    if ("originalPath" in result && result.originalPath) paths.push(result.originalPath);
    return paths;
  }
  private async readExtended(
    id: string,
    current: { cwd: string; common: string; gitDir: string },
    query: GitToolsQuery,
  ) {
    const cwd = current.cwd;
    const before = await this.snapshot(id, cwd, query.kind === "submodulesDetails");
    const context = { workspaceId: id, cwd, sourceGeneration: before.stateToken };
    let result;
    try {
      result = await this.readWithProjectPolicy(context, current, before, query);
    } catch (error) {
      if (error instanceof GitToolsError) throw error;
      const code =
        error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)
          ? error.message
          : "GIT_TOOLS_INVALID_READ_RESULT";
      throw new GitToolsError(code);
    }
    const after = await this.snapshot(id, cwd, query.kind === "submodulesDetails");
    if (before.stateToken !== after.stateToken) throw new GitToolsError("GIT_TOOLS_STALE_READ");
    if (!result) throw new GitToolsError("GIT_TOOLS_INVALID_READ_RESULT");
    await this.confirmReadSource(context, current, before, query, result);
    const outgoingPaths = this.readOutgoingPaths(query, result);
    for (const p of outgoingPaths) {
      if (!p) continue;
      await this.safePath(cwd, p);
      const authorizePath =
        query.kind === "conflictVersions" ||
        query.kind === "stashDetails" ||
        query.kind === "stashFileDiff"
          ? (this.ports.authorizeHistoricalPath ?? this.ports.authorizePath)
          : this.ports.authorizePath;
      if (authorizePath && !(await authorizePath(id, p, false)))
        throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
    }
    await this.authority(id, false);
    if (this.isRemotePolicyQuery(query) && "destinationIdentity" in result)
      await this.confirmRemotePolicyRead(
        { ...context, ...current, head: before.head, stateToken: before.stateToken },
        result as
          | GitToolsRemoteProtection
          | GitToolsRemoteTagProtection
          | GitToolsRemoteTagDeletion
          | GitToolsRemoteBranchDeletion
          | GitToolsRemoteBranchCleanup,
      );
    if (query.kind === "remotePublicationPreview" && "reviewToken" in result && "action" in result)
      await this.confirmRemoteRetainedRead(
        { ...context, ...current, head: before.head, stateToken: before.stateToken },
        result,
      );
    await this.confirmProjectPolicyRead(query, id, result);
    this.assertSubmoduleRead(query, result);
    return result;
  }

  private async recoverStash(
    id: string,
    cwd: string,
    current: GitToolsSnapshot,
    operation: Extract<GitToolsOperation, { kind: "stashRecover" }>,
  ) {
    let stashRecovery: GitToolsStashRecovery | undefined;
    const context = { workspaceId: id, cwd, sourceGeneration: current.stateToken };
    const selected = await this.stashRecovery.select(
      context,
      operation.candidateId,
      operation.scanToken,
    );
    const membership = await this.stashDetails.membership(context, selected.oid);
    if (membership.kind !== "absent")
      stashRecovery = { oid: selected.oid, membership, effect: "already-listed" };
    else {
      await this.authority(id, true);
      const fresh = await this.snapshot(id, cwd);
      if (fresh.head !== current.head || fresh.stateToken !== current.stateToken)
        throw new GitToolsError("GIT_TOOLS_STALE_STATE");
      await this.stashRecovery.select(context, operation.candidateId, operation.scanToken);
      await this.authority(id, true);
      try {
        await this.command(
          cwd,
          ["stash", "store", "--message", "Recovered stash", "--", selected.oid],
          undefined,
          undefined,
          false,
          false,
        );
      } catch (error) {
        if (
          error instanceof GitToolsError &&
          ["GIT_TOOLS_COMMAND_FAILED", "GIT_TOOLS_OUTPUT_LIMIT"].includes(error.code)
        )
          throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
        throw error;
      }
      try {
        const recovered = await this.stashDetails.membership(context, selected.oid);
        if (recovered.kind === "absent")
          throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
        const facts = await this.stashDetails.facts(context, selected.oid);
        if (facts.oid !== selected.oid)
          throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
        stashRecovery = GitToolsStashRecoverySchema.parse({
          oid: selected.oid,
          membership: recovered,
          effect: "stored",
        });
      } catch {
        throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
      }
    }

    return stashRecovery;
  }
  private async mutateManaged(
    id: string,
    cwd: string,
    currentRepository: { cwd: string; common: string; gitDir: string },
    current: GitToolsSnapshot,
    operation: GitToolsOperation,
    localGuards: Awaited<ReturnType<GitToolsService["localBranchGuards"]>>,
  ) {
    const replayContext = {
      ...currentRepository,
      workspaceId: id,
      stateToken: current.stateToken,
    };
    if (
      this.replayRuntime &&
      (operation.kind === "continue" || operation.kind === "abort") &&
      (await this.replayRuntime.ownsSequencer(replayContext))
    )
      throw new GitToolsError("GIT_TOOLS_MANAGED_REPLAY_REQUIRED");
    if (
      this.replayRuntime &&
      (operation.kind === "stage" ||
        operation.kind === "unstage" ||
        operation.kind === "stageHunks" ||
        operation.kind === "unstageHunks" ||
        operation.kind === "stageLines" ||
        operation.kind === "unstageLines")
    ) {
      const paths =
        operation.kind === "stage" || operation.kind === "unstage"
          ? operation.paths
          : [operation.path];
      await this.replayRuntime.withAuthorizedIndexChange(replayContext, paths, () =>
        this.mutate(id, cwd, operation, current),
      );
    } else await this.mutate(id, cwd, operation, current, localGuards);
  }
  private async executeReplay(
    id: string,
    currentRepository: { cwd: string; common: string; gitDir: string },
    current: GitToolsSnapshot,
    operation: GitToolsOperation,
  ) {
    if (!this.replayRuntime) throw new GitToolsError("GIT_TOOLS_REPLAY_UNAVAILABLE");
    // The discriminant guard preserves the shared allowlist; no command escape hatch.
    if (
      operation.kind === "replayPlanSave" ||
      operation.kind === "replayStart" ||
      operation.kind === "replayContinue" ||
      operation.kind === "replaySkip" ||
      operation.kind === "replayKeepEmpty" ||
      operation.kind === "replayEditCommit" ||
      operation.kind === "replayAbort" ||
      operation.kind === "replayDiscard"
    )
      return await this.replayRuntime.execute(
        { ...currentRepository, workspaceId: id, stateToken: current.stateToken },
        operation,
      );
  }
  private assertRefOnlyPreservation(current: GitToolsSnapshot, snapshot: GitToolsSnapshot) {
    const before = this.snapshotContent.get(current),
      after = this.snapshotContent.get(snapshot);
    if (
      !before ||
      !after ||
      current.head !== snapshot.head ||
      before.index !== after.index ||
      before.working !== after.working
    )
      throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
  }
  private assertStashProjection(
    current: GitToolsSnapshot,
    snapshot: GitToolsSnapshot,
    stashRecovery: GitToolsStashRecovery,
  ) {
    const originalContent = this.snapshotContent.get(current),
      finalContent = this.snapshotContent.get(snapshot);
    if (
      !originalContent ||
      !finalContent ||
      snapshot.head !== current.head ||
      originalContent.index !== finalContent.index ||
      originalContent.working !== finalContent.working
    )
      throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
    const observed = snapshot.stashes
      .filter((entry) => entry.oid === stashRecovery.oid)
      .map((entry) => entry.index);
    const projected = this.stashMembershipIndices(stashRecovery);
    if (
      observed.length !== projected.length ||
      projected.some((index) => !observed.includes(index))
    )
      throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
  }
  private async confirmSubmoduleOutcome(
    id: string,
    currentRepository: { cwd: string; common: string; gitDir: string },
    current: GitToolsSnapshot,
    snapshot: GitToolsSnapshot,
    changedSubmodulePath: string | undefined,
    confirmSubmoduleDelivery: (context: SubmoduleContext) => Promise<GitToolsSubmodulesDetails>,
  ) {
    try {
      const beforeContent = this.snapshotContent.get(current),
        afterContent = this.snapshotContent.get(snapshot);
      if (
        !beforeContent ||
        !afterContent ||
        current.head !== snapshot.head ||
        beforeContent.index !== afterContent.index ||
        JSON.stringify(
          [...beforeContent.paths].filter(([relative]) => relative !== changedSubmodulePath).sort(),
        ) !==
          JSON.stringify(
            [...afterContent.paths]
              .filter(([relative]) => relative !== changedSubmodulePath)
              .sort(),
          )
      )
        throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
      return await confirmSubmoduleDelivery({
        ...currentRepository,
        workspaceId: id,
        head: snapshot.head,
        sourceGeneration: snapshot.stateToken,
      });
    } catch {
      throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
    }
  }
  private stashMembershipIndices(recovery: GitToolsStashRecovery): number[] {
    if (recovery.membership.kind === "listed") return [recovery.membership.index];
    if (recovery.membership.kind === "ambiguous") return recovery.membership.indices;
    return [];
  }

  private commandEnvironment(
    cwd: string,
    args: string[],
    discovery: boolean,
    editorEnvironment?: Readonly<NodeJS.ProcessEnv>,
    canonicalAncestry = false,
  ) {
    const context = discovery ? undefined : this.repositoryContext.getStore();
    const submodules = this.submoduleInspection.getStore();
    return {
      GIT_DIR: undefined,
      GIT_COMMON_DIR: undefined,
      GIT_WORK_TREE: undefined,
      GIT_INDEX_FILE: undefined,
      GIT_OBJECT_DIRECTORY: undefined,
      GIT_ALTERNATE_OBJECT_DIRECTORIES: undefined,
      GIT_CONFIG_PARAMETERS: undefined,
      GIT_CONFIG_COUNT: undefined,
      GIT_NAMESPACE: undefined,
      ...(canonicalAncestry
        ? {
            GIT_GRAFT_FILE: process.platform === "win32" ? "NUL" : "/dev/null",
            GIT_SHALLOW_FILE: process.platform === "win32" ? "NUL" : "/dev/null",
          }
        : {}),
      ...(this.settingsInspection.getStore() ? { GIT_OPTIONAL_LOCKS: "0" } : {}),
      ...(submodules ? { GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1" } : {}),
      ...(this.lfsInspection.getStore()
        ? {
            GIT_NO_REPLACE_OBJECTS: "1",
            GIT_NO_LAZY_FETCH: "1",
            GIT_ATTR_NOSYSTEM: "1",
            GIT_ATTR_SOURCE: undefined,
          }
        : {}),
      GIT_TERMINAL_PROMPT: "0",
      GIT_EDITOR: "true",
      GIT_SEQUENCE_EDITOR: "true",
      // Stash has no caller pathspecs. Its internal clean uses Git-generated
      // wildcard pathspecs; forcing literal mode prevents untracked cleanup.
      GIT_LITERAL_PATHSPECS: args[0] === "stash" ? undefined : "1",
      ...(editorEnvironment
        ? Object.fromEntries(
            Object.entries(editorEnvironment).filter(([key]) =>
              [
                "GIT_EDITOR",
                "GIT_SEQUENCE_EDITOR",
                "LYRE_REPLAY_EDITOR_DIRECTORY",
                "LYRE_REPLAY_EDITOR_NONCE",
                "LYRE_REPLAY_EDITOR_DIGEST",
              ].includes(key),
            ),
          )
        : {}),
      ...(context && context.cwd === cwd
        ? {
            GIT_DIR: context.gitDir,
            GIT_COMMON_DIR: context.common,
            GIT_WORK_TREE: context.cwd,
            GIT_INDEX_FILE: path.join(context.gitDir, "index"),
            GIT_OBJECT_DIRECTORY: path.join(context.common, "objects"),
          }
        : {}),
    };
  }
  private commandFailure() {
    if (this.networkContext.getStore()?.aborted)
      return new GitToolsError("GIT_TOOLS_OWNER_REQUIRED");
    if (this.lifetime.signal.aborted) return new GitToolsError("GIT_TOOLS_DENIED");
    return new GitToolsError("GIT_TOOLS_COMMAND_FAILED");
  }
  private async mutationFailure(
    cwd: string,
    operation: GitToolsOperation,
    e: unknown,
  ): Promise<"conflicts"> {
    if (
      e instanceof Error &&
      !(e instanceof GitToolsError) &&
      /^GIT_TOOLS_[A-Z_]+$/.test(e.message)
    )
      throw new GitToolsError(e.message);
    if (
      e instanceof GitToolsError &&
      e.code === "GIT_TOOLS_COMMAND_FAILED" &&
      ["merge", "rebase", "cherryPick", "revert", "continue", "stashApply", "stashPop"].includes(
        operation.kind,
      ) &&
      (await this.command(cwd, ["diff", "--name-only", "--diff-filter=U", "-z"])).length
    )
      return "conflicts";
    else throw e;
  }
  private isRefOnlyOperation(operation: GitToolsOperation) {
    return (
      operation.kind === "branchTrackingSet" ||
      operation.kind === "branchTrackingClear" ||
      operation.kind === "worktreeLock" ||
      operation.kind === "worktreeUnlock"
    );
  }
  private isPublicationOperation(
    operation: GitToolsOperation,
  ): operation is Extract<GitToolsOperation, { kind: "tagPublish" | "remoteBranchDelete" }> {
    return operation.kind === "tagPublish" || operation.kind === "remoteBranchDelete";
  }
  private async admitEffectDelivery(id: string, confirmSubmoduleDelivery: boolean) {
    try {
      await this.authority(id, true);
    } catch (error) {
      if (confirmSubmoduleDelivery)
        throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
      throw error;
    }
  }
  private async discardSelectedFile(
    current: GitToolsSnapshot,
    relative: string,
    diff: GitToolsDiff,
    run: (args: string[], input?: string) => Promise<string>,
  ) {
    const file = current.files.find((f) => f.path === relative);
    if (!file || (!diff.text && file.indexStatus !== "?"))
      throw new GitToolsError("GIT_TOOLS_FILE_SELECTION_REQUIRED");
    if (file.indexStatus === "?") await run(["clean", "-f", "--", relative]);
    else await run(["restore", "--worktree", "--", relative]);
  }
  private assertHunkDiffSupported(text: string) {
    if (
      /^(deleted file mode|old mode|new mode|GIT binary patch)/m.test(text) ||
      text.includes("Binary files")
    )
      throw new GitToolsError("GIT_TOOLS_HUNK_UNSUPPORTED");
    if (/^new file mode /m.test(text) && !/^new file mode 100(?:644|755)$/m.test(text))
      throw new GitToolsError("GIT_TOOLS_HUNK_UNSUPPORTED");
  }
  private async admitCommitPaths(id: string, current: GitToolsSnapshot) {
    if (this.ports.authorizePath)
      for (const file of current.files.filter(
        (f) => f.indexStatus !== " " && f.indexStatus !== "?",
      )) {
        for (const p of [file.path, ...(file.originalPath ? [file.originalPath] : [])])
          if (!(await this.ports.authorizePath(id, p, true)))
            throw new GitToolsError("GIT_TOOLS_PATH_DENIED");
      }
  }
  private stashVerb(kind: "stashApply" | "stashPop" | "stashDrop") {
    if (kind === "stashApply") return "apply";
    if (kind === "stashPop") return "pop";
    return "drop";
  }
  private async confirmReadSource(
    context: { workspaceId: string; cwd: string; sourceGeneration: string },
    current: { cwd: string; common: string; gitDir: string },
    before: GitToolsSnapshot,
    query: GitToolsQuery,
    result: NonNullable<Awaited<ReturnType<GitToolsService["readWithProjectPolicy"]>>>,
  ) {
    if (query.kind === "remotePublicationPreview" && "action" in result)
      await this.confirmRemoteRead(
        { ...context, ...current, head: before.head, stateToken: before.stateToken },
        result,
      );
    if (query.kind === "repositorySettings" && "settingsToken" in result) {
      await this.confirmSettingsRead({ ...context, ...current, head: before.head }, result);
    }
    if (query.kind === "stashRecoveryCandidates" && "scanToken" in result)
      await this.stashRecovery.assertPageSource(context, result);
    if (query.kind === "submodulesDetails" && "modulesToken" in result) {
      try {
        const selected = this.submoduleReadContexts.get(result);
        if (!selected) throw new GitToolsError("GIT_TOOLS_SUBMODULE_STALE_SELECTION");
        await this.submodules.details.confirmReadDelivery(selected, result.modulesToken);
      } catch (error) {
        if (error instanceof GitToolsError) throw error;
        throw new GitToolsError(
          error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)
            ? error.message
            : "GIT_TOOLS_INVALID_READ_RESULT",
        );
      }
    }
    if (query.kind === "worktreesDetails" && "worktreesToken" in result)
      await this.confirmWorktreeRead(context.workspaceId, result);
  }
  private async confirmWorktreeRead(workspaceId: string, page: GitToolsWorktreesDetails) {
    try {
      const selected = this.worktreeReadContexts.get(page);
      if (!selected) throw new GitToolsError("GIT_TOOLS_STALE_WORKTREES");
      await this.worktreeDetails.confirmReadDelivery(selected, page.worktreesToken);
      this.worktreeDetails.confirmDelivery(workspaceId, page);
    } catch (error) {
      if (error instanceof GitToolsError) throw error;
      throw new GitToolsError(
        error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)
          ? error.message
          : "GIT_TOOLS_INVALID_READ_RESULT",
      );
    }
  }

  private async confirmSettingsRead(
    context: RepositorySettingsContext,
    page: GitToolsRepositorySettings,
  ) {
    try {
      const retained = this.settingsReadContexts.get(page);
      if (
        !retained ||
        retained.workspaceId !== context.workspaceId ||
        retained.cwd !== context.cwd ||
        retained.common !== context.common ||
        retained.gitDir !== context.gitDir ||
        retained.head !== context.head ||
        retained.sourceGeneration !== context.sourceGeneration
      )
        throw new GitToolsError("GIT_TOOLS_SETTINGS_STALE");
      await this.settingsMetadata(context, false);
      await this.settings.confirmDelivery(retained, page);
      await this.settings.confirmRetainedDelivery(retained, page);
    } catch (error) {
      if (error instanceof GitToolsError) throw error;
      throw new GitToolsError(
        error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)
          ? error.message
          : "GIT_TOOLS_INVALID_READ_RESULT",
      );
    }
  }

  private childCapableRead(args: string[]) {
    let verbIndex = 0;
    while (["--no-lazy-fetch", "--no-replace-objects"].includes(args[verbIndex] ?? "")) verbIndex++;
    return args[verbIndex] === "status" || args[verbIndex] === "diff";
  }

  private async confirmRemotePolicyRead(
    context: RemotePublicationContext,
    page:
      | GitToolsRemoteProtection
      | GitToolsRemoteBranchDeletion
      | GitToolsRemoteBranchCleanup
      | GitToolsRemoteTagProtection
      | GitToolsRemoteTagDeletion,
  ) {
    if (
      "purpose" in page &&
      (page.purpose === "remote-tag-protection" || page.purpose === "remote-tag-deletion")
    ) {
      const assertCurrent =
        page.purpose === "remote-tag-protection"
          ? await this.remoteTagProtection.confirmAdvertisedRead(context, page)
          : await this.remoteTagDeletion.confirmAdvertisedRead(context, page);
      this.remoteTagDelivery.set(page, { workspaceId: context.workspaceId, assertCurrent });
      return;
    }
    if ("purpose" in page && page.purpose === "remote-branch-cleanup")
      return this.remoteBranchCleanup.confirmRead(context, page);
    if ("purpose" in page && page.purpose === "remote-branch-deletion")
      return this.remoteBranchDeletion.confirmRead(context, page);
    return this.remoteProtection.confirmRead(context, page);
  }

  private readRemotePolicyQuery(
    context: RemotePublicationContext,
    query: Extract<
      GitToolsQuery,
      {
        kind:
          | "remoteProtectionPreview"
          | "remoteTagProtectionPreview"
          | "remoteTagDeletionPreview"
          | "remoteBranchDeletionPreview"
          | "remoteBranchCleanupPreview";
      }
    >,
  ) {
    if (query.kind === "remoteTagProtectionPreview")
      return this.remoteTagProtection.preview(context, query);
    if (query.kind === "remoteTagDeletionPreview")
      return this.remoteTagDeletion.preview(context, query);
    if (query.kind === "remoteBranchCleanupPreview")
      return this.remoteBranchCleanup.preview(context, query);
    if (query.kind === "remoteBranchDeletionPreview")
      return this.remoteBranchDeletion.preview(context, query);
    return this.remoteProtection.preview(context, query);
  }

  private isRemotePolicyQuery(query: GitToolsQuery): query is Extract<
    GitToolsQuery,
    {
      kind:
        | "remoteProtectionPreview"
        | "remoteTagProtectionPreview"
        | "remoteTagDeletionPreview"
        | "remoteBranchDeletionPreview"
        | "remoteBranchCleanupPreview";
    }
  > {
    return (
      query.kind === "remoteProtectionPreview" ||
      query.kind === "remoteTagProtectionPreview" ||
      query.kind === "remoteTagDeletionPreview" ||
      query.kind === "remoteBranchDeletionPreview" ||
      query.kind === "remoteBranchCleanupPreview"
    );
  }

  private executeRemotePolicyDecision(
    context: RemotePublicationContext,
    current: GitToolsSnapshot,
    operation: Extract<
      GitToolsOperation,
      {
        kind:
          | "remoteProtectionSet"
          | "remoteTagProtectionSet"
          | "remoteBranchDeleteReviewed"
          | "remoteBranchCleanupDelete"
          | "remoteTagDeleteReviewed";
      }
    >,
  ) {
    if (
      operation.kind === "remoteBranchDeleteReviewed" ||
      operation.kind === "remoteTagDeleteReviewed" ||
      operation.kind === "remoteBranchCleanupDelete"
    )
      return this.executeReviewedBranchDeletion(context, current, operation);
    return this.executeProtectionDecision(context, current, operation);
  }

  private async executePolicyEffect<Result>(
    context: RemotePublicationContext,
    run: () => Promise<Result>,
  ): Promise<Result> {
    let result!: Result,
      failure: unknown,
      failed = false;
    try {
      result = await run();
    } catch (error) {
      failure = error;
      failed = true;
    }
    try {
      // This reviewed policy family must preserve uncertainty after a durable effect.
      // The ordinary operations retain their established best-effort refresh owner.
      await this.ports.invalidate(context.cwd);
    } catch {
      if (failed) throw failure;
      throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
    }
    if (failed) throw failure;
    return result;
  }

  private isRemotePolicyDecision(operation: GitToolsOperation): operation is Extract<
    GitToolsOperation,
    {
      kind:
        | "remoteProtectionSet"
        | "remoteTagProtectionSet"
        | "remoteBranchDeleteReviewed"
        | "remoteBranchCleanupDelete"
        | "remoteTagDeleteReviewed";
    }
  > {
    return (
      operation.kind === "remoteProtectionSet" ||
      operation.kind === "remoteTagProtectionSet" ||
      operation.kind === "remoteTagDeleteReviewed" ||
      operation.kind === "remoteBranchDeleteReviewed" ||
      operation.kind === "remoteBranchCleanupDelete"
    );
  }

  private async executeReviewedBranchDeletion(
    context: RemotePublicationContext,
    current: GitToolsSnapshot,
    operation: Extract<
      GitToolsOperation,
      {
        kind:
          | "remoteBranchDeleteReviewed"
          | "remoteBranchCleanupDelete"
          | "remoteTagDeleteReviewed";
      }
    >,
  ) {
    const effect = await this.executePolicyEffect(context, async () => {
      if (operation.kind === "remoteBranchCleanupDelete")
        return this.remoteBranchCleanup.execute(context, operation);
      if (operation.kind === "remoteTagDeleteReviewed")
        return this.remoteTagDeletion.execute(context, operation);
      return this.remoteBranchDeletion.execute(context, operation);
    });
    try {
      const snapshot = await this.snapshot(context.workspaceId, context.cwd);
      await this.admitEffectDelivery(context.workspaceId, true);
      if (snapshot.head !== current.head || snapshot.stateToken !== current.stateToken)
        throw new GitToolsError("GIT_TOOLS_STALE_STATE");
      await this.confirmRemoteOutcome(
        { context: effect.context, result: effect.publication },
        current,
        snapshot,
      );
      await effect.confirm();
      if (operation.kind === "remoteTagDeleteReviewed")
        this.remoteTagDelivery.set(snapshot, {
          workspaceId: context.workspaceId,
          assertCurrent: effect.assertCurrent,
        });
      const result = this.executionResult(
        snapshot,
        "completed",
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        effect.result.purpose === "remote-branch-deletion" ? effect.result : undefined,
        effect.result.purpose === "remote-branch-cleanup" ? effect.result : undefined,
      );
      return {
        ...result,
        ...(effect.result.purpose === "remote-tag-deletion"
          ? { remoteTagDeletion: effect.result }
          : {}),
      };
    } catch {
      throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
    }
  }

  private async executeProtectionDecision(
    context: RemotePublicationContext,
    current: GitToolsSnapshot,
    operation: Extract<
      GitToolsOperation,
      { kind: "remoteProtectionSet" | "remoteTagProtectionSet" }
    >,
  ) {
    const effect = await this.executePolicyEffect(context, () =>
      operation.kind === "remoteTagProtectionSet"
        ? this.remoteTagProtection.set(context, operation)
        : this.remoteProtection.set(context, operation),
    );
    try {
      const snapshot = await this.snapshot(context.workspaceId, context.cwd);
      await this.admitEffectDelivery(context.workspaceId, true);
      if (snapshot.head !== current.head || snapshot.stateToken !== current.stateToken)
        throw new GitToolsError("GIT_TOOLS_STALE_STATE");
      this.assertRefOnlyPreservation(current, snapshot);
      await effect.confirm();
      if (operation.kind === "remoteTagProtectionSet")
        this.remoteTagDelivery.set(snapshot, {
          workspaceId: context.workspaceId,
          assertCurrent: effect.assertCurrent,
        });
      const result = this.executionResult(
        snapshot,
        "completed",
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        "purpose" in effect.result ? undefined : effect.result,
      );
      return {
        ...result,
        ...("purpose" in effect.result ? { remoteTagProtection: effect.result } : {}),
      };
    } catch {
      throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
    }
  }

  private async remoteProtectionRequest<Result>(run: () => Promise<Result>): Promise<Result> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof GitToolsError) throw error;
      const code =
        error instanceof Error && /^GIT_TOOLS_[A-Z_]{1,100}$/u.test(error.message)
          ? error.message
          : "GIT_TOOLS_COMMAND_FAILED";
      throw new GitToolsError(code);
    }
  }

  private isWorktreeLockOperation(
    operation: GitToolsOperation,
  ): operation is Extract<GitToolsOperation, { kind: "worktreeLock" | "worktreeUnlock" }> {
    return operation.kind === "worktreeLock" || operation.kind === "worktreeUnlock";
  }

  private async initialExecutionSnapshot(
    id: string,
    cwd: string,
    operation: GitToolsOperation,
    expectedHead: string | null,
    expectedState: string,
  ) {
    await this.authority(id, true);
    const resolved = await this.ports.resolveWorkspace(id);
    if (!resolved || path.relative(cwd, await realpath(resolved.cwd)) !== "")
      throw new GitToolsError("GIT_TOOLS_WORKSPACE_CHANGED");
    const current = await this.snapshot(id, cwd, operation.kind === "submoduleCheckout");
    if (current.head !== expectedHead || current.stateToken !== expectedState)
      throw new GitToolsError("GIT_TOOLS_STALE_STATE");
    await this.authority(id, true);

    return current;
  }
  private executionResult(
    snapshot: GitToolsSnapshot,
    outcome: "completed" | "conflicts",
    replay: Awaited<ReturnType<ReplayRuntime["execute"]>> | undefined,
    stashRecovery: GitToolsStashRecovery | undefined,
    submodules: GitToolsSubmodulesDetails | undefined,
    repositorySettings: GitToolsRepositorySettings | undefined,
    remotePublication: GitToolsRemotePublicationResult | undefined,
    remoteProtection: GitToolsRemoteProtectionResult | undefined,
    remoteBranchDeletion?: GitToolsRemoteBranchDeletionResult,
    remoteBranchCleanup?: GitToolsRemoteBranchCleanupResult,
    projectGitPolicy?: GitToolsProjectGitPolicy,
  ) {
    return {
      snapshot,
      outcome,
      ...(replay ? { replay } : {}),
      ...(stashRecovery ? { stashRecovery } : {}),
      ...(submodules ? { submodules } : {}),
      ...(repositorySettings ? { repositorySettings } : {}),
      ...(remotePublication ? { remotePublication } : {}),
      ...(remoteProtection ? { remoteProtection } : {}),
      ...(remoteBranchDeletion ? { remoteBranchDeletion } : {}),
      ...(remoteBranchCleanup ? { remoteBranchCleanup } : {}),
      ...(projectGitPolicy ? { projectGitPolicy } : {}),
    };
  }
  private async confirmRemoteRead(
    context: RemotePublicationContext,
    page: GitToolsRemotePublication,
  ) {
    try {
      await this.settingsMetadata(context, false);
      await this.remotePublication.confirmReadDelivery(context, page);
      await this.remoteAuthority(context, false);
    } catch (error) {
      if (error instanceof GitToolsError) throw error;
      throw new GitToolsError(
        error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)
          ? error.message
          : "GIT_TOOLS_INVALID_READ_RESULT",
      );
    }
  }
  private async confirmRemoteOutcome(
    effect:
      | { context: RemotePublicationContext; result: GitToolsRemotePublicationResult }
      | undefined,
    before: GitToolsSnapshot,
    after: GitToolsSnapshot,
  ) {
    if (!effect) return undefined;
    try {
      this.assertRefOnlyPreservation(before, after);
      await this.remotePublication.confirmDelivery(effect.context, effect.result);
      await this.remotePublication.confirmRetainedDelivery(effect.context, effect.result);
      const retained = this.settingsPreservation.get(effect.context);
      if (!retained) throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
      await this.settingsPhysicalPreservation(effect.context, retained);
      await this.remoteAuthority(effect.context, true);
      return effect.result;
    } catch {
      throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
    }
  }

  private async confirmRemoteRetainedRead(
    context: RemotePublicationContext,
    page: GitToolsRemotePublication,
  ) {
    try {
      await this.remotePublication.confirmRetainedReadDelivery(context, page);
      await this.remoteAuthority(context, false);
    } catch (error) {
      if (error instanceof GitToolsError) throw error;
      throw new GitToolsError(
        error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)
          ? error.message
          : "GIT_TOOLS_INVALID_READ_RESULT",
      );
    }
  }

  private assertSettingsEffectDelivery(effect: { assertCurrent(): void } | undefined) {
    if (!effect) return;
    try {
      effect.assertCurrent();
    } catch {
      throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
    }
  }

  private async confirmSettingsOutcome(
    effect: { context: RepositorySettingsContext; page: GitToolsRepositorySettings } | undefined,
    snapshot: GitToolsSnapshot,
  ) {
    if (!effect) return undefined;
    const { context, page: original } = effect;
    try {
      if (snapshot.head !== context.head) throw new GitToolsError("GIT_TOOLS_STALE_STATE");
      await this.settings.confirmDelivery(context, original);
      // A config write can change status interpretation. Issue the next review for
      // the actual final snapshot, without pretending that its state token is unchanged.
      const deliveredContext = { ...context, sourceGeneration: snapshot.stateToken };
      const page = await this.settings.details(deliveredContext);
      const facts = (value: GitToolsRepositorySettings) =>
        JSON.stringify([
          value.rows,
          value.worktreeStatus,
          value.localIncludes,
          value.worktreeIncludes,
        ]);
      if (facts(page) !== facts(original)) throw new GitToolsError("GIT_TOOLS_STALE_STATE");
      await this.settings.confirmDelivery(deliveredContext, page);
      await this.settingsMetadata(context, true);
      await this.assertSettingsPreservation(context);
      await this.settings.confirmRetainedDelivery(deliveredContext, page);
      const retained = this.settingsPreservation.get(context);
      if (!retained) throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
      await this.settingsPhysicalPreservation(context, retained);
      await this.submoduleAuthority(context, true);
      return page;
    } catch {
      throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
    }
  }

  private async invalidateAfterOperation(cwd: string, operation: GitToolsOperation) {
    try {
      // Private plan persistence does not change Git, index or working files.
      // Its native result below still performs full source revalidation.
      if (operation.kind !== "replayPlanSave" && operation.kind !== "replayDiscard")
        await this.ports.invalidate(cwd);
    } catch {
      /* Authoritative result below owns success; refresh is best effort. */
    }
  }
  private readonly remoteTagProtection: RemoteProtection;

  private readonly remoteTagDeletion: RemoteBranchDeletion;

  private readonly remoteTagDelivery = new WeakMap<
    object,
    { workspaceId: string; assertCurrent(): void }
  >();

  confirmRemoteTagDelivery(workspaceId: string, value: object, write: boolean) {
    const proof = this.remoteTagDelivery.get(value);
    try {
      if (this.lifetime.signal.aborted || !proof || proof.workspaceId !== workspaceId)
        throw new Error("GIT_TOOLS_REMOTE_PROTECTION_STALE");
      proof.assertCurrent();
    } catch (error) {
      if (write) throw new GitToolsError("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
      throw error;
    }
  }
}
