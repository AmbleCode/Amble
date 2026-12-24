import { createHash } from "node:crypto";
import { lstat, mkdir, realpath, symlink } from "node:fs/promises";
import path from "node:path";
import {
  checkedOpenCodeSession,
  openCodeAccountError,
  openCodeDataHome,
  openCodeHomeKey,
  knownOpenCodeHomes,
  type OpenCodeKnownHome,
} from "./accounts.js";

export interface OpenCodeSnapshotIdentity {
  session: { id?: unknown; directory?: unknown; projectID?: unknown };
  project: { id?: unknown; vcs?: unknown };
  worktree: string;
}
export type OpenCodeSnapshotLinker = (input: {
  originKey: string;
  selectedKey: string;
  sessionId: string;
  cwd: string;
  origin: OpenCodeSnapshotIdentity;
  selected: OpenCodeSnapshotIdentity;
}) => Promise<void>;

function inside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}
function equal(left: string, right: string): boolean {
  return openCodeHomeKey(left) === openCodeHomeKey(right);
}
async function managedDataHome(env: NodeJS.ProcessEnv, root: string): Promise<string> {
  const home = env.AMBLE_OPENCODE_ACCOUNT_HOME;
  if (
    !home ||
    !/^cli-account-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(path.basename(home))
  )
    throw openCodeAccountError(true);
  const canonicalHome = await realpath(home);
  const data = await realpath(openCodeDataHome(env));
  if (!inside(root, canonicalHome) || !inside(canonicalHome, data))
    throw openCodeAccountError(true);
  return data;
}
async function checkedParent(data: string, projectId: string): Promise<string> {
  let directory = data;
  for (const segment of ["snapshot", projectId]) {
    const child = path.join(directory, segment);
    try {
      await mkdir(child);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const entry = await lstat(child);
    const canonical = await realpath(child);
    if (!entry.isDirectory() || entry.isSymbolicLink() || !inside(data, canonical))
      throw openCodeAccountError(true);
    directory = canonical;
  }
  return directory;
}

async function checkedSnapshotProject(
  input: Parameters<OpenCodeSnapshotLinker>[0],
  project: string,
): Promise<string> {
  await checkedOpenCodeSession(input.origin.session, input.sessionId, project);
  await checkedOpenCodeSession(input.selected.session, input.sessionId, project);
  const id = input.origin.project.id;
  if (
    typeof id !== "string" ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(id) ||
    input.origin.session.projectID !== id ||
    input.selected.session.projectID !== id ||
    input.selected.project.id !== id
  )
    throw openCodeAccountError(true);
  const [sourceWorktree, selectedWorktree] = await Promise.all([
    realpath(input.origin.worktree),
    realpath(input.selected.worktree),
  ]);
  // Nested projects would broaden file restoration to their parent worktree.
  if (
    !equal(project, sourceWorktree) ||
    !equal(project, selectedWorktree) ||
    input.origin.project.vcs !== input.selected.project.vcs
  )
    throw openCodeAccountError(true);
  return id;
}

/** One project/worktree junction, never the data/auth root or an entire snapshot tree. */
export function createOpenCodeSnapshotLinker(
  homes: () => readonly OpenCodeKnownHome[],
  managedAccountRoot: string,
): OpenCodeSnapshotLinker {
  return async (input) => {
    try {
      const known = await knownOpenCodeHomes(homes, managedAccountRoot);
      const origin = known.find(
        ({ env }) => openCodeHomeKey(openCodeDataHome(env)) === input.originKey,
      );
      const selected = known.find(
        ({ env }) => openCodeHomeKey(openCodeDataHome(env)) === input.selectedKey,
      );
      if (
        !origin ||
        !selected ||
        origin.env.AMBLE_OPENCODE_ACCOUNT_SERVICE !== selected.env.AMBLE_OPENCODE_ACCOUNT_SERVICE
      )
        throw openCodeAccountError(true);
      const root = await realpath(managedAccountRoot);
      const [sourceData, selectedData, project] = await Promise.all([
        managedDataHome(origin.env, root),
        managedDataHome(selected.env, root),
        realpath(input.cwd),
      ]);
      const id = await checkedSnapshotProject(input, project);
      if (input.origin.project.vcs !== "git") return;
      // Native Hash.fast is SHA-1 of the exact Instance.worktree string (v1.14.46/v1.18.30).
      const sourceName = createHash("sha1").update(input.origin.worktree).digest("hex");
      const targetName = createHash("sha1").update(input.selected.worktree).digest("hex");
      const source = await realpath(path.join(sourceData, "snapshot", id, sourceName));
      if (
        !inside(sourceData, source) ||
        !equal(source, path.join(sourceData, "snapshot", id, sourceName)) ||
        !(await lstat(source)).isDirectory()
      )
        throw openCodeAccountError(true);
      const parent = await checkedParent(selectedData, id);
      const target = path.join(parent, targetName);
      // Git for Windows repack fails at long junction paths even with native
      // core.longpaths enabled. Deny before linking; never disable native GC.
      const packSuffix = path.join(
        "objects",
        "pack",
        `.tmp-4294967295-pack-${"f".repeat(40)}.pack`,
      );
      if (
        process.platform === "win32" &&
        [source, target].some((directory) => path.join(directory, packSuffix).length >= 260)
      )
        throw openCodeAccountError(true);
      const existing = await lstat(target).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return undefined;
        throw error;
      });
      if (existing) {
        if (!existing.isSymbolicLink() || !equal(await realpath(target), source))
          throw openCodeAccountError(true);
        return;
      }
      // Exclusive filesystem creation: races never replace existing native state.
      try {
        await symlink(source, target, process.platform === "win32" ? "junction" : "dir");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
      if (!(await lstat(target)).isSymbolicLink() || !equal(await realpath(target), source))
        throw openCodeAccountError(true);
      // Link persists with the native conversation. Cancellation/disposal never
      // deletes it or the source; native Git GC retains its existing lifecycle.
    } catch {
      throw openCodeAccountError(true);
    }
  };
}
