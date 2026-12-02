import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { AgentManager } from "../../../server/agent/agent-manager.js";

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
}

/**
 * A commit target pins its revision. The checkout diff snapshot on this host carries no
 * per-file content revisions yet, so branch and uncommitted targets run without a pinned
 * source and the provider reviews the working tree it finds.
 */
async function readNativeReviewSource(
  _cwd: string,
  target: import("@getpaseo/protocol/native-review").NativeReviewTarget,
): Promise<import("@getpaseo/protocol/provider-workbench").NativeReviewSource | undefined> {
  if (target.type === "commit") return { revision: target.sha, branch: null, files: [] };
  return undefined;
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
      const source = await readNativeReviewSource(msg.cwd, msg.target);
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
