import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import path from "node:path";
import {
  GitToolsRefSchema,
  GitToolsFullRefSchema,
  GitToolsRefsDetailsSchema,
  GitToolsReflogDetailsSchema,
  type GitToolsRefsDetails,
  type GitToolsRefDetails,
  type GitToolsReflogDetails,
  type GitToolsOperation,
} from "@getpaseo/protocol/git-tools";
import type { RepositoryReadContext, RepositoryReadPorts } from "./repository-reads.js";
import { boundedReadResult } from "./parsed-diff.js";

export interface RefContext extends RepositoryReadContext {
  head: string | null;
}
export interface RefPorts extends RepositoryReadPorts {
  sanitizeMetadata(value: string): string;
  reflogExists(context: RefContext, ref: string): Promise<boolean>;
  mergeBases(context: RefContext, left: string, right: string): Promise<string[]>;
  authorizeWrite(context: RefContext): Promise<boolean>;
  beforeWrite(context: RefContext): Promise<void>;
  writeGit(context: RefContext, args: string[]): Promise<void>;
  protection?(
    context: RefContext,
    ref: { ref: string; oid: string; baseOid: string | null },
  ): Promise<GitToolsRefDetails["protection"]>;
}
type Tracking = Extract<GitToolsOperation, { kind: "branchTrackingSet" | "branchTrackingClear" }>;
interface Fact {
  ref: string;
  oid: string;
  objectType: "commit" | "tag" | "tree" | "blob";
  peeledOid: string;
  peeledType: string;
  symbolicTarget: string;
  upstream: string;
  current: boolean;
}
interface Facts {
  rows: Fact[];
  raw: string;
  config: string;
  worktrees: string;
}
interface Cursor {
  kind: "refs" | "reflog";
  binding: string;
  offset: number;
}
interface Selection {
  contextBinding: string;
  base: { ref: string; oid: string } | null;
  facts: string;
  expiresAt: number;
}
const oid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const maxRows = 10000;
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_${code}`);
}
function fullRef(value: string, prefixes = ["refs/heads/", "refs/remotes/", "refs/tags/"]) {
  if (!GitToolsFullRefSchema.safeParse(value).success || !prefixes.some((p) => value.startsWith(p)))
    fail("INVALID_REF");
  return value;
}
function pageSize(value = 100) {
  if (!Number.isInteger(value) || value < 1 || value > 100) fail("INVALID_PAGE");
  return value;
}
function contextBinding(context: RefContext) {
  return JSON.stringify([context.workspaceId, context.cwd, context.sourceGeneration, context.head]);
}
function refKind(ref: string): GitToolsRefDetails["kind"] {
  if (ref.startsWith("refs/heads/")) return "local";
  if (ref.startsWith("refs/remotes/")) return "remote";
  return "tag";
}
function assertTrackingSelection(facts: Facts, operation: Tracking) {
  const branch = facts.rows.find((row) => row.ref === operation.branch);
  if (!branch || branch.oid !== operation.branchOid || branch.symbolicTarget) fail("STALE_REFS");
  if (operation.kind === "branchTrackingSet") {
    const upstream = facts.rows.find((row) => row.ref === operation.upstream);
    if (
      !upstream ||
      upstream.oid !== operation.upstreamOid ||
      upstream.symbolicTarget ||
      upstream.objectType !== "commit" ||
      operation.upstream === operation.branch
    )
      fail("INVALID_UPSTREAM");
  } else if (!branch.upstream) fail("NO_UPSTREAM");
}

/** Ref metadata stays inside the admitted common-repository lease and source generation. */
export class RefDetails {
  private readonly key = randomBytes(32);
  private readonly selections = new Map<string, Selection>();
  private retired = false;
  constructor(private readonly ports: RefPorts) {}
  dispose() {
    this.retired = true;
    this.selections.clear();
  }
  private token(value: unknown) {
    return createHmac("sha256", this.key).update(JSON.stringify(value)).digest("hex");
  }
  private async admit(context: RefContext, write = false) {
    if (
      this.retired ||
      !(await (write ? this.ports.authorizeWrite(context) : this.ports.authorize(context)))
    )
      fail("DENIED");
  }
  private async git(context: RefContext, args: string[], bytes = 1048576) {
    await this.admit(context);
    const result = await this.ports.git(context, ["--no-replace-objects", ...args], bytes);
    await this.admit(context);
    return result;
  }
  private async facts(context: RefContext): Promise<Facts> {
    const raw = await this.git(context, [
      "for-each-ref",
      "--sort=refname",
      "--count=10001",
      "--format=%(refname)%00%(objectname)%00%(objecttype)%00%(*objectname)%00%(*objecttype)%00%(symref)%00%(upstream)%00%(HEAD)",
      "refs/heads/",
      "refs/remotes/",
      "refs/tags/",
    ]);
    const rows = raw
      .split("\n")
      .filter(Boolean)
      .map((line): Fact => {
        const fields = line.split("\0");
        if (fields.length !== 8) fail("INVALID_READ_RESULT");
        const [ref, object, type, peeled, peeledType, symbolicTarget, upstream, current] = fields;
        if (
          !ref ||
          !object ||
          !oid.test(object) ||
          (type !== "commit" && type !== "tag" && type !== "tree" && type !== "blob")
        )
          fail("INVALID_READ_RESULT");
        fullRef(ref);
        if (symbolicTarget) fullRef(symbolicTarget);
        if (upstream) fullRef(upstream, ["refs/heads/", "refs/remotes/"]);
        if (peeled && !oid.test(peeled)) fail("INVALID_READ_RESULT");
        return {
          ref,
          oid: object,
          objectType: type,
          peeledOid: peeled!,
          peeledType: peeledType!,
          symbolicTarget: symbolicTarget!,
          upstream: upstream!,
          current: current === "*",
        };
      });
    if (rows.length > maxRows) fail("OUTPUT_LIMIT");
    // Config can contain credentials. It contributes only to a private HMAC and never leaves this owner.
    const config = await this.git(context, ["config", "--local", "--list", "--null"]);
    const worktrees = await this.git(context, ["worktree", "list", "--porcelain", "-z"]);
    return { rows, raw, config, worktrees };
  }
  private fingerprint(context: RefContext, facts: Facts, base: Selection["base"]) {
    return this.token([contextBinding(context), facts.raw, facts.config, facts.worktrees, base]);
  }
  private async assertFacts(context: RefContext, before: Facts, base: Selection["base"]) {
    const after = await this.facts(context);
    if (this.fingerprint(context, before, base) !== this.fingerprint(context, after, base))
      fail("STALE_REFS");
    return after;
  }
  private cursor(value: string | undefined, kind: Cursor["kind"], binding: string) {
    if (!value) return 0;
    try {
      if (value.length > 2048) fail("INVALID_CURSOR");
      const [encoded, signature, extra] = value.split(".");
      if (!encoded || !signature || extra) fail("INVALID_CURSOR");
      const expected = this.token(encoded);
      if (
        signature.length !== expected.length ||
        !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
      )
        fail("INVALID_CURSOR");
      const data: Cursor = JSON.parse(Buffer.from(encoded, "base64url").toString());
      if (data.kind !== kind || data.binding !== binding)
        fail(kind === "refs" ? "STALE_REFS" : "STALE_REFLOG");
      if (!Number.isInteger(data.offset) || data.offset < 1 || data.offset > maxRows)
        fail("INVALID_CURSOR");
      return data.offset;
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("GIT_TOOLS_")) throw error;
      fail("INVALID_CURSOR");
    }
  }
  private next(kind: Cursor["kind"], binding: string, offset: number) {
    const value = Buffer.from(JSON.stringify({ kind, binding, offset })).toString("base64url");
    return `${value}.${this.token(value)}`;
  }
  private async base(context: RefContext, requested?: string): Promise<Selection["base"]> {
    if (!requested && !context.head) return null;
    const ref = requested ?? "HEAD";
    if (!GitToolsFullRefSchema.safeParse(ref).success && !GitToolsRefSchema.safeParse(ref).success)
      fail("INVALID_REF");
    const resolved = (
      await this.git(context, ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`], 256)
    ).trim();
    if (!oid.test(resolved)) fail("OBJECT_UNAVAILABLE");
    return { ref, oid: resolved };
  }
  private async commit(context: RefContext, fact: Fact): Promise<string | null> {
    if (fact.objectType === "commit") return fact.oid;
    if (fact.peeledType === "commit") return fact.peeledOid;
    if (fact.objectType !== "tag" || fact.peeledType !== "tag") return null;
    // Nested annotated tags must be peeled by Git, rather than guessed from one tag layer.
    const target = (
      await this.git(context, ["rev-parse", "--verify", "--end-of-options", `${fact.oid}^{}`], 256)
    ).trim();
    if (!oid.test(target)) fail("OBJECT_UNAVAILABLE");
    const type = (await this.git(context, ["cat-file", "-t", target], 64)).trim();
    return type === "commit" ? target : null;
  }
  private async counts(context: RefContext, left: string, right: string) {
    const raw = (
      await this.git(
        context,
        ["rev-list", "--left-right", "--count", `${left}...${right}`, "--"],
        256,
      )
    ).trim();
    const values = raw.split(/\s+/).map(Number);
    if (values.length !== 2 || values.some((value) => !Number.isSafeInteger(value) || value < 0))
      fail("INVALID_READ_RESULT");
    return { ahead: values[0]!, behind: values[1]! };
  }
  private async entry(
    context: RefContext,
    fact: Fact,
    facts: Facts,
    base: Selection["base"],
  ): Promise<GitToolsRefDetails> {
    const commitOid = await this.commit(context, fact);
    const kind = refKind(fact.ref);
    let upstream: GitToolsRefDetails["upstream"] = null;
    if (kind === "local" && fact.upstream) {
      const target = facts.rows.find((row) => row.ref === fact.upstream);
      const upstreamOid = target ? await this.commit(context, target) : null;
      upstream = {
        status: upstreamOid ? "resolved" : "missing",
        ref: fact.upstream,
        oid: upstreamOid,
        ...(commitOid && upstreamOid
          ? await this.counts(context, commitOid, upstreamOid)
          : { ahead: null, behind: null }),
      };
    }
    let comparison: GitToolsRefDetails["comparison"] = null;
    if (commitOid && base) {
      const counts = await this.counts(context, commitOid, base.oid);
      await this.admit(context);
      const bases = await this.ports.mergeBases(context, commitOid, base.oid);
      await this.admit(context);
      if (bases.some((value) => !oid.test(value))) fail("INVALID_READ_RESULT");
      comparison = { ...counts, mergeBaseOid: bases[0] ?? null };
    }
    await this.admit(context);
    const protection = this.ports.protection
      ? await this.ports.protection(context, {
          ref: fact.ref,
          oid: fact.oid,
          baseOid: base?.oid ?? null,
        })
      : { status: "unknown" as const, source: null, revision: null };
    await this.admit(context);
    const matchingWorktrees = facts.worktrees
      .split("\0\0")
      .filter((record) => record.split("\0").includes(`branch ${fact.ref}`));
    const occupancy = {
      current: kind === "local" && fact.current,
      elsewhere:
        kind === "local" &&
        matchingWorktrees.some(
          (record) =>
            path.relative(context.cwd, record.split("\0")[0]!.slice("worktree ".length)) !== "",
        ),
    };
    return {
      ref: fact.ref,
      oid: fact.oid,
      objectType: fact.objectType,
      commitOid,
      symbolicTarget: fact.symbolicTarget || null,
      kind,
      upstream,
      comparison,
      occupancy,
      protection,
    };
  }
  async details(
    context: RefContext,
    query: { base?: string; limit?: number; cursor?: string },
  ): Promise<GitToolsRefsDetails> {
    return this.ports.withRepositoryRead(context, async () => {
      await this.admit(context);
      const base = await this.base(context, query.base);
      const facts = await this.facts(context);
      const refsToken = this.fingerprint(context, facts, base);
      const offset = this.cursor(query.cursor, "refs", refsToken),
        limit = pageSize(query.limit);
      const rows: GitToolsRefDetails[] = [];
      for (const fact of facts.rows.slice(offset, offset + limit))
        rows.push(await this.entry(context, fact, facts, base));
      await this.assertFacts(context, facts, base);
      // A branch token covers current tracking config as well as refs. Limit retained selections, not authority checks.
      for (const [token, record] of this.selections)
        if (record.expiresAt < Date.now()) this.selections.delete(token);
      this.selections.set(refsToken, {
        contextBinding: contextBinding(context),
        base,
        facts: refsToken,
        expiresAt: Date.now() + 300000,
      });
      while (this.selections.size > 16)
        this.selections.delete(this.selections.keys().next().value!);
      await this.admit(context);
      return boundedReadResult(
        GitToolsRefsDetailsSchema.parse({
          workspaceId: context.workspaceId,
          base: base ?? { ref: null, oid: null },
          coverage: "heads-remotes-tags",
          totalCount: facts.rows.length,
          rows,
          refsToken,
          ...(offset + limit < facts.rows.length
            ? { nextCursor: this.next("refs", refsToken, offset + limit) }
            : {}),
        }),
        this.ports.maxResponseBytes,
      );
    });
  }
  async reflog(
    context: RefContext,
    query: { ref?: string; limit?: number; cursor?: string },
  ): Promise<GitToolsReflogDetails> {
    return this.ports.withRepositoryRead(context, async () => {
      const ref = query.ref ?? "HEAD";
      if (ref !== "HEAD") fullRef(ref);
      await this.admit(context);
      const exists = await this.ports.reflogExists(context, ref);
      await this.admit(context);
      const read = () =>
        exists
          ? this.git(context, [
              "reflog",
              "show",
              "--date=iso-strict",
              "--format=%H%x00%gs%x00%gD",
              "-n",
              "10001",
              ref,
              "--",
            ])
          : Promise.resolve("");
      const raw = await read(),
        rows = raw.split("\n").filter(Boolean);
      const facts = await this.facts(context);
      const resolvedOid =
        ref === "HEAD" ? context.head : (facts.rows.find((row) => row.ref === ref)?.oid ?? null);
      const binding = this.token([contextBinding(context), ref, raw, resolvedOid]);
      const offset = this.cursor(query.cursor, "reflog", binding),
        limit = pageSize(query.limit);
      const entries = rows.slice(offset, Math.min(offset + limit, maxRows)).map((line, index) => {
        const [object, subject, selector] = line.split("\0");
        if (!object || !oid.test(object) || !selector) fail("INVALID_READ_RESULT");
        const rawTime = /@\{([^}]+)\}$/.exec(selector)?.[1];
        const date = rawTime ? new Date(rawTime) : null;
        const createdAt = date && Number.isFinite(date.getTime()) ? date.toISOString() : null;
        const safeSubject = this.ports.sanitizeMetadata(subject ?? "");
        return {
          entryId: this.token([binding, offset + index, object]),
          oid: object,
          selector: `${ref}@{${offset + index}}`,
          subject: safeSubject.length <= 4096 ? safeSubject : null,
          createdAt,
        };
      });
      if (raw !== (await read()) || exists !== (await this.ports.reflogExists(context, ref)))
        fail("STALE_REFLOG");
      await this.assertFacts(context, facts, null);
      await this.admit(context);
      return boundedReadResult(
        GitToolsReflogDetailsSchema.parse({
          workspaceId: context.workspaceId,
          ref,
          resolvedOid,
          entries,
          reflogToken: binding,
          coverage: rows.length > maxRows ? "bounded" : "complete",
          totalObserved: Math.min(rows.length, maxRows),
          ...(offset + limit < Math.min(rows.length, maxRows)
            ? { nextCursor: this.next("reflog", binding, offset + limit) }
            : {}),
        }),
        this.ports.maxResponseBytes,
      );
    });
  }
  async tracking(context: RefContext, operation: Tracking) {
    fullRef(operation.branch, ["refs/heads/"]);
    if (!oid.test(operation.branchOid)) fail("INVALID_REF");
    if (operation.kind === "branchTrackingSet") {
      fullRef(operation.upstream, ["refs/heads/", "refs/remotes/"]);
      if (!oid.test(operation.upstreamOid)) fail("INVALID_REF");
    }
    await this.admit(context, true);
    const record = this.selections.get(operation.refsToken);
    if (
      !record ||
      record.expiresAt < Date.now() ||
      record.contextBinding !== contextBinding(context)
    )
      fail("STALE_REFS");
    const facts = await this.facts(context);
    if (this.fingerprint(context, facts, record.base) !== record.facts) fail("STALE_REFS");
    assertTrackingSelection(facts, operation);
    await this.ports.beforeWrite(context);
    await this.assertFacts(context, facts, record.base);
    await this.admit(context, true);
    const name = operation.branch.slice("refs/heads/".length);
    await this.ports.writeGit(
      context,
      operation.kind === "branchTrackingSet"
        ? ["branch", `--set-upstream-to=${operation.upstream}`, "--", name]
        : ["branch", "--unset-upstream", "--", name],
    );
    await this.admit(context, true);
    const after = await this.facts(context),
      observed = after.rows.find((row) => row.ref === operation.branch);
    if (
      !observed ||
      observed.oid !== operation.branchOid ||
      observed.upstream !== (operation.kind === "branchTrackingSet" ? operation.upstream : "")
    )
      fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
    if (
      operation.kind === "branchTrackingSet" &&
      after.rows.find((row) => row.ref === operation.upstream)?.oid !== operation.upstreamOid
    )
      fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
    this.selections.clear();
  }
}
