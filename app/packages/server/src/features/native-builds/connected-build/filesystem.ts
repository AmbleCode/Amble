import { constants } from "node:fs";
import { lstat, opendir, realpath, open } from "node:fs/promises";
import path from "node:path";
import {
  CONNECTED_BUILD_LIMITS,
  type ConnectedBuildExclusions,
} from "@getpaseo/protocol/connected-build";
import {
  assertRegularExplorerHistoricalAccess,
  createExplorerEntry,
  deleteRegularExplorerFile,
  getExplorerFileVersion,
  importExplorerFile,
  readExplorerFileBytes,
  resolveExplorerFilePath,
} from "../../../server/file-explorer/service.js";
import { checkContent, exclusionKind, fail, hash, portablePath } from "./policy.js";
import type { AdmittedWorkspace, ConnectedBuildWorkspace, FileState } from "./types.js";

export async function workspaceIdentity(workspace: ConnectedBuildWorkspace): Promise<string> {
  if (!path.isAbsolute(workspace.root)) fail("CONNECTED_BUILD_DENIED");
  const root = await realpath(workspace.root);
  const stat = await lstat(root, { bigint: true });
  if (!stat.isDirectory() || stat.isSymbolicLink()) fail("CONNECTED_BUILD_UNSAFE_PATH");
  return JSON.stringify([
    workspace.projectId,
    workspace.workspaceId,
    workspace.revision,
    root,
    stat.dev.toString(),
    stat.ino.toString(),
  ]);
}
export async function inventory(
  context: AdmittedWorkspace,
): Promise<{ files: string[]; exclusions: ConnectedBuildExclusions; ignoredRoots: string[] }> {
  const result: string[] = [];
  const ignoredRoots: string[] = [];
  const exclusions: ConnectedBuildExclusions = {
    localPaths: 0,
    privatePaths: 0,
    blockedSourcePaths: 0,
  };
  let visited = 0;
  const walk = async (relative: string, depth: number): Promise<void> => {
    await context.authorize();
    if (depth > 64) fail("CONNECTED_BUILD_LIMIT");
    if (relative) await admitDirectory(context, relative);
    const directory = await opendir(path.join(context.workspace.root, relative));
    for await (const entry of directory) {
      if (++visited > CONNECTED_BUILD_LIMITS.files * 4) fail("CONNECTED_BUILD_LIMIT");
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      const omitted = exclusionKind(name, entry.isDirectory());
      if (omitted) {
        exclusions[omitted]++;
        if (omitted === "localPaths" || (omitted === "privatePaths" && entry.isDirectory()))
          ignoredRoots.push(path.join(context.workspace.root, name));
        continue;
      }
      portablePath(name);
      await context.authorize();
      if (entry.isSymbolicLink()) fail("CONNECTED_BUILD_UNSAFE_PATH");
      if (entry.isDirectory()) await walk(name, depth + 1);
      else if (entry.isFile()) {
        await assertRegularExplorerHistoricalAccess({
          root: context.workspace.root,
          relativePath: name,
        });
        result.push(name);
        if (result.length > CONNECTED_BUILD_LIMITS.files) fail("CONNECTED_BUILD_LIMIT");
      } else fail("CONNECTED_BUILD_UNSAFE_PATH");
    }
  };
  await walk("", 0);
  await context.authorize();
  return { files: result.sort(), exclusions, ignoredRoots };
}
async function admitDirectory(context: AdmittedWorkspace, relativePath: string): Promise<void> {
  const root = await realpath(context.workspace.root);
  const named = path.join(root, relativePath);
  const canonical = await resolveExplorerFilePath({ root, relativePath });
  const stat = await lstat(named);
  if (canonical !== named || !stat.isDirectory() || stat.isSymbolicLink())
    fail("CONNECTED_BUILD_UNSAFE_PATH");
}
export async function fileState(
  context: AdmittedWorkspace,
  relativePath: string,
): Promise<FileState> {
  portablePath(relativePath);
  await context.authorize();
  const root = context.workspace.root;
  await assertRegularExplorerHistoricalAccess({ root, relativePath });
  const version = await getExplorerFileVersion({ root, relativePath });
  if (version.status === "missing")
    return { path: relativePath, sha256: null, revision: null, mode: null };
  if (version.status !== "ready" || version.size > CONNECTED_BUILD_LIMITS.fileBytes)
    fail("CONNECTED_BUILD_UNSAFE_PATH");
  const file = await readExplorerFileBytes({
    root,
    relativePath,
    maxBytes: CONNECTED_BUILD_LIMITS.fileBytes,
  });
  await assertRegularExplorerHistoricalAccess({ root, relativePath });
  const after = await getExplorerFileVersion({ root, relativePath });
  const stat = await lstat(path.join(root, relativePath));
  await context.authorize();
  if (
    after.status !== "ready" ||
    version.revision !== file.revision ||
    after.revision !== file.revision
  )
    fail("CONNECTED_BUILD_SOURCE_CHANGED");
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
    fail("CONNECTED_BUILD_UNSAFE_PATH");
  return {
    path: relativePath,
    sha256: hash(file.bytes),
    revision: file.revision,
    mode: executableMode(relativePath, stat.mode),
  };
}
export function executableMode(
  relativePath: string,
  mode: number,
  platform: NodeJS.Platform = process.platform,
): number {
  const windowsScript =
    platform === "win32" && /(?:^|\/)(?:gradlew|[^/]+\.(?:sh|command))$/u.test(relativePath);
  return (mode & 0o111) !== 0 || windowsScript ? 0o755 : 0o644;
}
export async function readSource(context: AdmittedWorkspace, relativePath: string) {
  const before = await fileState(context, relativePath);
  if (!before.revision) fail("CONNECTED_BUILD_SOURCE_CHANGED");
  const file = await readExplorerFileBytes({
    root: context.workspace.root,
    relativePath,
    maxBytes: CONNECTED_BUILD_LIMITS.fileBytes,
  });
  const after = await fileState(context, relativePath);
  if (
    before.revision !== file.revision ||
    before.revision !== after.revision ||
    hash(file.bytes) !== before.sha256
  )
    fail("CONNECTED_BUILD_SOURCE_CHANGED");
  checkContent(file.bytes);
  return { bytes: Buffer.from(file.bytes), state: before };
}
export async function applyFile(
  context: AdmittedWorkspace,
  before: FileState,
  bytes: Buffer | null,
  mode: number | null,
): Promise<void> {
  const { root } = context.workspace;
  const relativePath = portablePath(before.path);
  const authorizeWrite = Object.assign(
    async () => {
      await context.authorize();
      await assertRegularExplorerHistoricalAccess({ root, relativePath });
      return context.authority.current() && !context.authority.signal.aborted;
    },
    { current: () => context.authority.current() && !context.authority.signal.aborted },
  );
  if (bytes === null) {
    if (before.revision === null) return;
    const result = await deleteRegularExplorerFile({
      root,
      relativePath,
      expectedRevision: before.revision,
      authorizeWrite,
    });
    if (result.status !== "deleted")
      fail(result.status === "conflict" ? "CONNECTED_BUILD_CONFLICT" : "CONNECTED_BUILD_DENIED");
    return;
  }
  const parents = relativePath.split("/").slice(0, -1);
  for (let index = 0; index < parents.length; index++) {
    const parentPath = parents.slice(0, index + 1).join("/");
    await authorizeWrite();
    let stat;
    try {
      stat = await lstat(path.join(root, parentPath));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (stat && (!stat.isDirectory() || stat.isSymbolicLink())) fail("CONNECTED_BUILD_UNSAFE_PATH");
    if (!stat) {
      const result = await createExplorerEntry({
        root,
        parentPath: parents.slice(0, index).join("/") || ".",
        name: parents[index]!,
        kind: "directory",
        authorizeWrite,
      });
      if (result.status !== "ok") fail("CONNECTED_BUILD_CONFLICT");
    }
  }
  const result = await importExplorerFile({
    root,
    relativePath,
    contentBase64: bytes.toString("base64"),
    expectedRevision: before.revision,
    authorizeWrite,
  });
  if (result.status !== "imported")
    fail(
      result.status === "exists" || result.status === "conflict"
        ? "CONNECTED_BUILD_CONFLICT"
        : "CONNECTED_BUILD_DENIED",
    );
  await setMode(context, relativePath, result.revision!, mode!);
}
async function setMode(
  context: AdmittedWorkspace,
  relativePath: string,
  revision: string,
  mode: number,
): Promise<void> {
  await context.authorize();
  await assertRegularExplorerHistoricalAccess({ root: context.workspace.root, relativePath });
  const version = await getExplorerFileVersion({ root: context.workspace.root, relativePath });
  if (version.status !== "ready" || version.revision !== revision) fail("CONNECTED_BUILD_CONFLICT");
  const filename = path.join(context.workspace.root, relativePath);
  const handle = await open(filename, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const descriptor = await handle.stat({ bigint: true });
    const named = await lstat(filename, { bigint: true });
    if (
      !descriptor.isFile() ||
      descriptor.nlink !== 1n ||
      named.isSymbolicLink() ||
      descriptor.ino !== named.ino ||
      descriptor.dev !== named.dev
    )
      fail("CONNECTED_BUILD_UNSAFE_PATH");
    await context.authorize();
    if (!context.authority.current() || context.authority.signal.aborted)
      fail("CONNECTED_BUILD_DENIED");
    await handle.chmod(mode);
  } finally {
    await handle.close();
  }
}
