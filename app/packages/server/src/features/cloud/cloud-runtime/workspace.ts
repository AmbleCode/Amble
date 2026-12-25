import { createHash } from "node:crypto";
import { mkdir, lstat, opendir, unlink } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  CloudRuntimeBootstrapSchema,
  type CloudRuntimeBootstrap,
} from "@getpaseo/protocol/cloud-runtime";
import {
  CloudWorkspaceCheckpointService,
  createFileCheckpointStore,
  createProjectCheckpointFilesystem,
  validateCheckpointBundle,
  type CheckpointScope,
  type ProjectCheckpointFilesystemOptions,
  type CheckpointRestoreAuthority,
} from "../cloud-workspace-checkpoints/index.js";
import type { CloudRuntimeConfiguration } from "./reporter.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import { createRunGitCommand, type RunGitCommand } from "../../../utils/run-git-command.js";
import { cloneAdditionalRepositories } from "./additional-repositories.js";
import { runSetupScriptOnce } from "./setup-script.js";
import { applyCloudEnvironmentVariables } from "./environment.js";
import { readRuntimeState, writeRuntimeState } from "./private-state.js";

const scopeSchema = z
  .object({
    principalId: z.string(),
    projectId: z.string(),
    workspaceId: z.string(),
    cloudComputerId: z.string(),
  })
  .strict();
const ReceiptSchema = z
  .object({
    revision: z.string().regex(/^[a-f0-9]{64}$/),
    syncedAt: z.string().datetime({ offset: true }),
  })
  .strict();
const ContextSchema = z
  .object({
    scope: scopeSchema,
    paths: z.array(z.string()).max(1000),
    latest: ReceiptSchema.nullable(),
  })
  .strict();
const StateSchema = z
  .object({
    departureRevision: z.string().regex(/^[a-f0-9]{64}$/),
    /** Materialized source revision; absent in older state files and then equals departureRevision. */
    importedRevision: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    /** When importedRevision was materialized; absent in older state files. */
    importedAt: z.string().datetime({ offset: true }).optional(),
    scope: scopeSchema,
    paths: z.array(z.string()).max(1000),
    lastPublished: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable(),
    signature: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable()
      .optional(),
  })
  .strict();
const ImportSchema = z
  .object({
    revision: z.string().regex(/^[a-f0-9]{64}$/),
    scope: scopeSchema,
    baseline: z.record(
      z.string(),
      z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .nullable(),
    ),
  })
  .strict();

export interface CloudRuntimeMaterializationTarget {
  readonly scope: CheckpointScope;
  readonly computerId: string;
  readonly projectId: string;
  readonly workspaceId: string;
  readonly root: string;
}

/** A private per-VM HTTP port. The fixed endpoint is operator-supplied, never repository-supplied. */
export function createCloudRuntimeHttp(
  config: CloudRuntimeConfiguration,
  fetcher: typeof fetch = fetch,
) {
  const base = new URL(config.endpoint);
  base.pathname = base.pathname.slice(0, -"heartbeat".length);
  return async (
    route:
      | "bootstrap"
      | "checkpoints/context"
      | "checkpoints/latest"
      | "checkpoints/get"
      | "checkpoints/put",
    body: unknown,
    signal?: AbortSignal,
  ): Promise<unknown> => {
    const response = await fetcher(new URL(route, base), {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(30000)])
        : AbortSignal.timeout(30000),
    });
    if (!response.ok && response.status !== 404) {
      await response.body?.cancel();
      throw new Error("CLOUD_RUNTIME_TRANSFER_UNAVAILABLE");
    }
    const maximum = response.ok ? 24 * 1024 * 1024 : 8192;
    if (!response.body || Number(response.headers.get("content-length")) > maximum) {
      await response.body?.cancel();
      throw new Error("CLOUD_RUNTIME_TRANSFER_INVALID");
    }
    const reader = response.body.getReader();
    let size = 0;
    const chunks: Uint8Array[] = [];
    try {
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        size += next.value.byteLength;
        if (size > maximum) throw new Error("CLOUD_RUNTIME_TRANSFER_INVALID");
        chunks.push(next.value);
      }
      const value = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
      );
      if (!response.ok) {
        if (route === "checkpoints/context" && value?.error?.code === "CLOUD_RUNTIME_NOT_FOUND")
          throw new Error("CLOUD_RUNTIME_NOT_FOUND");
        throw new Error("CLOUD_RUNTIME_TRANSFER_UNAVAILABLE");
      }
      return value;
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  };
}

export async function createCloudRuntimeWorkspace(deps: {
  configuration: CloudRuntimeConfiguration;
  home: string;
  projects: Pick<ProjectRegistry, "get" | "upsert">;
  workspaces: Pick<WorkspaceRegistry, "get" | "upsert">;
  authorize(): Promise<boolean>;
  activeWork(): Promise<boolean>;
  acquireMaterializationAuthority?(
    target: CloudRuntimeMaterializationTarget,
    signal: AbortSignal,
  ): Promise<CheckpointRestoreAuthority | null>;
  request: ReturnType<typeof createCloudRuntimeHttp>;
  onLimits?(limits: CloudRuntimeBootstrap["limits"]): void;
  git?: RunGitCommand;
  readGit?: ProjectCheckpointFilesystemOptions["readGit"];
  now?: () => number;
}) {
  const now = deps.now ?? Date.now;
  const lifetime = new AbortController();
  const root = path.join(deps.home, "cloud-project");
  const stateFile = path.join(deps.home, "cloud-runtime", "workspace.json");
  const importFile = path.join(deps.home, "cloud-runtime", "import.json");
  const checkpoints = createFileCheckpointStore({
    directory: path.join(deps.home, "cloud-runtime", "checkpoints"),
  });
  const git = deps.git ?? createRunGitCommand("cloud-workspace-import");
  let state: z.infer<typeof StateSchema> | null = null;
  try {
    try {
      state = StateSchema.parse(await readRuntimeState(stateFile, 1024 * 1024));
      if (state.scope.cloudComputerId !== deps.configuration.computerId) throw new Error();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  } catch {
    throw new Error("CLOUD_RUNTIME_WORKSPACE_STATE_INVALID");
  }
  const current = async () => !lifetime.signal.aborted && (await deps.authorize());
  const filesystem = createProjectCheckpointFilesystem({
    resolveRoot: async () => {
      if (!(await current())) throw new Error("CLOUD_RUNTIME_ACCESS_DENIED");
      return root;
    },
    readGit: deps.readGit,
  });
  const service = new CloudWorkspaceCheckpointService({
    filesystem,
    store: checkpoints,
    authorize: async () => current(),
    now,
    transport: {
      put: async (scope, bundle) => {
        if (!(await current()) || scope.cloudComputerId !== deps.configuration.computerId)
          throw new Error("CLOUD_RUNTIME_ACCESS_DENIED");
        const result = z
          .object({ revision: z.string().regex(/^[a-f0-9]{64}$/) })
          .passthrough()
          .parse(await deps.request("checkpoints/put", bundle, lifetime.signal));
        return { revision: result.revision };
      },
      get: async (scope, revision) =>
        validateCheckpointBundle(
          await deps.request("checkpoints/get", { scope, revision }, lifetime.signal),
        ),
    },
  });
  let prepared = false;
  let setupComplete = false;
  let metadata: CloudRuntimeBootstrap | null = null;
  let lastMetadata = -Infinity;
  let pending: Promise<void> | null = null;
  let lastCapture = 0;
  let diagnosticCode: string | null = null;
  let activeMaterialization: CheckpointRestoreAuthority | null = null;
  async function prepare(): Promise<void> {
    if (!(await current())) throw new Error("CLOUD_RUNTIME_ACCESS_DENIED");
    if (!metadata || now() - lastMetadata >= 15000) {
      const next = CloudRuntimeBootstrapSchema.parse(
        await deps.request("bootstrap", {}, lifetime.signal),
      );
      assertBootstrapIdentity(next, metadata, deps.configuration.computerId);
      metadata = next;
      lastMetadata = now();
      applyCloudEnvironmentVariables(next.environment?.variables);
      applyCloudEnvironmentVariables(next.environment?.secrets);
      deps.onLimits?.(next.limits);
    }
    if (prepared) return;
    await mkdir(root, { recursive: true, mode: 0o700 });
    const info = await lstat(root);
    assertRuntimeDirectory(info);
    // Clone is a reviewed source import, never dependency installation or task launch.
    // Credentials must be set up separately on this host through existing Git owners.
    if (metadata.repository) {
      const url = new URL(metadata.repository.url);
      assertRepositoryUrl(url);
      const existing = await deps.projects.get(metadata.projectId);
      if (!existing) {
        const directory = await opendir(root);
        let nonempty = false;
        for await (const _entry of directory) {
          nonempty = true;
          break;
        }
        const args = cloneArguments(metadata.repository.ref, url.href, root);
        if (!nonempty) {
          const clone = await git(args, {
            cwd: root,
            timeout: 120000,
            signal: lifetime.signal,
            maxOutputBytes: 65536,
            envOverlay: {
              GIT_TERMINAL_PROMPT: "0",
              GIT_CONFIG_NOSYSTEM: "1",
              GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
            },
          });
          assertRepositoryResult(clone);
        }
        // Recover a completed clone after a registry-write interruption, without cloning over it.
        const inspect = async (arguments_: string[]) => {
          const result = await git(
            ["-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false", ...arguments_],
            {
              cwd: root,
              timeout: 10000,
              maxOutputBytes: 65536,
              signal: lifetime.signal,
              envOverlay: { GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" },
            },
          );
          assertRepositoryResult(result);
          return result.stdout.trim();
        };
        const top = await inspect(["rev-parse", "--show-toplevel"]);
        const origin = await inspect(["remote", "get-url", "origin"]);
        const status = await inspect([
          "status",
          "--porcelain=v1",
          "--untracked-files=all",
          "--ignore-submodules=all",
          "-z",
        ]);
        assertCloneIdentity(top, root, origin, url.href, status);
        if (
          metadata.repository.ref &&
          (await inspect(["rev-parse", "HEAD"])) !==
            (await inspect([
              "rev-parse",
              "--verify",
              "--end-of-options",
              `${metadata.repository.ref}^{commit}`,
            ]))
        )
          throw new Error("CLOUD_RUNTIME_WORKSPACE_CONFLICT");
      }
    }
    // Extra repositories are cloned beside the primary checkout after it is verified.
    await cloneAdditionalRepositories({
      root,
      additional: metadata.repository?.additional,
      git,
      signal: lifetime.signal,
    });
    // Owner-supplied script, run once on this isolated computer after cloning.
    await runSetupScriptOnce({
      script: metadata.setupScript,
      root,
      markerPath: `${root}-setup.json`,
      env: process.env,
      signal: lifetime.signal,
    });
    const instant = new Date(now()).toISOString();
    const existing = await deps.projects.get(metadata.projectId);
    assertProjectRegistration(existing, root);
    if (!existing)
      await deps.projects.upsert({
        projectId: metadata.projectId,
        rootPath: root,
        displayName: metadata.name,
        kind: metadata.repository ? "git" : "non_git",
        projectKey: null,
        customName: null,
        customIconRevision: null,
        createdAt: instant,
        updatedAt: instant,
        archivedAt: null,
      });
    const workspaceId = `cloud-${deps.configuration.computerId}`;
    const workspace = await deps.workspaces.get(workspaceId);
    assertWorkspaceRegistration(workspace, root, metadata.projectId);
    if (!workspace)
      await deps.workspaces.upsert({
        workspaceId,
        projectId: metadata.projectId,
        cwd: root,
        kind: metadata.repository ? "local_checkout" : "directory",
        metadata: {},
        displayName: metadata.name,
        title: null,
        branch: metadata.repository?.ref ?? null,
        createdAt: instant,
        updatedAt: instant,
        archivedAt: null,
        worktreeRoot: null,
        baseBranch: null,
        mainRepoRoot: null,
        isPaseoOwnedWorktree: false,
        isPaseoOwnedDirectory: false,
        autoArchivedChangeRequestUrl: null,
        pinnedAt: null,
        background: false,
      });
    prepared = true;
  }
  async function materialize(
    context: z.infer<typeof ContextSchema>,
    revision: string,
    previous: RuntimeBundle | null,
    existing: RuntimeState | null,
  ): Promise<RuntimeState> {
    const acquire = deps.acquireMaterializationAuthority;
    assertMaterializationPort(acquire);
    const authority = await acquire(
      {
        scope: Object.freeze({ ...context.scope }),
        computerId: deps.configuration.computerId,
        projectId: metadata!.projectId,
        workspaceId: `cloud-${deps.configuration.computerId}`,
        root,
      },
      lifetime.signal,
    );
    assertMaterializationAuthority(authority);
    activeMaterialization = authority;
    const currentProof = () => {
      try {
        return (
          !lifetime.signal.aborted && !authority.signal.aborted && authority.current() === true
        );
      } catch {
        return false;
      }
    };
    try {
      assertImportCurrent(currentProof);
      const bundle = validateCheckpointBundle(
        await deps.request(
          "checkpoints/get",
          { scope: context.scope, revision },
          AbortSignal.any([lifetime.signal, authority.signal]),
        ),
      );
      assertImportBundle(bundle, context, revision);
      if (previous) assertImportReplacement(previous, bundle);
      const gitBase = await filesystem.git(context.scope);
      const pristineBase = previous ? false : pristineImportBase(bundle, gitBase);
      let journal: z.infer<typeof ImportSchema> | null = null;
      try {
        journal = ImportSchema.parse(await readRuntimeState(importFile, 1024 * 1024));
        assertImportJournal(journal, bundle.revision, context);
      } catch (error) {
        assertMissingImport(error);
      }
      const baseline: Record<string, string | null> = Object.create(null);
      const headBlobs = new Map<string, string>();
      if (canInspectImport(journal, pristineBase)) {
        // Git status can hide assume-unchanged/skip-worktree bytes. Resolve the
        // actual committed blob identities; no filters, hooks or checkout run.
        const paths = bundle.manifest.files.map((file) => file.path);
        for (let offset = 0; offset < paths.length; ) {
          const batch = nextImportPaths(paths, offset);
          const group = batch.group;
          offset = batch.offset;
          const tree = await git(
            [
              "--literal-pathspecs",
              "-c",
              "core.fsmonitor=false",
              "ls-tree",
              "--full-tree",
              "-z",
              gitBase.head!,
              "--",
              ...group,
            ],
            {
              cwd: root,
              timeout: 10000,
              maxOutputBytes: 1024 * 1024,
              signal: lifetime.signal,
              envOverlay: { GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" },
            },
          );
          recordImportBlobs(tree, paths, headBlobs);
        }
      }
      // Preflight the entire selection before changing any file. A clean matching Git HEAD
      // proves that differing tracked bytes are the reviewed local work to carry over. A
      // replacement import instead requires the cloud bytes still to equal what it imported.
      const replaceBaseline = previous ? importFileHashes(previous) : null;
      for (const file of bundle.manifest.files) {
        assertImportCurrent(currentProof);
        const local = await filesystem.read(context.scope, file.path);
        baseline[file.path] = importBaseline(
          file,
          local,
          journal,
          pristineBase,
          gitBase,
          headBlobs,
          replaceBaseline,
        );
      }
      if (canInspectImport(journal, pristineBase)) {
        // A direct Files/editor write can race the first Git observation even
        // when no agent or terminal is active. Prove the captured baseline still
        // belongs to that pristine checkout before journaling or writing bytes.
        const after = await filesystem.git(context.scope);
        assertImportGitUnchanged(after, gitBase);
      }
      assertImportCurrent(currentProof);
      await checkpoints.put(bundle);
      await mkdir(path.dirname(importFile), { recursive: true, mode: 0o700 });
      if (!journal)
        await writeRuntimeState(
          importFile,
          { revision: bundle.revision, scope: context.scope, baseline },
          1024 * 1024,
        );
      for (const file of bundle.manifest.files) {
        assertImportCurrent(currentProof);
        const local = await filesystem.read(context.scope, file.path);
        const localHash = runtimeFileHash(local);
        if (localHash === file.sha256) continue;
        assertImportBaseline(localHash, baseline[file.path]);
        const content = importFileContent(bundle, file);
        assertImportApplied(
          await filesystem.apply({
            scope: context.scope,
            path: file.path,
            content,
            expectedRevision: runtimeFileRevision(local),
            authorize: Object.assign(
              async () => (await current()) && !(await deps.activeWork()) && currentProof(),
              { current: currentProof },
            ),
          }),
        );
      }
      assertImportCurrent(currentProof);
      const importedAt = new Date(now()).toISOString();
      const imported: RuntimeState = existing
        ? {
            ...existing,
            importedRevision: bundle.revision,
            importedAt,
            paths: bundle.manifest.files.map((file) => file.path),
          }
        : {
            departureRevision: bundle.revision,
            importedRevision: bundle.revision,
            importedAt,
            scope: context.scope,
            paths: bundle.manifest.files.map((file) => file.path),
            lastPublished: null,
          };
      await mkdir(path.dirname(stateFile), { recursive: true, mode: 0o700 });
      await writeRuntimeState(stateFile, imported, 1024 * 1024);
      await unlink(importFile);
      return imported;
    } finally {
      activeMaterialization = null;
      try {
        authority.dispose();
      } catch {
        /* Preserve the observed import result. */
      }
    }
  }
  async function mirror(forceCapture = false): Promise<void> {
    await prepare();
    if (!prepared || !(await current())) return;
    let context: z.infer<typeof ContextSchema>;
    try {
      context = ContextSchema.parse(await deps.request("checkpoints/context", {}, lifetime.signal));
    } catch (error) {
      if (isInitialMissingCheckpoint(error, state)) {
        setupComplete = true;
        return;
      }
      throw error;
    }
    assertContextIdentity(context, deps.configuration.computerId, metadataProjectId(metadata));
    if (!context.latest) {
      setupComplete = false;
      return;
    }
    // Observe the source revision even while existing work drains. A receipt for
    // newer files must withdraw new-work readiness until those bytes are imported.
    if (!state || (state.importedRevision ?? state.departureRevision) !== context.latest.revision)
      setupComplete = false;
    if (await deps.activeWork()) return;
    let materialized = false;
    if (!state) {
      state = await materialize(context, context.latest.revision, null, null);
      materialized = true;
    } else {
      const importedRevision = state.importedRevision ?? state.departureRevision;
      if (importedRevision !== context.latest.revision) {
        const previous = await checkpoints.get(importedRevision);
        if (!previous) throw new Error("CLOUD_RUNTIME_CHECKPOINT_CONFLICT");
        state = await materialize(context, context.latest.revision, previous, state);
        materialized = true;
      }
    }
    setupComplete = true;
    if (!materialized && captureIsThrottled(forceCapture, now, lastCapture)) return;
    lastCapture = now();
    const review = await service.prepareCheckpoint(state.scope as CheckpointScope, {
      paths: state.paths,
      parentRevision: state.importedRevision ?? state.departureRevision,
    });
    const signature = createHash("sha256")
      .update(JSON.stringify({ files: review.manifest.files, git: review.manifest.git }))
      .digest("hex");
    if (state.signature === signature) return;
    if (materialized) {
      // The imported bytes are this workspace's starting point, not a cloud change.
      // Publishing them as a return would make the source's next sync conflict.
      state.signature = signature;
      await writeRuntimeState(stateFile, state, 1024 * 1024);
      return;
    }
    await service.commitCheckpoint(state.scope, { reviewId: review.reviewId });
    await service.uploadCheckpoint(state.scope, { revision: review.revision });
    state.lastPublished = review.revision;
    state.signature = signature;
    await writeRuntimeState(stateFile, state, 1024 * 1024);
  }
  return {
    async tick() {
      if (lifetime.signal.aborted) return;
      pending ??= mirror()
        .then(() => {
          diagnosticCode = null;
          return undefined;
        })
        .catch(() => {
          diagnosticCode = "CLOUD_RUNTIME_WORKSPACE_SETUP_REQUIRED";
        })
        .finally(() => {
          pending = null;
        });
      await pending;
    },
    status: () => ({
      prepared,
      healthy: prepared && setupComplete && diagnosticCode === null && now() - lastMetadata < 30000,
      // Materialization and its async filesystem checks cannot race a new turn.
      readyForWork:
        !pending &&
        prepared &&
        setupComplete &&
        diagnosticCode === null &&
        now() - lastMetadata < 30000,
      diagnosticCode,
      checkpoint: state?.lastPublished ?? null,
      importedRevision: state?.importedRevision ?? state?.departureRevision ?? null,
      importedAt: state?.importedAt ?? null,
      limits: metadata?.limits ?? null,
    }),
    async flush() {
      if (activeMaterialization?.signal.aborted) throw new Error("CLOUD_RUNTIME_FLUSH_FAILED");
      await pending;
      // Quiesce has already drained and stopped work. Capture its final selected bytes.
      await mirror(true);
      if (!setupComplete) throw new Error("CLOUD_RUNTIME_FLUSH_FAILED");
      diagnosticCode = null;
    },
    async close() {
      lifetime.abort();
      await pending;
      await service.close();
    },
  };
}
export type CloudRuntimeWorkspace = Awaited<ReturnType<typeof createCloudRuntimeWorkspace>>;

type RuntimeBundle = ReturnType<typeof validateCheckpointBundle>;
type RuntimeState = z.infer<typeof StateSchema>;
type RuntimeImport = z.infer<typeof ImportSchema>;
type RuntimeFilesystem = ReturnType<typeof createProjectCheckpointFilesystem>;
type RuntimeGit = Awaited<ReturnType<RuntimeFilesystem["git"]>>;
type RuntimeFile = Awaited<ReturnType<RuntimeFilesystem["read"]>>;

function assertBootstrapIdentity(
  next: CloudRuntimeBootstrap,
  metadata: CloudRuntimeBootstrap | null,
  computerId: string,
): void {
  if (next.computerId !== computerId || (metadata && next.projectId !== metadata.projectId))
    throw new Error("CLOUD_RUNTIME_ACCESS_DENIED");
}

function assertRuntimeDirectory(info: Awaited<ReturnType<typeof lstat>>): void {
  if (!info.isDirectory() || info.isSymbolicLink())
    throw new Error("CLOUD_RUNTIME_WORKSPACE_INVALID");
}

function assertRepositoryUrl(url: URL): void {
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !["github.com", "gitlab.com", "bitbucket.org"].includes(url.hostname)
  )
    throw new Error("CLOUD_RUNTIME_REPOSITORY_UNSUPPORTED");
}

function cloneArguments(ref: string | undefined, url: string, root: string): string[] {
  const args = [
    "-c",
    "core.hooksPath=/dev/null",
    "-c",
    "credential.helper=",
    "-c",
    "protocol.allow=never",
    "-c",
    "protocol.https.allow=always",
    "clone",
    "--no-recurse-submodules",
  ];
  if (ref) args.push("--branch", ref);
  args.push("--", url, root);
  return args;
}

function assertRepositoryResult(result: { exitCode: number | null; truncated: boolean }): void {
  if (result.exitCode !== 0 || result.truncated)
    throw new Error("CLOUD_RUNTIME_REPOSITORY_UNAVAILABLE");
}

function assertCloneIdentity(
  top: string,
  root: string,
  origin: string,
  expectedOrigin: string,
  status: string,
): void {
  if (path.resolve(top) !== path.resolve(root) || origin !== expectedOrigin || status)
    throw new Error("CLOUD_RUNTIME_WORKSPACE_CONFLICT");
}

function assertProjectRegistration(
  existing: Awaited<ReturnType<ProjectRegistry["get"]>>,
  root: string,
): void {
  if (existing && (existing.rootPath !== root || existing.archivedAt))
    throw new Error("CLOUD_RUNTIME_WORKSPACE_CONFLICT");
}

function assertWorkspaceRegistration(
  workspace: Awaited<ReturnType<WorkspaceRegistry["get"]>>,
  root: string,
  projectId: string,
): void {
  if (
    workspace &&
    (workspace.cwd !== root || workspace.projectId !== projectId || workspace.archivedAt)
  )
    throw new Error("CLOUD_RUNTIME_WORKSPACE_CONFLICT");
}

function assertContextIdentity(
  context: z.infer<typeof ContextSchema>,
  computerId: string,
  projectId: string | undefined,
): void {
  if (context.scope.cloudComputerId !== computerId || context.scope.projectId !== projectId)
    throw new Error("CLOUD_RUNTIME_ACCESS_DENIED");
}

function assertMaterializationAuthority(
  authority: CheckpointRestoreAuthority | null | undefined,
): asserts authority is CheckpointRestoreAuthority {
  if (
    !authority ||
    !(authority.signal instanceof AbortSignal) ||
    typeof authority.current !== "function" ||
    typeof authority.dispose !== "function"
  ) {
    try {
      authority?.dispose?.();
    } catch {
      /* Invalid issuer cannot enable import. */
    }
    throw new Error("CLOUD_RUNTIME_MATERIALIZATION_UNAVAILABLE");
  }
}

function assertImportBundle(
  bundle: RuntimeBundle,
  context: z.infer<typeof ContextSchema>,
  revision: string,
): void {
  if (JSON.stringify(bundle.manifest.scope) !== JSON.stringify(context.scope))
    throw new Error("CLOUD_RUNTIME_ACCESS_DENIED");
  if (bundle.revision !== revision) throw new Error("CLOUD_RUNTIME_ACCESS_DENIED");
  if (
    JSON.stringify([...context.paths].sort()) !==
    JSON.stringify(bundle.manifest.files.map((file) => file.path).sort())
  )
    throw new Error("CLOUD_RUNTIME_ACCESS_DENIED");
}

function pristineImportBase(bundle: RuntimeBundle, gitBase: RuntimeGit): boolean {
  return (
    bundle.manifest.git.head !== null && gitBase.head === bundle.manifest.git.head && !gitBase.dirty
  );
}

function assertImportJournal(
  journal: RuntimeImport,
  revision: string,
  context: z.infer<typeof ContextSchema>,
): void {
  if (
    journal.revision !== revision ||
    JSON.stringify(journal.scope) !== JSON.stringify(context.scope) ||
    JSON.stringify(Object.keys(journal.baseline).sort()) !==
      JSON.stringify([...context.paths].sort())
  )
    throw new Error("CLOUD_RUNTIME_IMPORT_INVALID");
}

function nextImportPaths(paths: string[], offset: number): { group: string[]; offset: number } {
  const group: string[] = [];
  let characters = 0;
  while (offset < paths.length && characters + paths[offset]!.length < 7000) {
    const selected = paths[offset++]!;
    group.push(selected);
    characters += selected.length + 20;
  }
  return { group, offset };
}

function recordImportBlobs(
  tree: { exitCode: number | null; truncated: boolean; stdout: string },
  paths: string[],
  headBlobs: Map<string, string>,
): void {
  if (tree.exitCode !== 0 || tree.truncated) throw new Error("CLOUD_RUNTIME_CHECKPOINT_CONFLICT");
  for (const row of tree.stdout.split("\0").filter(Boolean)) {
    const entry = /^(?:100644|100755) blob ([a-f0-9]{40}|[a-f0-9]{64})\t(.+)$/u.exec(row);
    if (!entry || !paths.includes(entry[2]!)) throw new Error("CLOUD_RUNTIME_CHECKPOINT_CONFLICT");
    headBlobs.set(entry[2]!, entry[1]!);
  }
}

function importBaseline(
  file: RuntimeBundle["manifest"]["files"][number],
  local: RuntimeFile,
  journal: RuntimeImport | null,
  pristineBase: boolean,
  gitBase: RuntimeGit,
  headBlobs: Map<string, string>,
  replaceBaseline: ReadonlyMap<string, string | null> | null,
): string | null {
  const localHash = local ? createHash("sha256").update(local.content).digest("hex") : null;
  if (journal) {
    if (localHash !== file.sha256 && localHash !== journal.baseline[file.path])
      throw new Error("CLOUD_RUNTIME_CHECKPOINT_CONFLICT");
    return journal.baseline[file.path]!;
  }
  if (replaceBaseline) return replacementBaseline(file, localHash, replaceBaseline);
  return directImportBaseline(file, local, localHash, pristineBase, gitBase, headBlobs);
}

function replacementBaseline(
  file: RuntimeBundle["manifest"]["files"][number],
  localHash: string | null,
  replaceBaseline: ReadonlyMap<string, string | null>,
): string | null {
  // A replacement departure may overwrite cloud bytes only while they still equal
  // the revision this workspace imported. Independent cloud edits always conflict.
  if (localHash !== file.sha256 && localHash !== (replaceBaseline.get(file.path) ?? null))
    throw new Error("CLOUD_RUNTIME_CHECKPOINT_CONFLICT");
  return localHash;
}

function directImportBaseline(
  file: RuntimeBundle["manifest"]["files"][number],
  local: RuntimeFile,
  localHash: string | null,
  pristineBase: boolean,
  gitBase: RuntimeGit,
  headBlobs: Map<string, string>,
): string | null {
  if (localHash !== file.sha256 && local !== null && !pristineBase)
    throw new Error("CLOUD_RUNTIME_CHECKPOINT_CONFLICT");
  if (localHash !== file.sha256 && local === null && gitBase.head !== null && !pristineBase)
    throw new Error("CLOUD_RUNTIME_CHECKPOINT_CONFLICT");
  if (pristineBase && localHash !== file.sha256) {
    const blob = local
      ? createHash(gitBase.head!.length === 40 ? "sha1" : "sha256")
          .update(`blob ${local.content.byteLength}\0`)
          .update(local.content)
          .digest("hex")
      : null;
    if (blob !== (headBlobs.get(file.path) ?? null))
      throw new Error("CLOUD_RUNTIME_CHECKPOINT_CONFLICT");
  }
  return localHash;
}

function importFileHashes(bundle: RuntimeBundle): Map<string, string | null> {
  return new Map(bundle.manifest.files.map((file) => [file.path, file.sha256]));
}

/** Replacement keeps the approved path set; a new selection needs an explicit review. */
function assertImportReplacement(previous: RuntimeBundle, bundle: RuntimeBundle): void {
  if (
    JSON.stringify(previous.manifest.files.map((file) => file.path)) !==
    JSON.stringify(bundle.manifest.files.map((file) => file.path))
  )
    throw new Error("CLOUD_RUNTIME_CHECKPOINT_CONFLICT");
}

function assertImportGitUnchanged(after: RuntimeGit, gitBase: RuntimeGit): void {
  if (
    after.dirty ||
    after.head !== gitBase.head ||
    after.branch !== gitBase.branch ||
    after.statusHash !== gitBase.statusHash
  )
    throw new Error("CLOUD_RUNTIME_CHECKPOINT_CONFLICT");
}

function assertImportCurrent(currentProof: () => boolean): void {
  if (!currentProof()) throw new Error("CLOUD_RUNTIME_ACCESS_DENIED");
}

function isInitialMissingCheckpoint(
  error: unknown,
  state: z.infer<typeof StateSchema> | null,
): boolean {
  return error instanceof Error && error.message === "CLOUD_RUNTIME_NOT_FOUND" && !state;
}

function runtimeFileHash(local: RuntimeFile): string | null {
  return local ? createHash("sha256").update(local.content).digest("hex") : null;
}

function metadataProjectId(metadata: CloudRuntimeBootstrap | null): string | undefined {
  return metadata?.projectId;
}
function assertMaterializationPort<T>(acquire: T): asserts acquire is NonNullable<T> {
  if (!acquire) throw new Error("CLOUD_RUNTIME_MATERIALIZATION_UNAVAILABLE");
}
function assertMissingImport(error: unknown): void {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}
function canInspectImport(journal: RuntimeImport | null, pristineBase: boolean): boolean {
  return !journal && pristineBase;
}
function assertImportBaseline(actual: string | null, expected: string | null | undefined): void {
  if (actual !== expected) throw new Error("CLOUD_RUNTIME_CHECKPOINT_CONFLICT");
}
function importFileContent(
  bundle: RuntimeBundle,
  file: RuntimeBundle["manifest"]["files"][number],
): Buffer | null {
  return file.sha256 ? Buffer.from(bundle.contents[file.path]!, "base64") : null;
}
function runtimeFileRevision(local: RuntimeFile): string | null {
  return local?.revision ?? null;
}
function assertImportApplied(result: Awaited<ReturnType<RuntimeFilesystem["apply"]>>): void {
  if (result !== "applied") throw new Error("CLOUD_RUNTIME_CHECKPOINT_CONFLICT");
}
function captureIsThrottled(force: boolean, now: () => number, lastCapture: number): boolean {
  return !force && now() - lastCapture < 30000;
}
