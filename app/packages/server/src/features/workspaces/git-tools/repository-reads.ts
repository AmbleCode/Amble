import { hasPathControl } from "./text-guards.js";
import { parseRepositoryDiff, boundedReadResult } from "./parsed-diff.js";
import type { ParsedDiffFile } from "@getpaseo/protocol/messages";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export interface RepositoryReadContext {
  workspaceId: string;
  /** Trusted host resolution; never supplied by a remote caller. */
  cwd: string;
  sourceGeneration: string;
}
export interface RepositoryReadPorts {
  maxResponseBytes?: number;
  /** Composes live workspace, registered metadata and lifetime admission. */
  authorize(context: RepositoryReadContext): Promise<boolean>;
  authorizePath(context: RepositoryReadContext, path: string): Promise<boolean>;
  withRepositoryRead<T>(context: RepositoryReadContext, read: () => Promise<T>): Promise<T>;
  git(context: RepositoryReadContext, args: string[], maxBytes: number): Promise<string>;
  classify?(
    context: RepositoryReadContext,
    oid: string,
  ): Promise<{ isOnBase?: boolean; isOnRemote?: boolean }>;
}
export interface RepositoryHistoryEntry {
  oid: string;
  parents: string[];
  authorName: string;
  authoredAt: number;
  subject: string;
  isOnBase?: boolean;
  isOnRemote?: boolean;
}
export interface RepositoryHistoryPage {
  workspaceId: string;
  resolvedRef: string;
  entries: RepositoryHistoryEntry[];
  nextCursor?: string;
  renameFollowing: "followed" | "not-followed";
}
export interface RepositoryBlameLine {
  line: number;
  originalLine: number;
  oid: string;
  authorName: string;
  authoredAt: number;
  text: string;
}
export interface RepositoryBlame {
  workspaceId: string;
  path: string;
  resolvedRef: string;
  lines: RepositoryBlameLine[];
}
export interface RepositoryComparisonPage {
  workspaceId: string;
  baseOid: string;
  headOid: string;
  mergeBaseOid: string;
  files: { path: string; status: "A" | "M" | "D" | "T" | "R"; originalPath?: string }[];
  nextCursor?: string;
}
interface Cursor {
  kind: "history" | "compare";
  binding: string;
  offset: number;
}
const oidPattern = /^[a-f0-9]{40,64}$/;
function failure(code: string): never {
  throw new Error(`GIT_TOOLS_${code}`);
}
function pageSize(value: number | undefined, max = 100): number {
  const size = value ?? max;
  if (!Number.isInteger(size) || size < 1 || size > max) failure("INVALID_PAGE");
  return size;
}
function ref(value: string): string {
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,255}$/.test(value) ||
    value.includes("..") ||
    value.includes("//") ||
    value.endsWith("/") ||
    value.endsWith(".") ||
    value.split("/").some((part) => part.startsWith(".") || part.endsWith(".lock"))
  )
    failure("INVALID_REF");
  return value;
}
function relativePath(value: string): string {
  if (
    !value ||
    value.length > 4096 ||
    /^[\\/]|^[A-Za-z]:/.test(value) ||
    hasPathControl(value) ||
    value
      .split("/")
      .some(
        (part) =>
          !part ||
          part === "." ||
          part === ".." ||
          part.toLowerCase() === ".git" ||
          /[. ]$/.test(part),
      )
  )
    failure("PATH_DENIED");
  return value;
}
function safeMetadata(value: string): string {
  return value
    .replace(/\b(?:https?|ssh|git|ftp):\/\/[^\s]+/g, "[remote]")
    .replace(/\b[^\s@]+@[^\s:]+:[^\s]+/g, "[remote]")
    .slice(0, 2000);
}

/** Standalone reads; composition supplies the existing metadata/path/queue owners. */
export class RepositoryReads {
  private readonly key = randomBytes(32);
  constructor(private readonly ports: RepositoryReadPorts) {}
  private sign(text: string): string {
    return createHmac("sha256", this.key).update(text).digest("hex");
  }
  private binding(context: RepositoryReadContext, parts: unknown[]): string {
    return this.sign(
      JSON.stringify([context.workspaceId, context.cwd, context.sourceGeneration, ...parts]),
    );
  }
  private cursor(kind: Cursor["kind"], binding: string, offset: number): string {
    const encoded = Buffer.from(JSON.stringify({ kind, binding, offset })).toString("base64url");
    return `${encoded}.${this.sign(encoded)}`;
  }
  private offset(token: string | undefined, kind: Cursor["kind"], binding: string): number {
    if (!token) return 0;
    if (token.length > 2048) failure("STALE_CURSOR");
    const parts = token.split(".");
    if (parts.length !== 2 || !/^[a-f0-9]{64}$/.test(parts[1]!)) failure("STALE_CURSOR");
    const expected = Buffer.from(this.sign(parts[0]!), "hex");
    if (!timingSafeEqual(expected, Buffer.from(parts[1]!, "hex"))) failure("STALE_CURSOR");
    let payload: Cursor;
    try {
      payload = JSON.parse(Buffer.from(parts[0]!, "base64url").toString("utf8"));
    } catch {
      return failure("STALE_CURSOR");
    }
    if (
      payload.kind !== kind ||
      payload.binding !== binding ||
      !Number.isInteger(payload.offset) ||
      payload.offset < 0 ||
      payload.offset > 1000000
    )
      failure("STALE_CURSOR");
    return payload.offset;
  }
  private async authorized(context: RepositoryReadContext, path?: string): Promise<void> {
    if (!(await this.ports.authorize(context))) failure("DENIED");
    if (path && !(await this.ports.authorizePath(context, relativePath(path))))
      failure("PATH_DENIED");
  }
  private async read<T>(
    context: RepositoryReadContext,
    path: string | undefined,
    action: () => Promise<T>,
  ): Promise<T> {
    await this.authorized(context, path);
    return this.ports.withRepositoryRead(context, async () => {
      await this.authorized(context, path);
      const result = await action();
      await this.authorized(context, path);
      return boundedReadResult(result, this.ports.maxResponseBytes);
    });
  }
  private async resolve(context: RepositoryReadContext, value: string): Promise<string> {
    const oid = (
      await this.ports.git(
        context,
        ["rev-parse", "--verify", "--end-of-options", `${ref(value)}^{commit}`],
        4096,
      )
    ).trim();
    if (!oidPattern.test(oid)) failure("INVALID_REF");
    return oid;
  }
  async history(
    context: RepositoryReadContext,
    query: {
      ref?: string;
      path?: string;
      followRenames?: boolean;
      limit?: number;
      cursor?: string;
    },
  ): Promise<RepositoryHistoryPage> {
    const limit = pageSize(query.limit);
    if (query.followRenames && !query.path) failure("SINGLE_PATH_REQUIRED");
    return this.read(context, query.path, async () => {
      const resolvedRef = await this.resolve(context, query.ref ?? "HEAD");
      const binding = this.binding(context, [
        "history",
        resolvedRef,
        query.path ?? null,
        !!query.followRenames,
        limit,
      ]);
      const offset = this.offset(query.cursor, "history", binding);
      // --skip can skip the rename transition itself before --follow changes
      // the historical path. Replay from the pinned ref and slice only after
      // traversal, with a bounded prefix rather than silently losing history.
      const count = query.followRenames ? offset + limit + 1 : limit + 1;
      if (query.followRenames && count > 10000) failure("HISTORY_TRAVERSAL_LIMIT");
      const output = await this.ports.git(
        context,
        [
          "--literal-pathspecs",
          "log",
          query.followRenames ? "--follow" : "--no-follow",
          "--no-show-signature",
          `--max-count=${count}`,
          ...(!query.followRenames ? [`--skip=${offset}`] : []),
          "--format=%H%x00%P%x00%an%x00%at%x00%s",
          resolvedRef,
          "--",
          ...(query.path ? [query.path] : []),
        ],
        1024 * 1024,
      );
      const records = output
        .split("\n")
        .filter(Boolean)
        .slice(query.followRenames ? offset : 0);
      const entries: RepositoryHistoryEntry[] = [];
      const appendEntries = async (): Promise<void> => {
        for (const record of records.slice(0, limit)) {
          const [oid, parentText, authorName, time, subject] = record.split("\0");
          const parents = parentText ? parentText.split(" ") : [];
          if (
            !oid ||
            !oidPattern.test(oid) ||
            parents.some((p) => !oidPattern.test(p)) ||
            !Number.isFinite(Number(time))
          )
            failure("INVALID_READ_RESULT");
          const classification = await this.ports.classify?.(context, oid);
          entries.push({
            oid,
            parents,
            authorName: safeMetadata(authorName ?? ""),
            authoredAt: Number(time),
            subject: safeMetadata(subject ?? ""),
            ...classification,
          });
        }
      };
      await appendEntries();
      return {
        workspaceId: context.workspaceId,
        resolvedRef,
        entries,
        renameFollowing: query.followRenames ? "followed" : "not-followed",
        ...(records.length > limit
          ? { nextCursor: this.cursor("history", binding, offset + limit) }
          : {}),
      };
    });
  }
  async blame(
    context: RepositoryReadContext,
    query: { path: string; ref?: string; startLine?: number; count?: number },
  ): Promise<RepositoryBlame> {
    const count = pageSize(query.count, 200);
    const start = query.startLine ?? 1;
    if (!Number.isInteger(start) || start < 1 || start > 10000000) failure("INVALID_PAGE");
    return this.read(context, query.path, async () => {
      const resolvedRef = await this.resolve(context, query.ref ?? "HEAD");
      const output = await this.ports.git(
        context,
        [
          "--literal-pathspecs",
          "blame",
          "--no-textconv",
          "--line-porcelain",
          "-L",
          `${start},+${count}`,
          resolvedRef,
          "--",
          query.path,
        ],
        1024 * 1024,
      );
      const lines: RepositoryBlameLine[] = [];
      let current: Omit<RepositoryBlameLine, "text"> | undefined;
      for (const row of output.split("\n")) {
        const header = /^([a-f0-9]{40,64}) (\d+) (\d+)(?: \d+)?$/.exec(row);
        if (header)
          current = {
            oid: header[1]!,
            originalLine: Number(header[2]),
            line: Number(header[3]),
            authorName: "",
            authoredAt: 0,
          };
        else if (current && row.startsWith("author "))
          current.authorName = safeMetadata(row.slice(7));
        else if (current && row.startsWith("author-time "))
          current.authoredAt = Number(row.slice(12));
        else if (current && row.startsWith("\t")) {
          lines.push({ ...current, text: row.slice(1) });
          current = undefined;
        }
      }
      if (
        lines.length > count ||
        lines.some(
          (l) => l.line < start || l.line >= start + count || !Number.isFinite(l.authoredAt),
        )
      )
        failure("INVALID_READ_RESULT");
      return { workspaceId: context.workspaceId, path: query.path, resolvedRef, lines };
    });
  }
  async compare(
    context: RepositoryReadContext,
    query: { base: string; head: string; limit?: number; cursor?: string },
  ): Promise<RepositoryComparisonPage> {
    const limit = pageSize(query.limit);
    return this.read(context, undefined, async () => {
      const baseOid = await this.resolve(context, query.base);
      const headOid = await this.resolve(context, query.head);
      const mergeBaseOid = (
        await this.ports.git(context, ["merge-base", baseOid, headOid], 4096)
      ).trim();
      if (!oidPattern.test(mergeBaseOid)) failure("NO_MERGE_BASE");
      const binding = this.binding(context, ["compare", baseOid, headOid, mergeBaseOid, limit]);
      const offset = this.offset(query.cursor, "compare", binding);
      const output = await this.ports.git(
        context,
        [
          "--literal-pathspecs",
          "diff",
          "--no-ext-diff",
          "--no-textconv",
          "-M",
          "--name-status",
          "-z",
          mergeBaseOid,
          headOid,
          "--",
        ],
        1024 * 1024,
      );
      const fields = output.split("\0");
      const files: RepositoryComparisonPage["files"] = [];
      for (let i = 0; i + 1 < fields.length; ) {
        const status = fields[i++]!;
        const originalPath = /^R\d{1,3}$/.test(status) ? fields[i++] : undefined;
        const path = fields[i++]!;
        if (!/^[AMDT]$|^R\d{1,3}$/.test(status) || !path) failure("INVALID_READ_RESULT");
        // A name-only comparison is still approved-source metadata.
        if (
          !(await this.ports.authorizePath(context, relativePath(path))) ||
          (originalPath && !(await this.ports.authorizePath(context, relativePath(originalPath))))
        )
          failure("PATH_DENIED");
        files.push({
          path,
          status: comparisonStatus(status, originalPath),
          ...(originalPath ? { originalPath } : {}),
        });
      }
      const page = files.slice(offset, offset + limit);
      for (const file of page) {
        await this.authorized(context, file.path);
        if (file.originalPath) await this.authorized(context, file.originalPath);
      }
      return {
        workspaceId: context.workspaceId,
        baseOid,
        headOid,
        mergeBaseOid,
        files: page,
        ...(files.length > offset + limit
          ? { nextCursor: this.cursor("compare", binding, offset + limit) }
          : {}),
      };
    });
  }
  async compareDiff(
    context: RepositoryReadContext,
    query: { base: string; head: string; path: string },
  ): Promise<{
    workspaceId: string;
    path: string;
    baseOid: string;
    headOid: string;
    mergeBaseOid: string;
    text: string;
    file?: ParsedDiffFile | null;
  }> {
    return this.read(context, query.path, async () => {
      const baseOid = await this.resolve(context, query.base);
      const headOid = await this.resolve(context, query.head);
      const mergeBaseOid = (
        await this.ports.git(context, ["merge-base", baseOid, headOid], 4096)
      ).trim();
      if (!oidPattern.test(mergeBaseOid)) failure("NO_MERGE_BASE");
      const text = await this.ports.git(
        context,
        [
          "--literal-pathspecs",
          "diff",
          "--no-ext-diff",
          "--no-textconv",
          "--no-renames",
          mergeBaseOid,
          headOid,
          "--",
          query.path,
        ],
        1024 * 1024,
      );
      return {
        workspaceId: context.workspaceId,
        path: query.path,
        baseOid,
        headOid,
        mergeBaseOid,
        text,
        file: parseRepositoryDiff(text, query.path),
      };
    });
  }
}

function comparisonStatus(
  status: string,
  originalPath?: string,
): RepositoryComparisonPage["files"][number]["status"] {
  if (originalPath) return "R";
  if (status === "A") return "A";
  if (status === "M") return "M";
  if (status === "D") return "D";
  return "T";
}
