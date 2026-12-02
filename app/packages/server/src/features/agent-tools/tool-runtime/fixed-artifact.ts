import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { extractVerifiedArchive } from "./archive.js";
import { InstallError } from "./errors.js";
import { downloadVerifiedToFile, validateImportPath } from "./source.js";

export interface FixedArtifact {
  id: string;
  version: string;
  url: string;
  sha256: string;
  sizeBytes: number;
  format: "zip" | "tar.gz";
  executableRelativePath: string;
  /** Optional tighter reviewed budgets; the defaults are capped below. */
  maxEntries?: number;
  maxExpandedBytes?: number;
  stripLeadingDot?: boolean;
}

export interface PrepareFixedArtifactInput {
  destination: string;
  artifact: FixedArtifact;
  signal: AbortSignal;
  onProgress?: (downloadedBytes: number, totalBytes: number) => void;
}

export interface PreparedFixedArtifact {
  executable: string;
  root: string;
  reused: boolean;
  /** Published roots are durable. Cleanup of aborted staging is automatic; this never removes a published root. */
  discard(): Promise<void>;
}

export type FixedArtifactInspection =
  | { state: "missing" | "invalid" }
  | { state: "verified"; executable: string };

interface FileRecord {
  path: string;
  size: number;
  sha256: string;
}
interface Receipt {
  artifact: FixedArtifact;
  files: FileRecord[];
}
const MAX_ENTRIES = 30_000;
const MAX_EXPANDED_BYTES = 16 * 1024 * 1024 * 1024;
const MAX_RECEIPT_BYTES = 8 * 1024 * 1024;

function canonicalArtifact(artifact: FixedArtifact): FixedArtifact {
  return {
    id: artifact.id,
    version: artifact.version,
    url: artifact.url,
    sha256: artifact.sha256.toLowerCase(),
    sizeBytes: artifact.sizeBytes,
    format: artifact.format,
    executableRelativePath: artifact.executableRelativePath,
    ...(artifact.maxEntries === undefined ? {} : { maxEntries: artifact.maxEntries }),
    ...(artifact.maxExpandedBytes === undefined
      ? {}
      : { maxExpandedBytes: artifact.maxExpandedBytes }),
    ...(artifact.stripLeadingDot === undefined
      ? {}
      : { stripLeadingDot: artifact.stripLeadingDot }),
  };
}

function checked(artifact: FixedArtifact) {
  if (
    !/^[a-z0-9][a-z0-9-]{0,63}$/.test(artifact.id) ||
    !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/.test(artifact.version) ||
    !artifact.url.startsWith("https://") ||
    !/^[a-f0-9]{64}$/i.test(artifact.sha256) ||
    !Number.isSafeInteger(artifact.sizeBytes) ||
    artifact.sizeBytes < 1 ||
    !["zip", "tar.gz"].includes(artifact.format)
  ) {
    throw new InstallError("TOOL_RUNTIME_SOURCE");
  }
  const executableRelativePath = validateImportPath(artifact.executableRelativePath);
  const maxEntries = artifact.maxEntries ?? MAX_ENTRIES;
  const maxExpandedBytes =
    artifact.maxExpandedBytes ??
    Math.min(MAX_EXPANDED_BYTES, Math.max(2 * 1024 ** 3, artifact.sizeBytes * 8));
  if (
    !Number.isSafeInteger(maxEntries) ||
    maxEntries < 1 ||
    maxEntries > MAX_ENTRIES ||
    !Number.isSafeInteger(maxExpandedBytes) ||
    maxExpandedBytes < artifact.sizeBytes ||
    maxExpandedBytes > MAX_EXPANDED_BYTES
  )
    throw new InstallError("TOOL_RUNTIME_SOURCE");
  return { executableRelativePath, maxEntries, maxExpandedBytes };
}

function rootPath(destination: string, artifact: FixedArtifact): string {
  return path.join(
    destination,
    `${artifact.id}-${artifact.version}-${artifact.sha256.toLowerCase()}`,
  );
}

async function sha256File(file: string): Promise<string> {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return digest.digest("hex");
}

async function inventory(
  root: string,
  maxEntries: number,
  maxBytes: number,
): Promise<FileRecord[]> {
  const result: FileRecord[] = [];
  let total = 0;
  const visit = async (relative: string): Promise<void> => {
    const folder = path.join(root, relative);
    for (const item of await readdir(folder, { withFileTypes: true })) {
      const name = relative ? `${relative}/${item.name}` : item.name;
      validateImportPath(name);
      if (item.isSymbolicLink() || (!item.isDirectory() && !item.isFile()))
        throw new InstallError("TOOL_RUNTIME_ARCHIVE");
      if (result.length > maxEntries) throw new InstallError("TOOL_RUNTIME_ARCHIVE");
      if (item.isDirectory()) await visit(name);
      else {
        const file = path.join(root, name);
        const info = await stat(file);
        total += info.size;
        if (total > maxBytes || result.length >= maxEntries)
          throw new InstallError("TOOL_RUNTIME_ARCHIVE");
        result.push({ path: name, size: info.size, sha256: await sha256File(file) });
      }
    }
  };
  await visit("");
  return result.sort((a, b) => a.path.localeCompare(b.path));
}

/** Read-only integrity check. A marker and executable path alone never establish verification. */
export async function inspectFixedArtifact(input: {
  destination: string;
  artifact: FixedArtifact;
}): Promise<FixedArtifactInspection> {
  const limits = checked(input.artifact);
  const root = rootPath(input.destination, input.artifact);
  try {
    const info = await lstat(root);
    if (!info.isDirectory() || info.isSymbolicLink()) return { state: "invalid" };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { state: "missing" };
    return { state: "invalid" };
  }
  try {
    const children = (await readdir(root)).sort();
    if (children.join(",") !== "payload,receipt.json") return { state: "invalid" };
    const payload = path.join(root, "payload");
    const payloadInfo = await lstat(payload);
    if (!payloadInfo.isDirectory() || payloadInfo.isSymbolicLink()) return { state: "invalid" };
    const receiptInfo = await lstat(path.join(root, "receipt.json"));
    if (
      !receiptInfo.isFile() ||
      receiptInfo.isSymbolicLink() ||
      receiptInfo.size > MAX_RECEIPT_BYTES
    )
      return { state: "invalid" };
    const receipt = JSON.parse(await readFile(path.join(root, "receipt.json"), "utf8")) as Receipt;
    if (
      JSON.stringify(canonicalArtifact(receipt.artifact)) !==
        JSON.stringify(canonicalArtifact(input.artifact)) ||
      !Array.isArray(receipt.files)
    )
      return { state: "invalid" };
    const actual = await inventory(payload, limits.maxEntries, limits.maxExpandedBytes);
    if (
      JSON.stringify(actual) !== JSON.stringify(receipt.files) ||
      !actual.some((file) => file.path === limits.executableRelativePath)
    )
      return { state: "invalid" };
    return { state: "verified", executable: path.join(payload, limits.executableRelativePath) };
  } catch {
    return { state: "invalid" };
  }
}

/** Acquire a verified, version-and-digest keyed runtime. Publication is atomic; failed staging is removed. */
export async function prepareFixedArtifact(
  input: PrepareFixedArtifactInput,
): Promise<PreparedFixedArtifact> {
  const limits = checked(input.artifact);
  const root = rootPath(input.destination, input.artifact);
  const existing = await inspectFixedArtifact(input);
  if (existing.state === "verified")
    return { root, executable: existing.executable, reused: true, discard: async () => undefined };
  if (existing.state === "invalid") throw new InstallError("TOOL_RUNTIME_CORRUPT");
  input.signal.throwIfAborted();
  await mkdir(input.destination, { recursive: true, mode: 0o700 });
  const staging = path.join(input.destination, `.${input.artifact.id}-${randomUUID()}.staging`);
  await mkdir(staging, { mode: 0o700 });
  try {
    const archivePath = path.join(staging, "archive");
    await downloadVerifiedToFile({
      url: input.artifact.url,
      sha256: input.artifact.sha256,
      destination: archivePath,
      expectedBytes: input.artifact.sizeBytes,
      maxBytes: input.artifact.sizeBytes,
      signal: input.signal,
      onProgress: (downloaded) => input.onProgress?.(downloaded, input.artifact.sizeBytes),
    });
    const payload = path.join(staging, "payload");
    await extractVerifiedArchive({
      archivePath,
      destination: payload,
      format: input.artifact.format,
      maxEntries: limits.maxEntries,
      maxExpandedBytes: limits.maxExpandedBytes,
      stripLeadingDot: input.artifact.stripLeadingDot,
      signal: input.signal,
    });
    const files = await inventory(payload, limits.maxEntries, limits.maxExpandedBytes);
    if (!files.some((file) => file.path === limits.executableRelativePath))
      throw new InstallError("TOOL_RUNTIME_ARCHIVE");
    await rm(archivePath);
    await writeFile(
      path.join(staging, "receipt.json"),
      JSON.stringify({ artifact: canonicalArtifact(input.artifact), files } satisfies Receipt),
      { flag: "wx", mode: 0o600 },
    );
    input.signal.throwIfAborted();
    try {
      await rename(staging, root);
    } catch (error) {
      const winner = await inspectFixedArtifact(input);
      if (winner.state === "verified")
        return {
          root,
          executable: winner.executable,
          reused: true,
          discard: async () => undefined,
        };
      throw error;
    }
    return {
      root,
      executable: path.join(root, "payload", limits.executableRelativePath),
      reused: false,
      discard: async () => undefined,
    };
  } catch (error) {
    if (input.signal.aborted) throw new InstallError("TOOL_RUNTIME_CANCELLED");
    if (error instanceof InstallError) throw error;
    throw new InstallError("TOOL_RUNTIME_SETUP");
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
