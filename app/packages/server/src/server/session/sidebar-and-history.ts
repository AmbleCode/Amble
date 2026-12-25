import { USAGE_HISTORY_READ_FAILED } from "@getpaseo/protocol/usage-history";
import { readComputerStats } from "../../features/diagnostics/computer-stats/index.js";
import { readReplyCosts } from "../../features/work-tracking/reply-costs/index.js";
import { readUsageHistorySummary } from "../../features/work-tracking/usage-history/index.js";
import type { SavedAgent } from "../../features/work-tracking/usage-history/server/agentDirectory.js";
import { runGitHistory } from "../../features/workspaces/git-history/index.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";

type Request = Extract<
  SessionInboundMessage,
  {
    type:
      | "daemon.get_computer_stats.request"
      | "daemon.get_reply_costs.request"
      | "usage.history.get.request"
      | "checkout.history.read.request"
      | "checkout.history.write.request";
  }
>;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Answers the sidebar's computer and cost rows and the Git history tab. */
export async function handleSidebarAndHistoryRequest(
  msg: Request,
  host: {
    paseoHome: string;
    /** Saved agents, so usage history can say which agent used what. */
    listAgents(): Promise<SavedAgent[]>;
    emit(message: SessionOutboundMessage): void;
    workspaceDirectories(): Promise<readonly string[]>;
  },
): Promise<void> {
  const { requestId } = msg;
  if (msg.type === "daemon.get_computer_stats.request") {
    try {
      host.emit({
        type: "daemon.get_computer_stats.response",
        payload: { requestId, stats: readComputerStats(), error: null },
      });
    } catch (error) {
      host.emit({
        type: "daemon.get_computer_stats.response",
        payload: { requestId, stats: null, error: errorText(error) },
      });
    }
    return;
  }
  if (msg.type === "daemon.get_reply_costs.request") {
    try {
      const summary = await readReplyCosts(host.paseoHome, msg.since);
      host.emit({
        type: "daemon.get_reply_costs.response",
        payload: { requestId, summary, error: null },
      });
    } catch (error) {
      host.emit({
        type: "daemon.get_reply_costs.response",
        payload: { requestId, summary: null, error: errorText(error) },
      });
    }
    return;
  }
  if (msg.type === "usage.history.get.request") {
    try {
      const summary = await readUsageHistorySummary(
        host.paseoHome,
        {
          since: msg.since,
          until: msg.until,
          resolution: msg.resolution,
          timeZone: msg.timeZone,
          ...(msg.refresh === undefined ? {} : { refresh: msg.refresh }),
        },
        () => host.listAgents(),
      );
      host.emit({
        type: "usage.history.get.response",
        payload: { requestId, summary, error: null },
      });
    } catch (error) {
      host.emit({
        type: "usage.history.get.response",
        payload: {
          requestId,
          summary: null,
          error: `${USAGE_HISTORY_READ_FAILED}: ${errorText(error)}`,
        },
      });
    }
    return;
  }
  const kind = msg.type === "checkout.history.read.request" ? "read" : "write";
  const type = `checkout.history.${kind}.response` as const;
  try {
    const output = await runGitHistory(
      { kind, cwd: msg.cwd, op: msg.op, input: msg.input },
      host.workspaceDirectories,
    );
    host.emit({ type, payload: { requestId, output, error: null } });
  } catch (error) {
    host.emit({ type, payload: { requestId, error: errorText(error) } });
  }
}
