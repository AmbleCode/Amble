import { createHmac, randomBytes } from "node:crypto";
import type { GitToolsOperation, GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
import type { GitReplayPreview, GitReplayState } from "@getpaseo/protocol/git-replay";
import { readBoundedExplorerFile } from "../../../server/file-explorer/service.js";
import {
  ReplayPlans,
  type ReplayPlanPorts,
  type ValidatedReplayPlan,
  type ReplayEligibleCommit,
} from "./replay-plans.js";
import {
  ReplayJournal,
  type ReplayJournalRecord,
  type ReplayRepositoryIdentity,
} from "./replay-journal.js";
import {
  prepareReplayEditors,
  validateReplayEditorRuntime,
  type TrustedReplayEditorRuntime,
  type PreparedReplayEditors,
} from "./replay-editor.js";
import type { RepositoryReadContext } from "./repository-reads.js";
import { observeReplaySequencer, replayObservationDigest } from "./replay-observation.js";

export interface ReplayContext extends ReplayRepositoryIdentity {
  stateToken: string;
}
export interface ReplayRuntimePorts {
  home: string;
  signal: AbortSignal;
  maxBytes: number;
  authorize(context: ReplayContext, write: boolean): Promise<void>;
  authorizePath(context: ReplayContext, path: string, write: boolean): Promise<void>;
  snapshot(context: ReplayContext): Promise<GitToolsSnapshot>;
  git(
    context: ReplayContext,
    args: string[],
    options?: {
      write?: boolean;
      input?: string;
      env?: Readonly<NodeJS.ProcessEnv>;
      maxBytes?: number;
    },
  ): Promise<string>;
  trustedRuntime(): Promise<TrustedReplayEditorRuntime>;
  sanitizeMetadata(text: string): string;
  journal?: ReplayJournal;
}
type ReplayOperation = Extract<GitToolsOperation, { kind: `replay${string}` }>;
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_${code}`);
}
const actions: GitReplayState["allowedActions"] = [
  "start",
  "continue",
  "skip",
  "keep-empty",
  "edit-commit",
  "abort",
  "discard",
];
const activePhase = (phase: ReplayJournalRecord["phase"]) =>
  !["planned", "completed", "aborted"].includes(phase);
function requiredRecord(records: ReplayJournalRecord[], planId: string): ReplayJournalRecord {
  const record = records.find((item) => item.plan.planId === planId);
  if (!record) fail("PLAN_NOT_FOUND");
  return record;
}

/** Composes Git's sequencer and existing process/FS owners. Never resumes on load. */
export class ReplayRuntime {
  private readonly key = randomBytes(32);
  private readonly journal: ReplayJournal;
  private readonly planners = new Map<string, ReplayPlans>();
  private readonly emptyByPreview = new Map<string, Record<string, boolean>>();
  private readonly editors = new Set<PreparedReplayEditors>();
  constructor(private readonly ports: ReplayRuntimePorts) {
    this.journal = ports.journal ?? new ReplayJournal(ports.home);
  }
  async dispose() {
    for (const planner of this.planners.values()) planner.dispose();
    this.planners.clear();
    this.emptyByPreview.clear();
    await Promise.all([...this.editors].map((editor) => editor.dispose()));
    this.key.fill(0);
  }
  private sign(value: unknown) {
    return createHmac("sha256", this.key).update(JSON.stringify(value)).digest("hex");
  }
  private readContext(context: ReplayContext): RepositoryReadContext {
    return {
      workspaceId: context.workspaceId,
      cwd: context.cwd,
      sourceGeneration: context.stateToken,
    };
  }
  private bound<T>(value: T): T {
    if (Buffer.byteLength(JSON.stringify(value), "utf8") > this.ports.maxBytes)
      fail("OUTPUT_LIMIT");
    return value;
  }
  private async git(
    context: ReplayContext,
    args: string[],
    options: Parameters<ReplayRuntimePorts["git"]>[2] = {},
  ) {
    await this.ports.authorize(context, !!options.write);
    const result = await this.ports.git(context, args, options);
    await this.ports.authorize(context, !!options.write);
    return result;
  }
  private async runtime(context: ReplayContext): Promise<GitReplayState["runtime"]> {
    try {
      await this.ports.authorize(context, false);
      await validateReplayEditorRuntime(this.ports.trustedRuntime);
      const version = await this.git(context, ["--version"], { maxBytes: 4096 });
      const match = /git version (\d+)\.(\d+)/.exec(version);
      if (!match || Number(match[1]) < 2 || (Number(match[1]) === 2 && Number(match[2]) < 45))
        fail("REPLAY_GIT_VERSION_UNSUPPORTED");
      await this.ports.authorize(context, false);
      return { available: true, kind: process.versions.electron ? "electron" : "node" };
    } catch (error) {
      await this.ports.authorize(context, false);
      return {
        available: false,
        kind: "unavailable",
        reasonCode:
          error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)
            ? error.message
            : "GIT_TOOLS_EDITOR_UNAVAILABLE",
      };
    }
  }
  private planner(context: ReplayContext) {
    const binding = this.journal.binding(context);
    let planner = this.planners.get(binding);
    if (planner) return planner;
    const ports: ReplayPlanPorts = {
      maxResponseBytes: this.ports.maxBytes,
      authorize: async () => {
        await this.ports.authorize(context, false);
        return true;
      },
      authorizePath: async (_ctx, p) => {
        await this.ports.authorizePath(context, p, false);
        return true;
      },
      withRepositoryRead: async (_ctx, read) => read(),
      git: (_ctx, args, maxBytes) => this.git(context, args, { maxBytes }),
      sanitizeMetadata: this.ports.sanitizeMetadata,
      snapshot: async () => {
        const snapshot = await this.ports.snapshot(context);
        return {
          head: snapshot.head,
          branch: snapshot.branch,
          stateToken: snapshot.stateToken,
          commonIdentity: binding,
          dirty: snapshot.files.length > 0,
          inProgress: !!snapshot.inProgress,
          checkedOutElsewhere: !!snapshot.branches.find((branch) => branch.name === snapshot.branch)
            ?.checkedOutElsewhere,
        };
      },
    };
    planner = new ReplayPlans(ports);
    if (this.planners.size >= 32) {
      const first = this.planners.keys().next().value!;
      this.planners.get(first)!.dispose();
      this.planners.delete(first);
    }
    this.planners.set(binding, planner);
    return planner;
  }
  async preview(
    context: ReplayContext,
    query: { upstream: string; onto?: string; limit?: number },
  ): Promise<GitReplayPreview> {
    const preview = await this.planner(context).preview(this.readContext(context), query);
    const facts: Record<string, boolean> = {};
    for (const commit of preview.commits) {
      const changed = await this.git(
        context,
        ["diff-tree", "--root", "--no-commit-id", "--name-only", "-r", commit.oid, "--"],
        { maxBytes: this.ports.maxBytes },
      );
      facts[commit.oid] = !changed.trim();
    }
    if (this.emptyByPreview.size >= 32)
      this.emptyByPreview.delete(this.emptyByPreview.keys().next().value!);
    this.emptyByPreview.set(preview.previewId, facts);
    return this.bound<GitReplayPreview>({
      ...preview,
      commits: preview.commits.map((commit) => withEmptyFact(commit, facts)),
      runtime: await this.runtime(context),
      limits: { maxSteps: 200, maxEditorBytes: 65536 },
    });
  }
  private planRevision(record: ReplayJournalRecord) {
    return this.sign(record.plan);
  }
  private async marker(context: ReplayContext, name: string): Promise<string | null> {
    await this.ports.authorize(context, false);
    try {
      const bytes = await readBoundedExplorerFile(
        { root: context.gitDir, relativePath: name },
        65536,
      );
      await this.ports.authorize(context, false);
      return Buffer.from(bytes).toString("utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }
  private async sourcePaths(context: ReplayContext, plan: ValidatedReplayPlan) {
    const args = [
      ["diff", "--name-only", "--no-renames", "-z", plan.ontoOid, plan.originalHead, "--"],
      ...plan.steps.map((step) => [
        "diff-tree",
        "--root",
        "--no-commit-id",
        "--name-only",
        "--no-renames",
        "-r",
        "-z",
        step.oid,
        "--",
      ]),
    ];
    for (const command of args) {
      const paths = await this.git(context, command, { maxBytes: this.ports.maxBytes });
      for (const p of paths.split("\0").filter(Boolean))
        await this.ports.authorizePath(context, p, true);
    }
  }
  private async observation(
    context: ReplayContext,
    record: ReplayJournalRecord,
    snapshot: GitToolsSnapshot,
  ) {
    if (
      !activePhase(record.phase) ||
      !record.operationId ||
      !record.recovery ||
      record.recovery.oid !== record.plan.originalHead ||
      snapshot.inProgress !== "rebase"
    )
      fail("SEQUENCER_CHANGED");
    const original = (await this.marker(context, "rebase-merge/orig-head"))?.trim();
    const branch = (await this.marker(context, "rebase-merge/head-name"))?.trim();
    const onto = (await this.marker(context, "rebase-merge/onto"))?.trim();
    if (
      original !== record.plan.originalHead ||
      branch !== `refs/heads/${record.plan.branch}` ||
      onto !== record.plan.ontoOid
    )
      fail("SEQUENCER_CHANGED");
    if (!(await this.recoveryPresent(context, record))) fail("RECOVERY_REF_CHANGED");
    const done = await this.marker(context, "rebase-merge/done");
    const todo = await this.marker(context, "rebase-merge/git-rebase-todo");
    const stopped = await this.marker(context, "rebase-merge/stopped-sha");
    if (done === null || todo === null || stopped === null) fail("SEQUENCER_CHANGED");
    const sequencer = observeReplaySequencer(record.plan, done, todo, stopped);
    const expectedTree = (
      await this.git(context, ["rev-parse", "--verify", "HEAD^{tree}"], { maxBytes: 4096 })
    ).trim();
    const index = await this.git(context, ["ls-files", "--stage", "-z"], {
      maxBytes: this.ports.maxBytes,
    });
    return {
      ...sequencer,
      expectedTree,
      expectedIndexDigest: replayObservationDigest(index),
      head: snapshot.head,
    };
  }
  private async recoveryPresent(
    context: ReplayContext,
    record: ReplayJournalRecord,
  ): Promise<boolean> {
    if (!record.recovery) return false;
    try {
      return (
        (
          await this.git(context, ["rev-parse", "--verify", `refs/heads/${record.recovery.name}`], {
            maxBytes: 4096,
          })
        ).trim() === record.recovery.oid
      );
    } catch {
      await this.ports.authorize(context, false);
      return false;
    }
  }
  private matchesCheckpoint(
    record: ReplayJournalRecord,
    observation: Awaited<ReturnType<ReplayRuntime["observation"]>>,
  ) {
    return (
      record.observedHead === observation.head &&
      record.expectedTree === observation.expectedTree &&
      record.expectedIndexDigest === observation.expectedIndexDigest &&
      record.sequencerDigest === observation.sequencerDigest &&
      record.doneCount === observation.doneCount &&
      record.currentOid === observation.step.oid
    );
  }
  private async stoppedPaths(context: ReplayContext, sourceOid: string): Promise<Set<string>> {
    const paths = await this.git(
      context,
      [
        "diff-tree",
        "--root",
        "--no-commit-id",
        "--name-only",
        "--no-renames",
        "-r",
        "-z",
        sourceOid,
        "--",
      ],
      { maxBytes: this.ports.maxBytes },
    );
    return new Set(paths.split("\0").filter(Boolean));
  }
  private async authorizeStaged(context: ReplayContext, sourceOid: string) {
    const permitted = await this.stoppedPaths(context, sourceOid);
    const staged = await this.git(
      context,
      ["diff", "--cached", "--name-only", "--no-renames", "-z"],
      { maxBytes: this.ports.maxBytes },
    );
    for (const p of staged.split("\0").filter(Boolean)) {
      await this.ports.authorizePath(context, p, true);
      if (!permitted.has(p)) fail("UNRELATED_STAGED_PATH");
    }
    return permitted;
  }
  /** Only an admitted native stage/unstage mutation may advance the private index checkpoint. */
  async withAuthorizedIndexChange<T>(
    context: ReplayContext,
    paths: string[],
    mutate: () => Promise<T>,
  ): Promise<T> {
    await this.ports.authorize(context, true);
    const envelope = await this.journal.load(context);
    const snapshot = await this.ports.snapshot(context);
    const record = envelope.records
      .toReversed()
      .find((item) => activePhase(item.phase) && item.operationId && item.observedHead);
    if (!record || snapshot.inProgress !== "rebase") return mutate();
    // An unrelated ordinary sequencer does not belong to this historical journal.
    if ((await this.marker(context, "rebase-merge/orig-head"))?.trim() !== record.plan.originalHead)
      return mutate();
    const before = await this.observation(context, record, snapshot);
    if (!this.matchesCheckpoint(record, before)) fail("EXTERNAL_INDEX_CHANGE");
    const allowed = await this.authorizeStaged(context, before.step.oid);
    for (const p of paths) {
      await this.ports.authorizePath(context, p, true);
      if (!allowed.has(p)) fail("UNRELATED_STAGED_PATH");
    }
    await this.ports.authorize(context, true);
    if ((await this.ports.snapshot(context)).stateToken !== context.stateToken) fail("STALE_STATE");
    const result = await mutate();
    const after = await this.observation(context, record, await this.ports.snapshot(context));
    if (
      after.head !== before.head ||
      after.expectedTree !== before.expectedTree ||
      after.sequencerDigest !== before.sequencerDigest
    )
      fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
    await this.authorizeStaged(context, after.step.oid);
    record.expectedIndexDigest = after.expectedIndexDigest;
    await this.ports.authorize(context, true);
    try {
      await this.journal.save(context, envelope, envelope.sequence);
    } catch {
      fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
    }
    return result;
  }
  async ownsSequencer(context: ReplayContext): Promise<boolean> {
    const envelope = await this.journal.load(context);
    const snapshot = await this.ports.snapshot(context);
    for (const record of envelope.records) {
      if (!activePhase(record.phase)) continue;
      try {
        const observation = await this.observation(context, record, snapshot);
        if (this.matchesCheckpoint(record, observation)) {
          await this.authorizeStaged(context, observation.step.oid);
          return true;
        }
      } catch {
        await this.ports.authorize(context, false);
      }
    }
    return false;
  }
  async inspect(context: ReplayContext, planId?: string): Promise<GitReplayState> {
    await this.ports.authorize(context, false);
    const envelope = await this.journal.load(context);
    await this.ports.authorize(context, false);
    const [snapshotRead, runtimeRead] = await Promise.allSettled([
      this.ports.snapshot(context),
      this.runtime(context),
    ]);
    // Neither admitted read outlives a failed inspection.
    if (snapshotRead.status === "rejected") throw snapshotRead.reason;
    if (runtimeRead.status === "rejected") throw runtimeRead.reason;
    const snapshot = snapshotRead.value;
    const record = inspectedRecord(envelope.records, planId);
    const runtime = runtimeRead.value;
    let phase: GitReplayState["phase"] = "none";
    if (record) phase = this.publicPhase(record.phase);
    else if (snapshot.inProgress) phase = "unmanaged";
    let currentCommit: GitReplayState["currentCommit"];
    let editMessage: GitReplayState["editMessage"];
    let empty: GitReplayState["empty"];
    let remainingSteps: number | undefined;
    let validSequencer = false;
    const inspectPhase = async (): Promise<void> => {
      if (record && snapshot.inProgress === "rebase" && activePhase(record.phase)) {
        try {
          const observed = await this.observation(context, record, snapshot);
          if (!this.matchesCheckpoint(record, observed)) fail("EXTERNAL_INDEX_CHANGE");
          await this.authorizeStaged(context, observed.step.oid);
          validSequencer = true;
          const step = observed.step;
          remainingSteps = observed.remainingSteps;
          currentCommit = {
            commitId: step.commitId,
            oid: step.oid,
            summary: this.ports.sanitizeMetadata(
              (
                await this.git(
                  context,
                  ["show", "--no-show-signature", "-s", "--format=%s", step.oid, "--"],
                  { maxBytes: 8192 },
                )
              ).trim(),
            ),
            originallyEmpty: record.emptyFacts[step.oid] ?? false,
          };
          const classifyPause = async (): Promise<void> => {
            if (snapshot.files.some((file) => file.conflict)) phase = "conflicts";
            else if (await this.marker(context, "rebase-merge/amend")) {
              phase = "edit";
              const message = await this.git(
                context,
                ["show", "--no-show-signature", "-s", "--format=%B", "HEAD", "--"],
                { maxBytes: 65536 },
              );
              const [summary, ...body] = message.trimEnd().split("\n");
              editMessage = { summary: summary ?? "", body: body.join("\n").replace(/^\n/, "") };
            } else if (record.lastAction === "keep-empty-created") phase = "awaiting-continue";
            else if (
              !(
                await this.git(context, ["diff", "--cached", "--name-only", "-z"], {
                  maxBytes: this.ports.maxBytes,
                })
              ).length
            ) {
              phase = "empty";
              empty = {
                reason: record.emptyFacts[step.oid] ? "originally-empty" : "became-empty",
                commitId: step.commitId,
              };
            } else phase = "awaiting-continue";
          };
          await classifyPause();
        } catch {
          await this.ports.authorize(context, false);
          phase = "external-change";
          validSequencer = false;
          currentCommit = undefined;
          editMessage = undefined;
          empty = undefined;
          remainingSteps = undefined;
        }
      } else if (snapshot.inProgress) phase = "unmanaged";
      else if (
        record &&
        [
          "applying",
          "rewrite-intent",
          "conflicts",
          "edit",
          "empty",
          "awaiting-continue",
          "interrupted",
        ].includes(record.phase)
      )
        phase = "interrupted";
    };
    await inspectPhase();
    if (
      record &&
      phase === "planned" &&
      (snapshot.head !== record.plan.originalHead || snapshot.branch !== record.plan.branch)
    )
      phase = "external-change";
    const allowed: GitReplayState["allowedActions"] = [];
    const selectActions = (): void => {
      if (record) {
        if (["planned", "completed", "aborted"].includes(phase)) allowed.push("discard");
        if (
          phase === "planned" &&
          runtime.available &&
          !snapshot.files.length &&
          !snapshot.inProgress
        )
          allowed.push("start");
        if (validSequencer && phase !== "external-change") {
          allowed.push("abort");
          if (runtime.available) {
            if (phase === "conflicts" || phase === "empty") allowed.push("skip");
            if (phase === "empty") allowed.push("keep-empty");
            if (phase === "edit") allowed.push("edit-commit");
            if ((phase === "edit" && snapshot.stagedCount === 0) || phase === "awaiting-continue")
              allowed.push("continue");
          }
        }
      }
    };
    selectActions();
    const publicPlan = record
      ? {
          planId: record.plan.planId,
          revision: this.planRevision(record),
          branch: record.plan.branch,
          originalHead: record.plan.originalHead,
          upstreamOid: record.plan.upstreamOid,
          ontoOid: record.plan.ontoOid,
          steps: record.plan.steps,
          savedAtMs: record.savedAtMs,
          phase,
        }
      : undefined;
    const operationRevision =
      validSequencer && record?.operationId
        ? this.sign([
            envelope.sequence,
            record,
            snapshot.stateToken,
            phase,
            currentCommit,
            remainingSteps,
          ])
        : undefined;
    const recovery =
      record && (await this.recoveryPresent(context, record)) ? record.recovery : undefined;
    const result: GitReplayState = {
      workspaceId: context.workspaceId,
      managed: snapshot.inProgress ? validSequencer : !!record,
      phase,
      operation: snapshot.inProgress ?? null,
      head: snapshot.head,
      plan: publicPlan,
      operationId: validSequencer ? record?.operationId : undefined,
      operationRevision,
      currentCommit,
      remainingSteps,
      recovery,
      editMessage,
      empty,
      allowedActions: allowed,
      blockedActions: actions
        .filter((action) => !allowed.includes(action))
        .map((action) => ({
          action,
          reasonCode: blockedReason(runtime.available, action, phase),
        })),
      runtime,
      savedPlans: envelope.records.map((item) => ({
        planId: item.plan.planId,
        revision: this.planRevision(item),
        branch: item.plan.branch,
        originalHead: item.plan.originalHead,
        upstreamOid: item.plan.upstreamOid,
        ontoOid: item.plan.ontoOid,
        savedAtMs: item.savedAtMs,
        phase: this.publicPhase(item.phase),
      })),
      retention: { maxPlans: 32, maxJournalBytes: 1048576, clearRequired: true },
    };
    await this.ports.authorize(context, false);
    return this.bound(result);
  }
  private publicPhase(phase: ReplayJournalRecord["phase"]): GitReplayState["phase"] {
    if (phase === "ref-intent" || phase === "ref-created") return "unknown-result";
    if (phase === "rewrite-intent") return "interrupted";
    return phase;
  }
  private async prepare(context: ReplayContext, record: ReplayJournalRecord) {
    const plan = { ...record.plan, revision: this.planRevision(record) };
    const messageSources = new Set<string>();
    const stoppedIndex = plan.steps.findIndex((step) => step.oid === record.currentOid);
    const stopped = plan.steps[stoppedIndex];
    if (stopped?.kind === "pick" || stopped?.kind === "edit") messageSources.add(stopped.oid);
    if (stopped?.kind === "fixup")
      for (let index = stoppedIndex - 1; index >= 0; index--) {
        const step = plan.steps[index]!;
        if (step.kind === "fixup" || step.kind === "drop") continue;
        if (step.kind === "pick") messageSources.add(step.oid);
        break;
      }
    const editors = await prepareReplayEditors(
      {
        authorize: async () => {
          await this.ports.authorize(context, true);
          return true;
        },
        resolvePlan: async (_ctx, id, revision) =>
          id === plan.planId && revision === plan.revision ? plan : null,
        resolveOriginalMessage: async (_ctx, sourceOid) => {
          if (!messageSources.has(sourceOid)) return null;
          const commit = await this.git(context, ["cat-file", "commit", sourceOid], {
            maxBytes: 65536,
          });
          const separator = commit.indexOf("\n\n");
          if (separator < 0 || commit.includes("\0") || commit.includes("\ufffd"))
            fail("INVALID_READ_RESULT");
          return commit.slice(separator + 2);
        },
        registeredMetadata: async () => ({ gitDir: context.gitDir, commonGitDir: context.common }),
        assertRegisteredMetadata: async () => {
          await this.ports.authorize(context, true);
        },
        privateRoot: this.ports.home,
        trustedRuntime: this.ports.trustedRuntime,
        signal: this.ports.signal,
      },
      this.readContext(context),
      { planId: plan.planId, revision: plan.revision },
    );
    this.editors.add(editors);
    return editors;
  }
  async execute(context: ReplayContext, operation: ReplayOperation): Promise<GitReplayState> {
    await this.ports.authorize(context, true);
    let envelope = await this.journal.load(context);
    if (operation.kind === "replayPlanSave") {
      const plan = await this.planner(context).validate(this.readContext(context), operation);
      if (Buffer.byteLength(JSON.stringify(plan)) > 65536) fail("PLAN_LIMIT");
      envelope.records.push(
        this.journal.newRecord(plan, this.emptyByPreview.get(plan.previewId) ?? {}),
      );
      await this.ports.authorize(context, true);
      await this.journal.save(context, envelope, envelope.sequence);
      return this.inspect(context, plan.planId);
    }
    let record = requiredRecord(envelope.records, operation.planId);
    const state = await this.inspect(context, operation.planId);
    assertOperationState(state, operation);
    if (operation.kind === "replayDiscard") {
      envelope.records = envelope.records.filter((item) => item !== record);
      await this.ports.authorize(context, true);
      await this.journal.save(context, envelope, envelope.sequence);
      return this.inspect(context);
    }
    // Each checkpoint replaces parsed objects; always reacquire the current record.
    const checkpoint = async () => {
      await this.ports.authorize(context, true);
      envelope = await this.journal.save(context, envelope, envelope.sequence);
      record = requiredRecord(envelope.records, operation.planId);
    };
    await this.sourcePaths(context, record.plan);
    if (operation.kind !== "replayStart") {
      const observed = await this.observation(context, record, await this.ports.snapshot(context));
      if (!this.matchesCheckpoint(record, observed)) fail("EXTERNAL_INDEX_CHANGE");
      await this.authorizeStaged(context, observed.step.oid);
    }
    const before = await this.ports.snapshot(context);
    if (before.stateToken !== context.stateToken) fail("STALE_STATE");
    let editors: PreparedReplayEditors | undefined;
    let mutationAttempted = false;
    try {
      if (operation.kind !== "replayAbort") {
        const runtime = await this.runtime(context);
        if (!runtime.available) fail("EDITOR_UNAVAILABLE");
        editors = await this.prepare(context, record);
        await editors.environment();
      }
      if ((await this.ports.snapshot(context)).stateToken !== context.stateToken)
        fail("STALE_STATE");
      const checkpointStart = async (): Promise<void> => {
        if (operation.kind === "replayStart") {
          record.operationId = randomBytes(16).toString("hex");
          record.recovery = {
            name: `amble-recovery/replay-${record.operationId}`,
            oid: record.plan.originalHead,
          };
          record.phase = "ref-intent";
          record.lastAction = "start";
          await checkpoint();
          try {
            mutationAttempted = true;
            await this.git(
              context,
              [
                "update-ref",
                `refs/heads/${record.recovery!.name}`,
                record.plan.originalHead,
                "0".repeat(record.plan.originalHead.length),
              ],
              { write: true },
            );
          } catch {
            record.phase = "unknown-result";
            await checkpoint();
            fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
          }
          const created = (
            await this.git(
              context,
              ["rev-parse", "--verify", `refs/heads/${record.recovery!.name}`],
              { maxBytes: 4096 },
            )
          ).trim();
          if (created !== record.plan.originalHead) {
            record.phase = "unknown-result";
            await checkpoint();
            fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
          }
          record.phase = "ref-created";
          await checkpoint();
          record.phase = "rewrite-intent";
          await checkpoint();
        } else {
          record.phase = "applying";
          if (record.lastAction !== "keep-empty-created") record.lastAction = operation.kind;
          await checkpoint();
        }
      };
      await checkpointStart();
      let error: unknown;
      let sequencerAttempted = false;
      try {
        const runSequencer = async (): Promise<void> => {
          if (operation.kind === "replayStart") {
            const pinned = await this.ports.snapshot(context);
            if (
              pinned.head !== record.plan.originalHead ||
              pinned.branch !== record.plan.branch ||
              pinned.files.length ||
              pinned.inProgress
            )
              fail("STALE_STATE");
          } else {
            const pinned = await this.ports.snapshot(context);
            if (pinned.stateToken !== context.stateToken) fail("STALE_STATE");
            const observation = await this.observation(context, record, pinned);
            if (!this.matchesCheckpoint(record, observation)) fail("EXTERNAL_INDEX_CHANGE");
            await this.authorizeStaged(context, observation.step.oid);
          }
          if (operation.kind === "replayEditCommit") {
            sequencerAttempted = true;
            mutationAttempted = true;
            await this.git(context, ["commit", "--amend", "--file=-"], {
              write: true,
              input: operation.summary + (operation.body ? "\n\n" + operation.body : "") + "\n",
            });
          } else if (operation.kind === "replayAbort") {
            sequencerAttempted = true;
            mutationAttempted = true;
            await this.git(context, ["rebase", "--abort"], { write: true });
          } else {
            if (operation.kind === "replayKeepEmpty") {
              sequencerAttempted = true;
              mutationAttempted = true;
              await this.git(context, ["commit", "--allow-empty", "-C", state.currentCommit!.oid], {
                write: true,
              });
              const created = await this.observation(
                context,
                record,
                await this.ports.snapshot(context),
              );
              record.observedHead = created.head;
              record.expectedTree = created.expectedTree;
              record.expectedIndexDigest = created.expectedIndexDigest;
              record.lastAction = "keep-empty-created";
              await checkpoint();
            }
            const args =
              operation.kind === "replayStart"
                ? [
                    "rebase",
                    "--interactive",
                    "--no-autosquash",
                    "--no-update-refs",
                    "--no-autostash",
                    "--keep-empty",
                    "--empty=stop",
                    "--reapply-cherry-picks",
                    "--onto",
                    record.plan.ontoOid,
                    record.plan.upstreamOid,
                  ]
                : ["rebase", operation.kind === "replaySkip" ? "--skip" : "--continue"];
            const env = await editors!.environment();
            sequencerAttempted = true;
            mutationAttempted = true;
            await this.git(context, args, { write: true, env });
          }
        };
        await runSequencer();
      } catch (caught) {
        if (!sequencerAttempted) throw caught;
        error = caught;
      }
      const after = await this.ports.snapshot(context);
      record.observedHead = after.head;
      const checkpointPause = async (): Promise<boolean> => {
        if (after.inProgress === "rebase") {
          const original = (await this.marker(context, "rebase-merge/orig-head"))?.trim();
          if (original !== record.plan.originalHead) {
            record.phase = "external-change";
            await checkpoint();
            fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
          }
          // Capture only immediately after our awaited Git mutation, never from an inspect request.
          const paused = await this.observation(context, record, after);
          await this.authorizeStaged(context, paused.step.oid);
          record.currentOid = paused.step.oid;
          record.expectedTree = paused.expectedTree;
          record.expectedIndexDigest = paused.expectedIndexDigest;
          record.sequencerDigest = paused.sequencerDigest;
          record.doneCount = paused.doneCount;
          if (
            record.lastAction === "keep-empty-created" &&
            paused.step.oid !== state.currentCommit?.oid
          )
            record.lastAction = "paused";
          record.phase = "interrupted";
          await checkpoint();
          const observed = await this.inspect(
            { ...context, stateToken: after.stateToken },
            record.plan.planId,
          );
          if (
            observed.phase === "conflicts" ||
            observed.phase === "edit" ||
            observed.phase === "empty" ||
            observed.phase === "awaiting-continue"
          ) {
            record.phase = observed.phase;
            await checkpoint();
            if (error && observed.phase !== "conflicts" && observed.phase !== "empty")
              fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
            return true;
          }
        }
        return false;
      };
      if (await checkpointPause())
        return this.inspect({ ...context, stateToken: after.stateToken }, record.plan.planId);
      if (error) {
        record.phase = "unknown-result";
        await checkpoint();
        fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
      }
      const selectTerminalPhase = (): void => {
        if (
          operation.kind === "replayAbort" &&
          after.head === record.plan.originalHead &&
          after.branch === record.plan.branch &&
          !after.inProgress
        )
          record.phase = "aborted";
        else if (
          operation.kind !== "replayEditCommit" &&
          after.branch === record.plan.branch &&
          !after.inProgress
        )
          record.phase = "completed";
        else record.phase = "interrupted";
      };
      selectTerminalPhase();
      await checkpoint();
      return this.inspect({ ...context, stateToken: after.stateToken }, record.plan.planId);
    } catch (error) {
      if (
        mutationAttempted &&
        !(error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message))
      )
        fail("RESULT_UNKNOWN_REFRESH_REQUIRED");
      throw error;
    } finally {
      if (editors) {
        await editors.dispose();
        this.editors.delete(editors);
      }
    }
  }
}

function withEmptyFact(commit: ReplayEligibleCommit, facts: Record<string, boolean>) {
  return { ...commit, originallyEmpty: facts[commit.oid] ?? false };
}

function blockedReason(
  available: boolean,
  action: GitReplayState["allowedActions"][number],
  phase: GitReplayState["phase"],
): GitReplayState["blockedActions"][number]["reasonCode"] {
  if (!available && action !== "abort" && action !== "discard") return "RUNTIME_UNAVAILABLE";
  if (phase === "external-change") return "EXTERNAL_CHANGE";
  return "ACTION_NOT_AVAILABLE";
}

function inspectedRecord(
  records: ReplayJournalRecord[],
  planId?: string,
): ReplayJournalRecord | undefined {
  const record = planId
    ? records.find((item) => item.plan.planId === planId)
    : (records.toReversed().find((item) => activePhase(item.phase)) ?? records.at(-1));
  if (planId && !record) fail("PLAN_NOT_FOUND");
  return record;
}

function assertOperationState(
  state: GitReplayState,
  operation: Exclude<ReplayOperation, { kind: "replayPlanSave" }>,
): void {
  if (state.plan?.revision !== operation.revision) fail("STALE_PLAN");
  const action = (
    {
      replayStart: "start",
      replayContinue: "continue",
      replaySkip: "skip",
      replayKeepEmpty: "keep-empty",
      replayEditCommit: "edit-commit",
      replayAbort: "abort",
      replayDiscard: "discard",
    } as const
  )[operation.kind];
  if (!state.allowedActions.includes(action)) fail("REPLAY_ACTION_UNAVAILABLE");
  if (
    "operationId" in operation &&
    (state.operationId !== operation.operationId ||
      state.operationRevision !== operation.operationRevision)
  )
    fail("STALE_OPERATION");
  if ("commitId" in operation && state.currentCommit?.commitId !== operation.commitId)
    fail("STALE_OPERATION");
}
