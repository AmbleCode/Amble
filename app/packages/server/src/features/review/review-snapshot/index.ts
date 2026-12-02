// Amble's read-only qualification of a Git review snapshot. No mutation ports.
import { createHash } from "node:crypto";
import type { ParsedDiffFile } from "@getpaseo/protocol/messages";

export interface ReviewHead {
  branch: string | null;
  head: string | null;
}
export interface ReviewComparisonIdentity extends ReviewHead {
  base: string;
  target: string | null;
}
type ReadGit = (
  args: string[],
) => Promise<{ stdout: string; truncated: boolean; exitCode: number | null }>;
const objectId = /^[a-f0-9]{40,64}$/;
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function readReviewHead(read: ReadGit): Promise<ReviewHead | null> {
  try {
    const [branch, head] = await Promise.all([
      read(["symbolic-ref", "--quiet", "--short", "HEAD"]),
      read(["rev-parse", "--verify", "--quiet", "HEAD"]),
    ]);
    if (
      branch.truncated ||
      head.truncated ||
      ![0, 1].includes(branch.exitCode ?? -1) ||
      ![0, 1].includes(head.exitCode ?? -1)
    )
      return null;
    const headValue = head.stdout.trim();
    if (head.exitCode === 0 && !objectId.test(headValue)) return null;
    if (branch.exitCode === 0 && !branch.stdout.trim()) return null;
    return {
      branch: branch.exitCode === 0 ? branch.stdout.trim() : null,
      head: head.exitCode === 0 ? headValue : null,
    };
  } catch {
    return null;
  }
}

export async function readReviewComparisonIdentity(
  read: ReadGit,
  head: ReviewHead | null,
  refs: { baseRef: string; targetRef?: string },
): Promise<ReviewComparisonIdentity | null> {
  if (!head) return null;
  try {
    const values = await Promise.all(
      [refs.baseRef, ...(refs.targetRef ? [refs.targetRef] : [])].map((ref) =>
        read(["rev-parse", "--verify", "--end-of-options", ref]),
      ),
    );
    if (
      values.some(
        (value) => value.truncated || value.exitCode !== 0 || !objectId.test(value.stdout.trim()),
      )
    )
      return null;
    return { ...head, base: values[0]!.stdout.trim(), target: values[1]?.stdout.trim() ?? null };
  } catch {
    return null;
  }
}

/** A second raw read and before/after identities must agree with the rendered snapshot. */
export function qualifyReviewSnapshot<TFile extends ParsedDiffFile>(input: {
  before: ReviewComparisonIdentity | null;
  after: ReviewComparisonIdentity | null;
  mode: "base" | "uncommitted";
  rawDiff: string;
  verifiedRawDiff: string;
  files: readonly TFile[];
  complete: boolean;
}): {
  files: (TFile & { contentRevision: string })[];
  reviewContext: { branch: string | null; revision: string };
} | null {
  if (
    !input.complete ||
    !input.before ||
    !input.after ||
    digest(input.before) !== digest(input.after) ||
    input.rawDiff !== input.verifiedRawDiff ||
    input.files.some((file) => file.status && file.status !== "ok")
  )
    return null;
  const files = input.files.map((file) => ({
    ...file,
    contentRevision: digest([
      file.path,
      file.oldPath ?? null,
      file.isNew,
      file.isDeleted,
      file.hunks.map((hunk) => [
        hunk.oldStart,
        hunk.oldCount,
        hunk.newStart,
        hunk.newCount,
        hunk.lines.map((line) => [line.type, line.content]),
      ]),
    ]),
  }));
  return {
    files,
    reviewContext: {
      branch: input.before.branch,
      revision: digest([
        input.mode,
        input.before,
        input.rawDiff,
        files.map((file) => [file.path, file.contentRevision]),
      ]),
    },
  };
}
