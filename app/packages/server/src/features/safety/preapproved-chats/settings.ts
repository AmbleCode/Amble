import type {
  PreapprovedChatRequest,
  PreapprovedReport,
} from "@getpaseo/protocol/preapproved-chats";
import type { SessionOutboundMessage } from "../../../server/messages.js";

export interface PreapprovedChatPorts {
  /** The report, or null when no such chat exists. */
  report(agentId: string): PreapprovedReport | null;
  /** Turns the mode on or off; `refused` says why it could not turn on. */
  set(
    agentId: string,
    enabled: boolean,
  ): Promise<{
    report: PreapprovedReport;
    refused?: "mode_too_open" | "unknown_chat";
  }>;
  emit(message: SessionOutboundMessage): void;
}

/**
 * The `approval.preapproved.*` seam: reads or changes one chat's pre-approved-only mode. Turning it
 * on needs a permission mode that asks first, because a mode that never asks has nothing to refuse.
 */
export async function handlePreapprovedChatRequest(
  request: PreapprovedChatRequest,
  ports: PreapprovedChatPorts,
): Promise<void> {
  const op = request.operation;
  if (op.op === "get") {
    const report = ports.report(op.agentId);
    if (!report) {
      ports.emit({
        type: "rpc_error",
        payload: {
          requestId: request.requestId,
          requestType: request.type,
          code: "PREAPPROVED_CHAT_UNKNOWN",
          error: "That chat does not exist on this computer.",
        },
      });
      return;
    }
    ports.emit({
      type: "approval.preapproved.response",
      payload: { requestId: request.requestId, report },
    });
    return;
  }
  const { report, refused } = await ports.set(op.agentId, op.enabled);
  ports.emit({
    type: "approval.preapproved.response",
    payload: { requestId: request.requestId, report, ...(refused ? { refused } : {}) },
  });
}
