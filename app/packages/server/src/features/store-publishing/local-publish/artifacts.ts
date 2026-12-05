import { createHash } from "node:crypto";
import { constants, type Dirent, type Stats } from "node:fs";
import { lstat, mkdir, open, opendir, realpath, rm, stat } from "node:fs/promises";
import path from "node:path";
import type {
  LocalPublishConfiguration,
  LocalPublishDownloadChunk,
  LocalPublishDownloadFile,
} from "@getpaseo/protocol/local-publish";
import {
  resolveExplorerFilePath,
  streamExplorerFile,
} from "../../../server/file-explorer/service.js";
import { LOCAL_PUBLISH_CODES, LocalPublishError } from "./errors.js";
import type { ArtifactFile, ApprovedScope, LocalPublishLimits, StoredRelease } from "./types.js";

export const PACKAGE_FILE = /\.(?:apk|aab|ipa|zip|exe|msi|dmg|appimage|tar\.gz|tgz|tar|deb|rpm)$/i;
const PRIVATE_FILE =
  /^(?:\.git|\.lyre|\.paseo|\.env.*|\.ssh|\.aws|\.npmrc|\.yarnrc(?:\.yml)?|\.netrc|id_rsa|id_ed25519)$|\.(?:pem|key|p12|pfx|keystore|jks|mobileprovision)$/i;
const METADATA_FILE =
  /^(?:package(?:-lock)?\.json|(?:amble|lyre|paseo)\.json|lyre\.publish\.json|(?:pnpm|yarn|bun).*lock.*)$/i;
export const digest = (value: string | Uint8Array) =>
  createHash("sha256").update(value).digest("hex");
export function releaseDirectory(root: string, workspaceId: string, releaseId: string): string {
  if (!/^[a-f0-9-]{36}$/.test(releaseId))
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.RELEASE_MISSING);
  return path.join(root, "releases", digest(workspaceId), releaseId);
}
export function safeRelative(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= 512 &&
    !/[\\:\r\n]/.test(value) &&
    !value.includes("\0") &&
    !path.isAbsolute(value) &&
    value
      .split("/")
      .every(
        (segment) =>
          segment.length > 0 && segment !== "." && segment !== ".." && !PRIVATE_FILE.test(segment),
      )
  );
}
export function publicFile(name: string): boolean {
  return (
    safeRelative(name) &&
    !name
      .split("/")
      .some(
        (segment) =>
          segment.startsWith(".") || METADATA_FILE.test(segment) || segment === "node_modules",
      ) &&
    !/\.map$/i.test(name)
  );
}
function assertArtifactEntry(
  entry: Dirent,
  name: string,
  mode: LocalPublishConfiguration["mode"],
): void {
  if (!safeRelative(name) || entry.isSymbolicLink() || (!entry.isDirectory() && !entry.isFile()))
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
  if (
    mode !== "server" &&
    (entry.name.startsWith(".") ||
      METADATA_FILE.test(entry.name) ||
      entry.name === "node_modules" ||
      /\.map$/i.test(entry.name))
  )
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
}
function sameFile(before: Stats, after: Stats): boolean {
  return (
    before.size === after.size &&
    before.mtimeMs === after.mtimeMs &&
    before.ino === after.ino &&
    before.dev === after.dev
  );
}
async function noLinks(root: string, relative: string): Promise<string> {
  let location = root;
  for (const segment of relative.split("/")) {
    location = path.join(location, segment);
    const info = await lstat(location);
    if (info.isSymbolicLink()) throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
  }
  return resolveExplorerFilePath({ root, relativePath: relative });
}
export async function removeOwnedRelease(
  root: string,
  workspaceId: string,
  releaseId: string,
): Promise<void> {
  const directory = releaseDirectory(root, workspaceId, releaseId);
  try {
    const actualRoot = await realpath(root);
    const actualDirectory = await realpath(directory);
    const relative = path.relative(actualRoot, actualDirectory);
    if (relative.startsWith("..") || path.isAbsolute(relative))
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
    await noLinks(actualRoot, path.relative(actualRoot, directory).split(path.sep).join("/"));
    await rm(directory, { recursive: true, force: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

/** Measure retained data as it exists now, without following runtime-created links. */
export async function measureArtifactStorage(
  root: string,
  limits: LocalPublishLimits,
  signal?: AbortSignal,
): Promise<number> {
  let directory: string;
  try {
    directory = await noLinks(root, "releases");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0;
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
  }
  let total = 0;
  const assertActive = () => {
    if (signal?.aborted) throw new LocalPublishError(LOCAL_PUBLISH_CODES.BUILD_CANCELED);
  };
  const relative = (filename: string) => path.relative(root, filename).split(path.sep).join("/");
  const checkedStats = async (filename: string) => {
    assertActive();
    const checked = await noLinks(root, relative(filename));
    const info = await lstat(checked);
    if (info.isSymbolicLink() || (!info.isFile() && !info.isDirectory()))
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
    return info;
  };
  const visit = async (location: string, count: { entries: number }): Promise<void> => {
    const before = await checkedStats(location);
    if (!before.isDirectory()) throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
    for await (const entry of await opendir(location)) {
      if (++count.entries > limits.fileCount)
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.CAPACITY);
      const filename = path.join(location, entry.name);
      const info = await checkedStats(filename);
      if (info.isDirectory()) await visit(filename, count);
      else {
        total += info.size;
        if (total > limits.storedBytes) throw new LocalPublishError(LOCAL_PUBLISH_CODES.CAPACITY);
        if (!sameFile(info, await checkedStats(filename)))
          throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
      }
    }
    if (!sameFile(before, await checkedStats(location)))
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
  };
  let workspaceCount = 0;
  for await (const workspace of await opendir(directory)) {
    if (++workspaceCount > limits.lifetimeIdsPerHost)
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.CAPACITY);
    if (!workspace.isDirectory() || !/^[a-f0-9]{64}$/.test(workspace.name))
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
    const workspaceDirectory = path.join(directory, workspace.name);
    await checkedStats(workspaceDirectory);
    let releaseCount = 0;
    for await (const release of await opendir(workspaceDirectory)) {
      // Includes orphan/interrupted candidates. Bound traversal even when files
      // are empty, using the existing maximum retained-record capacity.
      if (++releaseCount > 4096 + limits.appsPerWorkspace * (4096 + limits.historyPerApp))
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.CAPACITY);
      if (!release.isDirectory() || !/^[a-f0-9-]{36}$/.test(release.name))
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
      await visit(path.join(workspaceDirectory, release.name), { entries: 0 });
    }
  }
  return total;
}

/** Only unchanged non-server snapshots are eligible for automatic cleanup. */
export async function isUnchangedArtifact(
  root: string,
  workspaceId: string,
  release: StoredRelease,
  limits: LocalPublishLimits,
): Promise<boolean> {
  if (release.mode === "server") return false;
  const directory = releaseDirectory(root, workspaceId, release.releaseId);
  const expected = new Map(release.files.map((file) => [file.name, file]));
  const expectedDirectories = new Set<string>();
  for (const file of release.files) {
    const segments = file.name.split("/");
    for (let i = 1; i < segments.length; i++)
      expectedDirectories.add(segments.slice(0, i).join("/"));
  }
  let entries = 0;
  const checked = (filename: string) =>
    noLinks(root, path.relative(root, filename).split(path.sep).join("/"));
  const visit = async (location: string, relative = ""): Promise<boolean> => {
    const before = await lstat(await checked(location));
    if (!before.isDirectory()) return false;
    for await (const entry of await opendir(location)) {
      if (++entries > limits.fileCount) return false;
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      const filename = await checked(path.join(location, entry.name));
      const info = await lstat(filename);
      if (entry.isDirectory()) {
        if (!expectedDirectories.has(name) || !info.isDirectory() || !(await visit(filename, name)))
          return false;
        continue;
      }
      const file = expected.get(name);
      if (
        !entry.isFile() ||
        !info.isFile() ||
        !file ||
        info.size !== file.size ||
        info.mtimeMs !== file.modifiedAt
      )
        return false;
      const hash = createHash("sha256");
      await streamExplorerFile({ root: directory, relativePath: name }, async (actual) => {
        if (actual.size !== file.size)
          throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
        for await (const chunk of actual.chunks) hash.update(chunk);
      });
      if (
        hash.digest("hex") !== file.sha256 ||
        !sameFile(info, await lstat(await checked(filename)))
      )
        return false;
      expected.delete(name);
    }
    return sameFile(before, await lstat(await checked(location)));
  };
  try {
    return (await visit(directory)) && expected.size === 0;
  } catch {
    return false;
  }
}

export async function captureArtifact(input: {
  root: string;
  workspaceId: string;
  releaseId: string;
  scope: ApprovedScope;
  config: LocalPublishConfiguration;
  limits: LocalPublishLimits;
  signal: AbortSignal;
  createdAt: string;
}): Promise<StoredRelease> {
  const { root, workspaceId, releaseId, scope, config, limits, signal } = input;
  if (!safeRelative(config.outputDirectory))
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
  const destination = releaseDirectory(root, workspaceId, releaseId);
  let source: string;
  try {
    source = await noLinks(scope.cwd, config.outputDirectory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_MISSING);
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
  }
  if (!(await stat(source)).isDirectory() || source === scope.cwd)
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
  await mkdir(destination, { recursive: true });
  const files: ArtifactFile[] = [];
  let totalBytes = 0;
  let entries = 0;
  let downloadFiles = 0;
  const visit = async (directory: string, relative = "") => {
    const handle = await opendir(directory);
    for await (const entry of handle) {
      if (signal.aborted) throw new LocalPublishError(LOCAL_PUBLISH_CODES.BUILD_CANCELED);
      if (++entries > limits.fileCount) throw new LocalPublishError(LOCAL_PUBLISH_CODES.CAPACITY);
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      assertArtifactEntry(entry, name, config.mode);
      const projectRelative = `${config.outputDirectory}/${name}`;
      const checked = await noLinks(scope.cwd, projectRelative);
      if (entry.isDirectory()) {
        await visit(checked, name);
        continue;
      }
      if (config.mode === "files" && !PACKAGE_FILE.test(name)) continue;
      const before = await lstat(checked);
      const maxFileBytes = config.mode === "files" ? limits.downloadFileBytes : limits.fileBytes;
      if (
        !before.isFile() ||
        before.size > maxFileBytes ||
        totalBytes + before.size > limits.artifactBytes
      )
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.CAPACITY);
      const target = path.join(destination, ...name.split("/"));
      await mkdir(path.dirname(target), { recursive: true });
      const hash = createHash("sha256");
      const chunks: string[] = [];
      const downloadable = PACKAGE_FILE.test(name) && publicFile(name);
      if (downloadable && ++downloadFiles > limits.downloadFiles)
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.CAPACITY);
      const output = await open(target, "wx", 0o600);
      let remainder = Buffer.alloc(0);
      let copied = 0;
      try {
        await streamExplorerFile(
          { root: scope.cwd, relativePath: projectRelative },
          async (file) => {
            if (file.size !== before.size)
              throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
            for await (const chunk of file.chunks) {
              if (signal.aborted) throw new LocalPublishError(LOCAL_PUBLISH_CODES.BUILD_CANCELED);
              copied += chunk.byteLength;
              if (copied > before.size)
                throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
              hash.update(chunk);
              await output.writeFile(chunk);
              if (downloadable) {
                const buffer = Buffer.concat([remainder, chunk]);
                let offset = 0;
                while (offset + limits.downloadChunkBytes <= buffer.length) {
                  chunks.push(digest(buffer.subarray(offset, offset + limits.downloadChunkBytes)));
                  offset += limits.downloadChunkBytes;
                }
                remainder = Buffer.from(buffer.subarray(offset));
              }
            }
          },
        );
      } finally {
        await output.close();
      }
      const after = await lstat(await noLinks(scope.cwd, projectRelative));
      if (copied !== before.size || !sameFile(before, after))
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
      if (remainder.length) chunks.push(digest(remainder));
      const sha256 = hash.digest("hex");
      files.push({
        name,
        size: copied,
        sha256,
        modifiedAt: (await stat(target)).mtimeMs,
        ...(downloadable ? { fileId: digest(`${releaseId}\0${name}\0${sha256}`), chunks } : {}),
      });
      totalBytes += copied;
    }
  };
  try {
    await visit(source);
    if (
      !files.length ||
      (config.mode === "static" && !files.some((file) => file.name === "index.html"))
    )
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_MISSING);
    if ((await noLinks(scope.cwd, config.outputDirectory)) !== source)
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
    return {
      releaseId,
      createdAt: input.createdAt,
      mode: config.mode,
      fileCount: files.length,
      totalBytes,
      config: structuredClone(config),
      scope,
      files,
    };
  } catch (error) {
    await removeOwnedRelease(root, workspaceId, releaseId);
    if (error instanceof LocalPublishError) throw error;
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
  }
}

export function downloadDescriptors(release: StoredRelease): LocalPublishDownloadFile[] {
  return release.files
    .filter((file) => file.fileId)
    .map((file) => ({
      fileId: file.fileId!,
      name: file.name,
      size: file.size,
      sha256: file.sha256,
    }));
}
export async function readArtifactChunk(
  root: string,
  workspaceId: string,
  release: StoredRelease,
  fileId: string,
  offset: number,
  length: number,
  limits: LocalPublishLimits,
): Promise<LocalPublishDownloadChunk> {
  const file = release.files.find((entry) => entry.fileId === fileId);
  if (
    !file ||
    !file.chunks ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > file.size ||
    !Number.isSafeInteger(length) ||
    length < 1 ||
    length > limits.downloadChunkBytes
  )
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
  const directory = releaseDirectory(root, workspaceId, release.releaseId);
  const checked = await noLinks(directory, file.name);
  const handle = await open(checked, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size !== file.size || before.mtimeMs !== file.modifiedAt)
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
    const wanted = Math.min(length, file.size - offset);
    const firstChunk = Math.floor(offset / limits.downloadChunkBytes);
    const lastChunk = Math.floor(Math.max(offset, offset + wanted - 1) / limits.downloadChunkBytes);
    const verified: Buffer[] = [];
    const chunkEnd = wanted ? lastChunk : firstChunk - 1;
    for (let chunkIndex = firstChunk; chunkIndex <= chunkEnd; chunkIndex++) {
      const position = chunkIndex * limits.downloadChunkBytes;
      const size = Math.min(limits.downloadChunkBytes, file.size - position);
      const buffer = Buffer.alloc(size);
      const { bytesRead } = await handle.read(buffer, 0, size, position);
      if (bytesRead !== size || digest(buffer) !== file.chunks[chunkIndex])
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
      verified.push(buffer);
    }
    const after = await handle.stat();
    if (
      before.size !== after.size ||
      before.mtimeMs !== after.mtimeMs ||
      (await noLinks(directory, file.name)) !== checked
    )
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
    const data = Buffer.concat(verified).subarray(
      offset % limits.downloadChunkBytes,
      (offset % limits.downloadChunkBytes) + wanted,
    );
    return {
      fileId,
      releaseId: release.releaseId,
      offset,
      totalBytes: file.size,
      dataBase64: data.toString("base64"),
    };
  } finally {
    await handle.close();
  }
}

export async function verifyDownloadManifest(
  root: string,
  workspaceId: string,
  release: StoredRelease,
): Promise<void> {
  const directory = releaseDirectory(root, workspaceId, release.releaseId);
  for (const file of release.files.filter((entry) => entry.fileId)) {
    await noLinks(directory, file.name);
    const hash = createHash("sha256");
    await streamExplorerFile({ root: directory, relativePath: file.name }, async (actual) => {
      if (
        actual.size !== file.size ||
        Date.parse(actual.modifiedAt) !== Math.trunc(file.modifiedAt)
      )
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
      for await (const chunk of actual.chunks) hash.update(chunk);
    });
    if (hash.digest("hex") !== file.sha256)
      throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
  }
}

/** Read a named captured file through the filesystem gateway, then verify its bytes. */
export async function readBuildArtifactFile(
  root: string,
  workspaceId: string,
  release: StoredRelease,
  name: string,
  signal: AbortSignal,
): Promise<Uint8Array> {
  const file = release.files.find((entry) => entry.name === name);
  if (
    release.mode === "files" ||
    !file ||
    !safeRelative(name) ||
    PACKAGE_FILE.test(name) ||
    (release.mode === "static" && !publicFile(name))
  )
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
  const directory = releaseDirectory(root, workspaceId, release.releaseId);
  const relative = path
    .relative(root, path.join(directory, ...name.split("/")))
    .split(path.sep)
    .join("/");
  const checked = await noLinks(root, relative);
  const before = await lstat(checked);
  if (!before.isFile() || before.size !== file.size || before.mtimeMs !== file.modifiedAt)
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
  const chunks: Buffer[] = [];
  let bytes = 0;
  const hash = createHash("sha256");
  await streamExplorerFile({ root: directory, relativePath: name }, async (actual) => {
    if (actual.size !== file.size) throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
    for await (const chunk of actual.chunks) {
      if (signal.aborted) throw new LocalPublishError(LOCAL_PUBLISH_CODES.BUILD_CANCELED);
      bytes += chunk.byteLength;
      if (bytes > file.size) throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
      hash.update(chunk);
      chunks.push(Buffer.from(chunk));
    }
  });
  if (
    signal.aborted ||
    bytes !== file.size ||
    hash.digest("hex") !== file.sha256 ||
    !sameFile(before, await lstat(await noLinks(root, relative)))
  )
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
  return Buffer.concat(chunks);
}
