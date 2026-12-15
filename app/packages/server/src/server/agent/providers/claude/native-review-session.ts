import { randomUUID } from "node:crypto";
import type { Query } from "@anthropic-ai/claude-agent-sdk";
import { withTimeout } from "../../../../utils/promise-timeout.js";
import type { AgentRunOptions } from "../../agent-sdk-types.js";

type NativeReviewRequest = NonNullable<AgentRunOptions["nativeReview"]>;

/** What the Claude session exposes so Amble can run Claude's own /code-review. */
export interface ClaudeNativeReviewHost {
  query(): Query | null;
  sessionId(): string | null;
  closed(): boolean;
  historyOnly(): boolean;
  idleRuntimeBusy(): boolean;
  pendingPermissionCount(): number;
  remoteOrManaged(): boolean;
  /** Reported engine version and tools, when the runtime has been inspected. */
  inspection(
    sessionId: string,
  ): { engineVersion?: string; reportedTools?: readonly string[] } | undefined;
  /** Starts collecting findings for the review and tells subscribers. */
  beginFindings(sessionId: string, request: NativeReviewRequest): void;
}

/** Binds a review request to the live Claude runtime and builds the native prompt. */
export class ClaudeNativeReview {
  private runtime: { query: Query; sessionId: string; key: string } | undefined;

  constructor(private readonly host: ClaudeNativeReviewHost) {}

  async prepare(review: NativeReviewRequest, options: AgentRunOptions): Promise<string> {
    const binding = await this.inspect();
    if (
      !binding ||
      binding.runtimeKey !== review.runtimeKey ||
      binding.sessionId !== review.sessionId
    ) {
      throw new Error("NATIVE_REVIEW_REFRESH_REQUIRED");
    }
    // Native /code-review without a target also includes commits ahead of upstream.
    // It cannot promise an uncommitted-only scope; retain that honest native boundary.
    if (review.target.type === "uncommittedChanges") {
      throw new Error("NATIVE_REVIEW_TARGET_UNSUPPORTED");
    }
    options.assertCanRun?.();
    const target =
      review.target.type === "commit"
        ? `${review.target.sha}^..${review.target.sha}`
        : `${review.target.branch}...HEAD`;
    this.host.beginFindings(binding.sessionId, review);
    return `/code-review ${target}`;
  }

  async inspect(): Promise<{ sessionId: string; runtimeKey: string } | null> {
    const host = this.host;
    const query = host.query();
    const sessionId = host.sessionId();
    if (
      !query ||
      !sessionId ||
      host.closed() ||
      host.historyOnly() ||
      host.idleRuntimeBusy() ||
      host.pendingPermissionCount() > 0 ||
      host.remoteOrManaged()
    ) {
      return null;
    }
    if (!this.hasReportSupport(sessionId)) return null;
    const commands = await withTimeout(
      query.supportedCommands(),
      2_000,
      "NATIVE_REVIEW_CAPABILITY_UNKNOWN",
    );
    if (
      host.query() !== query ||
      host.sessionId() !== sessionId ||
      host.closed() ||
      host.idleRuntimeBusy() ||
      !commands.some((command) => command.name === "code-review")
    ) {
      return null;
    }
    if (this.runtime?.query !== query || this.runtime.sessionId !== sessionId) {
      this.runtime = { query, sessionId, key: randomUUID() };
    }
    return { sessionId, runtimeKey: this.runtime.key };
  }

  private hasReportSupport(sessionId: string): boolean {
    const report = this.host.inspection(sessionId);
    const version = report?.engineVersion?.split(".").map(Number);
    return !(
      !version ||
      version[0] !== 2 ||
      version[1] < 1 ||
      (version[1] === 1 && version[2] < 218) ||
      !report?.reportedTools?.includes("ReportFindings")
    );
  }
}
