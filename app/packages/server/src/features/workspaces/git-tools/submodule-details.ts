import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  GitToolsPathSchema,
  GitToolsSubmoduleDetailsSchema,
  GitToolsSubmodulesDetailsSchema,
  type GitToolsSubmoduleDetails,
  type GitToolsSubmodulesDetails,
} from "@getpaseo/protocol/git-tools";
import { observeSubmodules, type SubmoduleObservation } from "./submodule-observations.js";
import type { AdmittedSubmoduleMetadata } from "./submodule-metadata.js";
import { boundedReadResult } from "./parsed-diff.js";

export interface SubmoduleContext {
  workspaceId: string;
  cwd: string;
  common: string;
  gitDir: string;
  head: string | null;
  sourceGeneration: string;
  /** Private registered-source epoch and synchronous host authority, never wire fields. */
  lifecycleToken?: string;
  assertCurrent?(): void;
}
export interface SubmoduleParentObservation {
  config: string;
  tree: string;
  index: string;
  /** Current file plus indexed .gitmodules identities, bound by the parent owner. */
  configurationIdentity: string;
}
export interface SubmoduleChildObservation {
  metadata: AdmittedSubmoduleMetadata | null;
  checkout: GitToolsSubmoduleDetails["checkout"];
  currentOid: string | null;
  dirty: boolean | null;
  /** Complete child HEAD/index/working observation, never projected to the client. */
  stateKey: string;
  paths: readonly string[];
}
export interface SubmoduleSelection {
  observation: SubmoduleObservation;
  child: SubmoduleChildObservation;
  affectedPaths?: readonly string[];
}
export interface SubmodulePorts {
  maxResponseBytes?: number;
  authorize(context: SubmoduleContext, write: boolean): Promise<void>;
  parent(context: SubmoduleContext): Promise<SubmoduleParentObservation>;
  child(
    context: SubmoduleContext,
    observation: SubmoduleObservation,
  ): Promise<SubmoduleChildObservation>;
  /** Current AND historical parent-prefixed admission; caller paths never become child roots. */
  authorizePath(context: SubmoduleContext, relative: string, write: boolean): Promise<void>;
  authorizePlacement(context: SubmoduleContext, relative: string, write: boolean): Promise<void>;
  /** After all Git observations, recheck the complete delivered path set and live parent registration. */
  finalAuthority(
    context: SubmoduleContext,
    selections: readonly SubmoduleSelection[],
    write: boolean,
  ): Promise<void>;
  beforeWrite(context: SubmoduleContext): Promise<void>;
  verifyCommit(
    context: SubmoduleContext,
    selection: SubmoduleSelection,
    oid: string,
  ): Promise<boolean>;
  changedPaths(
    context: SubmoduleContext,
    selection: SubmoduleSelection,
    oid: string,
  ): Promise<string[]>;
  /** Fixed detached local checkout, through the existing owned process and held parent lease. */
  checkout(context: SubmoduleContext, selection: SubmoduleSelection, oid: string): Promise<void>;
}
interface Facts {
  binding: string;
  rows: SubmoduleObservation[];
}
interface Review {
  context: string;
  parent: string;
  expiresAt: number;
  visible: Map<string, SubmoduleSelection>;
}
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_${code}`);
}
function placement(context: SubmoduleContext) {
  return [context.workspaceId, context.cwd, context.common, context.gitDir, context.lifecycleToken];
}
function contextKey(context: SubmoduleContext) {
  return JSON.stringify([...placement(context), context.head, context.sourceGeneration]);
}
function childKey(child: SubmoduleChildObservation) {
  return JSON.stringify([
    child.metadata?.cwd,
    child.metadata?.gitDir,
    child.metadata?.form,
    child.checkout,
    child.currentOid,
    child.dirty,
    child.stateKey,
    child.paths,
  ]);
}

/** Parent-bound observation and local checkout; does not discover or register child workspaces. */
export class SubmoduleDetails {
  private readonly key = randomBytes(32);
  private readonly reviews = new Map<string, Review>();
  private retired = false;
  constructor(private readonly ports: SubmodulePorts) {}
  dispose() {
    this.retired = true;
    this.reviews.clear();
  }
  private async admit(context: SubmoduleContext, write = false) {
    if (this.retired) fail("DENIED");
    context.assertCurrent?.();
    await this.ports.authorize(context, write);
    context.assertCurrent?.();
    if (this.retired) fail("DENIED");
  }
  private token(value: unknown) {
    return createHmac("sha256", this.key).update(JSON.stringify(value)).digest("hex");
  }
  private id(context: SubmoduleContext, row: SubmoduleObservation) {
    return this.token([placement(context), row.path, row.definition?.name ?? null]);
  }
  private async facts(context: SubmoduleContext): Promise<Facts> {
    await this.admit(context);
    const raw = await this.ports.parent(context);
    await this.admit(context);
    const rows = observeSubmodules(raw.config, raw.tree, raw.index).sort((left, right) =>
      left.path.localeCompare(right.path),
    );
    if (rows.length > 1000) fail("OUTPUT_LIMIT");
    return {
      binding: this.token([
        placement(context),
        context.head,
        raw.config,
        raw.tree,
        raw.index,
        raw.configurationIdentity,
      ]),
      rows,
    };
  }
  private async observe(context: SubmoduleContext, observation: SubmoduleObservation) {
    await this.admit(context);
    await this.ports.authorizePlacement(context, observation.path, false);
    const child = await this.ports.child(context, observation);
    await this.admit(context);
    if (child.checkout === "present" && (!child.metadata || !child.stateKey))
      fail("SUBMODULE_METADATA_DENIED");
    return { observation, child };
  }
  private project(
    context: SubmoduleContext,
    selection: SubmoduleSelection,
  ): GitToolsSubmoduleDetails {
    const { observation: row, child } = selection;
    const result = GitToolsSubmoduleDetailsSchema.safeParse({
      moduleId: this.id(context, row),
      path: row.path,
      name: row.definition?.name ?? null,
      recordedOid: row.recordedOid,
      index: row.index.map(({ stage, mode, oid }) => ({ stage, mode, oid })),
      indexConflicted: row.indexConflicted,
      checkout: child.checkout,
      currentOid: child.currentOid,
      dirty: child.dirty,
      configuredBranch: row.definition?.branch ?? null,
      updateMode: row.definition?.update ?? null,
    });
    if (!result.success) fail("SUBMODULE_INVALID_CONFIG");
    return result.data;
  }
  private review(context: SubmoduleContext, token: string): Review {
    const review = this.reviews.get(token);
    if (!review || review.expiresAt <= Date.now() || review.context !== contextKey(context))
      fail("SUBMODULE_STALE_SELECTION");
    return review;
  }
  private open(context: SubmoduleContext, facts: Facts) {
    for (const [token, review] of this.reviews)
      if (review.expiresAt <= Date.now()) this.reviews.delete(token);
    const token = this.token([facts.binding, randomBytes(32).toString("hex")]);
    const review: Review = {
      context: contextKey(context),
      parent: facts.binding,
      expiresAt: Date.now() + 300000,
      visible: new Map(),
    };
    this.reviews.set(token, review);
    while (this.reviews.size > 8) this.reviews.delete(this.reviews.keys().next().value!);
    return { token, review };
  }
  private cursor(token: string, offset: number) {
    const body = Buffer.from(JSON.stringify([token, offset])).toString("base64url");
    return `${body}.${this.token(body)}`;
  }
  private parseCursor(cursor: string) {
    if (cursor.length > 2048) fail("INVALID_CURSOR");
    const [body, signature, extra] = cursor.split(".");
    if (!body || !signature || extra) fail("INVALID_CURSOR");
    const expected = this.token(body);
    if (
      signature.length !== expected.length ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
    )
      fail("INVALID_CURSOR");
    let value: unknown;
    try {
      value = JSON.parse(Buffer.from(body, "base64url").toString());
    } catch {
      fail("INVALID_CURSOR");
    }
    if (
      !Array.isArray(value) ||
      value.length !== 2 ||
      typeof value[0] !== "string" ||
      !Number.isInteger(value[1]) ||
      value[1] < 1 ||
      value[1] >= 1000
    )
      fail("INVALID_CURSOR");
    return { token: value[0], offset: value[1] as number };
  }
  async details(
    context: SubmoduleContext,
    query: { limit?: number; cursor?: string },
  ): Promise<GitToolsSubmodulesDetails> {
    const limit = query.limit ?? 25;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) fail("INVALID_PAGE");
    const facts = await this.facts(context);
    const selected = query.cursor ? this.parseCursor(query.cursor) : null;
    const { token, review } = selected
      ? { token: selected.token, review: this.review(context, selected.token) }
      : this.open(context, facts);
    return this.page(context, facts, token, review, selected?.offset ?? 0, limit);
  }
  private async page(
    context: SubmoduleContext,
    facts: Facts,
    token: string,
    review: Review,
    offset: number,
    limit: number,
  ) {
    if (facts.binding !== review.parent) fail("SUBMODULE_STALE_SELECTION");
    const rows: GitToolsSubmoduleDetails[] = [];
    for (const row of facts.rows.slice(offset, offset + limit)) {
      const current = await this.observe(context, row),
        id = this.id(context, row);
      const previous = review.visible.get(id);
      if (previous && childKey(previous.child) !== childKey(current.child))
        fail("SUBMODULE_STALE_SELECTION");
      rows.push(this.project(context, current));
      review.visible.set(id, current);
    }
    await this.confirmReadDelivery(context, token);
    return boundedReadResult(
      GitToolsSubmodulesDetailsSchema.parse({
        workspaceId: context.workspaceId,
        modulesToken: token,
        rows,
        totalCount: facts.rows.length,
        coverage: "parent-recorded",
        ...(offset + limit < facts.rows.length
          ? { nextCursor: this.cursor(token, offset + limit) }
          : {}),
      }),
      this.ports.maxResponseBytes,
    );
  }
  async confirmReadDelivery(context: SubmoduleContext, token: string) {
    const review = this.review(context, token);
    if ((await this.facts(context)).binding !== review.parent) fail("SUBMODULE_STALE_SELECTION");
    for (const selection of review.visible.values()) {
      const current = await this.observe(context, selection.observation);
      if (childKey(current.child) !== childKey(selection.child)) fail("SUBMODULE_STALE_SELECTION");
    }
    if ((await this.facts(context)).binding !== review.parent) fail("SUBMODULE_STALE_SELECTION");
    // No Git observation after this complete-set live authority fence.
    await this.ports.finalAuthority(context, [...review.visible.values()], false);
    await this.admit(context);
  }
  private async selected(context: SubmoduleContext, token: string, moduleId: string) {
    const review = this.review(context, token);
    const saved = review.visible.get(moduleId);
    if (!saved) fail("SUBMODULE_STALE_SELECTION");
    if ((await this.facts(context)).binding !== review.parent) fail("SUBMODULE_STALE_SELECTION");
    const current = await this.observe(context, saved.observation);
    if (childKey(current.child) !== childKey(saved.child)) fail("SUBMODULE_STALE_SELECTION");
    return { review, saved };
  }
  selectedPath(context: SubmoduleContext, token: string, moduleId: string): string {
    const selected = this.review(context, token).visible.get(moduleId);
    if (!selected) fail("SUBMODULE_STALE_SELECTION");
    return selected.observation.path;
  }
  private target(selection: SubmoduleSelection, target: "recorded" | "index", oid: string) {
    const row = selection.observation;
    if (row.indexConflicted) fail("SUBMODULE_DIRTY");
    if (selection.child.checkout !== "present" || !selection.child.metadata)
      fail("SUBMODULE_NOT_INITIALIZED");
    if (selection.child.dirty || !selection.child.currentOid) fail("SUBMODULE_DIRTY");
    const staged =
      row.index.length === 1 && row.index[0]?.stage === 0 && row.index[0]?.mode === "160000"
        ? row.index[0].oid
        : null;
    if ((target === "recorded" ? row.recordedOid : staged) !== oid)
      fail("SUBMODULE_TARGET_UNAVAILABLE");
  }
  async checkout(
    context: SubmoduleContext,
    operation: {
      moduleId: string;
      modulesToken: string;
      target: "recorded" | "index";
      targetOid: string;
    },
  ): Promise<(delivered: SubmoduleContext) => Promise<GitToolsSubmodulesDetails>> {
    await this.admit(context, true);
    const { review, saved } = await this.selected(
      context,
      operation.modulesToken,
      operation.moduleId,
    );
    this.target(saved, operation.target, operation.targetOid);
    if (!(await this.ports.verifyCommit(context, saved, operation.targetOid)))
      fail("SUBMODULE_TARGET_UNAVAILABLE");
    const changed = await this.ports.changedPaths(context, saved, operation.targetOid);
    if (changed.length > 10000) fail("OUTPUT_LIMIT");
    for (const relative of changed) {
      if (!GitToolsPathSchema.safeParse(relative).success) fail("PATH_DENIED");
      await this.ports.authorizePath(context, `${saved.observation.path}/${relative}`, true);
    }
    await this.ports.authorizePlacement(context, saved.observation.path, true);
    const effectSelection = { ...saved, affectedPaths: changed };
    await this.ports.beforeWrite(context);
    await this.selected(context, operation.modulesToken, operation.moduleId);
    await this.ports.finalAuthority(context, [effectSelection], true);
    await this.admit(context, true);
    try {
      await this.ports.checkout(context, effectSelection, operation.targetOid);
    } catch {
      fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
    }
    this.reviews.clear();
    // Service calls this only after invalidation and its final source snapshot.
    return async (delivered) => {
      try {
        if (
          JSON.stringify(placement(delivered)) !== JSON.stringify(placement(context)) ||
          delivered.head !== context.head
        )
          fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
        const facts = await this.facts(delivered);
        if (facts.binding !== review.parent) fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
        const offset = facts.rows.findIndex(
          (row) => this.id(delivered, row) === operation.moduleId,
        );
        if (offset < 0) fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
        const fresh = await this.observe(delivered, facts.rows[offset]!);
        if (
          fresh.child.checkout !== "present" ||
          fresh.child.currentOid !== operation.targetOid ||
          fresh.child.dirty !== false
        )
          fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
        const opened = this.open(delivered, facts);
        const page = await this.page(delivered, facts, opened.token, opened.review, offset, 25);
        await this.ports.finalAuthority(
          delivered,
          [...opened.review.visible.values(), { ...fresh, affectedPaths: changed }],
          true,
        );
        await this.admit(delivered, true);
        return page;
      } catch {
        fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
      }
    };
  }
}
