import { hasEditorControl } from "./text-guards.js";
import path from "node:path";
import { constants, type BigIntStats } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import {
  buildSelfNodeCommand,
  createExternalCommandProcessEnv,
} from "../../../server/paseo-env.js";
import { projectJobHelperPath } from "../../../utils/project-process.js";
import { resolveExplorerFilePath } from "../../../server/file-explorer/service.js";
import { quoteReplayEditorArgument, type ReplayEditorMode } from "./replay-editor-data.js";

export interface ReplayRuntimeArtifact {
  path: string;
  sha256: string;
}
export interface ReplayRuntimeEntry extends ReplayRuntimeArtifact {
  archive?: ReplayRuntimeArtifact;
}
/** Issued by the existing runtime/package owner, never a client readiness flag. */
export interface ReplaySelfNodeReadiness {
  kind: "node" | "electron";
  executable: ReplayRuntimeArtifact;
  entry: ReplayRuntimeEntry;
  runner?: ReplayRuntimeArtifact;
  loader?: ReplayRuntimeArtifact;
  jobHelper?: ReplayRuntimeArtifact;
  fuseRunAsNode: "enabled" | "disabled" | "unknown" | "not-applicable";
  /** Electron requires an actual owner probe bound to every supplied artifact. */
  qualification?: { nodeMode: true; identity: string };
}
export interface ReplaySelfNodePorts {
  readiness(): Promise<ReplaySelfNodeReadiness | null>;
  /** Existing ASAR owner/resolver must inspect the exact logical entry. */
  verifyArchiveEntry?(entry: ReplayRuntimeEntry): Promise<boolean>;
}
function fail(code = "EDITOR_UNAVAILABLE"): never {
  throw new Error(`GIT_TOOLS_${code}`);
}
function artifactIdentity(value: ReplayRuntimeArtifact | undefined): unknown {
  return value ? [value.path, value.sha256] : null;
}
export function replayRuntimeIdentity(value: ReplaySelfNodeReadiness): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        value.kind,
        artifactIdentity(value.executable),
        artifactIdentity(value.entry),
        artifactIdentity(value.entry.archive),
        artifactIdentity(value.runner),
        artifactIdentity(value.loader),
        artifactIdentity(value.jobHelper),
        value.fuseRunAsNode,
      ]),
    )
    .digest("hex");
}
const fingerprints = new Map<string, { revision: string; sha256: string }>();
function revision(stats: BigIntStats): string {
  return [
    stats.dev,
    stats.ino,
    stats.size,
    stats.mtimeNs,
    stats.ctimeNs,
    stats.birthtimeNs,
    stats.mode,
  ].join(":");
}
/** No-follow bounded streaming fingerprint, with identity checks around hashing. */
export interface ReplayArtifactHashOptions {
  signal?: AbortSignal;
  /** Absolute deadline in this process's performance.now() clock. */
  deadlineAt?: number;
}
function checkHashLifetime(options: ReplayArtifactHashOptions): void {
  if (
    options.signal?.aborted ||
    (options.deadlineAt !== undefined &&
      (!Number.isFinite(options.deadlineAt) || performance.now() >= options.deadlineAt))
  )
    fail("EDITOR_RUNTIME_DENIED");
}
function physicalArtifactFs(): Pick<
  typeof import("node:fs/promises"),
  "lstat" | "open" | "realpath"
> {
  if (!process.versions.electron) return { lstat, open, realpath };
  // Electron virtualizes node:fs ASAR stats/reads. This fixed built-in is the
  // documented physical fs owner; never disable ASAR globally or fall back.
  try {
    const original: typeof import("node:fs") = createRequire(import.meta.url)("original-fs");
    return original.promises;
  } catch {
    fail("EDITOR_RUNTIME_DENIED");
  }
}
async function checkPhysicalCanonical(
  file: string,
  canonical: string,
  physical: ReturnType<typeof physicalArtifactFs>,
  options: ReplayArtifactHashOptions,
): Promise<void> {
  if (!process.versions.electron) return;
  const physicalCanonical = await physical.realpath(file);
  checkHashLifetime(options);
  if (physicalCanonical !== canonical) fail("EDITOR_RUNTIME_DENIED");
}
export async function replayArtifactHash(
  file: string,
  maxBytes = 512 * 1024 * 1024,
  options: ReplayArtifactHashOptions = {},
): Promise<string> {
  checkHashLifetime(options);
  if (!path.isAbsolute(file) || hasEditorControl(file)) fail("EDITOR_RUNTIME_DENIED");
  const physical = physicalArtifactFs();
  const canonical = await resolveExplorerFilePath({
    root: path.dirname(file),
    relativePath: path.basename(file),
  });
  checkHashLifetime(options);
  await checkPhysicalCanonical(file, canonical, physical, options);
  checkHashLifetime(options);
  const before = await physical.lstat(file, { bigint: true });
  checkHashLifetime(options);
  if (
    !before.isFile() ||
    before.isSymbolicLink() ||
    canonical !== path.resolve(file) ||
    before.size > BigInt(maxBytes)
  )
    fail("EDITOR_RUNTIME_DENIED");
  const fingerprint = revision(before);
  const cached = fingerprints.get(file);
  if (cached?.revision === fingerprint) {
    checkHashLifetime(options);
    return cached.sha256;
  }
  checkHashLifetime(options);
  const handle = await physical.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  let sha256: string;
  try {
    checkHashLifetime(options);
    const opened = await handle.stat({ bigint: true });
    checkHashLifetime(options);
    if (revision(opened) !== fingerprint) fail("EDITOR_RUNTIME_DENIED");
    const hash = createHash("sha256");
    const buffer = Buffer.alloc(64 * 1024);
    let offset = 0;
    for (;;) {
      checkHashLifetime(options);
      const read = await handle.read(buffer, 0, buffer.length, offset);
      checkHashLifetime(options);
      if (!read.bytesRead) break;
      offset += read.bytesRead;
      if (offset > maxBytes) fail("EDITOR_RUNTIME_DENIED");
      hash.update(buffer.subarray(0, read.bytesRead));
    }
    const finalHandle = await handle.stat({ bigint: true });
    checkHashLifetime(options);
    const finalPath = await physical.lstat(file, { bigint: true });
    checkHashLifetime(options);
    if (revision(finalHandle) !== fingerprint || revision(finalPath) !== fingerprint)
      fail("EDITOR_RUNTIME_DENIED");
    sha256 = hash.digest("hex");
  } finally {
    await handle.close();
  }
  checkHashLifetime(options);
  if (fingerprints.size >= 64) fingerprints.delete(fingerprints.keys().next().value!);
  fingerprints.set(file, { revision: fingerprint, sha256 });
  return sha256;
}
async function pin(value: ReplayRuntimeArtifact, maxBytes = 512 * 1024 * 1024): Promise<void> {
  if (
    !/^[a-f0-9]{64}$/.test(value.sha256) ||
    (await replayArtifactHash(value.path, maxBytes)) !== value.sha256
  )
    fail("EDITOR_RUNTIME_DENIED");
}
/** Standalone Node owner factory; Electron needs a separate installed attestation. */
export async function nodeReplayReadiness(
  entry: ReplayRuntimeArtifact,
  loader?: ReplayRuntimeArtifact,
): Promise<ReplaySelfNodeReadiness> {
  if (process.versions.electron || process.release.name !== "node") fail();
  const executable = await realpath(process.execPath);
  const jobHelper =
    process.platform === "win32" ? await realpath(projectJobHelperPath()) : undefined;
  return {
    kind: "node",
    executable: { path: executable, sha256: await replayArtifactHash(executable) },
    entry,
    loader,
    ...(jobHelper
      ? { jobHelper: { path: jobHelper, sha256: await replayArtifactHash(jobHelper) } }
      : {}),
    fuseRunAsNode: "not-applicable",
  };
}

/** Fixed self-node invocation; each call rechecks the owner and its artifact pins. */
export class ReplaySelfNodeBridge {
  private readonly expectedIdentity: string;
  constructor(
    private readonly ports: ReplaySelfNodePorts,
    initial: ReplaySelfNodeReadiness,
  ) {
    this.expectedIdentity = replayRuntimeIdentity(initial);
  }
  async validate(): Promise<ReplaySelfNodeReadiness> {
    try {
      const value = await this.ports.readiness();
      if (!value || replayRuntimeIdentity(value) !== this.expectedIdentity)
        fail("EDITOR_RUNTIME_DENIED");
      await this.assertRuntime(value);
      this.assertArchive(value);
      await this.pinRuntime(value);
      // Requery rather than accepting a readiness cache whose owner changed.
      const after = await this.ports.readiness();
      if (
        !after ||
        replayRuntimeIdentity(after) !== this.expectedIdentity ||
        after.fuseRunAsNode !== value.fuseRunAsNode
      )
        fail("EDITOR_RUNTIME_DENIED");
      if (
        after.kind === "electron" &&
        (after.qualification?.nodeMode !== true ||
          after.qualification.identity !== this.expectedIdentity)
      )
        fail();
      return value;
    } catch (error) {
      if (error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)) throw error;
      fail("EDITOR_UNAVAILABLE");
    }
  }
  private async assertRuntime(value: ReplaySelfNodeReadiness): Promise<void> {
    let actualKind: "electron" | "node" | undefined;
    if (process.versions.electron) actualKind = "electron";
    else if (process.release.name === "node") actualKind = "node";
    if (value.kind !== actualKind || (await realpath(process.execPath)) !== value.executable.path)
      fail();
    if (value.kind === "electron") {
      if (
        value.fuseRunAsNode !== "enabled" ||
        !value.runner ||
        value.loader ||
        value.qualification?.nodeMode !== true ||
        value.qualification.identity !== this.expectedIdentity
      )
        fail();
    } else if (value.fuseRunAsNode !== "not-applicable" || value.runner) fail();
  }
  private assertArchive(value: ReplaySelfNodeReadiness): void {
    if (value.entry.archive) {
      if (value.kind !== "electron") fail();
      const relative = path.relative(value.entry.archive.path, value.entry.path);
      if (
        !path.isAbsolute(value.entry.path) ||
        hasEditorControl(value.entry.path) ||
        !relative ||
        relative.startsWith("..") ||
        path.isAbsolute(relative) ||
        !/^[a-f0-9]{64}$/.test(value.entry.sha256)
      )
        fail("EDITOR_RUNTIME_DENIED");
    }
  }
  private async pinRuntime(value: ReplaySelfNodeReadiness): Promise<void> {
    await pin(value.executable);
    await pin(
      value.entry.archive ?? value.entry,
      value.entry.archive ? 512 * 1024 * 1024 : 64 * 1024,
    );
    if (
      value.entry.archive &&
      (!this.ports.verifyArchiveEntry || !(await this.ports.verifyArchiveEntry(value.entry)))
    )
      fail("EDITOR_RUNTIME_DENIED");
    if (value.runner) await pin(value.runner, 64 * 1024);
    if (value.loader) await pin(value.loader, 64 * 1024);
    if (process.platform === "win32") {
      if (!value.jobHelper || (await realpath(projectJobHelperPath())) !== value.jobHelper.path)
        fail();
      await pin(value.jobHelper);
    } else if (value.jobHelper) await pin(value.jobHelper);
  }
  private args(value: ReplaySelfNodeReadiness, mode: ReplayEditorMode, target?: string): string[] {
    if (mode !== "sequence" && mode !== "message") fail("EDITOR_MODE_DENIED");
    let runtimeArgs: string[] = [];
    if (value.runner) runtimeArgs = [value.runner.path, "node-script"];
    else if (value.loader) runtimeArgs = ["--import", pathToFileURL(value.loader.path).href];
    return [...runtimeArgs, value.entry.path, mode, ...(target === undefined ? [] : [target])];
  }
  async editorCommands(): Promise<{ GIT_SEQUENCE_EDITOR: string; GIT_EDITOR: string }> {
    const value = await this.validate();
    const command = (mode: ReplayEditorMode) => {
      const self = buildSelfNodeCommand(this.args(value, mode));
      if (self.env.ELECTRON_RUN_AS_NODE !== "1") fail();
      return (
        "ELECTRON_RUN_AS_NODE=1 " +
        [self.command, ...self.args]
          .map((part) => quoteReplayEditorArgument(part.replace(/\\/g, "/")))
          .join(" ")
      );
    };
    return { GIT_SEQUENCE_EDITOR: command("sequence"), GIT_EDITOR: command("message") };
  }
  async direct(
    mode: ReplayEditorMode,
    target: string,
    privateOverlay: Readonly<NodeJS.ProcessEnv>,
  ): Promise<ReturnType<typeof buildSelfNodeCommand>> {
    const value = await this.validate();
    const baseline = createExternalCommandProcessEnv(
      "git-replay-editor",
      process.env,
      privateOverlay,
    );
    return buildSelfNodeCommand(this.args(value, mode, target), baseline);
  }
}
