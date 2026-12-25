import { hasEditorControl } from "./text-guards.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdtemp, lstat, realpath, writeFile, unlink, rm } from "node:fs/promises";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { readBoundedExplorerFile } from "../../../server/file-explorer/service.js";
import { spawnOwnedPipedProcess, type OwnedPipedProcess } from "../../../utils/project-process.js";
import { ownedGitExecutionAvailable } from "../../../utils/git-owned-process.js";
import {
  ReplaySelfNodeBridge,
  nodeReplayReadiness,
  type ReplaySelfNodeReadiness,
  type ReplayRuntimeEntry,
} from "./replay-self-node.js";
import type { RepositoryReadContext } from "./repository-reads.js";
import type { ValidatedReplayPlan } from "./replay-plans.js";
import {
  ReplayEditorDataSchema,
  REPLAY_EDITOR_MAX_BYTES,
  compileReplayTodo,
  type ReplayEditorMode,
} from "./replay-editor-data.js";

export interface RegisteredReplayEditorMetadata {
  gitDir: string;
  commonGitDir: string;
}
export interface TrustedReplayEditorRuntime {
  entryPoint: string;
  entryPointHash: string;
  /** Trusted development/test loader only; no caller-supplied runtime options. */
  loader?: { path: string; hash: string };
  selfNode?: ReplaySelfNodeReadiness;
  verifyArchiveEntry?(entry: ReplayRuntimeEntry): Promise<boolean>;
}
export interface ReplayEditorPorts {
  authorize(context: RepositoryReadContext): Promise<boolean>;
  /** Resolve only the private validated plan, never client-supplied steps. */
  resolvePlan(
    context: RepositoryReadContext,
    planId: string,
    revision: string,
  ): Promise<ValidatedReplayPlan | null>;
  resolveOriginalMessage?(context: RepositoryReadContext, oid: string): Promise<string | null>;
  registeredMetadata(context: RepositoryReadContext): Promise<RegisteredReplayEditorMetadata>;
  assertRegisteredMetadata(
    context: RepositoryReadContext,
    metadata: RegisteredReplayEditorMetadata,
  ): Promise<void>;
  privateRoot: string;
  trustedRuntime(): Promise<TrustedReplayEditorRuntime>;
  signal: AbortSignal;
}
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_${code}`);
}
async function directoryIdentity(candidate: string) {
  const canonical = await realpath(candidate);
  const stats = await lstat(candidate, { bigint: true });
  if (!stats.isDirectory() || stats.isSymbolicLink() || canonical !== path.resolve(candidate))
    fail("EDITOR_METADATA_DENIED");
  return { path: canonical, dev: String(stats.dev), ino: String(stats.ino) };
}
async function trustedFile(file: string, expectedHash: string): Promise<string> {
  if (!/^[a-f0-9]{64}$/.test(expectedHash) || hasEditorControl(file)) fail("EDITOR_RUNTIME_DENIED");
  const canonical = await realpath(file);
  const stats = await lstat(file);
  if (!stats.isFile() || stats.isSymbolicLink() || canonical !== path.resolve(file))
    fail("EDITOR_RUNTIME_DENIED");
  const bytes = await readBoundedExplorerFile(
    { root: path.dirname(file), relativePath: path.basename(file) },
    REPLAY_EDITOR_MAX_BYTES,
  );
  if (createHash("sha256").update(bytes).digest("hex") !== expectedHash)
    fail("EDITOR_RUNTIME_DENIED");
  return canonical;
}

async function editorReadiness(
  runtime: TrustedReplayEditorRuntime,
): Promise<ReplaySelfNodeReadiness> {
  if (runtime.selfNode) {
    if (
      runtime.selfNode.entry.path !== runtime.entryPoint ||
      runtime.selfNode.entry.sha256 !== runtime.entryPointHash ||
      runtime.selfNode.loader?.path !== runtime.loader?.path ||
      runtime.selfNode.loader?.sha256 !== runtime.loader?.hash
    )
      fail("EDITOR_RUNTIME_DENIED");
    return structuredClone(runtime.selfNode);
  }
  if (process.versions.electron) fail("EDITOR_UNAVAILABLE");
  const entryPoint = await trustedFile(runtime.entryPoint, runtime.entryPointHash);
  const loader = runtime.loader
    ? await trustedFile(runtime.loader.path, runtime.loader.hash)
    : undefined;
  return nodeReplayReadiness(
    { path: entryPoint, sha256: runtime.entryPointHash },
    loader ? { path: loader, sha256: runtime.loader!.hash } : undefined,
  );
}

/** Fixed owner entry location. A missing compiled entry is explicitly unavailable. */
export async function validateReplayEditorRuntime(
  trustedRuntime: () => Promise<TrustedReplayEditorRuntime>,
): Promise<void> {
  const initial = await editorReadiness(await trustedRuntime());
  const bridge = new ReplaySelfNodeBridge(
    {
      readiness: async () => editorReadiness(await trustedRuntime()),
      verifyArchiveEntry: async (entry) => {
        const runtime = await trustedRuntime();
        return !!runtime.verifyArchiveEntry && (await runtime.verifyArchiveEntry(entry));
      },
    },
    initial,
  );
  await bridge.validate();
}

/** Materialize the owner descriptor once so later invocations cannot adopt replaced bytes. */
export async function qualifyReplayEditorRuntime(
  trustedRuntime: () => Promise<TrustedReplayEditorRuntime>,
): Promise<TrustedReplayEditorRuntime> {
  const runtime = await trustedRuntime();
  const sealed = {
    ...runtime,
    loader: runtime.loader ? { ...runtime.loader } : undefined,
    selfNode: await editorReadiness(runtime),
  };
  await validateReplayEditorRuntime(async () => sealed);
  return sealed;
}

export async function installedReplayEditorRuntime(): Promise<TrustedReplayEditorRuntime> {
  // Packaged Electron must supply its qualified owner descriptor/ASAR resolver.
  if (process.versions.electron) fail("EDITOR_UNAVAILABLE");
  const entryPoint = fileURLToPath(new URL("./replay-editor-entry.js", import.meta.url));
  const bytes = await readBoundedExplorerFile(
    { root: path.dirname(entryPoint), relativePath: path.basename(entryPoint) },
    REPLAY_EDITOR_MAX_BYTES,
  );
  return { entryPoint, entryPointHash: createHash("sha256").update(bytes).digest("hex") };
}

/** Internal prepared capability; never expose its environment or paths through RPC. */
export class PreparedReplayEditors {
  private retired = false;
  private readonly lifetime = new AbortController();
  private readonly children = new Set<OwnedPipedProcess>();
  private readonly stops = new Map<OwnedPipedProcess, Promise<void>>();
  private cleanupUnconfirmed = false;
  private retirement?: Promise<void>;
  private readonly abortFromPort = () => {
    void this.dispose().catch(() => {
      this.cleanupUnconfirmed = true;
    });
  };
  constructor(
    private readonly ports: ReplayEditorPorts,
    private readonly context: RepositoryReadContext,
    private readonly metadata: RegisteredReplayEditorMetadata,
    private readonly privateDirectory: string,
    private readonly privateParent: string,
    private readonly bridge: ReplaySelfNodeBridge,
    private readonly env: Readonly<NodeJS.ProcessEnv>,
  ) {
    ports.signal.addEventListener("abort", this.abortFromPort, { once: true });
    if (ports.signal.aborted) this.abortFromPort();
  }
  get signal(): AbortSignal {
    return this.lifetime.signal;
  }
  private async admit(): Promise<void> {
    if (
      this.retired ||
      this.ports.signal?.aborted ||
      !(await this.ports.authorize(this.context)) ||
      this.retired
    )
      fail("DENIED");
    await this.ports.assertRegisteredMetadata(this.context, this.metadata);
    await this.bridge.validate();
    if (this.retired) fail("DENIED");
  }
  async environment(): Promise<Readonly<NodeJS.ProcessEnv>> {
    await this.admit();
    const commands = await this.bridge.editorCommands();
    if (
      this.retired ||
      this.ports.signal.aborted ||
      !(await this.ports.authorize(this.context)) ||
      this.retired
    )
      fail("DENIED");
    return { ...this.env, ...commands };
  }
  private stop(child: OwnedPipedProcess): Promise<void> {
    const existing = this.stops.get(child);
    if (existing) return existing;
    const operation = child.stop().catch(() => {
      this.cleanupUnconfirmed = true;
      throw new Error("GIT_TOOLS_EDITOR_CLEANUP_UNCONFIRMED");
    });
    this.stops.set(child, operation);
    void operation.then(
      () => {
        this.children.delete(child);
        return undefined;
      },
      () => {},
    );
    return operation;
  }
  /** Compose the existing owned Git job/group; direct parent exit still retires it. */
  async attachOwnedGit(child: OwnedPipedProcess): Promise<void> {
    this.children.add(child);
    child.once("exit", () => {
      void this.stop(child).catch(() => {});
    });
    child.once("error", () => {
      void this.stop(child).catch(() => {});
    });
    if (this.retired) {
      await this.stop(child);
      fail("DENIED");
    }
    try {
      await this.admit();
    } catch (error) {
      await this.stop(child);
      throw error;
    }
    if (child.exitCode !== null || child.signalCode !== null) await this.stop(child);
  }
  /** Fixed editor invocation for the owner/test seam, not a command RPC. */
  async invoke(mode: ReplayEditorMode, target: string): Promise<void> {
    await this.admit();
    if (mode !== "sequence" && mode !== "message") fail("EDITOR_MODE_DENIED");
    const launch = await this.bridge.direct(mode, target, this.env);
    await this.admit();
    const child = spawnOwnedPipedProcess(launch.command, launch.args, {
      cwd: this.context.cwd,
      env: launch.env,
    });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr = (stderr + String(chunk)).slice(0, 1024);
    });
    child.stdout.resume();
    const result = new Promise<void>((resolve, reject) => {
      child.once("error", () => {
        void this.stop(child).then(() => reject(new Error("GIT_TOOLS_EDITOR_FAILED")), reject);
      });
      child.once("exit", (code: number | null) => {
        void this.stop(child).then(() => {
          if (code === 0) resolve();
          else
            reject(
              new Error(
                /^GIT_TOOLS_[A-Z_]+$/.test(stderr.trim())
                  ? stderr.trim()
                  : "GIT_TOOLS_EDITOR_FAILED",
              ),
            );
          return undefined;
        }, reject);
      });
    });
    void result.catch(() => {});
    try {
      await this.attachOwnedGit(child);
      await result;
    } catch (error) {
      await this.stop(child);
      await result.catch(() => {});
      throw error;
    }
    if (this.retired) fail("DENIED");
  }
  dispose(): Promise<void> {
    if (this.retirement) return this.retirement;
    this.retired = true;
    this.lifetime.abort();
    this.ports.signal?.removeEventListener("abort", this.abortFromPort);
    const stops = [...this.children].map((child) => this.stop(child));
    this.retirement = (async () => {
      // Close the private editor admission marker before waiting for owned jobs.
      await unlink(path.join(this.privateDirectory, "active")).catch((error) => {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") this.cleanupUnconfirmed = true;
      });
      await Promise.allSettled(stops);
      if (this.cleanupUnconfirmed) fail("EDITOR_CLEANUP_UNCONFIRMED");
      const canonical = await realpath(this.privateDirectory);
      const stats = await lstat(this.privateDirectory);
      if (
        stats.isSymbolicLink() ||
        canonical !== this.privateDirectory ||
        path.dirname(canonical) !== this.privateParent
      )
        fail("EDITOR_CLEANUP_UNCONFIRMED");
      await rm(canonical, { recursive: true, force: true });
    })();
    return this.retirement;
  }
}

/** No service/index wiring. Preparing data neither starts Git nor an editor. */
async function prepareReplayEditorsInternal(
  ports: ReplayEditorPorts,
  context: RepositoryReadContext,
  query: { planId: string; revision: string },
): Promise<PreparedReplayEditors> {
  const admit = async () => {
    if (ports.signal?.aborted || !(await ports.authorize(context)) || ports.signal?.aborted)
      fail("DENIED");
  };
  await admit();
  if (!ownedGitExecutionAvailable()) fail("EDITOR_UNAVAILABLE");
  const plan = await ports.resolvePlan(context, query.planId, query.revision);
  if (
    !plan ||
    plan.workspaceId !== context.workspaceId ||
    plan.planId !== query.planId ||
    plan.revision !== query.revision
  )
    fail("STALE_PREVIEW");
  compileReplayTodo(plan);
  const metadata = await ports.registeredMetadata(context);
  await ports.assertRegisteredMetadata(context, metadata);
  await admit();
  const gitDir = await directoryIdentity(metadata.gitDir);
  const commonGitDir = await directoryIdentity(metadata.commonGitDir);
  let runtime: TrustedReplayEditorRuntime;
  try {
    runtime = await ports.trustedRuntime();
  } catch {
    fail("EDITOR_UNAVAILABLE");
  }
  const initialReadiness = await editorReadiness(runtime);
  const bridge = new ReplaySelfNodeBridge(
    {
      readiness: async () => editorReadiness(await ports.trustedRuntime()),
      verifyArchiveEntry: async (entry) => {
        const current = await ports.trustedRuntime();
        return !!current.verifyArchiveEntry && (await current.verifyArchiveEntry(entry));
      },
    },
    initialReadiness,
  );
  await bridge.validate();
  const privateParent = (await directoryIdentity(ports.privateRoot)).path;
  const privateDirectory = await realpath(
    await mkdtemp(path.join(privateParent, "replay-editor-")),
  );
  const nonce = randomBytes(32).toString("hex");
  try {
    const originalMessages: Record<string, string> = {};
    if (ports.resolveOriginalMessage)
      for (const step of plan.steps) {
        if (step.kind !== "pick" && step.kind !== "edit") continue;
        await admit();
        const message = await ports.resolveOriginalMessage(context, step.oid);
        await admit();
        if (message !== null) originalMessages[step.oid] = message;
        if (Buffer.byteLength(JSON.stringify(originalMessages)) > REPLAY_EDITOR_MAX_BYTES)
          fail("OUTPUT_LIMIT");
      }
    const data = ReplayEditorDataSchema.parse({
      version: 1,
      nonce,
      workspaceId: context.workspaceId,
      workspaceRoot: context.cwd,
      gitDir,
      commonGitDir,
      planId: plan.planId,
      revision: plan.revision,
      originalHead: plan.originalHead,
      steps: plan.steps,
      originalMessages,
    });
    const raw = JSON.stringify(data);
    if (Buffer.byteLength(raw) > REPLAY_EDITOR_MAX_BYTES) fail("OUTPUT_LIMIT");
    await writeFile(path.join(privateDirectory, "plan.json"), raw, { flag: "wx", mode: 0o600 });
    await writeFile(path.join(privateDirectory, "active"), nonce, { flag: "wx", mode: 0o600 });
    await ports.assertRegisteredMetadata(context, metadata);
    await admit();
    const digest = createHmac("sha256", nonce).update(raw).digest("hex");
    const env = {
      AMBLE_REPLAY_EDITOR_DIRECTORY: privateDirectory,
      AMBLE_REPLAY_EDITOR_NONCE: nonce,
      AMBLE_REPLAY_EDITOR_DIGEST: digest,
    };
    return new PreparedReplayEditors(
      ports,
      context,
      metadata,
      privateDirectory,
      privateParent,
      bridge,
      env,
    );
  } catch (error) {
    const canonical = await realpath(privateDirectory);
    if (canonical !== privateDirectory || path.dirname(canonical) !== privateParent)
      fail("EDITOR_CLEANUP_UNCONFIRMED");
    await rm(canonical, { recursive: true, force: true });
    throw error;
  }
}

export async function prepareReplayEditors(
  ports: ReplayEditorPorts,
  context: RepositoryReadContext,
  query: { planId: string; revision: string },
): Promise<PreparedReplayEditors> {
  try {
    return await prepareReplayEditorsInternal(ports, context, query);
  } catch (error) {
    if (error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)) throw error;
    throw new Error("GIT_TOOLS_EDITOR_FAILED", { cause: error });
  }
}
