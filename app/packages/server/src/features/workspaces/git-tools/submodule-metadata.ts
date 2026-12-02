import path from "node:path";
import { lstat } from "node:fs/promises";
import type { BigIntStats } from "node:fs";
import { GitToolsPathSchema } from "@getpaseo/protocol/git-tools";
import {
  resolveExplorerFilePath,
  readBoundedExplorerFile,
} from "../../../server/file-explorer/service.js";
import { assertGitMetadataChildren } from "./metadata-authority.js";

export interface SubmoduleMetadataSelection {
  /** Already admitted registered superproject context, not Git-discovered authority. */
  parent: { cwd: string; gitDir: string };
  /** Current .gitmodules mapping selected together with the parent's gitlink facts. */
  name: string;
  path: string;
}
export interface SubmoduleMetadataPorts {
  /** Revalidate registration, source, HEAD/index/config selection under the parent's common lease. */
  admitParent(): Promise<void>;
  authorizePath(relativePath: string): Promise<void>;
  /** Fixed no-includes core.worktree read, only after physical metadata admission. */
  configuredWorktree(gitDir: string): Promise<string | null>;
  signal?: AbortSignal;
}
export interface AdmittedSubmoduleMetadata {
  cwd: string;
  gitDir: string;
  form: "absorbed" | "embedded";
}
function denied(): never {
  throw new Error("GIT_TOOLS_SUBMODULE_METADATA_DENIED");
}
function revision(stats: BigIntStats): string {
  return [
    stats.dev,
    stats.ino,
    stats.size,
    stats.mtimeNs,
    stats.ctimeNs,
    stats.birthtimeNs,
    stats.mode,
    stats.nlink,
  ].join(":");
}
async function present(file: string): Promise<BigIntStats | null> {
  try {
    return await lstat(file, { bigint: true });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    denied();
  }
}
async function directory(root: string, relative: string): Promise<string | null> {
  const rootStats = await present(root);
  if (!rootStats?.isDirectory() || rootStats.isSymbolicLink()) denied();
  let candidate = root;
  for (const part of relative.split(path.sep)) {
    candidate = path.join(candidate, part);
    const stats = await present(candidate);
    if (!stats) return null;
    if (!stats.isDirectory() || stats.isSymbolicLink()) denied();
  }
  const canonical = await resolveExplorerFilePath({ root, relativePath: relative });
  if (canonical !== path.resolve(root, relative)) denied();
  return canonical;
}

interface MetadataPlacement {
  gitDir: string;
  form: AdmittedSubmoduleMetadata["form"];
  pointer?: Uint8Array;
}
async function markerPlacement(
  selection: SubmoduleMetadataSelection,
  cwd: string,
  before: BigIntStats,
  checkpoint: () => Promise<void>,
): Promise<MetadataPlacement> {
  if (before.isSymbolicLink()) denied();
  if (before.isDirectory()) {
    return { gitDir: (await directory(cwd, ".git")) ?? denied(), form: "embedded" };
  }
  if (!before.isFile() || before.nlink !== 1n || before.size > 8192n) denied();
  const pointer = await readBoundedExplorerFile({ root: cwd, relativePath: ".git" }, 8192);
  await checkpoint();
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(pointer);
  } catch {
    denied();
  }
  if (text.includes("\0")) denied();
  const match = /^gitdir: ([^\r\n]+)\r?\n?$/.exec(text);
  if (!match) denied();
  const expected = path.resolve(selection.parent.gitDir, "modules", ...selection.name.split("/"));
  if (path.resolve(cwd, match[1]) !== expected) denied();
  const gitDir =
    (await directory(selection.parent.gitDir, path.relative(selection.parent.gitDir, expected))) ??
    denied();
  return { gitDir, form: "absorbed", pointer };
}

async function configRevision(gitDir: string): Promise<string> {
  const stats = await present(path.join(gitDir, "config"));
  if (!stats?.isFile() || stats.isSymbolicLink() || stats.nlink !== 1n || stats.size > 1048576n)
    denied();
  return revision(stats);
}

async function admitMetadataChildren(gitDir: string, signal?: AbortSignal): Promise<void> {
  // Submodule-linked worktree redirects require their own registered owner.
  if (await present(path.join(gitDir, "commondir"))) denied();
  await assertGitMetadataChildren(gitDir, signal);
}

async function confirmMarker(
  cwd: string,
  before: BigIntStats,
  pointer?: Uint8Array,
): Promise<void> {
  const after = await present(path.join(cwd, ".git"));
  if (!after || revision(after) !== revision(before)) denied();
  if (pointer) {
    const current = await readBoundedExplorerFile({ root: cwd, relativePath: ".git" }, 8192);
    if (!Buffer.from(current).equals(Buffer.from(pointer))) denied();
  }
}

/** Private child admission only. Null means no child metadata, never a clean/empty repository. */
export async function admitSubmoduleMetadata(
  selection: SubmoduleMetadataSelection,
  ports: SubmoduleMetadataPorts,
): Promise<AdmittedSubmoduleMetadata | null> {
  const active = () => {
    if (ports.signal?.aborted) denied();
  };
  active();
  await ports.admitParent();
  active();
  if (
    !GitToolsPathSchema.safeParse(selection.path).success ||
    !GitToolsPathSchema.safeParse(selection.name).success ||
    !path.isAbsolute(selection.parent.cwd) ||
    !path.isAbsolute(selection.parent.gitDir)
  )
    denied();
  const checkpoint = async () => {
    active();
    await ports.admitParent();
    await ports.authorizePath(selection.path);
    active();
  };
  await checkpoint();
  const cwd = await directory(selection.parent.cwd, selection.path.split("/").join(path.sep));
  await checkpoint();
  if (!cwd) return null;
  const marker = path.join(cwd, ".git");
  const before = await present(marker);
  await checkpoint();
  if (!before) return null;
  const { gitDir, form, pointer } = await markerPlacement(selection, cwd, before, checkpoint);
  await checkpoint();
  await admitMetadataChildren(gitDir, ports.signal);
  await checkpoint();
  const configBefore = await configRevision(gitDir);
  const configured = await ports.configuredWorktree(gitDir);
  await checkpoint();
  if (configured === null ? form !== "embedded" : path.resolve(gitDir, configured) !== cwd)
    denied();
  await admitMetadataChildren(gitDir, ports.signal);
  await confirmMarker(cwd, before, pointer);
  // Re-admit the exact placements after all configured-worktree and metadata IO.
  if ((await directory(selection.parent.cwd, selection.path.split("/").join(path.sep))) !== cwd)
    denied();
  const metadataRoot = form === "embedded" ? cwd : selection.parent.gitDir;
  if ((await directory(metadataRoot, path.relative(metadataRoot, gitDir))) !== gitDir) denied();
  if ((await configRevision(gitDir)) !== configBefore) denied();
  await checkpoint();
  return { cwd, gitDir, form };
}
