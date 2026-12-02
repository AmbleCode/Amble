import { createHash, type Hash } from "node:crypto";
import type { Stats } from "node:fs";
import {
  lstat,
  mkdtemp,
  open,
  realpath,
  rename,
  rmdir,
  unlink,
  type FileHandle,
} from "node:fs/promises";
import path from "node:path";

const MAX_METADATA = 64 * 1024;
const MAX_BINARY = 512 * 1024 * 1024;
const MIN_BINARY = 1024 * 1024;
const COPY_DEADLINE_MS = 30_000;

export interface OpenCodeNativeTarget {
  platform: string;
  arch: string;
  libc?: "glibc" | "musl";
}

interface PackageMetadata {
  name?: string;
  version?: string;
  bin?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  os?: string[];
  cpu?: string[];
  scripts?: Record<string, unknown>;
  dependencies?: Record<string, unknown>;
}

interface MaterializationInput {
  tools: string;
  lock: string;
  version: string;
  signal: AbortSignal;
  target?: OpenCodeNativeTarget;
}

interface LockedPackage extends PackageMetadata {
  optional?: boolean;
  resolved?: string;
  integrity?: string;
}

interface InstallLock {
  packages?: Record<string, LockedPackage>;
}

interface NativeSelection {
  input: MaterializationInput;
  target: OpenCodeNativeTarget;
  packageName: string;
}

interface NativeCopyContext extends NativeSelection {
  source: string;
  destination: string;
  parent: string;
}

interface ByteCopyContext {
  sourceHandle: FileHandle;
  output: FileHandle;
  hash: Hash;
  buffer: Buffer;
  deadline: number;
  signal: AbortSignal;
  size: number;
}

function invalid(): never {
  throw new Error("PROVIDER_INSTALL_BINARY");
}

function contained(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

function currentTarget(): OpenCodeNativeTarget {
  if (process.platform !== "linux") return { platform: process.platform, arch: process.arch };
  const report = process.report.getReport() as { header?: { glibcVersionRuntime?: string } };
  return {
    platform: process.platform,
    arch: process.arch,
    libc: report.header?.glibcVersionRuntime ? "glibc" : "musl",
  };
}

/** Select an already locked compatible binary without running CPU probes. */
export function openCodeNativePackage(target: OpenCodeNativeTarget): string {
  if (target.arch !== "x64" && target.arch !== "arm64") return invalid();
  const platform = target.platform === "win32" ? "windows" : target.platform;
  if (platform !== "windows" && platform !== "darwin" && platform !== "linux") return invalid();
  if (platform === "linux" && target.libc !== "glibc" && target.libc !== "musl") return invalid();
  // Baseline x64 requires no AVX2 probe or process. ARM64 uses its native package.
  const baseline = target.arch === "x64" ? "-baseline" : "";
  const musl = platform === "linux" && target.libc === "musl" ? "-musl" : "";
  return `@opencode/cli-${platform}-${target.arch}${baseline}${musl}`;
}

async function jsonFile(file: string): Promise<PackageMetadata> {
  const entry = await lstat(file);
  if (!entry.isFile() || entry.isSymbolicLink()) return invalid();
  const handle = await open(file, "r");
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 2 || stat.size > MAX_METADATA) return invalid();
    const bytes = Buffer.alloc(MAX_METADATA + 1);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
    if (bytesRead > MAX_METADATA || bytesRead !== stat.size) return invalid();
    const value = JSON.parse(bytes.subarray(0, bytesRead).toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
    return value;
  } finally {
    await handle.close();
  }
}

function nativeHeader(bytes: Buffer, platform: string): boolean {
  if (platform === "win32") return bytes[0] === 0x4d && bytes[1] === 0x5a;
  if (platform === "linux") return bytes.subarray(0, 4).toString("hex") === "7f454c46";
  return ["cffaedfe", "feedfacf", "cafebabe", "bebafeca", "cafebabf", "bfbafeca"].includes(
    bytes.subarray(0, 4).toString("hex"),
  );
}

function targetList(value: unknown, expected: string): boolean {
  return Array.isArray(value) && value.length === 1 && value[0] === expected;
}

function validCliLock(
  root: LockedPackage | undefined,
  cli: LockedPackage | undefined,
  packageName: string,
  version: string,
): boolean {
  return (
    root?.dependencies?.["@opencode/cli"] === version &&
    cli?.version === version &&
    cli?.optionalDependencies?.[packageName] === version
  );
}

function validNativeLock(
  native: LockedPackage | undefined,
  target: OpenCodeNativeTarget,
  version: string,
  resolved: string,
): boolean {
  return (
    native?.version === version &&
    native?.optional === true &&
    targetList(native?.os, target.platform) &&
    targetList(native?.cpu, target.arch) &&
    native?.resolved === resolved &&
    /^sha512-[A-Za-z0-9+/]{86}==$/.test(native?.integrity ?? "")
  );
}

function validLock(lock: InstallLock, context: NativeSelection): boolean {
  const cliLock = lock.packages?.["node_modules/@opencode/cli"];
  const nativeLock = lock.packages?.[`node_modules/${context.packageName}`];
  const tarName = context.packageName.slice("@opencode/".length);
  return (
    validCliLock(lock.packages?.[""], cliLock, context.packageName, context.input.version) &&
    validNativeLock(
      nativeLock,
      context.target,
      context.input.version,
      `https://registry.npmjs.org/${context.packageName}/-/${tarName}-${context.input.version}.tgz`,
    )
  );
}

function validCliMetadata(
  metadata: PackageMetadata,
  packageName: string,
  version: string,
): boolean {
  return (
    metadata.name === "@opencode/cli" &&
    metadata.version === version &&
    metadata.bin?.opencode?.replace(/^\.\//, "") === "bin/opencode.exe" &&
    metadata.optionalDependencies?.[packageName] === version
  );
}

function validNativeMetadata(
  metadata: PackageMetadata,
  packageName: string,
  target: OpenCodeNativeTarget,
  version: string,
): boolean {
  return (
    metadata.name === packageName &&
    metadata.version === version &&
    targetList(metadata.os, target.platform) &&
    targetList(metadata.cpu, target.arch) &&
    Object.keys(metadata.scripts ?? {}).length === 0 &&
    Object.keys(metadata.dependencies ?? {}).length === 0
  );
}

function regularFile(entry: Stats): boolean {
  return entry.isFile() && !entry.isSymbolicLink();
}

function invalidSourceStat(stat: Stats): boolean {
  return !stat.isFile() || stat.size < MIN_BINARY || stat.size > MAX_BINARY;
}

function sourceChanged(initial: Stats, final: Stats): boolean {
  return (
    final.size !== initial.size ||
    final.mtimeMs !== initial.mtimeMs ||
    final.ctimeMs !== initial.ctimeMs
  );
}

function checkCopyBoundary(signal: AbortSignal, deadline: number): void {
  signal.throwIfAborted();
  if (performance.now() > deadline) return invalid();
}

async function copyNativeBytes(context: ByteCopyContext): Promise<number> {
  const { sourceHandle, output, buffer, hash, deadline, signal, size } = context;
  let offset = 0;
  while (offset < size) {
    checkCopyBoundary(signal, deadline);
    const { bytesRead } = await sourceHandle.read(
      buffer,
      0,
      Math.min(buffer.length, size - offset),
      offset,
    );
    if (bytesRead === 0) return invalid();
    let written = 0;
    while (written < bytesRead) {
      checkCopyBoundary(signal, deadline);
      const result = await output.write(buffer, written, bytesRead - written, offset + written);
      if (result.bytesWritten === 0) return invalid();
      written += result.bytesWritten;
    }
    hash.update(buffer.subarray(0, bytesRead));
    offset += bytesRead;
  }
  return offset;
}

/**
 * npm ci owns locked download/SRI verification. This operation performs only a
 * bounded local copy; it never runs upstream postinstall, npm or a native child.
 */
export async function materializeOpenCodeV2Native(input: MaterializationInput) {
  try {
    return await copyNative(input);
  } catch (cause) {
    input.signal.throwIfAborted();
    throw new Error("PROVIDER_INSTALL_BINARY", { cause });
  }
}

async function copyNative(input: MaterializationInput) {
  input.signal.throwIfAborted();
  const target = input.target ?? currentTarget();
  const packageName = openCodeNativePackage(target);
  // Review a new pin/schema deliberately instead of silently accepting another CLI.
  if (input.version !== "2.1.2" || Buffer.byteLength(input.lock) > 1024 * 1024) return invalid();
  const lock: InstallLock = JSON.parse(input.lock);
  const context = { input, target, packageName };
  if (!validLock(lock, context)) return invalid();

  const tools = await realpath(input.tools);
  const cli = path.join(tools, "node_modules", "@opencode", "cli");
  const native = path.join(tools, "node_modules", ...packageName.split("/"));
  for (const directory of [cli, native]) {
    if (path.relative(directory, await realpath(directory)) !== "") return invalid();
  }
  const cliMetadata = await jsonFile(path.join(cli, "package.json"));
  const metadata = await jsonFile(path.join(native, "package.json"));
  if (
    !validCliMetadata(cliMetadata, packageName, input.version) ||
    !validNativeMetadata(metadata, packageName, target, input.version)
  )
    return invalid();

  const source = path.join(
    native,
    "bin",
    target.platform === "win32" ? "opencode.exe" : "opencode",
  );
  const destination = path.join(cli, "bin", "opencode.exe");
  const parent = path.dirname(destination);
  if (path.relative(parent, await realpath(parent)) !== "") return invalid();
  for (const [file, root] of [
    [source, native],
    [destination, cli],
  ] as const) {
    const entry = await lstat(file);
    if (!regularFile(entry) || !contained(root, await realpath(file))) return invalid();
  }
  // Invocation starts open immediately; this join completes only after owned cleanup.
  const result = await stageNativeCopy({ input, target, packageName, source, destination, parent });
  return result;
}

async function stageNativeCopy(context: NativeCopyContext) {
  const { input, target, packageName, source, destination, parent } = context;
  const sourceHandle = await open(source, "r");
  let staging: string | undefined;
  let stagedFile: string | undefined;
  try {
    const initial = await sourceHandle.stat();
    if (invalidSourceStat(initial)) return invalid();
    const header = Buffer.alloc(4);
    if (
      (await sourceHandle.read(header, 0, 4, 0)).bytesRead !== 4 ||
      !nativeHeader(header, target.platform)
    )
      return invalid();
    staging = await mkdtemp(path.join(parent, ".amble-native-"));
    stagedFile = path.join(staging, "opencode.exe");
    const output = await open(stagedFile, "wx", 0o700);
    const hash = createHash("sha256");
    const buffer = Buffer.alloc(1024 * 1024);
    const deadline = performance.now() + COPY_DEADLINE_MS;
    let offset = 0;
    try {
      // Join before the final source proof; no copy remains pending at stat/chmod.
      offset = await copyNativeBytes({
        sourceHandle,
        output,
        hash,
        buffer,
        deadline,
        signal: input.signal,
        size: initial.size,
      });
      const final = await sourceHandle.stat();
      if (sourceChanged(initial, final)) return invalid();
      await output.chmod(0o755);
    } finally {
      await output.close();
    }
    checkCopyBoundary(input.signal, deadline);
    const entry = await lstat(destination);
    if (!regularFile(entry) || path.relative(destination, await realpath(destination)) !== "") {
      return invalid();
    }
    await rename(stagedFile, destination);
    return { packageName, bytes: offset, sha256: hash.digest("hex") };
  } finally {
    await sourceHandle.close();
    if (stagedFile) await unlink(stagedFile).catch(() => {});
    if (staging) await rmdir(staging).catch(() => {});
  }
}
