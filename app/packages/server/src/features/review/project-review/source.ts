import { REVIEW_PRESETS_OWNER_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { createHash } from "node:crypto";
import {
  readExplorerFile,
  getExplorerFileVersion,
  writeExplorerFile,
  createExplorerEntry,
  assertRegularExplorerHistoricalAccess,
} from "../../../server/file-explorer/service.js";
import { runGitCommand } from "../../../utils/run-git-command.js";
import {
  PROJECT_REVIEW_MAX_BYTES,
  ReviewPresetsDocumentSchema,
  type ReviewPresetsDocument,
  type ReviewPolicySource,
  type ReviewContentIdentity,
} from "@getpaseo/protocol/project-review";
import {
  PROJECT_DATA_DIRECTORIES,
  PROJECT_DATA_DIRECTORY,
  projectDataPath,
} from "@getpaseo/protocol/project-data-folder";
import { ProjectReviewError, type ProjectReviewAccess } from "./contracts.js";

const PROJECT_REVIEW_FILE = "review-presets.json";
export const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
export type ProjectReviewSourceAccess = Pick<
  ProjectReviewAccess,
  "root" | "authorize" | "current" | "writeCurrent"
>;
export function assertCurrent(
  access: ProjectReviewSourceAccess,
  signal?: AbortSignal,
  write = false,
) {
  if (signal?.aborted) throw new ProjectReviewError("PROJECT_REVIEW_CANCELLED");
  if (!access.current() || (write && !access.writeCurrent()))
    throw new ProjectReviewError("PROJECT_REVIEW_DENIED");
}
export async function authorize<T extends ProjectReviewSourceAccess>(
  access: T | null,
  signal?: AbortSignal,
  write = false,
): Promise<T> {
  if (!access || !(await access.authorize(write)))
    throw new ProjectReviewError("PROJECT_REVIEW_DENIED");
  assertCurrent(access, signal, write);
  return access;
}
export async function git(
  access: ProjectReviewSourceAccess,
  args: string[],
  signal?: AbortSignal,
  maxOutputBytes = 256 * 1024,
) {
  await authorize(access, signal);
  const result = await runGitCommand(args, {
    cwd: access.root,
    signal,
    timeout: 10000,
    maxOutputBytes,
    envOverlay: { GIT_OPTIONAL_LOCKS: "0" },
    beforeSpawn: () => assertCurrent(access, signal),
  });
  await authorize(access, signal);
  if (result.truncated) throw new ProjectReviewError("PROJECT_REVIEW_LIMIT");
  return result.stdout;
}
export async function qualifiedBase(access: ProjectReviewSourceAccess, signal?: AbortSignal) {
  try {
    const ref = (
      await git(access, ["symbolic-ref", "refs/remotes/origin/HEAD"], signal, 1024)
    ).trim();
    if (
      !/^refs\/remotes\/origin\/[a-zA-Z0-9][a-zA-Z0-9._/-]{0,180}$/.test(ref) ||
      ref.includes("..")
    )
      throw new Error();
    const commit = (
      await git(access, ["rev-parse", "--verify", `${ref}^{commit}`], signal, 256)
    ).trim();
    if (!/^[a-f0-9]{40,64}$/.test(commit)) throw new Error();
    return { ref, commit };
  } catch (error) {
    if (error instanceof ProjectReviewError) throw error;
    throw new ProjectReviewError("PROJECT_REVIEW_BASE_UNAVAILABLE");
  }
}
export async function readText(
  access: ProjectReviewSourceAccess,
  file: string,
  source: ReviewPolicySource,
  signal?: AbortSignal,
  maxBytes = 65536,
) {
  await authorize(access, signal);
  try {
    await assertRegularExplorerHistoricalAccess({ root: access.root, relativePath: file });
    if (source.kind === "base") {
      if (!source.commit) throw new Error();
      // Git object bytes only: no worktree filters, textconv, hooks or source execution.
      const text = await git(access, ["show", `${source.commit}:${file}`], signal, maxBytes);
      if (text.includes("\u0000") || text.includes("\ufffd")) throw new Error("unsupported text");
      return { text, revision: hash(text), modifiedAt: "" };
    }
    const value = await readExplorerFile({ root: access.root, relativePath: file, maxBytes });
    await authorize(access, signal);
    if (value.kind !== "text" || value.content === undefined || !value.revision) throw new Error();
    return {
      text: value.content,
      revision: hash(value.content),
      fileRevision: value.revision,
      modifiedAt: value.modifiedAt,
    };
  } catch (error) {
    if (error instanceof ProjectReviewError) throw error;
    throw new ProjectReviewError("PROJECT_REVIEW_SOURCE_UNAVAILABLE");
  }
}
/**
 * The presets file stays in the folder that holds it: `.amble/`, else a pre-rename `.lyre/`, else
 * `.amble/` for a new one. A base policy is looked up in the base commit, not the worktree.
 */
async function locatePolicyPath(
  access: ProjectReviewSourceAccess,
  kind: "worktree" | "base",
  commit: string | null,
  signal?: AbortSignal,
): Promise<string> {
  for (const directory of PROJECT_DATA_DIRECTORIES) {
    const candidate = projectDataPath(directory, PROJECT_REVIEW_FILE);
    if (kind === "worktree") {
      const version = await getExplorerFileVersion({ root: access.root, relativePath: candidate });
      await authorize(access, signal);
      if (version.status !== "missing") return candidate;
    } else if (commit) {
      try {
        await git(access, ["cat-file", "-e", `${commit}:${candidate}`], signal, 256);
        return candidate;
      } catch {
        // Not in the base commit under this folder; try the next one.
      }
    }
  }
  return projectDataPath(PROJECT_DATA_DIRECTORY, PROJECT_REVIEW_FILE);
}
export async function loadPolicy(
  access: ProjectReviewSourceAccess,
  kind: "worktree" | "base",
  signal?: AbortSignal,
) {
  try {
    for (const directory of PROJECT_DATA_DIRECTORIES) {
      await assertRegularExplorerHistoricalAccess({
        root: access.root,
        relativePath: projectDataPath(directory, PROJECT_REVIEW_FILE),
      });
    }
  } catch {
    throw new ProjectReviewError("PROJECT_REVIEW_SOURCE_UNAVAILABLE");
  }
  const base = kind === "base" ? await qualifiedBase(access, signal) : null;
  const policy: ReviewPolicySource = {
    kind,
    revision: null,
    commit: base?.commit ?? null,
    ref: base?.ref ?? null,
  };
  const policyPath = await locatePolicyPath(access, kind, policy.commit, signal);
  if (kind === "worktree") {
    const version = await getExplorerFileVersion({
      root: access.root,
      relativePath: policyPath,
    });
    await authorize(access, signal);
    if (version.status === "missing")
      return {
        policy,
        document: {
          owner: REVIEW_PRESETS_OWNER_EMIT,
          version: 1,
          presets: [],
        } as ReviewPresetsDocument,
      };
  }
  const raw = await readText(access, policyPath, policy, signal, PROJECT_REVIEW_MAX_BYTES);
  try {
    const document = ReviewPresetsDocumentSchema.parse(
      kind === "worktree" && raw.text === ""
        ? { owner: REVIEW_PRESETS_OWNER_EMIT, version: 1, presets: [] }
        : JSON.parse(raw.text),
    );
    return { policy: { ...policy, revision: raw.revision }, document };
  } catch {
    throw new ProjectReviewError("PROJECT_REVIEW_POLICY_INVALID");
  }
}
export async function savePolicy(
  access: ProjectReviewSourceAccess,
  document: ReviewPresetsDocument,
  expectedRevision: string | null,
  signal?: AbortSignal,
) {
  await authorize(access, signal, true);
  const previous = await loadPolicy(access, "worktree", signal);
  if (previous.policy.revision !== expectedRevision)
    throw new ProjectReviewError("PROJECT_REVIEW_SOURCE_CHANGED");
  for (const preset of document.presets) {
    const old = previous.document.presets.find((entry) => entry.id === preset.id);
    if (old && JSON.stringify(old) !== JSON.stringify(preset) && preset.version <= old.version)
      throw new ProjectReviewError("PROJECT_REVIEW_VERSION_REQUIRED");
  }
  const content = JSON.stringify(document, null, 2) + "\n";
  if (Buffer.byteLength(content) > PROJECT_REVIEW_MAX_BYTES)
    throw new ProjectReviewError("PROJECT_REVIEW_LIMIT");
  const authorizeWrite = Object.assign(
    async () => {
      await authorize(access, signal, true);
      return true;
    },
    { current: () => !signal?.aborted && access.current() && access.writeCurrent() },
  );
  const policyPath = await locatePolicyPath(access, "worktree", null, signal);
  const policyFolder = policyPath.slice(0, policyPath.indexOf("/"));
  if (expectedRevision === null) {
    const folder = await getExplorerFileVersion({ root: access.root, relativePath: policyFolder });
    if (folder.status === "missing")
      await createExplorerEntry({
        root: access.root,
        parentPath: "",
        name: policyFolder,
        kind: "directory",
        authorizeWrite,
      });
    const created = await createExplorerEntry({
      root: access.root,
      parentPath: policyFolder,
      name: PROJECT_REVIEW_FILE,
      kind: "file",
      authorizeWrite,
    });
    if (created.status !== "ok") throw new ProjectReviewError("PROJECT_REVIEW_SOURCE_CHANGED");
  }
  const current = await readExplorerFile({
    root: access.root,
    relativePath: policyPath,
    maxBytes: PROJECT_REVIEW_MAX_BYTES,
  });
  if (
    current.content === undefined ||
    !current.revision ||
    (expectedRevision === null
      ? current.content !== ""
      : hash(current.content) !== expectedRevision)
  )
    throw new ProjectReviewError("PROJECT_REVIEW_SOURCE_CHANGED");
  const written = await writeExplorerFile({
    root: access.root,
    relativePath: policyPath,
    content,
    expectedModifiedAt: current.modifiedAt,
    expectedRevision: current.revision,
    authorizeWrite,
    beforeWrite: async (value) => {
      if (value.content !== current.content)
        throw new ProjectReviewError("PROJECT_REVIEW_SOURCE_CHANGED");
    },
  });
  if (written.status !== "written") throw new ProjectReviewError("PROJECT_REVIEW_SOURCE_CHANGED");
  return loadPolicy(access, "worktree", signal);
}
/** Bounded, timestamped content scan; unsupported/large repositories remain unknown. */
export async function contentIdentity(
  access: ProjectReviewSourceAccess,
  signal?: AbortSignal,
): Promise<ReviewContentIdentity | null> {
  try {
    const revision = (await git(access, ["rev-parse", "--verify", "HEAD"], signal, 256)).trim();
    if (!/^[a-f0-9]{40,64}$/.test(revision)) return null;
    const paths = [
      ...new Set(
        (
          await git(
            access,
            ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", "."],
            signal,
          )
        )
          .split("\0")
          .filter(Boolean),
      ),
    ].sort();
    if (paths.length > 2000) return null;
    const digest = createHash("sha256");
    let total = 0;
    for (const file of paths) {
      if (PROJECT_DATA_DIRECTORIES.some((folder) => file.startsWith(`${folder}/review-evidence/`)))
        continue;
      await authorize(access, signal);
      const value = await readExplorerFile({
        root: access.root,
        relativePath: file,
        maxBytes: 4 * 1024 * 1024,
      });
      await authorize(access, signal);
      total += value.size;
      if (total > 32 * 1024 * 1024 || value.content === undefined) return null;
      digest.update(file + "\0" + value.encoding + "\0");
      digest.update(
        value.encoding === "base64" ? Buffer.from(value.content, "base64") : value.content,
      );
      digest.update("\0");
    }
    await authorize(access, signal);
    return { revision, content: digest.digest("hex") };
  } catch (error) {
    if (
      error instanceof ProjectReviewError &&
      ["PROJECT_REVIEW_DENIED", "PROJECT_REVIEW_CANCELLED"].includes(error.code)
    )
      throw error;
    return null;
  }
}
