import type {
  ToolApprovalRulesRequest,
  ToolApprovalRulesResult,
  ToolApprovalRulesSnapshot,
} from "@getpaseo/protocol/tool-approval-rules";
import { TOOL_APPROVAL_RULES_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import type { SessionOutboundMessage } from "../../../server/messages.js";
import { listExpiredPrompts, saveExpiredAsRule } from "./expired.js";
import { explainToolCall } from "./seam.js";
import { putToolRule, readToolRules, removeToolRule, TOOL_RULES_FILE } from "./store.js";

export interface ToolApprovalRulesSessionPorts {
  /** This computer's Amble home. The client never supplies or learns it. */
  home: string;
  /** Live owner authority, rechecked for every request. */
  canManage(): boolean;
  emit(message: SessionOutboundMessage): void;
}

function snapshot(home: string): ToolApprovalRulesSnapshot {
  const read = readToolRules(home);
  return {
    fileState: read.fileState,
    rules: read.entries.map(([rule, verb]) => ({ rule, verb })),
    expired: listExpiredPrompts(),
  };
}

/**
 * The `approval.rules.*` seam: reads, edits and dry-runs the same file the permission seam reads.
 * Owner only. A file this daemon could not read is never overwritten.
 */
export async function handleToolApprovalRulesRequest(
  request: ToolApprovalRulesRequest,
  ports: ToolApprovalRulesSessionPorts,
): Promise<void> {
  const fail = (code: string, error: string) =>
    ports.emit({
      type: "rpc_error",
      payload: { requestId: request.requestId, requestType: request.type, code, error },
    });
  if (!ports.canManage()) {
    fail(
      TOOL_APPROVAL_RULES_DIAGNOSTIC_CODES.DENIED,
      "Approval rules require owner access to this computer.",
    );
    return;
  }
  const { home } = ports;
  const op = request.operation;
  let result: ToolApprovalRulesResult;
  if (op.op === "list") {
    result = { op: "list", snapshot: snapshot(home) };
  } else if (op.op === "test") {
    result = { op: "test", result: explainToolCall(home, op.tool, op.args ?? {}) };
  } else if (op.op === "save_expired") {
    const saved = await saveExpiredAsRule(home, op.agentId, op.expiredRequestId);
    result = {
      op: "save_expired",
      status: saved.status,
      ...(saved.rule ? { rule: saved.rule } : {}),
      snapshot: snapshot(home),
    };
  } else {
    const outcome =
      op.op === "put"
        ? await putToolRule(home, op.rule, op.verb)
        : await removeToolRule(home, op.rule);
    if (!outcome.ok) {
      if (outcome.reason === "invalid") {
        fail(
          TOOL_APPROVAL_RULES_DIAGNOSTIC_CODES.INVALID,
          "A rule is a tool name or glob, optionally narrowed as tool(argument=glob).",
        );
      } else if (outcome.reason === "unreadable") {
        fail(
          TOOL_APPROVAL_RULES_DIAGNOSTIC_CODES.UNREADABLE,
          `Amble could not read ${TOOL_RULES_FILE} in this computer's Amble home. The file was not changed.`,
        );
      } else {
        fail(
          TOOL_APPROVAL_RULES_DIAGNOSTIC_CODES.SAVE_FAILED,
          "Amble could not save the approval rule. The previous file is unchanged.",
        );
      }
      return;
    }
    result = { op: op.op, snapshot: snapshot(home) };
  }
  ports.emit({
    type: "approval.rules.response",
    payload: { requestId: request.requestId, result },
  });
}
