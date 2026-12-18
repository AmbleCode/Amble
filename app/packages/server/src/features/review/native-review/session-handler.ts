import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { NativeReviewTarget } from "@getpaseo/protocol/native-review";
import {
  NativeReviewSourceSchema,
  type NativeReviewSource,
} from "@getpaseo/protocol/provider-workbench";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type {
  CheckoutDiffCompareInput,
  CheckoutDiffSnapshotPayload,
} from "../../../server/checkout-diff-manager.js";

/** What the native-review request needs from its Session. */
export interface NativeReviewSessionContext {
  isCleanedUp(): boolean;
  allowsWorkspaceWrite(): boolean;
  /** Throws when this sender may not start provider work in a chat on `provider` now. */
  assertTurnAllowed(provider: string): void;
  /** The requesting Session; review claims are bound to this exact object. */
  actor(): object;
  agentManager(): Pick<AgentManager, "getAgent" | "inspectNativeReview" | "startNativeReview">;
  emit(message: SessionOutboundMessage): void;
  readDiff(cwd: string, compare: CheckoutDiffCompareInput): Promise<CheckoutDiffSnapshotPayload>;
  isRepositoryRoot(cwd: string): Promise<boolean>;
}

/** The diff reader takes full refs only; the review target is a short local or remote name. */
async function readTargetDiff(
  ctx: NativeReviewSessionContext,
  cwd: string,
  target: Exclude<NativeReviewTarget, { type: "commit" }>,
): Promise<CheckoutDiffSnapshotPayload> {
  if (target.type === "uncommittedChanges") return ctx.readDiff(cwd, { mode: "uncommitted" });
  const local = await ctx.readDiff(cwd, {
    mode: "base",
    comparisonBaseRef: `refs/heads/${target.branch}`,
  });
  if (!local.error) return local;
  return ctx.readDiff(cwd, { mode: "base", comparisonBaseRef: `refs/remotes/${target.branch}` });
}

/**
 * Records what a review looked at, so its findings can later be matched against the current diff
 * before they are opened or added to a draft. A commit target pins its revision. Branch and
 * uncommitted targets pin the same diff identity the app reads; without one (binary files, a
 * workspace below the repository root, a failed read) the review runs without a source.
 */
async function readNativeReviewSource(
  ctx: NativeReviewSessionContext,
  cwd: string,
  target: NativeReviewTarget,
): Promise<NativeReviewSource | undefined> {
  if (target.type === "commit") return { revision: target.sha, branch: null, files: [] };
  try {
    // Diff paths are relative to the repository root; findings are relative to the workspace.
    if (!(await ctx.isRepositoryRoot(cwd))) return undefined;
    const snapshot = await readTargetDiff(ctx, cwd, target);
    if (snapshot.error || !snapshot.reviewContext) return undefined;
    const source = NativeReviewSourceSchema.safeParse({
      revision: snapshot.reviewContext.revision,
      branch: snapshot.reviewContext.branch,
      files: snapshot.files.map((file) => ({ path: file.path, revision: file.contentRevision })),
    });
    return source.success ? source.data : undefined;
  } catch {
    return undefined;
  }
}

export async function handleNativeReviewRequest(
  ctx: NativeReviewSessionContext,
  msg: Extract<SessionInboundMessage, { type: "agent.native_review.request" }>,
): Promise<void> {
  let token: string | null = null,
    turnId: string | null = null,
    error: string | null = null;
  const assertCurrent = () => {
    if (ctx.isCleanedUp() || !ctx.allowsWorkspaceWrite())
      throw new Error("NATIVE_REVIEW_ACCESS_DENIED");
    const agent = ctx.agentManager().getAgent(msg.agentId);
    if (!agent || agent.workspaceId !== msg.workspaceId || agent.cwd !== msg.cwd || agent.internal)
      throw new Error("NATIVE_REVIEW_SCOPE_CHANGED");
    try {
      ctx.assertTurnAllowed(agent.config.provider);
    } catch (cause) {
      throw new Error("NATIVE_REVIEW_ACCESS_DENIED", { cause });
    }
  };
  try {
    assertCurrent();
    if (msg.action === "inspect") {
      if (msg.target || msg.token) throw new Error("NATIVE_REVIEW_TARGET_INVALID");
      token = await ctx.agentManager().inspectNativeReview(msg.agentId, ctx.actor(), assertCurrent);
      assertCurrent();
    } else {
      if (!msg.target || !msg.token) throw new Error("NATIVE_REVIEW_TARGET_INVALID");
      const source = await readNativeReviewSource(ctx, msg.cwd, msg.target);
      assertCurrent();
      turnId = await ctx.agentManager().startNativeReview({
        agentId: msg.agentId,
        actor: ctx.actor(),
        token: msg.token,
        target: msg.target,
        source,
        assertCanRun: assertCurrent,
        assertAdmissionCurrent: async () => assertCurrent(),
      });
      assertCurrent();
    }
  } catch (failure) {
    token = null;
    turnId = null;
    const code = failure instanceof Error ? failure.message : "";
    error = /^NATIVE_REVIEW_[A-Z_]+$/.test(code) ? code : "NATIVE_REVIEW_UNAVAILABLE";
  }
  ctx.emit({
    type: "agent.native_review.response",
    payload: {
      requestId: msg.requestId,
      agentId: msg.agentId,
      supported: Boolean(token || turnId),
      token,
      turnId,
      error,
    },
  });
}
