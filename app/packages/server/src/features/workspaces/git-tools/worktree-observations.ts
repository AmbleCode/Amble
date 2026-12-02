import path from "node:path";
import { GitToolsFullRefSchema } from "@getpaseo/protocol/git-tools";

/** Private observations only. Paths from Git never establish workspace authority. */
export interface WorktreeObservation {
  cwd: string;
  head: string | null;
  branch: string | null;
  bare: boolean;
  locked: boolean;
  prunable: boolean;
}
export function worktreePathKey(value: string) {
  const resolved = path.resolve(value);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}
function invalid(): never {
  throw new Error("GIT_TOOLS_INVALID_WORKTREE_METADATA");
}
function objectId(value: string) {
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value)) invalid();
  return /^0+$/.test(value) ? null : value;
}
function recordFields(block: string) {
  const fields = new Map<string, string>();
  for (const field of block.split("\0").filter(Boolean)) {
    const space = field.indexOf(" ");
    const key = space < 0 ? field : field.slice(0, space);
    const value = space < 0 ? "" : field.slice(space + 1);
    if (
      fields.has(key) ||
      !["worktree", "HEAD", "branch", "detached", "bare", "locked", "prunable"].includes(key)
    )
      invalid();
    fields.set(key, value);
  }
  return fields;
}
export function parseWorktreeObservations(raw: string): WorktreeObservation[] {
  if (Buffer.byteLength(raw) > 1048576) throw new Error("GIT_TOOLS_OUTPUT_LIMIT");
  const rows: WorktreeObservation[] = [];
  const paths = new Set<string>();
  for (const block of raw.split("\0\0").filter(Boolean)) {
    const fields = recordFields(block);
    const cwd = fields.get("worktree");
    if (!cwd || !path.isAbsolute(cwd)) invalid();
    const key = worktreePathKey(cwd);
    if (paths.has(key)) invalid();
    paths.add(key);
    const bare = fields.has("bare");
    const head = fields.get("HEAD");
    if (!bare && !head) invalid();
    const branch = fields.get("branch") ?? null;
    if (
      branch &&
      (!GitToolsFullRefSchema.safeParse(branch).success || !branch.startsWith("refs/heads/"))
    )
      invalid();
    if ((branch && fields.has("detached")) || (bare && (branch || head))) invalid();
    rows.push({
      cwd,
      head: head ? objectId(head) : null,
      branch,
      bare,
      locked: fields.has("locked"),
      prunable: fields.has("prunable"),
    });
    if (rows.length > 1000) throw new Error("GIT_TOOLS_OUTPUT_LIMIT");
  }
  return rows;
}
