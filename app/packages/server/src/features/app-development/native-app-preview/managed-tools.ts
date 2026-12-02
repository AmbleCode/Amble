import { createHash } from "node:crypto";

const MAX_ARTIFACT_BYTES = 512 * 1024 * 1024;
const MAX_TIMEOUT_MS = 30 * 60_000;
const MAX_METADATA_BYTES = 64 * 1024;
const SHA256 = /^[a-f0-9]{64}$/u;

export type ManagedToolErrorCode =
  | "MANAGED_TOOL_INVALID_MANIFEST"
  | "MANAGED_TOOL_LICENSE_REQUIRED"
  | "MANAGED_TOOL_LICENSE_STALE"
  | "MANAGED_TOOL_UNSUPPORTED_ARCHITECTURE"
  | "MANAGED_TOOL_UNTRUSTED_REDIRECT"
  | "MANAGED_TOOL_DOWNLOAD_FAILED"
  | "MANAGED_TOOL_ARTIFACT_TOO_LARGE"
  | "MANAGED_TOOL_HASH_MISMATCH"
  | "MANAGED_TOOL_CANCELLED"
  | "MANAGED_TOOL_INSTALL_FAILED"
  | "MANAGED_TOOL_CLEANUP_FAILED";

export class ManagedToolError extends Error {
  constructor(readonly code: ManagedToolErrorCode) {
    super(code);
    this.name = "ManagedToolError";
  }
}
export interface ManagedToolHost {
  platform: NodeJS.Platform;
  architecture: NodeJS.Architecture;
}
export interface ManagedToolManifest {
  id: string;
  version: string;
  sourceUrl: string;
  sha256: string;
  bytes: number;
  provenanceUrl: string;
  provenanceDescription: string;
  noticeLicense: string;
  licenseText: string;
  licenseTextDigest: string;
  supportedHosts: readonly ManagedToolHost[];
}
export interface ManagedToolLicenseAcceptance {
  artifactId: string;
  version: string;
  sourceUrl: string;
  sha256: string;
  licenseTextDigest: string;
  accepted: boolean;
}
export interface ManagedToolTempFile {
  write(chunk: Uint8Array, signal: AbortSignal): Promise<void>;
  commit(signal: AbortSignal): Promise<string>;
  discard(signal: AbortSignal): Promise<void>;
}
export interface ManagedToolDownload {
  status: number;
  finalUrl: string;
  body: AsyncIterable<Uint8Array>;
  /** Must cancel and await the body's active reader, including any pending next(). */
  close(): Promise<void>;
}
export interface ManagedToolOperations {
  download(url: string, signal: AbortSignal): Promise<ManagedToolDownload>;
  createTempFile(signal: AbortSignal): Promise<ManagedToolTempFile>;
  install(path: string, manifest: ManagedToolManifest, signal: AbortSignal): Promise<void>;
  host?: ManagedToolHost;
  timeoutMs?: number;
}
function fail(code: ManagedToolErrorCode): never {
  throw new ManagedToolError(code);
}
function ensureSignal(signal: AbortSignal): void {
  if (signal.aborted) fail("MANAGED_TOOL_CANCELLED");
}
function pinnedHttps(value: string): boolean {
  try {
    const url = new URL(value);
    const officialCommandLineTools =
      /^https:\/\/dl\.google\.com\/android\/repository\/commandlinetools-(?:win|linux|mac_x86_64|mac_arm64)-[0-9]+_latest\.zip$/u.test(
        value,
      );
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.hash &&
      (!/latest/iu.test(url.pathname) || officialCommandLineTools)
    );
  } catch {
    return false;
  }
}
function validMetadata(manifest: ManagedToolManifest): boolean {
  return (
    manifest.provenanceDescription.trim().length > 0 &&
    manifest.noticeLicense.trim().length > 0 &&
    manifest.licenseText.trim().length > 0 &&
    Buffer.byteLength(manifest.provenanceDescription, "utf8") <= MAX_METADATA_BYTES &&
    Buffer.byteLength(manifest.noticeLicense, "utf8") <= MAX_METADATA_BYTES &&
    Buffer.byteLength(manifest.licenseText, "utf8") <= MAX_METADATA_BYTES
  );
}
function validHosts(hosts: readonly ManagedToolHost[]): boolean {
  return (
    hosts.length > 0 &&
    hosts.every((host) => ["darwin", "linux", "win32"].includes(host.platform)) &&
    new Set(hosts.map((host) => `${host.platform}:${host.architecture}`)).size === hosts.length
  );
}
function validateManifest(manifest: ManagedToolManifest): void {
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u.test(manifest.id) ||
    !/^[0-9A-Za-z][0-9A-Za-z._+-]{0,63}$/u.test(manifest.version) ||
    manifest.version.toLowerCase() === "latest" ||
    !pinnedHttps(manifest.sourceUrl) ||
    !pinnedHttps(manifest.provenanceUrl) ||
    !validMetadata(manifest) ||
    !SHA256.test(manifest.sha256) ||
    !SHA256.test(manifest.licenseTextDigest) ||
    createHash("sha256").update(manifest.licenseText, "utf8").digest("hex") !==
      manifest.licenseTextDigest ||
    !Number.isSafeInteger(manifest.bytes) ||
    manifest.bytes < 1 ||
    manifest.bytes > MAX_ARTIFACT_BYTES ||
    !validHosts(manifest.supportedHosts)
  )
    fail("MANAGED_TOOL_INVALID_MANIFEST");
}
function validateAcceptance(
  manifest: ManagedToolManifest,
  acceptance: ManagedToolLicenseAcceptance | undefined,
): void {
  if (!acceptance || !acceptance.accepted) fail("MANAGED_TOOL_LICENSE_REQUIRED");
  if (
    acceptance.artifactId !== manifest.id ||
    acceptance.version !== manifest.version ||
    acceptance.sourceUrl !== manifest.sourceUrl ||
    acceptance.sha256 !== manifest.sha256 ||
    acceptance.licenseTextDigest !== manifest.licenseTextDigest
  )
    fail("MANAGED_TOOL_LICENSE_STALE");
}
function deadlineSignal(
  parent: AbortSignal,
  timeoutMs: number,
): { signal: AbortSignal; dispose: () => void } {
  const controller = new AbortController();
  const abort = () => controller.abort();
  parent.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();
  return {
    signal: controller.signal,
    dispose: () => {
      clearTimeout(timer);
      parent.removeEventListener("abort", abort);
    },
  };
}
async function downloadResponse(
  manifest: ManagedToolManifest,
  operations: ManagedToolOperations,
  signal: AbortSignal,
): Promise<ManagedToolDownload> {
  let response: ManagedToolDownload;
  try {
    response = await operations.download(manifest.sourceUrl, signal);
  } catch {
    if (signal.aborted) fail("MANAGED_TOOL_CANCELLED");
    fail("MANAGED_TOOL_DOWNLOAD_FAILED");
  }
  try {
    ensureSignal(signal);
  } catch (error) {
    try {
      await response.close();
    } catch {
      fail("MANAGED_TOOL_CLEANUP_FAILED");
    }
    throw error;
  }
  const source = new URL(manifest.sourceUrl);
  const deny = async (code: ManagedToolErrorCode): Promise<never> => {
    try {
      await response.close();
    } catch {
      fail("MANAGED_TOOL_CLEANUP_FAILED");
    }
    fail(code);
  };
  let final: URL;
  try {
    final = new URL(response.finalUrl);
  } catch {
    return deny("MANAGED_TOOL_UNTRUSTED_REDIRECT");
  }
  if (final.protocol !== "https:" || final.origin !== source.origin)
    return deny("MANAGED_TOOL_UNTRUSTED_REDIRECT");
  if (response.status < 200 || response.status >= 300) return deny("MANAGED_TOOL_DOWNLOAD_FAILED");
  return response;
}
async function nextWithAbort<T>(
  iterator: AsyncIterator<T>,
  signal: AbortSignal,
): Promise<IteratorResult<T>> {
  if (signal.aborted) fail("MANAGED_TOOL_CANCELLED");
  let remove: () => void = () => {};
  const abort = new Promise<IteratorResult<T>>((_, reject) => {
    const onAbort = () => reject(new ManagedToolError("MANAGED_TOOL_CANCELLED"));
    remove = () => signal.removeEventListener("abort", onAbort);
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([iterator.next(), abort]);
  } finally {
    remove();
  }
}
async function verifyAndCommit(
  manifest: ManagedToolManifest,
  response: ManagedToolDownload,
  temp: ManagedToolTempFile,
  signal: AbortSignal,
): Promise<string> {
  const hash = createHash("sha256");
  let total = 0;
  const iterator = response.body[Symbol.asyncIterator]();
  while (true) {
    const item = await nextWithAbort(iterator, signal);
    if (item.done) break;
    const chunk = item.value;
    ensureSignal(signal);
    if (!(chunk instanceof Uint8Array) || chunk.byteLength === 0)
      fail("MANAGED_TOOL_INVALID_MANIFEST");
    total += chunk.byteLength;
    if (total > manifest.bytes || total > MAX_ARTIFACT_BYTES)
      fail("MANAGED_TOOL_ARTIFACT_TOO_LARGE");
    hash.update(chunk);
    await temp.write(chunk, signal);
  }
  ensureSignal(signal);
  if (total !== manifest.bytes || hash.digest("hex") !== manifest.sha256)
    fail("MANAGED_TOOL_HASH_MISMATCH");
  return temp.commit(signal);
}
/** Verifies an accepted pinned artifact before trusted installation. */
export async function installManagedTool(
  inputManifest: ManagedToolManifest,
  inputAcceptance: ManagedToolLicenseAcceptance | undefined,
  inputOperations: ManagedToolOperations,
  inputSignal: AbortSignal,
): Promise<void> {
  const manifest = Object.freeze({
    ...inputManifest,
    supportedHosts: Object.freeze(
      inputManifest.supportedHosts.map((host) => Object.freeze({ ...host })),
    ),
  });
  const acceptance = inputAcceptance && Object.freeze({ ...inputAcceptance });
  const operations = Object.freeze({
    download: inputOperations.download.bind(inputOperations),
    createTempFile: inputOperations.createTempFile.bind(inputOperations),
    install: inputOperations.install.bind(inputOperations),
    host: Object.freeze({
      ...(inputOperations.host ?? { platform: process.platform, architecture: process.arch }),
    }),
    timeoutMs: inputOperations.timeoutMs ?? 10 * 60_000,
  });
  validateManifest(manifest);
  validateAcceptance(manifest, acceptance);
  if (
    !Number.isSafeInteger(operations.timeoutMs) ||
    operations.timeoutMs < 1 ||
    operations.timeoutMs > MAX_TIMEOUT_MS
  )
    fail("MANAGED_TOOL_INVALID_MANIFEST");
  if (
    !manifest.supportedHosts.some(
      (host) =>
        host.platform === operations.host.platform &&
        host.architecture === operations.host.architecture,
    )
  )
    fail("MANAGED_TOOL_UNSUPPORTED_ARCHITECTURE");
  ensureSignal(inputSignal);
  const deadline = deadlineSignal(inputSignal, operations.timeoutMs);
  let response: ManagedToolDownload | undefined;
  let temp: ManagedToolTempFile | undefined;
  let cleanupFailed = false;
  try {
    response = await downloadResponse(manifest, operations, deadline.signal);
    temp = await operations.createTempFile(deadline.signal);
    ensureSignal(deadline.signal);
    const committed = await verifyAndCommit(manifest, response, temp, deadline.signal);
    ensureSignal(deadline.signal);
    await operations.install(committed, manifest, deadline.signal);
    ensureSignal(deadline.signal);
  } catch (error) {
    if (inputSignal.aborted || deadline.signal.aborted) fail("MANAGED_TOOL_CANCELLED");
    if (error instanceof ManagedToolError) throw error;
    throw new ManagedToolError("MANAGED_TOOL_INSTALL_FAILED");
  } finally {
    // Cleanup has a separate deadline: the build/download signal may already be revoked.
    const cleanup = deadlineSignal(new AbortController().signal, 30_000);
    try {
      await response?.close();
    } catch {
      cleanupFailed = true;
    }
    try {
      await temp?.discard(cleanup.signal);
    } catch {
      cleanupFailed = true;
    }
    deadline.dispose();
    cleanup.dispose();
    if (cleanupFailed) fail("MANAGED_TOOL_CLEANUP_FAILED");
  }
}
