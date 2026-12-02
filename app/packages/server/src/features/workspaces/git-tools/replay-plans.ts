import { hasEditorControl } from "./text-guards.js";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { RepositoryReadContext, RepositoryReadPorts } from "./repository-reads.js";

export type ReplayStep =
  | { kind: "pick" | "edit" | "fixup" | "drop"; commitId: string }
  | { kind: "reword" | "squash"; commitId: string; summary: string; body?: string };
export interface ReplayEligibleCommit {
  commitId: string;
  oid: string;
  parents: string[];
  summary: string;
}
export interface ReplayPreview {
  workspaceId: string;
  previewId: string;
  previewToken: string;
  branch: string;
  head: string;
  upstreamOid: string;
  ontoOid: string;
  mergeBaseOid: string;
  commits: ReplayEligibleCommit[];
  expiresAt: number;
  startBlockedBy: ("dirty" | "in-progress" | "checked-out-elsewhere")[];
}
export interface ReplaySourceSnapshot {
  head: string | null;
  branch: string | null;
  stateToken: string;
  /** Registered identity supplied by the metadata owner, never emitted. */
  commonIdentity: string;
  dirty: boolean;
  inProgress: boolean;
  checkedOutElsewhere: boolean;
}
export interface ReplayPlanPorts extends RepositoryReadPorts {
  snapshot(context: RepositoryReadContext): Promise<ReplaySourceSnapshot>;
  sanitizeMetadata(text: string): string;
  now?(): number;
}
export interface ValidatedReplayPlan {
  workspaceId: string;
  planId: string;
  revision: string;
  previewId: string;
  branch: string;
  originalHead: string;
  upstreamOid: string;
  ontoOid: string;
  steps: (ReplayStep & { oid: string })[];
  droppedCount: number;
  survivingCount: number;
}
interface StoredPreview {
  public: ReplayPreview;
  sourceBinding: string;
  upstreamRef: string;
  ontoRef: string;
}
const oidPattern = /^[a-f0-9]{40,64}$/;
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_${code}`);
}
function validRef(value: string): string {
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,255}$/.test(value) ||
    value.includes("..") ||
    value.includes("//") ||
    /[/.]$/.test(value) ||
    value.split("/").some((part) => part.startsWith(".") || part.endsWith(".lock"))
  )
    fail("INVALID_REF");
  return value;
}

/** Pure validation; client IDs never become Git arguments or todo text. */
export function validateReplaySteps(
  eligible: readonly ReplayEligibleCommit[],
  input: unknown,
): (ReplayStep & { oid: string })[] {
  if (eligible.some((commit) => commit.parents.length > 1)) fail("MERGE_PLAN_UNSUPPORTED");
  if (
    eligible.some(
      (commit) => !oidPattern.test(commit.oid) || !/^[a-f0-9]{64}$/.test(commit.commitId),
    )
  )
    fail("INVALID_PREVIEW");
  if (!Array.isArray(input) || input.length !== eligible.length || input.length > 200)
    fail("INVALID_PLAN_COVERAGE");
  const issued = new Map(eligible.map((commit) => [commit.commitId, commit]));
  if (issued.size !== eligible.length) fail("INVALID_PREVIEW");
  const seen = new Set<string>();
  const result: (ReplayStep & { oid: string })[] = [];
  let foldTarget = false;
  const appendStep = (value: unknown): void => {
    if (!value || typeof value !== "object" || Array.isArray(value)) fail("INVALID_PLAN_STEP");
    const row = value as Record<string, unknown>;
    const { kind, commitId } = row;
    if (!Object.hasOwn(row, "kind") || !Object.hasOwn(row, "commitId")) fail("INVALID_PLAN_STEP");
    if (typeof commitId !== "string" || !issued.has(commitId) || seen.has(commitId))
      fail("INVALID_PLAN_COVERAGE");
    assertReplayKind(kind);
    const message = kind === "reword" || kind === "squash";
    const allowedKeys = message ? ["kind", "commitId", "summary", "body"] : ["kind", "commitId"];
    if (Object.keys(row).some((key) => !allowedKeys.includes(key))) fail("INVALID_PLAN_STEP");
    assertReplayMessage(row, message);
    if ((kind === "squash" || kind === "fixup") && !foldTarget) fail("INVALID_FOLD_TARGET");
    if (kind === "pick" || kind === "reword") foldTarget = true;
    if (kind === "edit") foldTarget = false;
    seen.add(commitId);
    const oid = issued.get(commitId)!.oid;
    result.push(
      message
        ? {
            kind,
            commitId,
            oid,
            summary: row.summary as string,
            ...(row.body !== undefined ? { body: row.body as string } : {}),
          }
        : { kind, commitId, oid },
    );
  };
  for (const value of input) appendStep(value);
  return result;
}

/** Uncomposed readonly preview/plan owner. No Git editor or replay execution. */
export class ReplayPlans {
  private readonly key = randomBytes(32);
  private readonly previews = new Map<string, StoredPreview>();
  private disposed = false;
  constructor(private readonly ports: ReplayPlanPorts) {}
  dispose(): void {
    this.disposed = true;
    this.previews.clear();
    this.key.fill(0);
  }
  private now(): number {
    return this.ports.now?.() ?? Date.now();
  }
  private sign(value: unknown): string {
    return createHmac("sha256", this.key).update(JSON.stringify(value)).digest("hex");
  }
  private binding(context: RepositoryReadContext, snapshot: ReplaySourceSnapshot): string {
    return this.sign([context.workspaceId, context.cwd, context.sourceGeneration, snapshot]);
  }
  private async admit(context: RepositoryReadContext): Promise<void> {
    if (this.disposed || !(await this.ports.authorize(context)) || this.disposed) fail("DENIED");
  }
  private async git(
    context: RepositoryReadContext,
    args: string[],
    maxBytes: number,
  ): Promise<string> {
    await this.admit(context);
    const ceiling = Math.min(maxBytes, this.ports.maxResponseBytes ?? 1048576);
    const result = await this.ports.git(context, args, ceiling);
    await this.admit(context);
    if (Buffer.byteLength(result) > ceiling) fail("OUTPUT_LIMIT");
    return result;
  }
  private async resolve(context: RepositoryReadContext, value: string): Promise<string> {
    const oid = (
      await this.git(
        context,
        ["rev-parse", "--verify", "--end-of-options", `${validRef(value)}^{commit}`],
        4096,
      )
    ).trim();
    if (!oidPattern.test(oid)) fail("INVALID_REF");
    return oid;
  }
  private bound<T>(result: T): T {
    if (Buffer.byteLength(JSON.stringify(result)) > (this.ports.maxResponseBytes ?? 1048576))
      fail("OUTPUT_LIMIT");
    return result;
  }
  async preview(
    context: RepositoryReadContext,
    query: { upstream: string; onto?: string; limit?: number },
  ): Promise<ReplayPreview> {
    const limit = query.limit ?? 200;
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) fail("INVALID_PAGE");
    validRef(query.upstream);
    validRef(query.onto ?? query.upstream);
    await this.admit(context);
    return this.ports.withRepositoryRead(context, async () => {
      await this.admit(context);
      const before = await this.ports.snapshot(context);
      if (!before.head || !oidPattern.test(before.head)) fail("UNBORN_HEAD");
      if (!before.branch) fail("DETACHED_HEAD");
      const upstreamOid = await this.resolve(context, query.upstream);
      const ontoRef = query.onto ?? query.upstream;
      const ontoOid = await this.resolve(context, ontoRef);
      const mergeBaseOid = (
        await this.git(context, ["merge-base", upstreamOid, before.head], 4096)
      ).trim();
      if (!oidPattern.test(mergeBaseOid)) fail("NO_MERGE_BASE");
      const output = await this.git(
        context,
        [
          "rev-list",
          "--reverse",
          "--topo-order",
          "--parents",
          `--max-count=${limit + 1}`,
          `${upstreamOid}..${before.head}`,
          "--",
        ],
        1048576,
      );
      const rows = output.trim()
        ? output
            .trim()
            .split("\n")
            .map((row) => row.split(" "))
        : [];
      const assertLinearRows = (): void => {
        if (rows.length > limit) fail("PLAN_LIMIT");
        if (!rows.length) fail("NO_REPLAY_COMMITS");
        if (rows.some((row) => row.some((value) => !oidPattern.test(value))))
          fail("INVALID_READ_RESULT");
        if (rows.some((row) => row.length > 2)) fail("MERGE_PLAN_UNSUPPORTED");
        let previous = mergeBaseOid;
        for (const row of rows) {
          if (row[1] !== previous) fail("NONLINEAR_PLAN_UNSUPPORTED");
          previous = row[0]!;
        }
        if (previous !== before.head) fail("INVALID_READ_RESULT");
      };
      assertLinearRows();
      const previewId = randomBytes(16).toString("hex");
      const commits: ReplayEligibleCommit[] = [];
      for (const [index, row] of rows.entries()) {
        const oid = row[0]!;
        const summary = this.ports
          .sanitizeMetadata(
            (
              await this.git(
                context,
                ["show", "--no-show-signature", "--no-patch", "--format=%s", oid, "--"],
                8192,
              )
            ).trim(),
          )
          .slice(0, 2000);
        commits.push({
          commitId: this.sign([previewId, index, oid]),
          oid,
          parents: row.slice(1),
          summary,
        });
      }
      const after = await this.ports.snapshot(context);
      if (
        this.binding(context, before) !== this.binding(context, after) ||
        upstreamOid !== (await this.resolve(context, query.upstream)) ||
        ontoOid !== (await this.resolve(context, ontoRef))
      )
        fail("STALE_PREVIEW");
      await this.admit(context);
      const sourceBinding = this.binding(context, after);
      const publicPreview: ReplayPreview = this.bound({
        workspaceId: context.workspaceId,
        previewId,
        previewToken: this.sign([previewId, sourceBinding, upstreamOid, ontoOid, commits]),
        branch: before.branch,
        head: before.head,
        upstreamOid,
        ontoOid,
        mergeBaseOid,
        commits,
        expiresAt: this.now() + 300000,
        startBlockedBy: [
          ...(before.dirty ? ["dirty" as const] : []),
          ...(before.inProgress ? ["in-progress" as const] : []),
          ...(before.checkedOutElsewhere ? ["checked-out-elsewhere" as const] : []),
        ],
      });
      for (const [id, stored] of this.previews)
        if (stored.public.expiresAt <= this.now()) this.previews.delete(id);
      if (this.previews.size >= 32) this.previews.delete(this.previews.keys().next().value!);
      // Keep a private copy; mutating the returned DTO cannot alter eligibility.
      this.previews.set(previewId, {
        public: structuredClone(publicPreview),
        sourceBinding,
        upstreamRef: query.upstream,
        ontoRef,
      });
      return publicPreview;
    });
  }
  async validate(
    context: RepositoryReadContext,
    query: { previewId: string; previewToken: string; steps: unknown },
  ): Promise<ValidatedReplayPlan> {
    await this.admit(context);
    return this.ports.withRepositoryRead(context, async () => {
      await this.admit(context);
      const stored = this.previews.get(query.previewId);
      if (
        !stored ||
        stored.public.expiresAt <= this.now() ||
        !/^[a-f0-9]{64}$/.test(query.previewToken) ||
        !timingSafeEqual(
          Buffer.from(stored.public.previewToken, "hex"),
          Buffer.from(query.previewToken, "hex"),
        )
      )
        fail("STALE_PREVIEW");
      const before = await this.ports.snapshot(context);
      if (stored.sourceBinding !== this.binding(context, before)) fail("STALE_PREVIEW");
      const [upstream, onto] = await Promise.allSettled([
        this.resolve(context, stored.upstreamRef),
        this.resolve(context, stored.ontoRef),
      ]);
      // Drain both admitted reads before surfacing either failure.
      if (upstream.status === "rejected") throw upstream.reason;
      if (onto.status === "rejected") throw onto.reason;
      if (stored.public.upstreamOid !== upstream.value || stored.public.ontoOid !== onto.value)
        fail("STALE_PREVIEW");
      const steps = validateReplaySteps(stored.public.commits, query.steps);
      const after = await this.ports.snapshot(context);
      if (stored.sourceBinding !== this.binding(context, after)) fail("STALE_PREVIEW");
      await this.admit(context);
      const planId = randomBytes(16).toString("hex");
      const droppedCount = steps.filter((step) => step.kind === "drop").length;
      return this.bound({
        workspaceId: context.workspaceId,
        planId,
        revision: this.sign([planId, stored.sourceBinding, steps]),
        previewId: query.previewId,
        branch: stored.public.branch,
        originalHead: stored.public.head,
        upstreamOid: stored.public.upstreamOid,
        ontoOid: stored.public.ontoOid,
        steps,
        droppedCount,
        survivingCount: steps.length - droppedCount,
      });
    });
  }
}

function assertReplayKind(kind: unknown): asserts kind is ReplayStep["kind"] {
  if (
    kind !== "pick" &&
    kind !== "edit" &&
    kind !== "fixup" &&
    kind !== "drop" &&
    kind !== "reword" &&
    kind !== "squash"
  )
    fail("INVALID_PLAN_STEP");
}
function assertReplayMessage(row: Record<string, unknown>, message: boolean): void {
  if (
    message &&
    (!Object.hasOwn(row, "summary") ||
      typeof row.summary !== "string" ||
      !row.summary.trim() ||
      row.summary.length > 500 ||
      hasEditorControl(row.summary) ||
      (row.body !== undefined &&
        (typeof row.body !== "string" || row.body.length > 20000 || row.body.includes("\0"))))
  )
    fail("INVALID_COMMIT_MESSAGE");
}
