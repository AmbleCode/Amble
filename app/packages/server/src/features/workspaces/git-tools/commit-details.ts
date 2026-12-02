import { hasPathControl } from "./text-guards.js";
import type { RepositoryReadContext, RepositoryReadPorts } from "./repository-reads.js";
import { parseRepositoryDiff, boundedReadResult } from "./parsed-diff.js";
import type { ParsedDiffFile } from "@getpaseo/protocol/messages";

export interface CommitDetailBasis {
  workspaceId: string;
  oid: string;
  parents: string[];
  parentOid: string | null;
  parentIndex: number | null;
  comparison: "root" | "first-parent" | "selected-parent";
}
export interface CommitDetailFile {
  path: string;
  originalPath?: string;
  status: "A" | "M" | "D" | "T" | "R";
  additions: number | null;
  deletions: number | null;
  binary: boolean | null;
}
export interface CommitFileList extends CommitDetailBasis {
  files: CommitDetailFile[];
}
export interface CommitFileDiff extends CommitDetailBasis {
  path: string;
  originalPath?: string;
  text: string;
  file?: ParsedDiffFile | null;
}
function comparisonKind(
  parentIndex: number | null,
  parent?: number,
): CommitDetailBasis["comparison"] {
  if (parentIndex === null) return "root";
  if (parent === undefined) return "first-parent";
  return "selected-parent";
}
function detailStatus(raw: string, originalPath?: string): CommitDetailFile["status"] {
  if (originalPath) return "R";
  if (raw === "A") return "A";
  if (raw === "M") return "M";
  if (raw === "D") return "D";
  return "T";
}
const oidPattern = /^[a-f0-9]{40,64}$/;
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_${code}`);
}
function safePath(p: string): string {
  if (
    !p ||
    p.length > 4096 ||
    /^[\\/]|^[A-Za-z]:/.test(p) ||
    hasPathControl(p) ||
    p
      .split("/")
      .some((s) => !s || s === "." || s === ".." || s.toLowerCase() === ".git" || /[. ]$/.test(s))
  )
    fail("PATH_DENIED");
  return p;
}
/** Immutable commit detail, admitted by the existing workspace/source owners. */
export class CommitDetails {
  constructor(private readonly ports: RepositoryReadPorts) {}
  private async admit(c: RepositoryReadContext, paths: string[] = []): Promise<void> {
    if (!(await this.ports.authorize(c))) fail("DENIED");
    for (const p of paths)
      if (!(await this.ports.authorizePath(c, safePath(p)))) fail("PATH_DENIED");
  }
  private async basis(
    c: RepositoryReadContext,
    oid: string,
    parent?: number,
  ): Promise<CommitDetailBasis> {
    if (!oidPattern.test(oid)) fail("INVALID_REF");
    const fields = (
      await this.ports.git(c, ["rev-list", "--parents", "--max-count=1", oid, "--"], 8192)
    )
      .trim()
      .split(" ");
    if (fields[0] !== oid || fields.some((value) => !oidPattern.test(value)) || fields.length > 65)
      fail("INVALID_READ_RESULT");
    const parents = fields.slice(1);
    if (
      parent !== undefined &&
      (!Number.isInteger(parent) || parent < 1 || parent > parents.length)
    )
      fail("INVALID_PARENT");
    const parentIndex = parents.length ? (parent ?? 1) : null;
    return {
      workspaceId: c.workspaceId,
      oid,
      parents,
      parentIndex,
      parentOid: parentIndex === null ? null : parents[parentIndex - 1]!,
      comparison: comparisonKind(parentIndex, parent),
    };
  }
  private command(basis: CommitDetailBasis, flags: string[]): string[] {
    return basis.parentOid
      ? [
          "--literal-pathspecs",
          "diff",
          "--no-ext-diff",
          "--no-textconv",
          ...flags,
          basis.parentOid,
          basis.oid,
          "--",
        ]
      : [
          "--literal-pathspecs",
          "diff-tree",
          "--root",
          "--no-commit-id",
          "-r",
          "--no-ext-diff",
          "--no-textconv",
          ...flags,
          basis.oid,
          "--",
        ];
  }
  private async files(
    c: RepositoryReadContext,
    basis: CommitDetailBasis,
  ): Promise<CommitDetailFile[]> {
    const names = (
      await this.ports.git(c, this.command(basis, ["-M", "--name-status", "-z"]), 1048576)
    ).split("\0");
    const numbers = (
      await this.ports.git(c, this.command(basis, ["-M", "--numstat", "-z"]), 1048576)
    ).split("\0");
    const stats = new Map<
      string,
      { additions: number | null; deletions: number | null; binary: boolean }
    >();
    for (let i = 0; i < numbers.length && numbers[i]; i++) {
      const row = /^(\d+|-)\t(\d+|-)\t(.*)$/.exec(numbers[i]!);
      if (!row) fail("INVALID_READ_RESULT");
      let destination = row[3]!;
      if (!destination) {
        i++;
        destination = numbers[++i] ?? "";
      }
      if (!destination) fail("INVALID_READ_RESULT");
      const binary = row[1] === "-" || row[2] === "-";
      stats.set(destination, {
        additions: binary ? null : Number(row[1]),
        deletions: binary ? null : Number(row[2]),
        binary,
      });
    }
    const files: CommitDetailFile[] = [];
    for (let i = 0; i + 1 < names.length; ) {
      const raw = names[i++]!;
      const originalPath = /^R\d{1,3}$/.test(raw) ? names[i++] : undefined;
      const p = names[i++]!;
      if (!p || !/^[AMDT]$|^R\d{1,3}$/.test(raw)) fail("INVALID_READ_RESULT");
      // File names/statistics are source metadata too; deny rather than invent
      // an empty success when a selected commit contains restricted paths.
      await this.admit(c, originalPath ? [p, originalPath] : [p]);
      const status = detailStatus(raw, originalPath);
      files.push({
        path: p,
        status,
        ...(originalPath ? { originalPath } : {}),
        ...(stats.get(p) ?? { additions: null, deletions: null, binary: null }),
      });
      if (files.length > 10000) fail("OUTPUT_LIMIT");
    }
    return files;
  }
  async list(
    c: RepositoryReadContext,
    query: { oid: string; parent?: number },
  ): Promise<CommitFileList> {
    await this.admit(c);
    return this.ports.withRepositoryRead(c, async () => {
      await this.admit(c);
      const basis = await this.basis(c, query.oid, query.parent);
      const files = await this.files(c, basis);
      await this.admit(
        c,
        files.flatMap((f) => (f.originalPath ? [f.path, f.originalPath] : [f.path])),
      );
      return boundedReadResult({ ...basis, files }, this.ports.maxResponseBytes);
    });
  }
  async diff(
    c: RepositoryReadContext,
    query: { oid: string; parent?: number; path: string },
  ): Promise<CommitFileDiff> {
    await this.admit(c, [query.path]);
    return this.ports.withRepositoryRead(c, async () => {
      await this.admit(c, [query.path]);
      const basis = await this.basis(c, query.oid, query.parent);
      const files = await this.files(c, basis);
      const file = files.find((f) => f.path === query.path);
      if (!file) fail("FILE_SELECTION_REQUIRED");
      const paths = file.originalPath ? [file.path, file.originalPath] : [file.path];
      await this.admit(c, paths);
      const text = await this.ports.git(
        c,
        [...this.command(basis, ["-M", "--patch"]), ...paths],
        1048576,
      );
      const structured = parseRepositoryDiff(text, file.path, file);
      await this.admit(c, paths);
      return boundedReadResult(
        {
          ...basis,
          path: file.path,
          ...(file.originalPath ? { originalPath: file.originalPath } : {}),
          text,
          file: structured,
        },
        this.ports.maxResponseBytes,
      );
    });
  }
}
