import type {
  BotOwnerApprovalRow,
  BotOwnerApprovalsRequest,
  BotOwnerApprovalsResult,
} from "@getpaseo/protocol/bot-owner-approvals";
import { OwnerApprovalError, type OwnerApprovalService } from "./service.js";
import { readSpaceGrantPayload } from "../agent-tools/space-grant.js";

/**
 * Owner-session entry for ADR-0108. `ownerAllowed` is the session's own owner check; no agent
 * tool reaches this, so approval cannot come from the agent that prepared the change.
 *
 * COMPAT(botApprovalAnswers, ADR-0160): the business kind, offered answers and target reach only a
 * client that advertised `bot_approval_answers`, and `answer` is accepted only from one. A client
 * without it gets the existing Approve/Decline card and its answer is refused unexecuted.
 */
export function createBotsOwnerApprovalsRpc(service: OwnerApprovalService) {
  /** COMPAT(botSpaceGrantHold): which Bot and Spaces a `grant_space` row asks for. */
  function spaceGrant(payload: Readonly<Record<string, unknown>> | null) {
    const { dotId, spaceId, authorizeSpaceIds, fromSettings } = readSpaceGrantPayload(payload);
    return {
      botId: dotId,
      spaceIds: [...new Set([...(spaceId ? [spaceId] : []), ...authorizeSpaceIds])],
      fromSettings: fromSettings === true,
    };
  }
  async function list(capable: boolean, spaces: boolean): Promise<BotOwnerApprovalRow[]> {
    const wire = (record: Awaited<ReturnType<OwnerApprovalService["listPending"]>>[number]) => {
      const row: BotOwnerApprovalRow = {
        id: record.id,
        // COMPAT(botComputerPolicy): the host-internal preview kind keeps the existing wire value.
        kind:
          record.kind === "computer_action" ||
          record.kind === "computer_policy" ||
          record.kind === "computer_site"
            ? "grant_computer"
            : record.kind,
        targetBotId: record.targetBotId,
        summary: record.summary,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
        ...(capable && record.actionKind ? { actionKind: record.actionKind } : {}),
        ...(capable && record.answers ? { answers: [...record.answers] } : {}),
        ...(capable && record.target ? { target: record.target } : {}),
        ...(spaces && record.kind === "grant_space"
          ? { spaceGrant: spaceGrant(record.payload) }
          : {}),
      };
      return row;
    };
    return (await service.listPending()).map(wire);
  }
  async function run(
    access: { ownerAllowed(): boolean },
    request: BotOwnerApprovalsRequest,
    approvalAnswers: boolean,
    spaceGrants: boolean,
  ): Promise<BotOwnerApprovalsResult> {
    if (!access.ownerAllowed()) throw new OwnerApprovalError("OWNER_APPROVAL_DENIED");
    if (request.action === "list")
      return { approvals: await list(approvalAnswers, spaceGrants), outcome: null };
    if (request.answer !== undefined && !approvalAnswers)
      throw new OwnerApprovalError("OWNER_APPROVAL_DENIED");
    const outcome = await service.decide(request.approvalId, request.decision, request.answer);
    return {
      approvals: await list(approvalAnswers, spaceGrants),
      outcome: outcome === "approved" ? "approved" : "declined",
    };
  }
  return {
    async execute(
      access: { ownerAllowed(): boolean },
      request: BotOwnerApprovalsRequest,
      options?: { approvalAnswers?: boolean; spaceGrants?: boolean },
    ): Promise<BotOwnerApprovalsResult> {
      try {
        return await run(
          access,
          request,
          options?.approvalAnswers === true,
          options?.spaceGrants === true,
        );
      } catch (error) {
        // The session reports `BOT_<FEATURE>_<CODE>` errors to the client unchanged.
        if (error instanceof OwnerApprovalError)
          throw new Error(`BOT_${error.code}`, { cause: error });
        throw error;
      }
    },
  };
}
