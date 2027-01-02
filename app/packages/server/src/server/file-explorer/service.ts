// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  constants,
  promises as fs,
  closeSync,
  fstatSync,
  openSync,
  opendirSync,
  readSync,
  realpathSync,
  statSync,
  type BigIntStats,
  type Stats,
} from "fs";
import type { FileHandle } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import pLimit from "p-limit";
import { expandUserPath, resolvePathFromBase } from "../path-utils.js";
import { runGitCommand } from "../../utils/run-git-command.js";
import {
  DEVELOPER_SOURCE_MAX_BYTES,
  DEVELOPER_SPREADSHEET_MAX_BYTES,
  isDeveloperSourcePath,
  isDeveloperWorkspaceFilePath,
} from "./developer-source-policy.js";

export type ExplorerEntryKind = "file" | "directory";
export type ExplorerFileKind = "text" | "image" | "binary";
export type ExplorerEncoding = "utf-8" | "base64" | "none";

export interface ListDirectoryParams {
  root: string;
  relativePath?: string;
  /** Serves the per-entry lookups. Defaults to the real filesystem. */
  entryFileSystem?: EntryFileSystem;
}

export interface EntryFileSystem {
  realpath(path: string): Promise<string>;
  stat(path: string): Promise<Stats>;
}

export interface ReadFileParams {
  root: string;
  relativePath: string;
  /** Optional byte ceiling, enforced on the opened file rather than a prior path stat. */
  maxBytes?: number;
  /**
   * For a read whose content goes to a viewer in one message: a larger file is refused with
   * "File is too large to display". Callers that need the whole file leave it out.
   */
  maxInlineBytes?: number;
}

/**
 * Assert the Developer source policy for one path.
 *
 * `maxBytes` bounds the read only. A caller that discloses a path without reading
 * it (a name-only listing) passes an unbounded value, so it keeps the lexical rule,
 * the canonical realpath re-check and the file-type rule without inheriting the
 * read bound. Every other part is identical, so the two callers cannot drift.
 */
export async function assertDeveloperSourceAccess(
  { root, relativePath }: ReadFileParams,
  directory = false,
  maxBytes = DEVELOPER_SOURCE_MAX_BYTES,
  documents = false,
): Promise<void> {
  const allowedPath = documents ? isDeveloperWorkspaceFilePath : isDeveloperSourcePath;
  if (!allowedPath(relativePath, directory)) throw new Error("DEVELOPER_SOURCE_DENIED");
  const scoped = await resolveScopedPath({ root, relativePath });
  const canonicalRoot = await fs.realpath(expandUserPath(root));
  const canonicalRelative = path
    .relative(canonicalRoot, scoped.resolvedPath)
    .split(path.sep)
    .join("/");
  if (!allowedPath(canonicalRelative, directory)) throw new Error("DEVELOPER_SOURCE_DENIED");
  const stat = await fs.stat(scoped.resolvedPath);
  if (
    directory
      ? !stat.isDirectory()
      : !stat.isFile() || stat.size > maxBytes || (documents && stat.nlink !== 1)
  )
    throw new Error("DEVELOPER_SOURCE_DENIED");
}

/** Immutable Git/index content may outlive its worktree file; exclusions stay
 * with the source owner and existing ancestors must remain canonical/no-follow. */
export async function assertDeveloperHistoricalSourceAccess(input: ReadFileParams): Promise<void> {
  if (!isDeveloperSourcePath(input.relativePath)) throw new Error("DEVELOPER_SOURCE_DENIED");
  const target = await resolveRegularExplorerTarget(input.root, input.relativePath, true);
  const canonicalRoot = await fs.realpath(expandUserPath(input.root));
  const canonicalRelative = path.relative(canonicalRoot, target).split(path.sep).join("/");
  if (!isDeveloperSourcePath(canonicalRelative)) throw new Error("DEVELOPER_SOURCE_DENIED");
}

/** Regular historical/absent path admission without changing the caller's source policy. */
export async function assertRegularExplorerHistoricalAccess(input: ReadFileParams): Promise<void> {
  await resolveRegularExplorerTarget(input.root, input.relativePath, true);
}

export function assertDeveloperWorkspaceFileAccess(input: ReadFileParams, directory = false) {
  return assertDeveloperSourceAccess(
    input,
    directory,
    /\.xlsx$/i.test(input.relativePath)
      ? DEVELOPER_SPREADSHEET_MAX_BYTES
      : DEVELOPER_SOURCE_MAX_BYTES,
    true,
  );
}

/** Final synchronous admission uses the same Developer path and document bounds as async reads. */
export function assertDeveloperWorkspaceFileAccessSync({
  root,
  relativePath,
}: ReadFileParams): void {
  if (!isDeveloperWorkspaceFilePath(relativePath, false))
    throw new Error("DEVELOPER_SOURCE_DENIED");
  const workspacePath = expandUserPath(root);
  const requestedPath = resolvePathFromBase(workspacePath, relativePath);
  assertWithinWorkspace(workspacePath, requestedPath);
  const canonicalRoot = realpathSync(workspacePath);
  const canonicalPath = realpathSync(requestedPath);
  assertWithinWorkspace(canonicalRoot, canonicalPath);
  const canonicalRelative = path.relative(canonicalRoot, canonicalPath).split(path.sep).join("/");
  const maxBytes = /\.xlsx$/i.test(relativePath)
    ? DEVELOPER_SPREADSHEET_MAX_BYTES
    : DEVELOPER_SOURCE_MAX_BYTES;
  const stat = statSync(canonicalPath);
  if (
    !isDeveloperWorkspaceFilePath(canonicalRelative, false) ||
    !stat.isFile() ||
    stat.size > maxBytes ||
    stat.nlink !== 1
  )
    throw new Error("DEVELOPER_SOURCE_DENIED");
}

/** A binary save retains the existing scoped, serialized, revision-checked writer. */
export async function writeExplorerSpreadsheet(
  input: ReadFileParams & {
    content: string;
    expectedRevision?: string;
    authorizeWrite(): Promise<boolean>;
  },
): Promise<ExplorerFileWriteResult> {
  if (!/\.xlsx$/i.test(input.relativePath) || !input.expectedRevision)
    return { status: "error", error: "SPREADSHEET_WRITE_INVALID" };
  if (!(await input.authorizeWrite()))
    return { status: "error", error: "SPREADSHEET_WRITE_DENIED" };
  const result = await importExplorerFile({
    ...input,
    contentBase64: input.content,
    expectedRevision: input.expectedRevision,
  });
  if (result.status === "error")
    return { status: "error", error: result.error ?? "SPREADSHEET_WRITE_FAILED" };
  const version = await getExplorerFileVersion(input);
  if (result.status !== "imported") return { status: "conflict", version };
  if (version.status !== "ready" || version.revision !== result.revision)
    return { status: "error", error: "SPREADSHEET_WRITE_RESULT_UNKNOWN" };
  return {
    status: "written",
    modifiedAt: version.modifiedAt,
    size: version.size,
    revision: version.revision,
  };
}

export interface WriteFileParams extends ReadFileParams {
  content: string;
  /** `base64` writes the decoded bytes, so binary files can be written too. */
  contentEncoding?: "utf-8" | "base64";
  expectedModifiedAt: string;
  expectedRevision?: string;
  beforeWrite?(current: { content: string; revision: string; modifiedAt: string }): Promise<void>;
  authorizeWrite?: (() => Promise<boolean>) & { current?(): boolean };
}

export type ExplorerFileVersion =
  | {
      status: "ready";
      cwd: string;
      path: string;
      size: number;
      modifiedAt: string;
      revision: string;
      kind?: ExplorerFileKind;
      mimeType?: string;
    }
  | { status: "missing"; cwd: string; path: string }
  | { status: "error"; cwd: string; path: string; error: string };

export type ExplorerFileWriteResult =
  | { status: "written"; modifiedAt: string; size: number; revision: string }
  | { status: "conflict"; version: ExplorerFileVersion }
  | { status: "error"; error: string };

export interface FileExplorerEntry {
  name: string;
  path: string;
  kind: ExplorerEntryKind;
  size: number;
  modifiedAt: string;
}

export interface FileExplorerDirectory {
  path: string;
  entries: FileExplorerEntry[];
}

export interface FileExplorerFile {
  path: string;
  kind: ExplorerFileKind;
  encoding: ExplorerEncoding;
  content?: string;
  mimeType?: string;
  size: number;
  modifiedAt: string;
  revision: string;
}

export interface FileExplorerFileBytes {
  path: string;
  kind: ExplorerFileKind;
  encoding: "utf-8" | "binary";
  bytes: Uint8Array;
  mimeType: string;
  size: number;
  modifiedAt: string;
  revision: string;
}

export interface FileExplorerFileStream {
  path: string;
  kind: ExplorerFileKind;
  encoding: "utf-8" | "binary";
  mimeType: string;
  size: number;
  modifiedAt: string;
  revision: string;
  chunks: AsyncIterable<Uint8Array>;
}

const TEXT_MIME_TYPES: Record<string, string> = {
  ".json": "application/json",
};

const BINARY_MIME_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".gz": "application/gzip",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".flac": "audio/flac",
  ".aac": "audio/aac",
  ".opus": "audio/ogg",
  ".mp4": "video/mp4",
  ".woff2": "font/woff2",
};

const DEFAULT_TEXT_MIME_TYPE = "text/plain";
const FILE_TYPE_SAMPLE_BYTES = 8192;
export const FILE_EXPLORER_STREAM_CHUNK_BYTES = 256 * 1024;
export const MAX_EDITABLE_FILE_BYTES = 1024 * 1024;
export const MAX_EXPLORER_INLINE_FILE_BYTES = 10 * 1024 * 1024;
const MAX_CONCURRENT_DIRECTORY_ENTRY_STATS = 16;
const READ_FILE_OPEN_FLAGS =
  process.platform === "win32" ? constants.O_RDONLY : constants.O_RDONLY | constants.O_NOFOLLOW;
const ACCESS_OUTSIDE_WORKSPACE_MESSAGE = "Access outside of workspace is not allowed";

function fileRevision(stats: BigIntStats): string {
  return `${stats.dev}:${stats.ino}:${stats.size}:${stats.mtimeNs}`;
}

function matchesExpectedRevision(
  stats: BigIntStats,
  expectedModifiedAt: string,
  expectedRevision?: string,
): boolean {
  return expectedRevision
    ? fileRevision(stats) === expectedRevision
    : stats.mtime.toISOString() === expectedModifiedAt;
}

const IMAGE_MIME_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
};

const VIDEO_MIME_TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".m4v": "video/x-m4v",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".ogv": "video/ogg",
};

interface ScopedPathParams {
  root: string;
  relativePath?: string;
  /** The realpath of `root`, when this request has already resolved it. */
  canonicalRoot?: string;
  /** Resolves a path below the root. */
  fileSystem?: Pick<EntryFileSystem, "realpath">;
}

interface ScopedPath {
  canonicalRoot: string;
  requestedPath: string;
  resolvedPath: string;
}

interface EntryPayloadParams {
  root: string;
  canonicalRoot: string;
  relativeDirectory: string;
  name: string;
  fileSystem: EntryFileSystem;
}

export async function listDirectoryEntries({
  root,
  relativePath = ".",
  entryFileSystem = fs,
}: ListDirectoryParams): Promise<FileExplorerDirectory> {
  const directoryPath = await resolveScopedPath({ root, relativePath });
  const stats = await fs.stat(directoryPath.resolvedPath);

  if (!stats.isDirectory()) {
    throw new Error("Requested path is not a directory");
  }

  const relativeDirectory = normalizeRelativePath({
    root,
    targetPath: directoryPath.requestedPath,
  });
  const names = await fs.readdir(directoryPath.resolvedPath);

  // Bounds one listing, so a large directory cannot fill the libuv queue ahead of unrelated reads.
  const limit = pLimit(MAX_CONCURRENT_DIRECTORY_ENTRY_STATS);
  const entriesWithNulls = await limit.map(names, async (name) => {
    try {
      return await buildEntryPayload({
        root,
        canonicalRoot: directoryPath.canonicalRoot,
        relativeDirectory,
        name,
        fileSystem: entryFileSystem,
      });
    } catch (error) {
      // One unavailable child must not hide the rest of the directory.
      if (
        isMissingEntryError(error) ||
        isEntryPermissionError(error) ||
        isOutsideWorkspaceError(error)
      ) {
        return null;
      }
      throw error;
    }
  });
  const entries = entriesWithNulls.filter((entry): entry is FileExplorerEntry => entry !== null);

  entries.sort((a, b) => {
    const modifiedComparison = new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime();
    if (modifiedComparison !== 0) {
      return modifiedComparison;
    }
    return a.name.localeCompare(b.name);
  });

  return { path: relativeDirectory, entries };
}

export async function readExplorerFile({
  root,
  relativePath,
  maxBytes,
  maxInlineBytes,
}: ReadFileParams): Promise<FileExplorerFile> {
  const file = await readExplorerFileBytes({ root, relativePath, maxBytes, maxInlineBytes });

  if (file.kind === "image") {
    return {
      path: file.path,
      kind: file.kind,
      encoding: "base64",
      content: Buffer.from(file.bytes).toString("base64"),
      mimeType: file.mimeType,
      size: file.size,
      modifiedAt: file.modifiedAt,
      revision: file.revision,
    };
  }

  if (file.kind === "binary") {
    return {
      path: file.path,
      kind: file.kind,
      encoding: "none",
      mimeType: file.mimeType,
      size: file.size,
      modifiedAt: file.modifiedAt,
      revision: file.revision,
    };
  }

  return {
    path: file.path,
    kind: file.kind,
    encoding: "utf-8",
    content: Buffer.from(file.bytes).toString("utf-8"),
    mimeType: file.mimeType,
    size: file.size,
    modifiedAt: file.modifiedAt,
    revision: file.revision,
  };
}

export async function readExplorerFileBytes({
  root,
  relativePath,
  maxBytes,
  maxInlineBytes,
}: ReadFileParams): Promise<FileExplorerFileBytes> {
  const filePath = await resolveScopedPath({ root, relativePath });
  const handle = await openFileForRead(filePath.resolvedPath);

  try {
    const stats = await handle.stat({ bigint: true });

    if (!stats.isFile()) {
      throw new Error("Requested path is not a file");
    }

    const ext = path.extname(filePath.resolvedPath).toLowerCase();
    const basePayload = {
      path: normalizeRelativePath({ root, targetPath: filePath.requestedPath }),
      size: Number(stats.size),
      modifiedAt: stats.mtime.toISOString(),
      revision: fileRevision(stats),
    };

    if (maxInlineBytes !== undefined && basePayload.size > maxInlineBytes) {
      throw new Error("File is too large to display");
    }
    const buffer =
      maxBytes === undefined
        ? await handle.readFile()
        : await readBoundedFileHandle(handle, stats, maxBytes);
    if (ext in IMAGE_MIME_TYPES) {
      return {
        ...basePayload,
        kind: "image",
        encoding: "binary",
        bytes: buffer,
        mimeType: IMAGE_MIME_TYPES[ext],
      };
    }

    if (ext in BINARY_MIME_TYPES || isLikelyBinary(buffer) || !isValidUtf8(buffer)) {
      return {
        ...basePayload,
        kind: "binary",
        encoding: "binary",
        bytes: buffer,
        mimeType: BINARY_MIME_TYPES[ext] ?? "application/octet-stream",
      };
    }

    return {
      ...basePayload,
      kind: "text",
      encoding: "utf-8",
      bytes: buffer,
      mimeType: textMimeTypeForExtension(ext),
    };
  } finally {
    await handle.close();
  }
}

export async function streamExplorerFile(
  { root, relativePath, maxBytes }: ReadFileParams,
  consume: (file: FileExplorerFileStream) => Promise<void>,
): Promise<void> {
  const filePath = await resolveScopedPath({ root, relativePath });
  const handle = await openFileForRead(filePath.resolvedPath);

  try {
    const stats = await handle.stat({ bigint: true });
    if (!stats.isFile()) {
      throw new Error("Requested path is not a file");
    }

    if (maxBytes !== undefined) {
      assertReadLimit(maxBytes);
      if (stats.size > BigInt(maxBytes)) throw new Error("FILE_READ_LIMIT_EXCEEDED");
    }

    const advertisedSize = Number(stats.size);
    const advertisedRevision = fileRevision(stats);
    const ext = path.extname(filePath.resolvedPath).toLowerCase();
    const isImage = ext in IMAGE_MIME_TYPES;
    const isBinary =
      isImage || ext in BINARY_MIME_TYPES || (await isFileHandleBinary(handle, advertisedSize));
    let kind: ExplorerFileKind = "text";
    let mimeType = textMimeTypeForExtension(ext);
    if (isImage) {
      kind = "image";
      mimeType = IMAGE_MIME_TYPES[ext];
    } else if (isBinary) {
      kind = "binary";
      mimeType = BINARY_MIME_TYPES[ext] ?? "application/octet-stream";
    }

    await consume({
      path: normalizeRelativePath({ root, targetPath: filePath.requestedPath }),
      kind,
      encoding: isBinary ? "binary" : "utf-8",
      mimeType,
      size: advertisedSize,
      modifiedAt: stats.mtime.toISOString(),
      revision: advertisedRevision,
      chunks: readFileHandleChunks(handle, advertisedSize, advertisedRevision),
    });
  } finally {
    await handle.close();
  }
}

async function isFileHandleBinary(handle: FileHandle, advertisedSize: number): Promise<boolean> {
  if (advertisedSize === 0) return false;

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let position = 0;
  let suspiciousBytes = 0;
  while (position < advertisedSize) {
    const block = Buffer.allocUnsafe(
      Math.min(FILE_EXPLORER_STREAM_CHUNK_BYTES, advertisedSize - position),
    );
    const { bytesRead } = await handle.read(block, 0, block.byteLength, position);
    if (bytesRead === 0) {
      throw new Error("File changed during transfer");
    }
    const bytes = block.subarray(0, bytesRead);
    for (const byte of bytes) {
      if (byte === 0) return true;
      const isControl = byte < 32 && byte !== 9 && byte !== 10 && byte !== 13;
      if (isControl || byte === 127) suspiciousBytes += 1;
    }
    try {
      decoder.decode(bytes, { stream: true });
    } catch {
      return true;
    }
    position += bytesRead;
  }

  try {
    decoder.decode();
  } catch {
    return true;
  }
  return suspiciousBytes / advertisedSize > 0.3;
}

async function* readFileHandleChunks(
  handle: FileHandle,
  advertisedSize: number,
  advertisedRevision: string,
): AsyncIterable<Uint8Array> {
  let position = 0;
  while (position < advertisedSize) {
    const chunk = Buffer.allocUnsafe(
      Math.min(FILE_EXPLORER_STREAM_CHUNK_BYTES, advertisedSize - position),
    );
    const { bytesRead } = await handle.read(chunk, 0, chunk.byteLength, position);
    if (bytesRead === 0) {
      throw new Error("File changed during transfer");
    }
    position += bytesRead;
    yield chunk.subarray(0, bytesRead);
  }

  const finalStats = await handle.stat({ bigint: true });
  if (fileRevision(finalStats) !== advertisedRevision) {
    throw new Error("File changed during transfer");
  }
}

export async function getExplorerFileVersion({
  root,
  relativePath,
}: ReadFileParams): Promise<ExplorerFileVersion> {
  const cwd = expandUserPath(root);
  try {
    const filePath = await resolveScopedPath({ root, relativePath });
    const handle = await openFileForRead(filePath.resolvedPath);
    try {
      const stats = await handle.stat({ bigint: true });
      if (!stats.isFile()) {
        return { status: "error", cwd, path: relativePath, error: "Requested path is not a file" };
      }
      const type = await sniffFileType(handle, path.extname(filePath.resolvedPath).toLowerCase());
      return {
        status: "ready",
        cwd,
        path: normalizeRelativePath({ root, targetPath: filePath.requestedPath }),
        size: Number(stats.size),
        modifiedAt: stats.mtime.toISOString(),
        revision: fileRevision(stats),
        kind: type.kind,
        mimeType: type.mimeType,
      };
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (isMissingEntryError(error)) {
      return { status: "missing", cwd, path: relativePath };
    }
    return {
      status: "error",
      cwd,
      path: relativePath,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function resolveExplorerFilePath({
  root,
  relativePath,
}: ReadFileParams): Promise<string> {
  return (await resolveScopedPath({ root, relativePath })).resolvedPath;
}

function assertReadLimit(maxBytes: number): void {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error("FILE_READ_LIMIT_INVALID");
}

async function readBoundedFileHandle(
  handle: FileHandle,
  before: BigIntStats,
  maxBytes: number,
): Promise<Buffer> {
  assertReadLimit(maxBytes);
  if (!before.isFile() || before.size > BigInt(maxBytes))
    throw new Error("FILE_READ_LIMIT_EXCEEDED");
  // The sentinel detects growth without reading to an attacker-controlled EOF.
  // Allocate against the admitted snapshot, even when the caller's ceiling is larger.
  const buffer = Buffer.alloc(Number(before.size) + 1);
  let total = 0;
  while (total < buffer.length) {
    const { bytesRead } = await handle.read(buffer, total, buffer.length - total, total);
    if (!bytesRead) break;
    total += bytesRead;
  }
  const after = await handle.stat({ bigint: true });
  if (
    total > maxBytes ||
    total > Number(before.size) ||
    fileRevision(before) !== fileRevision(after)
  )
    throw new Error("FILE_READ_LIMIT_EXCEEDED");
  return buffer.subarray(0, total);
}

/** Bounded metadata read through the same scoped-path and no-follow file gateway. */
export async function readBoundedExplorerFile(
  input: ReadFileParams,
  maxBytes: number,
): Promise<Uint8Array> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 1024 * 1024)
    throw new Error("FILE_READ_LIMIT_INVALID");
  const scoped = await resolveScopedPath(input);
  const handle = await openFileForRead(scoped.resolvedPath);
  try {
    const before = await handle.stat({ bigint: true });
    return await readBoundedFileHandle(handle, before, maxBytes);
  } finally {
    await handle.close();
  }
}

/** Synchronous metadata adapter for the existing synchronous script projection. */
export function readBoundedExplorerFileSync(input: ReadFileParams, maxBytes: number): Uint8Array {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 1024 * 1024)
    throw new Error("FILE_READ_LIMIT_INVALID");
  return readExplorerFileSnapshotSync(input, maxBytes).bytes;
}

/** Bounded byte/revision read for a final host-owned document evidence fence. */
export function readExplorerFileSnapshotSync(
  { root, relativePath }: ReadFileParams,
  maxBytes: number,
): { bytes: Uint8Array; revision: string; modifiedAt: string } {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 32 * 1024 * 1024)
    throw new Error("FILE_READ_LIMIT_INVALID");
  const workspacePath = expandUserPath(root);
  const requestedPath = resolvePathFromBase(workspacePath, relativePath);
  assertWithinWorkspace(workspacePath, requestedPath);
  const canonicalRoot = realpathSync(workspacePath);
  const canonicalPath = realpathSync(requestedPath);
  assertWithinWorkspace(canonicalRoot, canonicalPath);
  const stats = statSync(canonicalPath);
  if (!stats.isFile() || stats.size > maxBytes) throw new Error("FILE_READ_LIMIT_EXCEEDED");
  const handle = openSync(canonicalPath, READ_FILE_OPEN_FLAGS);
  try {
    const before = fstatSync(handle, { bigint: true });
    if (!before.isFile() || before.size > BigInt(maxBytes))
      throw new Error("FILE_READ_LIMIT_EXCEEDED");
    const buffer = Buffer.alloc(maxBytes + 1);
    let total = 0;
    while (total < buffer.length) {
      const count = readSync(handle, buffer, total, buffer.length - total, total);
      if (!count) break;
      total += count;
    }
    const after = fstatSync(handle, { bigint: true });
    if (total > maxBytes || fileRevision(before) !== fileRevision(after))
      throw new Error("FILE_READ_LIMIT_EXCEEDED");
    // Recheck ancestors after reading, including junctions on Windows.
    const currentPath = realpathSync(requestedPath);
    assertWithinWorkspace(canonicalRoot, currentPath);
    if (
      currentPath !== canonicalPath ||
      fileRevision(statSync(currentPath, { bigint: true })) !== fileRevision(after)
    )
      throw new Error("FILE_READ_LIMIT_EXCEEDED");
    return {
      bytes: buffer.subarray(0, total),
      revision: fileRevision(after),
      modifiedAt: after.mtime.toISOString(),
    };
  } finally {
    closeSync(handle);
  }
}

export function isExplorerMetadataFileSync({ root, relativePath }: ReadFileParams): boolean {
  const workspacePath = expandUserPath(root);
  const requestedPath = resolvePathFromBase(workspacePath, relativePath);
  assertWithinWorkspace(workspacePath, requestedPath);
  const canonicalRoot = realpathSync(workspacePath);
  const canonicalPath = realpathSync(requestedPath);
  assertWithinWorkspace(canonicalRoot, canonicalPath);
  return statSync(canonicalPath).isFile();
}

export interface ExplorerMetadataInventory {
  files: string[];
  directories: string[];
  complete: boolean;
}

/** Names only; callers must still authorize file reads and link targets through this gateway. */
export function listExplorerMetadataEntriesSync({
  root,
  relativePath = ".",
}: ListDirectoryParams): ExplorerMetadataInventory {
  const workspacePath = expandUserPath(root);
  const requestedPath = resolvePathFromBase(workspacePath, relativePath);
  assertWithinWorkspace(workspacePath, requestedPath);
  const canonicalRoot = realpathSync(workspacePath);
  assertWithinWorkspace(canonicalRoot, realpathSync(requestedPath));
  const directory = opendirSync(requestedPath);
  const files: string[] = [];
  const directories: string[] = [];
  let complete = true;
  try {
    let entry;
    let inspected = 0;
    while ((entry = directory.readSync())) {
      if (inspected++ >= 512) {
        complete = false;
        break;
      }
      if (entry.isDirectory() && !entry.isSymbolicLink()) directories.push(entry.name);
      else if (entry.isFile() || entry.isSymbolicLink()) files.push(entry.name);
    }
  } finally {
    directory.closeSync();
  }
  return { files: files.sort(), directories: directories.sort(), complete };
}

/** Bounded directory inventory for project metadata; never follows directory links. */
export function listExplorerMetadataDirectoriesSync(input: ListDirectoryParams): string[] {
  return listExplorerMetadataEntriesSync(input).directories;
}

const fileWrites = new Map<string, Promise<unknown>>();

async function resolveRegularExplorerTarget(
  root: string,
  relativePath: string,
  historical = false,
): Promise<string> {
  const segments = relativePath.split("/");
  if (
    !relativePath ||
    path.isAbsolute(relativePath) ||
    relativePath.includes("\\") ||
    segments.some(
      (segment) =>
        !segment ||
        segment === "." ||
        segment === ".." ||
        [...segment].some((character) => character.charCodeAt(0) <= 31) ||
        /[:*?"<>|]/.test(segment) ||
        /[. ]$/.test(segment) ||
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(segment),
    )
  )
    throw new Error("FILE_REGULAR_PATH_DENIED");
  const canonicalRoot = await fs.realpath(expandUserPath(root));
  const target = path.join(canonicalRoot, ...segments);
  assertWithinWorkspace(canonicalRoot, target);
  let missing = false;
  for (let index = 0; index < segments.length; index++) {
    if (missing) continue;
    const candidate = path.join(canonicalRoot, ...segments.slice(0, index + 1));
    try {
      const stats = await fs.lstat(candidate);
      if (
        stats.isSymbolicLink() ||
        (index === segments.length - 1
          ? !stats.isFile() || stats.nlink !== 1
          : !stats.isDirectory())
      )
        throw new Error("FILE_REGULAR_PATH_DENIED");
      if ((await fs.realpath(candidate)) !== candidate) throw new Error("FILE_REGULAR_PATH_DENIED");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      if (!historical && index !== segments.length - 1)
        throw new Error("FILE_PARENT_MISSING", { cause: error });
      missing = true;
    }
  }
  return target;
}

export interface RegularExplorerDeleteParams extends ReadFileParams {
  expectedRevision: string;
  authorizeWrite: (() => Promise<boolean>) & { current?(): boolean };
}
export interface RegularExplorerDeleteResult {
  status: "deleted" | "conflict" | "denied" | "error";
  revision: string | null;
}
/** Additive regular-file-only delete; existing recursive entry APIs stay intact. */
export async function deleteRegularExplorerFile(
  input: RegularExplorerDeleteParams,
): Promise<RegularExplorerDeleteResult> {
  let target: string;
  try {
    target = await resolveRegularExplorerTarget(input.root, input.relativePath);
  } catch {
    return { status: "denied", revision: null };
  }
  const previous = fileWrites.get(target) ?? Promise.resolve();
  const operation = previous
    .catch(() => undefined)
    .then(async (): Promise<RegularExplorerDeleteResult> => {
      if (!input.expectedRevision || !(await input.authorizeWrite()))
        return { status: "denied", revision: null };
      try {
        if ((await resolveRegularExplorerTarget(input.root, input.relativePath)) !== target)
          return { status: "denied", revision: null };
        const stats = await fs.lstat(target, { bigint: true });
        const revision = fileRevision(stats);
        if (revision !== input.expectedRevision) return { status: "conflict", revision };
        if (
          !(await input.authorizeWrite()) ||
          (await resolveRegularExplorerTarget(input.root, input.relativePath)) !== target
        )
          return { status: "denied", revision: null };
        const latest = await fs.lstat(target, { bigint: true });
        if (fileRevision(latest) !== revision)
          return { status: "conflict", revision: fileRevision(latest) };
        if (!latest.isFile() || latest.isSymbolicLink() || latest.nlink !== 1n)
          return { status: "denied", revision: null };
        if (input.authorizeWrite.current?.() === false) return { status: "denied", revision: null };
        await fs.unlink(target);
        return { status: "deleted", revision: null };
      } catch (error) {
        return {
          status: (error as NodeJS.ErrnoException).code === "ENOENT" ? "conflict" : "error",
          revision: null,
        };
      }
    });
  fileWrites.set(target, operation);
  try {
    return await operation;
  } finally {
    if (fileWrites.get(target) === operation) fileWrites.delete(target);
  }
}
export async function writeExplorerFile(input: WriteFileParams): Promise<ExplorerFileWriteResult> {
  let key: string;
  try {
    key = (await resolveScopedPath(input)).resolvedPath;
  } catch {
    return { status: "error", error: "FILE_WRITE_DENIED" };
  }
  const previous = fileWrites.get(key) ?? Promise.resolve();
  const operation = previous.catch(() => undefined).then(() => writeExplorerFileUnlocked(input));
  fileWrites.set(key, operation);
  try {
    return await operation;
  } finally {
    if (fileWrites.get(key) === operation) fileWrites.delete(key);
  }
}

async function writeExplorerFileUnlocked({
  root,
  relativePath,
  content,
  contentEncoding = "utf-8",
  expectedModifiedAt,
  expectedRevision,
  beforeWrite,
  authorizeWrite,
}: WriteFileParams): Promise<ExplorerFileWriteResult> {
  const encoded = Buffer.from(content, contentEncoding === "base64" ? "base64" : "utf8");
  if (encoded.byteLength > MAX_EDITABLE_FILE_BYTES) {
    return { status: "error", error: "File is too large to edit" };
  }

  let filePath: ScopedPath;
  let currentMode = 0o600;
  try {
    filePath = await resolveScopedPath({ root, relativePath });
    const handle = await openFileForRead(filePath.resolvedPath);
    try {
      const stats = await handle.stat({ bigint: true });
      if (!stats.isFile()) {
        return { status: "error", error: "Requested path is not a file" };
      }
      if (stats.size > BigInt(MAX_EDITABLE_FILE_BYTES)) {
        return { status: "error", error: "File is too large to edit" };
      }
      const current = await readBoundedFileHandle(handle, stats, MAX_EDITABLE_FILE_BYTES);
      const currentIsText = !isLikelyBinary(current) && isValidUtf8(current);
      if (contentEncoding === "utf-8" && !currentIsText) {
        return { status: "error", error: "Binary files cannot be edited" };
      }
      currentMode = Number(stats.mode);
      const modifiedAt = stats.mtime.toISOString();
      if (!matchesExpectedRevision(stats, expectedModifiedAt, expectedRevision)) {
        return {
          status: "conflict",
          version: {
            status: "ready",
            cwd: expandUserPath(root),
            path: normalizeRelativePath({ root, targetPath: filePath.requestedPath }),
            size: Number(stats.size),
            modifiedAt,
            revision: fileRevision(stats),
          },
        };
      }
      if (authorizeWrite && !(await authorizeWrite()))
        return { status: "error", error: "FILE_WRITE_DENIED" };
      if (currentIsText)
        await beforeWrite?.({
          content: current.toString("utf8"),
          revision: fileRevision(stats),
          modifiedAt,
        });
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (isMissingEntryError(error)) {
      return {
        status: "conflict",
        version: { status: "missing", cwd: expandUserPath(root), path: relativePath },
      };
    }
    return { status: "error", error: error instanceof Error ? error.message : String(error) };
  }

  const temporaryPath = path.join(
    path.dirname(filePath.resolvedPath),
    `.paseo-${randomUUID()}.tmp`,
  );
  let temporaryHandle: FileHandle | null = null;
  try {
    temporaryHandle = await fs.open(temporaryPath, "wx", currentMode);
    if (process.platform !== "win32") {
      await temporaryHandle.chmod(currentMode & 0o7777);
    }
    await temporaryHandle.writeFile(encoded);
    await temporaryHandle.sync();
    await temporaryHandle.close();
    temporaryHandle = null;
    if (authorizeWrite && !(await authorizeWrite()))
      return { status: "error", error: "FILE_WRITE_DENIED" };
    return await commitExplorerFile({
      root,
      filePath,
      temporaryPath,
      expectedModifiedAt,
      expectedRevision,
      authorizeWrite,
    });
  } catch (error) {
    return { status: "error", error: error instanceof Error ? error.message : String(error) };
  } finally {
    await temporaryHandle?.close().catch(() => undefined);
    await fs.unlink(temporaryPath).catch(() => undefined);
  }
}

/** Native launch input uses the same canonical containment boundary as Explorer. */
export async function resolveExplorerLaunchTarget(input: ReadFileParams, kind: "file" | "project") {
  const target = await resolveScopedPath(input);
  const info = await fs.stat(target.resolvedPath);
  if (kind === "file" ? !info.isFile() : !info.isDirectory())
    throw new Error("STREAM_ACCESS_DENIED");
  return {
    absolutePath: target.resolvedPath,
    projectRoot: await fs.realpath(expandUserPath(input.root)),
  };
}

export async function getDownloadableFileInfo({ root, relativePath }: ReadFileParams): Promise<{
  path: string;
  absolutePath: string;
  fileName: string;
  mimeType: string;
  size: number;
  revision: string;
}> {
  const filePath = await resolveScopedPath({ root, relativePath });
  const handle = await openFileForRead(filePath.resolvedPath);

  try {
    const stats = await handle.stat({ bigint: true });

    if (!stats.isFile()) {
      throw new Error("Requested path is not a file");
    }

    const { mimeType } = await sniffFileType(
      handle,
      path.extname(filePath.resolvedPath).toLowerCase(),
    );

    return {
      path: normalizeRelativePath({ root, targetPath: filePath.requestedPath }),
      absolutePath: filePath.resolvedPath,
      fileName: path.basename(filePath.requestedPath),
      mimeType,
      size: Number(stats.size),
      revision: fileRevision(stats),
    };
  } finally {
    await handle.close();
  }
}

/** Open through the same workspace gateway and retain the descriptor across chunk reads. */
export async function openDownloadFile(params: ReadFileParams) {
  const scoped = await resolveScopedPath(params);
  const handle = await openFileForRead(scoped.resolvedPath);
  try {
    const stats = await handle.stat({ bigint: true });
    if (!stats.isFile()) throw new Error("DOWNLOAD_DENIED");
    return { handle, revision: fileRevision(stats), size: Number(stats.size) };
  } catch (error) {
    await handle.close();
    throw error;
  }
}

export async function downloadFileRevision(handle: FileHandle): Promise<string> {
  return fileRevision(await handle.stat({ bigint: true }));
}

export interface ExplorerCreateEntryParams {
  root: string;
  parentPath: string;
  name: string;
  kind: ExplorerEntryKind;
  /** Optional caller fence; ordinary existing Explorer callers retain their behavior. */
  authorizeWrite?: (() => Promise<boolean>) & { current?(): boolean };
}

export interface ExplorerRenameEntryParams {
  root: string;
  relativePath: string;
  name: string;
}

export type ExplorerEntryMutationResult =
  | { status: "ok"; path: string }
  | { status: "error"; error: string };

export async function createExplorerEntry({
  root,
  parentPath,
  name,
  kind,
  authorizeWrite,
}: ExplorerCreateEntryParams): Promise<ExplorerEntryMutationResult> {
  if (authorizeWrite && !(await authorizeWrite()))
    return { status: "error", error: "FILE_CREATE_DENIED" };
  const trimmedName = name.trim();
  if (!trimmedName || trimmedName === "." || trimmedName === "..") {
    return { status: "error", error: "Invalid name" };
  }
  if (trimmedName.includes("/") || trimmedName.includes("\\")) {
    return { status: "error", error: "Name cannot contain path separators" };
  }

  try {
    const parent = await resolveScopedPath({ root, relativePath: parentPath });
    const parentStats = await fs.stat(parent.resolvedPath);
    if (!parentStats.isDirectory()) {
      return { status: "error", error: "Parent path is not a directory" };
    }
    const targetPath = path.join(parent.resolvedPath, trimmedName);
    if (authorizeWrite && (!(await authorizeWrite()) || authorizeWrite.current?.() === false))
      return { status: "error", error: "FILE_CREATE_DENIED" };
    if (kind === "directory") {
      await fs.mkdir(targetPath);
    } else {
      const handle = await fs.open(targetPath, "wx", 0o644);
      await handle.close();
    }
    return {
      status: "ok",
      path: normalizeRelativePath({
        root,
        targetPath: path.join(parent.requestedPath, trimmedName),
      }),
    };
  } catch (error) {
    if (isEntryExistsError(error)) {
      return { status: "error", error: `"${trimmedName}" already exists` };
    }
    return { status: "error", error: error instanceof Error ? error.message : String(error) };
  }
}

export async function duplicateExplorerEntry({
  root,
  relativePath,
}: ReadFileParams): Promise<ExplorerEntryMutationResult> {
  try {
    const source = await resolveScopedPath({ root, relativePath });
    const realRoot = await fs.realpath(expandUserPath(root));
    if (source.resolvedPath === realRoot) {
      return { status: "error", error: "Cannot duplicate the workspace root" };
    }

    const stats = await fs.lstat(source.requestedPath);
    const sourceName = path.basename(source.requestedPath);
    const extension = stats.isDirectory() ? "" : path.extname(sourceName);
    const baseName = extension ? sourceName.slice(0, -extension.length) : sourceName;
    let targetPath = "";
    for (let copyNumber = 1; ; copyNumber += 1) {
      const suffix = copyNumber === 1 ? " copy" : ` copy ${copyNumber}`;
      targetPath = path.join(
        path.dirname(source.requestedPath),
        `${baseName}${suffix}${extension}`,
      );
      try {
        await fs.lstat(targetPath);
      } catch (error) {
        if (isMissingEntryError(error)) {
          break;
        }
        throw error;
      }
    }

    await fs.cp(source.requestedPath, targetPath, {
      recursive: stats.isDirectory(),
      errorOnExist: true,
      force: false,
      preserveTimestamps: true,
      verbatimSymlinks: true,
    });
    return { status: "ok", path: normalizeRelativePath({ root, targetPath }) };
  } catch (error) {
    if (isMissingEntryError(error)) {
      return { status: "error", error: "File or folder no longer exists" };
    }
    return { status: "error", error: error instanceof Error ? error.message : String(error) };
  }
}

export async function renameExplorerEntry({
  root,
  relativePath,
  name,
}: ExplorerRenameEntryParams): Promise<ExplorerEntryMutationResult> {
  const trimmedName = name.trim();
  if (!trimmedName || trimmedName === "." || trimmedName === "..") {
    return { status: "error", error: "Invalid name" };
  }
  if (trimmedName.includes("/") || trimmedName.includes("\\")) {
    return { status: "error", error: "Name cannot contain path separators" };
  }

  try {
    const source = await resolveScopedPath({ root, relativePath });
    const realRoot = await fs.realpath(expandUserPath(root));
    if (source.resolvedPath === realRoot) {
      return { status: "error", error: "Cannot rename the workspace root" };
    }

    const targetPath = path.join(path.dirname(source.requestedPath), trimmedName);
    const sourceStats = await fs.lstat(source.requestedPath);
    const targetStats = await fs.lstat(targetPath).catch((error: unknown) => {
      if (isMissingEntryError(error)) {
        return null;
      }
      throw error;
    });
    if (targetStats) {
      if (!(await isCaseOnlyRename(source, targetPath, sourceStats, targetStats))) {
        return { status: "error", error: `"${trimmedName}" already exists` };
      }
    }

    const sourcePath = normalizeRelativePath({ root, targetPath: source.requestedPath });
    const renamedPath = normalizeRelativePath({ root, targetPath });
    if (sourcePath === renamedPath) {
      return { status: "ok", path: renamedPath };
    }
    const repository = await runGitCommand(["rev-parse", "--is-inside-work-tree"], {
      cwd: realRoot,
      acceptExitCodes: [0, 128],
    });
    const tracked =
      repository.exitCode === 0
        ? await runGitCommand(["ls-files", "-z", "--", `:(literal)${sourcePath}`], {
            cwd: realRoot,
            // Inherited literal mode disables the :(literal) pathspec magic.
            envOverlay: { GIT_LITERAL_PATHSPECS: undefined },
          })
        : null;
    if (tracked?.stdout) {
      await runGitCommand(["mv", "--", sourcePath, renamedPath], { cwd: realRoot });
    } else {
      await fs.rename(source.requestedPath, targetPath);
    }
    return { status: "ok", path: renamedPath };
  } catch (error) {
    if (isEntryExistsError(error)) {
      return { status: "error", error: `"${trimmedName}" already exists` };
    }
    if (isMissingEntryError(error)) {
      return { status: "error", error: "File or folder no longer exists" };
    }
    return { status: "error", error: error instanceof Error ? error.message : String(error) };
  }
}

export async function deleteExplorerEntry({
  root,
  relativePath,
}: ReadFileParams): Promise<ExplorerEntryMutationResult> {
  try {
    const scoped = await resolveScopedPath({ root, relativePath });
    const realRoot = await fs.realpath(expandUserPath(root));
    if (scoped.resolvedPath === realRoot) {
      return { status: "error", error: "Cannot delete the workspace root" };
    }
    // Remove the requested path, not the realpath: deleting a symlink must
    // remove the link, never its target. lstat keeps the same guarantee.
    const stats = await fs.lstat(scoped.requestedPath);
    await fs.rm(scoped.requestedPath, {
      recursive: stats.isDirectory(),
      force: false,
    });
    return {
      status: "ok",
      path: normalizeRelativePath({ root, targetPath: scoped.requestedPath }),
    };
  } catch (error) {
    if (isMissingEntryError(error)) {
      return { status: "error", error: "File or folder no longer exists" };
    }
    return { status: "error", error: error instanceof Error ? error.message : String(error) };
  }
}

function isEntryExistsError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as NodeJS.ErrnoException).code === "EEXIST"
  );
}

async function isCaseOnlyRename(
  source: ScopedPath,
  targetPath: string,
  sourceStats: Stats,
  targetStats: Stats,
): Promise<boolean> {
  const hasStableFileIds =
    sourceStats.dev !== 0 ||
    sourceStats.ino !== 0 ||
    targetStats.dev !== 0 ||
    targetStats.ino !== 0;
  const isSameEntry = hasStableFileIds
    ? targetStats.dev === sourceStats.dev && targetStats.ino === sourceStats.ino
    : !sourceStats.isSymbolicLink() &&
      !targetStats.isSymbolicLink() &&
      (await fs.realpath(targetPath)) === source.resolvedPath;
  return isSameEntry && source.requestedPath.toLowerCase() === targetPath.toLowerCase();
}

async function resolveScopedPath({
  root,
  relativePath = ".",
  canonicalRoot: knownRoot,
  fileSystem = fs,
}: ScopedPathParams): Promise<ScopedPath> {
  const workspacePath = expandUserPath(root);
  const requestedPath = resolvePathFromBase(workspacePath, relativePath);
  assertWithinWorkspace(workspacePath, requestedPath);
  const canonicalRoot = knownRoot ?? (await fs.realpath(workspacePath));
  if (requestedPath === workspacePath) {
    return { canonicalRoot, requestedPath, resolvedPath: canonicalRoot };
  }
  try {
    const canonicalPath = await fileSystem.realpath(requestedPath);
    assertWithinWorkspace(canonicalRoot, canonicalPath);
    return { canonicalRoot, requestedPath, resolvedPath: canonicalPath };
  } catch (error) {
    if (isMissingEntryError(error)) {
      return { canonicalRoot, requestedPath, resolvedPath: requestedPath };
    }
    throw error;
  }
}

function assertWithinWorkspace(root: string, candidate: string): void {
  const relative = path.relative(root, candidate);
  const isOutsideWorkspace =
    relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
  if (isOutsideWorkspace) throw new Error(ACCESS_OUTSIDE_WORKSPACE_MESSAGE);
}

async function openFileForRead(filePath: string): Promise<FileHandle> {
  return fs.open(filePath, READ_FILE_OPEN_FLAGS);
}

async function buildEntryPayload({
  root,
  canonicalRoot,
  relativeDirectory,
  name,
  fileSystem,
}: EntryPayloadParams): Promise<FileExplorerEntry> {
  const listedPath = path.posix.join(relativeDirectory, name);
  // Resolve the listed path the way a later request for it will.
  const entry = await resolveScopedPath({
    root,
    canonicalRoot,
    relativePath: listedPath,
    fileSystem,
  });
  // Follow symlinks for metadata, but keep the requested path in the listing.
  const stats = await fileSystem.stat(entry.resolvedPath);
  const kind: ExplorerEntryKind = stats.isDirectory() ? "directory" : "file";
  return {
    name,
    path: listedPath,
    kind,
    size: stats.size,
    modifiedAt: stats.mtime.toISOString(),
  };
}

function isMissingEntryError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return code === "ENOENT" || code === "ENOTDIR" || code === "ELOOP";
}

function isEntryPermissionError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return code === "EACCES" || code === "EPERM";
}

function isOutsideWorkspaceError(error: unknown): boolean {
  return error instanceof Error && error.message === ACCESS_OUTSIDE_WORKSPACE_MESSAGE;
}

function normalizeRelativePath({ root, targetPath }: { root: string; targetPath: string }): string {
  const normalizedRoot = expandUserPath(root);
  const relative = path.relative(normalizedRoot, targetPath);
  return relative === "" ? "." : relative.split(path.sep).join("/");
}

function textMimeTypeForExtension(ext: string): string {
  return TEXT_MIME_TYPES[ext] ?? DEFAULT_TEXT_MIME_TYPE;
}

function isLikelyBinary(buffer: Buffer): boolean {
  if (buffer.length === 0) {
    return false;
  }

  let suspicious = 0;
  for (let idx = 0; idx < buffer.length; idx += 1) {
    const byte = buffer[idx];
    if (byte === 0) {
      return true;
    }

    const isControl =
      byte < 32 &&
      byte !== 9 && // tab
      byte !== 10 && // newline
      byte !== 13; // carriage return

    if (isControl || byte === 127) {
      suspicious += 1;
    }
  }

  return suspicious / buffer.length > 0.3;
}

/** Classifies a file from its extension and first bytes, without reading the rest of it. */
async function sniffFileType(
  handle: FileHandle,
  ext: string,
): Promise<{ kind: ExplorerFileKind; mimeType: string }> {
  if (ext in IMAGE_MIME_TYPES) return { kind: "image", mimeType: IMAGE_MIME_TYPES[ext] };
  if (ext in VIDEO_MIME_TYPES) return { kind: "binary", mimeType: VIDEO_MIME_TYPES[ext] };
  const binary = {
    kind: "binary" as const,
    mimeType: BINARY_MIME_TYPES[ext] ?? "application/octet-stream",
  };
  if (ext in BINARY_MIME_TYPES) return binary;
  const sample = Buffer.alloc(FILE_TYPE_SAMPLE_BYTES);
  const { bytesRead } = await handle.read(sample, 0, sample.length, 0);
  const chunk = sample.subarray(0, bytesRead);
  if (isLikelyBinary(chunk) || !isValidUtf8Prefix(chunk)) return binary;
  return { kind: "text", mimeType: textMimeTypeForExtension(ext) };
}

/** A sample can end inside a multi-byte character, so only a complete invalid sequence fails. */
function isValidUtf8Prefix(buffer: Buffer): boolean {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buffer, { stream: true });
    return true;
  } catch {
    return false;
  }
}

function isValidUtf8(buffer: Buffer): boolean {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    return true;
  } catch {
    return false;
  }
}

export interface ImportExplorerFileParams extends ReadFileParams {
  contentBase64: string;
  expectedRevision: string | null;
  authorizeWrite: (() => Promise<boolean>) & { current?(): boolean };
}
function currentImportWriteAllowed(
  authorizeWrite: ImportExplorerFileParams["authorizeWrite"],
): boolean {
  return authorizeWrite.current?.() !== false;
}

export interface ImportExplorerFileResult {
  status: "imported" | "exists" | "conflict" | "error";
  revision: string | null;
  error: string | null;
}
const MAX_IMPORT_BYTES = 8 * 1024 * 1024;

/** Binary imports share the editor's same-file serialization and scoped gateway. */
export async function importExplorerFile(
  input: ImportExplorerFileParams,
): Promise<ImportExplorerFileResult> {
  const fail = (error: string): ImportExplorerFileResult => ({
    status: "error",
    revision: null,
    error,
  });
  const name = path.basename(input.relativePath);
  if (
    !input.relativePath ||
    path.isAbsolute(input.relativePath) ||
    input.relativePath.includes("\\") ||
    input.relativePath.split("/").some((part) => part === "..") ||
    !name ||
    name === "." ||
    /[\\:*?"<>|]/.test(name) ||
    Array.from(name).some((char) => char.charCodeAt(0) < 32) ||
    /[. ]$/.test(name) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
  )
    return fail("FILE_IMPORT_INVALID_PATH");
  if (input.contentBase64.length > Math.ceil(MAX_IMPORT_BYTES / 3) * 4)
    return fail("FILE_IMPORT_INVALID_CONTENT");
  const bytes = Buffer.from(input.contentBase64, "base64");
  if (bytes.length > MAX_IMPORT_BYTES) return fail("FILE_IMPORT_TOO_LARGE");
  if (bytes.toString("base64") !== input.contentBase64) return fail("FILE_IMPORT_INVALID_CONTENT");
  let parent: ScopedPath;
  try {
    parent = await resolveScopedPath({
      root: input.root,
      relativePath: path.dirname(input.relativePath),
    });
    if (!(await fs.stat(parent.resolvedPath)).isDirectory())
      return fail("FILE_IMPORT_INVALID_PATH");
  } catch {
    return fail("FILE_IMPORT_INVALID_PATH");
  }
  const target = path.join(parent.resolvedPath, name);
  const previous = fileWrites.get(target) ?? Promise.resolve();
  const operation = previous
    .catch(() => undefined)
    .then(async (): Promise<ImportExplorerFileResult> => {
      let temporary: string | null = null;
      try {
        if (!(await input.authorizeWrite())) return fail("FILE_IMPORT_DENIED");
        const currentRevision = async (): Promise<string | null> => {
          try {
            const stats = await fs.lstat(target, { bigint: true });
            if (!stats.isFile() || stats.isSymbolicLink() || stats.nlink !== 1n)
              throw new Error("FILE_IMPORT_INVALID_PATH");
            return fileRevision(stats);
          } catch (error) {
            if (isMissingEntryError(error)) return null;
            throw error;
          }
        };
        const revision = await currentRevision();
        if (revision !== input.expectedRevision)
          return {
            status: input.expectedRevision === null && revision !== null ? "exists" : "conflict",
            revision,
            error: null,
          };
        temporary = path.join(parent.resolvedPath, `.amble-import-${randomUUID()}.tmp`);
        if (!currentImportWriteAllowed(input.authorizeWrite)) return fail("FILE_IMPORT_DENIED");
        const handle = await fs.open(temporary, "wx", 0o600);
        try {
          if (!currentImportWriteAllowed(input.authorizeWrite)) return fail("FILE_IMPORT_DENIED");
          await handle.writeFile(bytes);
          await handle.sync();
        } finally {
          await handle.close();
        }
        if (!(await input.authorizeWrite())) return fail("FILE_IMPORT_DENIED");
        const latestParent = await resolveScopedPath({
          root: input.root,
          relativePath: path.dirname(input.relativePath),
        });
        if (latestParent.resolvedPath !== parent.resolvedPath)
          return fail("FILE_IMPORT_INVALID_PATH");
        const latest = await currentRevision();
        if (latest !== input.expectedRevision)
          return { status: "conflict", revision: latest, error: null };
        if (input.expectedRevision === null) {
          // link is an exclusive create: a newly appeared file is never overwritten.
          try {
            if (!currentImportWriteAllowed(input.authorizeWrite)) return fail("FILE_IMPORT_DENIED");
            await fs.link(temporary, target);
            await fs.unlink(temporary);
            temporary = null;
          } catch (error) {
            if (isEntryExistsError(error))
              return { status: "conflict", revision: await currentRevision(), error: null };
            throw error;
          }
        } else {
          const stats = await fs.stat(target);
          if (process.platform !== "win32") await fs.chmod(temporary, stats.mode & 0o777);
          if (!currentImportWriteAllowed(input.authorizeWrite)) return fail("FILE_IMPORT_DENIED");
          await fs.rename(temporary, target);
        }
        return { status: "imported", revision: await currentRevision(), error: null };
      } catch {
        return fail("FILE_IMPORT_FAILED");
      } finally {
        if (temporary) await fs.rm(temporary, { force: true }).catch(() => {});
      }
    });
  fileWrites.set(target, operation);
  try {
    return await operation;
  } finally {
    if (fileWrites.get(target) === operation) fileWrites.delete(target);
  }
}

async function commitExplorerFile({
  root,
  filePath,
  temporaryPath,
  expectedModifiedAt,
  expectedRevision,
  authorizeWrite,
}: Pick<WriteFileParams, "root" | "expectedModifiedAt" | "expectedRevision" | "authorizeWrite"> & {
  filePath: { resolvedPath: string; requestedPath: string };
  temporaryPath: string;
}): Promise<ExplorerFileWriteResult> {
  const latestStats = await fs.stat(filePath.resolvedPath, { bigint: true });
  if (!matchesExpectedRevision(latestStats, expectedModifiedAt, expectedRevision)) {
    return {
      status: "conflict",
      version: {
        status: "ready",
        cwd: expandUserPath(root),
        path: normalizeRelativePath({ root, targetPath: filePath.requestedPath }),
        size: Number(latestStats.size),
        modifiedAt: latestStats.mtime.toISOString(),
        revision: fileRevision(latestStats),
      },
    };
  }
  // Optional host admission fence closes revocation during the final stat await.
  // Existing writers without a synchronous fence retain their current contract.
  if (authorizeWrite?.current?.() === false) return { status: "error", error: "FILE_WRITE_DENIED" };
  await fs.rename(temporaryPath, filePath.resolvedPath);
  const stats = await fs.stat(filePath.resolvedPath, { bigint: true });
  return {
    status: "written",
    modifiedAt: stats.mtime.toISOString(),
    size: Number(stats.size),
    revision: fileRevision(stats),
  };
}
