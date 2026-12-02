import { createHash } from "node:crypto";
import { constants, lstatSync, realpathSync, type BigIntStats } from "node:fs";
import { promises as fs } from "node:fs";
import path from "node:path";
import { isPathInsideRoot } from "../../../utils/path.js";
import { readExplorerFileBytes, type ExplorerFileKind } from "../service.js";
import type { SourceReadPolicy } from "../workspace-search.js";

export interface DirectorySnapshotBinding {
  readonly sourceRoot: string;
  readonly destinationParent: string;
  readonly destinationRoot: string;
}

export interface DirectorySnapshotStep {
  readonly operation: "read" | "create-directory" | "write-file" | "complete";
  readonly relativePath: string;
}

/** Host-only original caller binding. Neither callback may adopt a new project/root. */
export interface DirectorySnapshotAuthority {
  recheckSource(binding: DirectorySnapshotBinding, step: DirectorySnapshotStep): Promise<void>;
  recheckDestination(binding: DirectorySnapshotBinding, step: DirectorySnapshotStep): Promise<void>;
  /** Final synchronous gate before destination mutations and after gateway reads. */
  assertCurrent(binding: DirectorySnapshotBinding, step: DirectorySnapshotStep): void;
}

export interface DirectorySnapshotEntry {
  readonly relativePath: string;
  readonly kind: "file" | "directory";
  readonly sourceRevision: string;
  bytes: number;
  complete: boolean;
  sha256?: string;
  destinationRevision?: string;
}

type SnapshotFailure = "denied" | "conflict" | "limit" | "cancelled" | "failed";
export interface DirectorySnapshotResult {
  status: "completed" | "partial" | SnapshotFailure;
  failure?: SnapshotFailure;
  /** True only after this invocation exclusively creates its root. Never implies completion. */
  created: boolean;
  destinationRoot: string;
  destinationIdentity?: string;
  entries: DirectorySnapshotEntry[];
}

export interface DirectorySnapshotInput {
  /** Absolute, already-authorized registered source; links anywhere in the path deny. */
  sourceRoot: string;
  /** Existing independently authorized host destination. */
  destinationParent: string;
  /** Stable name saved by the caller before invocation; never automatically replaced. */
  destinationName: string;
  signal: AbortSignal;
  authority: DirectorySnapshotAuthority;
  readPolicy: SourceReadPolicy;
  /** Content permission is explicit: text-path permission does not imply arbitrary binary access. */
  authorizeContent(input: {
    root: string;
    relativePath: string;
    kind: ExplorerFileKind;
    size: number;
  }): Promise<boolean>;
  /** Awaited durable receipt before any descendants are populated. Failure retains this root. */
  onCreated(
    outcome: Readonly<{ destinationRoot: string; destinationIdentity: string; created: true }>,
  ): Promise<void>;
  limits: {
    maxEntries: number;
    maxFileBytes: number;
    maxTotalBytes: number;
    maxDepth: number;
    /** Cooperative deadline checked around every awaited operation; does not kill caller callbacks. */
    deadlineMs: number;
  };
}

class SnapshotError extends Error {
  constructor(readonly failure: SnapshotFailure) {
    super(`Directory snapshot ${failure}`);
  }
}
function deny(failure: SnapshotFailure): never {
  throw new SnapshotError(failure);
}
function identity(stats: BigIntStats): string {
  return `${stats.dev}:${stats.ino}`;
}
function revision(stats: BigIntStats): string {
  return `${identity(stats)}:${stats.size}:${stats.mtimeNs}`;
}
function version(stats: BigIntStats): string {
  return `${revision(stats)}:${stats.ctimeNs}:${stats.mode}:${stats.nlink}`;
}
function samePath(left: string, right: string): boolean {
  return process.platform === "win32" ? left.toLowerCase() === right.toLowerCase() : left === right;
}
function validName(name: string): boolean {
  return (
    Boolean(name) &&
    name !== "." &&
    name !== ".." &&
    !/[\\/:*?"<>|]/.test(name) &&
    !Array.from(name).some(
      (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    ) &&
    !/[. ]$/.test(name) &&
    !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
  );
}

/** Reject every linked ancestor, not just a final leaf which happens to resolve inside the root. */
function strictDirectory(directory: string): BigIntStats {
  const resolved = path.resolve(directory);
  let current = path.parse(resolved).root;
  let stats = lstatSync(current, { bigint: true });
  for (const segment of path.relative(current, resolved).split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    stats = lstatSync(current, { bigint: true });
    if (stats.isSymbolicLink() || !stats.isDirectory()) deny("denied");
  }
  if (!samePath(realpathSync(resolved), resolved)) deny("denied");
  return stats;
}

/**
 * Gateway-owned, create-only tree capture. No raw recursive copy, deletion,
 * workspace registration, provider initialization or ambient Owner fallback.
 */
export async function createDirectorySnapshot(
  input: DirectorySnapshotInput,
): Promise<DirectorySnapshotResult> {
  const destinationRoot = path.resolve(input.destinationParent, input.destinationName);
  const result: DirectorySnapshotResult = {
    status: "failed",
    created: false,
    destinationRoot,
    entries: [],
  };
  const started = performance.now();
  const limits = Object.freeze({ ...input.limits });
  const binding = Object.freeze({
    sourceRoot: path.resolve(input.sourceRoot),
    destinationParent: path.resolve(input.destinationParent),
    destinationRoot,
  });
  const source = new Map<string, { stats: BigIntStats; directory: boolean }>();
  const destinations = new Map<
    string,
    { identity: string; directory: boolean; completedVersion?: string }
  >();
  let sourceIdentity: string | undefined;
  let destinationParentIdentity: string | undefined;
  let seen = 0;
  let totalBytes = 0;

  const budget = () => {
    if (input.signal.aborted) deny("cancelled");
    if (performance.now() - started >= limits.deadlineMs) deny("limit");
  };
  const callerCurrent = (step: DirectorySnapshotStep) => {
    budget();
    try {
      input.authority.assertCurrent(binding, step);
    } catch {
      deny(input.signal.aborted ? "cancelled" : "denied");
    }
  };
  const rootsCurrent = () => {
    if (
      identity(strictDirectory(binding.sourceRoot)) !== sourceIdentity ||
      identity(strictDirectory(binding.destinationParent)) !== destinationParentIdentity
    )
      deny("conflict");
  };
  const sourceCurrent = (relativePath: string) => {
    const absolute = path.join(binding.sourceRoot, relativePath);
    strictDirectory(path.dirname(absolute));
    const stats = lstatSync(absolute, { bigint: true });
    const pinned = source.get(relativePath);
    if (
      !pinned ||
      stats.isSymbolicLink() ||
      (pinned.directory ? !stats.isDirectory() : !stats.isFile() || stats.nlink !== 1n) ||
      version(stats) !== version(pinned.stats)
    )
      deny("conflict");
    return stats;
  };
  const destinationCurrent = (relativePath: string, includeLeaf: boolean) => {
    const segments = relativePath === "." ? [] : relativePath.split("/");
    let key = ".";
    for (let i = 0; i <= segments.length; i += 1) {
      if (i > 0) key = segments.slice(0, i).join("/");
      if (i === segments.length && !includeLeaf) break;
      const pinned = destinations.get(key);
      if (!pinned) deny("conflict");
      const absolute = path.join(binding.destinationRoot, key);
      const stats = pinned.directory
        ? strictDirectory(absolute)
        : lstatSync(absolute, { bigint: true });
      if (
        stats.isSymbolicLink() ||
        identity(stats) !== pinned.identity ||
        (pinned.directory ? !stats.isDirectory() : !stats.isFile() || stats.nlink !== 1n)
      )
        deny("conflict");
      if (pinned.completedVersion && pinned.completedVersion !== version(stats)) deny("conflict");
    }
  };
  const current = (step: DirectorySnapshotStep, destinationExists = false) => {
    budget();
    rootsCurrent();
    sourceCurrent(step.relativePath);
    if (result.created) destinationCurrent(step.relativePath, destinationExists);
    callerCurrent(step);
  };
  const recheck = async (step: DirectorySnapshotStep) => {
    budget();
    try {
      await input.authority.recheckSource(binding, step);
      budget();
      await input.authority.recheckDestination(binding, step);
    } catch (error) {
      if (error instanceof SnapshotError) throw error;
      deny(input.signal.aborted ? "cancelled" : "denied");
    }
    budget();
  };
  const admitEntry = async (relativePath: string, directory: boolean) => {
    const policyInput = { root: binding.sourceRoot, relativePath };
    if (!(await input.readPolicy.authorizeEntry({ ...policyInput, directory }))) deny("denied");
    budget();
    if (!directory && !(await input.readPolicy.authorizeListing(policyInput))) deny("denied");
    budget();
  };
  const capture = (relativePath: string, directory: boolean) => {
    if (++seen > limits.maxEntries) deny("limit");
    const absolute = path.join(binding.sourceRoot, relativePath);
    strictDirectory(path.dirname(absolute));
    const stats = lstatSync(absolute, { bigint: true });
    if (
      stats.isSymbolicLink() ||
      (directory ? !stats.isDirectory() : !stats.isFile() || stats.nlink !== 1n)
    )
      deny("denied");
    source.set(relativePath, { stats, directory });
    return stats;
  };

  const copyFile = async (relativePath: string) => {
    await admitEntry(relativePath, false);
    const stats = capture(relativePath, false);
    const policyInput = { root: binding.sourceRoot, relativePath };
    const policyLimit =
      input.readPolicy.fileReadMaxBytes?.(relativePath) ?? input.readPolicy.maxBytes;
    if (!Number.isSafeInteger(policyLimit) || policyLimit < 1) deny("denied");
    const ceiling = Math.min(policyLimit, limits.maxFileBytes, limits.maxTotalBytes - totalBytes);
    if (stats.size > BigInt(ceiling)) deny("limit");
    if (!(await input.readPolicy.authorizeRead(policyInput))) deny("denied");
    const read: DirectorySnapshotStep = { operation: "read", relativePath };
    await recheck(read);
    current(read);
    // The gateway requires a positive sentinel bound even for an admitted empty file.
    const file = await readExplorerFileBytes({ ...policyInput, maxBytes: Math.max(1, ceiling) });
    current(read);
    if (file.revision !== revision(stats) || file.bytes.byteLength !== Number(stats.size))
      deny("conflict");
    if (!(await input.authorizeContent({ ...policyInput, kind: file.kind, size: file.size })))
      deny("denied");
    const step: DirectorySnapshotStep = { operation: "write-file", relativePath };
    await recheck(step);
    current(step);
    const handle = await fs.open(
      path.join(binding.destinationRoot, relativePath),
      constants.O_WRONLY |
        constants.O_CREAT |
        constants.O_EXCL |
        (process.platform === "win32" ? 0 : constants.O_NOFOLLOW),
      0o600,
    );
    const entry: DirectorySnapshotEntry = {
      relativePath,
      kind: "file",
      sourceRevision: revision(stats),
      bytes: 0,
      complete: false,
    };
    result.entries.push(entry);
    try {
      const opened = await handle.stat({ bigint: true });
      destinations.set(relativePath, { identity: identity(opened), directory: false });
      let writeVersion = version(opened);
      const assertWriteCurrent = () => {
        current(step, true);
        const actual = lstatSync(path.join(binding.destinationRoot, relativePath), {
          bigint: true,
        });
        if (version(actual) !== writeVersion || actual.size !== BigInt(entry.bytes))
          deny("conflict");
        callerCurrent(step);
      };
      while (entry.bytes < file.bytes.byteLength) {
        await recheck(step);
        assertWriteCurrent();
        const { bytesWritten } = await handle.write(
          file.bytes,
          entry.bytes,
          Math.min(64 * 1024, file.bytes.byteLength - entry.bytes),
          entry.bytes,
        );
        if (bytesWritten <= 0) deny("failed");
        entry.bytes += bytesWritten;
        totalBytes += bytesWritten;
        const written = await handle.stat({ bigint: true });
        current(step, true);
        if (written.size !== BigInt(entry.bytes)) deny("conflict");
        writeVersion = version(written);
      }
      assertWriteCurrent();
      await handle.chmod(Number(stats.mode & 0o777n));
      current(step, true);
      await handle.sync();
      current(step, true);
    } finally {
      await handle.close();
    }
    // Verify actual destination bytes after closure. Metadata alone cannot establish
    // that an earlier chunk still contains what we wrote; never repair an external edit.
    await recheck(step);
    current(step, true);
    const beforeRead = lstatSync(path.join(binding.destinationRoot, relativePath), {
      bigint: true,
    });
    if (beforeRead.size !== BigInt(file.bytes.byteLength)) deny("conflict");
    const copied = await readExplorerFileBytes({
      root: binding.destinationRoot,
      relativePath,
      maxBytes: Math.max(1, file.bytes.byteLength),
    });
    current(step, true);
    const completed = lstatSync(path.join(binding.destinationRoot, relativePath), { bigint: true });
    const expectedHash = createHash("sha256").update(file.bytes).digest("hex");
    const actualHash = createHash("sha256").update(copied.bytes).digest("hex");
    if (
      version(completed) !== version(beforeRead) ||
      copied.revision !== revision(beforeRead) ||
      copied.bytes.byteLength !== file.bytes.byteLength ||
      actualHash !== expectedHash
    )
      deny("conflict");
    callerCurrent(step);
    destinations.set(relativePath, {
      identity: identity(completed),
      directory: false,
      completedVersion: version(completed),
    });
    entry.destinationRevision = revision(completed);
    entry.sha256 = actualHash;
    entry.complete = true;
  };

  const verifyDestinationMembership = async () => {
    const observed = new Set<string>();
    const visit = async (relativePath: string, depth: number): Promise<void> => {
      if (depth > limits.maxDepth) deny("limit");
      const step: DirectorySnapshotStep = { operation: "complete", relativePath };
      current(step, true);
      if (observed.has(relativePath)) deny("conflict");
      observed.add(relativePath);
      if (observed.size > limits.maxEntries) deny("limit");
      const pinned = destinations.get(relativePath);
      if (!pinned?.directory) deny("conflict");
      const absolute = path.join(binding.destinationRoot, relativePath);
      const beforeWalk = version(strictDirectory(absolute));
      const directory = await fs.opendir(absolute);
      for await (const child of directory) {
        current(step, true);
        const childPath = relativePath === "." ? child.name : `${relativePath}/${child.name}`;
        const expected = destinations.get(childPath);
        if (
          !expected ||
          child.isSymbolicLink() ||
          (expected.directory ? !child.isDirectory() : !child.isFile()) ||
          observed.has(childPath)
        )
          deny("conflict");
        destinationCurrent(childPath, true);
        if (expected.directory) await visit(childPath, depth + 1);
        else {
          observed.add(childPath);
          if (observed.size > limits.maxEntries) deny("limit");
        }
      }
      current(step, true);
      if (version(strictDirectory(absolute)) !== beforeWalk) deny("conflict");
      // Once enumerated, later awaits may not change this directory's membership.
      pinned.completedVersion = beforeWalk;
    };
    await visit(".", 0);
    if (observed.size !== destinations.size) deny("conflict");
  };

  const walk = async (relativePath: string, depth: number): Promise<void> => {
    if (depth > limits.maxDepth) deny("limit");
    const read: DirectorySnapshotStep = { operation: "read", relativePath };
    await recheck(read);
    current(read, true);
    const directory = await fs.opendir(path.join(binding.sourceRoot, relativePath));
    for await (const child of directory) {
      budget();
      if (
        !validName(child.name) ||
        child.isSymbolicLink() ||
        (!child.isDirectory() && !child.isFile())
      )
        deny("denied");
      const childPath = relativePath === "." ? child.name : `${relativePath}/${child.name}`;
      if (child.isDirectory()) {
        if (depth + 1 > limits.maxDepth) deny("limit");
        await admitEntry(childPath, true);
        const stats = capture(childPath, true);
        const step: DirectorySnapshotStep = {
          operation: "create-directory",
          relativePath: childPath,
        };
        await recheck(step);
        current(step);
        await fs.mkdir(path.join(binding.destinationRoot, childPath), { mode: 0o700 });
        const entry: DirectorySnapshotEntry = {
          relativePath: childPath,
          kind: "directory",
          sourceRevision: revision(stats),
          bytes: 0,
          complete: false,
        };
        result.entries.push(entry);
        destinations.set(childPath, {
          identity: identity(strictDirectory(path.join(binding.destinationRoot, childPath))),
          directory: true,
        });
        await walk(childPath, depth + 1);
        current(step, true);
        entry.complete = true;
      } else {
        await copyFile(childPath);
      }
    }
    current(read, true);
  };

  try {
    if (
      !path.isAbsolute(input.sourceRoot) ||
      !path.isAbsolute(input.destinationParent) ||
      !validName(input.destinationName) ||
      [
        limits.maxEntries,
        limits.maxFileBytes,
        limits.maxTotalBytes,
        limits.maxDepth,
        limits.deadlineMs,
      ].some((value) => !Number.isSafeInteger(value) || value < 1)
    )
      deny("denied");
    if (
      isPathInsideRoot(binding.sourceRoot, binding.destinationRoot) ||
      isPathInsideRoot(binding.destinationRoot, binding.sourceRoot)
    )
      deny("denied");
    const rootStep: DirectorySnapshotStep = { operation: "create-directory", relativePath: "." };
    callerCurrent(rootStep);
    sourceIdentity = identity(strictDirectory(binding.sourceRoot));
    destinationParentIdentity = identity(strictDirectory(binding.destinationParent));
    capture(".", true);
    await recheck(rootStep);
    await admitEntry(".", true);
    current(rootStep);
    await fs.mkdir(binding.destinationRoot, { mode: 0o700 });
    result.created = true;
    result.destinationIdentity = identity(strictDirectory(binding.destinationRoot));
    destinations.set(".", { identity: result.destinationIdentity, directory: true });
    await input.onCreated(
      Object.freeze({
        destinationRoot: binding.destinationRoot,
        destinationIdentity: result.destinationIdentity,
        created: true,
      }),
    );
    current(rootStep, true);
    await walk(".", 0);
    const complete: DirectorySnapshotStep = { operation: "complete", relativePath: "." };
    await recheck(complete);
    await verifyDestinationMembership();
    for (const relativePath of source.keys()) {
      budget();
      sourceCurrent(relativePath);
    }
    for (const relativePath of destinations.keys()) {
      budget();
      destinationCurrent(relativePath, true);
    }
    current(complete, true);
    result.status = "completed";
    return result;
  } catch (error) {
    let failure: SnapshotFailure = "failed";
    if (error instanceof SnapshotError) failure = error.failure;
    else if ((error as NodeJS.ErrnoException).code === "EEXIST") failure = "conflict";
    result.status = result.created ? "partial" : failure;
    result.failure = failure;
    return result;
  }
}
