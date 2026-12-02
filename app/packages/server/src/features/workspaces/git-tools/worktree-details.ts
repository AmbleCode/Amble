import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  GitToolsWorktreesDetailsSchema,
  type GitToolsWorktreesDetails,
} from "@getpaseo/protocol/git-tools";
import type { RepositoryReadContext } from "./repository-reads.js";
import { boundedReadResult } from "./parsed-diff.js";
import {
  parseWorktreeObservations,
  worktreePathKey,
  type WorktreeObservation,
} from "./worktree-observations.js";

/** Registry-owned private values, never observations promoted from Git output. */
export interface RegisteredGitWorktree {
  workspaceId: string;
  cwd: string;
  name: string;
  managed: boolean;
}
export interface WorktreeContext extends RepositoryReadContext {
  common: string;
  gitDir: string;
  lifecycleToken?: string;
  assertCurrent?(): void;
}
export interface AdmittedWorktreeTarget {
  workspaceId: string;
  cwd: string;
  common: string;
  gitDir: string;
  head: string | null;
  stateToken: string;
  dirty: boolean;
  registeredCwd: string;
  repositoryRoot: string;
  lifecycleToken?: string;
  assertCurrent?(): void;
}
export interface WorktreePorts {
  maxResponseBytes?: number;
  authorize(context: WorktreeContext, write: boolean): Promise<void>;
  registered(context: WorktreeContext): Promise<RegisteredGitWorktree[]>;
  observe(context: WorktreeContext): Promise<string>;
  target(
    context: WorktreeContext,
    workspaceId: string,
    write: boolean,
  ): Promise<AdmittedWorktreeTarget>;
  validateTarget(
    context: WorktreeContext,
    target: AdmittedWorktreeTarget,
    write: boolean,
  ): Promise<void>;
  /** Final registry/authority set check; must not launch more Git observations. */
  validateTargetSet(
    context: WorktreeContext,
    targets: readonly AdmittedWorktreeTarget[],
    write: boolean,
  ): Promise<void>;
  beforeWrite(context: WorktreeContext): Promise<void>;
  changeLock(
    context: WorktreeContext,
    target: AdmittedWorktreeTarget,
    locked: boolean,
  ): Promise<void>;
}
interface Member {
  registration: RegisteredGitWorktree;
  observation: WorktreeObservation;
}
interface Facts {
  registered: RegisteredGitWorktree[];
  raw: string;
  observations: WorktreeObservation[];
  members: Member[];
}
interface Selection {
  context: string;
  facts: string;
  expiresAt: number;
  targets: Map<string, AdmittedWorktreeTarget>;
  visible: Map<string, AdmittedWorktreeTarget>;
  assertCurrent?(): void;
}
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_${code}`);
}
function contextKey(context: WorktreeContext) {
  return JSON.stringify([
    context.workspaceId,
    context.cwd,
    context.sourceGeneration,
    context.common,
    context.gitDir,
    context.lifecycleToken,
  ]);
}
function targetKey(target: AdmittedWorktreeTarget) {
  return JSON.stringify([
    target.workspaceId,
    target.cwd,
    target.common,
    target.gitDir,
    target.head,
    target.stateToken,
    target.dirty,
    target.registeredCwd,
    target.repositoryRoot,
    target.lifecycleToken,
  ]);
}
function assertTarget(context: WorktreeContext, target: AdmittedWorktreeTarget, member: Member) {
  if (
    target.workspaceId !== member.registration.workspaceId ||
    worktreePathKey(target.cwd) !== worktreePathKey(member.observation.cwd) ||
    target.common !== context.common ||
    target.head !== member.observation.head
  )
    fail("STALE_WORKTREES");
}

/** Scoped views and fixed lock operations inside the service's common repository lease. */
export class WorktreeDetails {
  private readonly key = randomBytes(32);
  private readonly selections = new Map<string, Selection>();
  private retired = false;
  private readonly pages = new WeakMap<
    GitToolsWorktreesDetails,
    { context: WorktreeContext; selection: Selection }
  >();
  constructor(private readonly ports: WorktreePorts) {}
  dispose() {
    this.retired = true;
    this.selections.clear();
  }
  private async admit(context: WorktreeContext, write = false) {
    this.assertCurrent(context);
    await this.ports.authorize(context, write);
    this.assertCurrent(context);
  }
  private assertCurrent(context: WorktreeContext, targets: Iterable<AdmittedWorktreeTarget> = []) {
    if (this.retired) fail("DENIED");
    context.assertCurrent?.();
    for (const target of targets) target.assertCurrent?.();
  }
  /** Original private page proof at the final synchronous Session projection. */
  confirmDelivery(workspaceId: string, page: GitToolsWorktreesDetails) {
    const retained = this.pages.get(page);
    if (!retained || retained.context.workspaceId !== workspaceId) fail("STALE_WORKTREES");
    const { context, selection } = retained;
    if (this.selections.get(page.worktreesToken) !== selection || selection.expiresAt < Date.now())
      fail("STALE_WORKTREES");
    selection.assertCurrent?.();
    this.assertCurrent(context, selection.visible.values());
  }
  private token(value: unknown) {
    return createHmac("sha256", this.key).update(JSON.stringify(value)).digest("hex");
  }
  private async facts(context: WorktreeContext): Promise<Facts> {
    await this.admit(context);
    const registered = (await this.ports.registered(context))
      .slice()
      .sort((a, b) => a.workspaceId.localeCompare(b.workspaceId));
    await this.admit(context);
    if (registered.length > 1000) fail("OUTPUT_LIMIT");
    if (new Set(registered.map((row) => row.workspaceId)).size !== registered.length)
      fail("INVALID_WORKTREE_METADATA");
    const raw = await this.ports.observe(context);
    await this.admit(context);
    const observations = parseWorktreeObservations(raw);
    const members: Member[] = [];
    for (const registration of registered) {
      const observation = observations.find(
        (row) => worktreePathKey(row.cwd) === worktreePathKey(registration.cwd),
      );
      if (observation && !observation.bare) members.push({ registration, observation });
    }
    members.sort(
      (left, right) =>
        this.id(context, left.observation).localeCompare(this.id(context, right.observation)) ||
        left.registration.workspaceId.localeCompare(right.registration.workspaceId),
    );
    return { registered, raw, observations, members };
  }
  private binding(context: WorktreeContext, facts: Facts) {
    return this.token([
      contextKey(context),
      facts.raw,
      facts.registered.map((row) => [row.workspaceId, row.cwd, row.name, row.managed]),
    ]);
  }
  private id(context: WorktreeContext, observation: WorktreeObservation) {
    return this.token([context.common, worktreePathKey(observation.cwd)]);
  }
  private decodeCursor(cursor: string) {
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
    if (!Array.isArray(value) || value.length !== 2 || typeof value[0] !== "string")
      fail("INVALID_CURSOR");
    const offset = value[1];
    if (typeof offset !== "number" || !Number.isInteger(offset) || offset < 1 || offset > 1000)
      fail("INVALID_CURSOR");
    return { token: value[0], offset };
  }
  private cursor(binding: string, offset: number) {
    const body = Buffer.from(JSON.stringify([binding, offset])).toString("base64url");
    return `${body}.${this.token(body)}`;
  }
  private selectPage(binding: string, context: WorktreeContext, cursor?: string) {
    for (const [token, selection] of this.selections)
      if (selection.expiresAt < Date.now()) this.selections.delete(token);
    if (cursor) {
      const decoded = this.decodeCursor(cursor);
      const selection = this.selections.get(decoded.token);
      if (!selection || selection.context !== contextKey(context) || selection.facts !== binding)
        fail("STALE_WORKTREES");
      return { selection, token: decoded.token, offset: decoded.offset };
    }
    // A fresh read cannot silently refresh the target-state guards of an older review.
    const token = this.token([binding, randomBytes(32).toString("hex")]);
    const selection: Selection = {
      context: contextKey(context),
      facts: binding,
      expiresAt: Date.now() + 300000,
      targets: new Map(),
      visible: new Map(),
      assertCurrent: context.assertCurrent,
    };
    this.selections.set(token, selection);
    while (this.selections.size > 8) this.selections.delete(this.selections.keys().next().value!);
    return { selection, token, offset: 0 };
  }
  async details(
    context: WorktreeContext,
    query: { limit?: number; cursor?: string },
  ): Promise<GitToolsWorktreesDetails> {
    const limit = query.limit ?? 25;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) fail("INVALID_PAGE");
    const facts = await this.facts(context);
    const binding = this.binding(context, facts);
    const { selection, token, offset } = this.selectPage(binding, context, query.cursor);
    const rows: GitToolsWorktreesDetails["rows"] = [];
    for (const member of facts.members.slice(offset, offset + limit)) {
      const target = await this.ports.target(context, member.registration.workspaceId, false);
      await this.admit(context);
      assertTarget(context, target, member);
      const worktreeId = this.id(context, member.observation);
      rows.push({
        workspaceId: target.workspaceId,
        worktreeId,
        name: member.registration.name,
        kind: target.gitDir === target.common ? "main" : "linked",
        branch: member.observation.branch,
        head: target.head,
        managed: member.registration.managed,
        locked: member.observation.locked,
        prunable: member.observation.prunable,
        missing: false,
        dirty: target.dirty,
      });
      const previous = selection.visible.get(target.workspaceId);
      if (previous && targetKey(previous) !== targetKey(target)) fail("STALE_WORKTREES");
      selection.visible.set(target.workspaceId, target);
      if (!selection.targets.has(worktreeId)) selection.targets.set(worktreeId, target);
    }
    if (this.binding(context, await this.facts(context)) !== binding) fail("STALE_WORKTREES");
    for (const target of selection.visible.values()) {
      const fresh = await this.ports.target(context, target.workspaceId, false);
      if (targetKey(target) !== targetKey(fresh)) fail("STALE_WORKTREES");
    }
    await this.admit(context);
    const page = boundedReadResult(
      GitToolsWorktreesDetailsSchema.parse({
        workspaceId: context.workspaceId,
        coverage: "registered-and-admitted",
        omittedExternal: facts.observations.some(
          (observation) => !facts.members.some((member) => member.observation === observation),
        ),
        totalCount: facts.members.length,
        rows,
        worktreesToken: token,
        ...(offset + limit < facts.members.length
          ? { nextCursor: this.cursor(token, offset + limit) }
          : {}),
      }),
      this.ports.maxResponseBytes,
    );
    this.pages.set(page, { context, selection });
    this.confirmDelivery(context.workspaceId, page);
    return page;
  }
  private selected(context: WorktreeContext, token: string, id: string) {
    const selection = this.selections.get(token);
    if (!selection || selection.expiresAt < Date.now() || selection.context !== contextKey(context))
      fail("STALE_WORKTREES");
    selection.assertCurrent?.();
    this.assertCurrent(context, selection.visible.values());
    const saved = selection.targets.get(id);
    if (!saved) fail("INVALID_WORKTREE");
    return { selection, saved };
  }
  async confirmReadDelivery(context: WorktreeContext, token: string): Promise<void> {
    await this.admit(context);
    const selection = this.selections.get(token);
    if (!selection || selection.expiresAt < Date.now() || selection.context !== contextKey(context))
      fail("STALE_WORKTREES");
    for (const target of selection.visible.values())
      await this.ports.validateTarget(context, target, false);
    if (this.binding(context, await this.facts(context)) !== selection.facts)
      fail("STALE_WORKTREES");
    for (const target of selection.visible.values())
      await this.ports.validateTarget(context, target, false);
    await this.ports.validateTargetSet(context, [...selection.visible.values()], false);
    await this.admit(context);
    selection.assertCurrent?.();
    this.assertCurrent(context, selection.visible.values());
  }
  private async currentSelection(
    context: WorktreeContext,
    selection: Selection,
    saved: AdmittedWorktreeTarget,
    id: string,
  ) {
    const facts = await this.facts(context);
    if (this.binding(context, facts) !== selection.facts) fail("STALE_WORKTREES");
    const member = facts.members.find((row) => row.registration.workspaceId === saved.workspaceId);
    if (!member || this.id(context, member.observation) !== id) fail("STALE_WORKTREES");
    const target = await this.ports.target(context, saved.workspaceId, true);
    assertTarget(context, target, member);
    if (targetKey(target) !== targetKey(saved)) fail("STALE_WORKTREES");
    return { member, target };
  }
  private async verifyEffect(
    context: WorktreeContext,
    member: Member,
    saved: AdmittedWorktreeTarget,
    locked: boolean,
  ) {
    await this.admit(context, true);
    const after = await this.facts(context);
    const currentMember = after.members.find(
      (row) => row.registration.workspaceId === saved.workspaceId,
    );
    const observed = currentMember?.observation;
    if (
      !observed ||
      worktreePathKey(observed.cwd) !== worktreePathKey(saved.cwd) ||
      observed.locked !== locked ||
      observed.head !== member.observation.head ||
      observed.branch !== member.observation.branch
    )
      fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
    const fresh = await this.ports.target(context, saved.workspaceId, true);
    if (targetKey(fresh) !== targetKey(saved)) fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
    await this.admit(context, true);
  }
  async lock(
    context: WorktreeContext,
    operation: {
      kind: "worktreeLock" | "worktreeUnlock";
      worktreeId: string;
      worktreesToken: string;
    },
  ) {
    await this.admit(context, true);
    const { selection, saved } = this.selected(
      context,
      operation.worktreesToken,
      operation.worktreeId,
    );
    // One attempted mutation consumes this review even if admission later fails.
    this.selections.delete(operation.worktreesToken);
    const { member, target } = await this.currentSelection(
      context,
      selection,
      saved,
      operation.worktreeId,
    );
    if (target.gitDir === target.common) fail("WORKTREE_NOT_LINKED");
    const locked = operation.kind === "worktreeLock";
    if (member.observation.locked === locked)
      fail(locked ? "WORKTREE_ALREADY_LOCKED" : "WORKTREE_NOT_LOCKED");
    await this.ports.beforeWrite(context);
    if (this.binding(context, await this.facts(context)) !== selection.facts)
      fail("STALE_WORKTREES");
    const before = await this.ports.target(context, saved.workspaceId, true);
    if (targetKey(before) !== targetKey(saved)) fail("STALE_WORKTREES");
    await this.admit(context, true);
    this.assertCurrent(context, [saved, before]);
    await this.ports.changeLock(context, before, locked);
    try {
      await this.verifyEffect(context, member, saved, locked);
    } catch {
      fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
    }
    this.selections.clear();
    // The service still awaits legacy invalidation and its final source snapshot.
    // Retain this private target guard until that delivery tail has drained.
    const assertCurrent = () => this.assertCurrent(context, [saved]);
    const finish = async () => {
      assertCurrent();
      await this.ports.validateTarget(context, saved, true);
      await this.ports.validateTargetSet(context, [saved], true);
      await this.admit(context, true);
      assertCurrent();
    };
    return Object.assign(finish, { assertCurrent });
  }
}
