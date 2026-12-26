import type { BotOwnerApprovalRow } from "@getpaseo/protocol/bot-owner-approvals";
import type { ConnectionActionKind } from "./connection-action-card-model";

/** Why a held connection action is waiting. Kinds in the always-ask list say so; the rest are settings. */
export function connectionWhyKey(kind: ConnectionActionKind | undefined): string {
  return `botsApprovalCard.why.${kind ?? "other"}`;
}

/** Why an owner approval is waiting. A row with no target widens what a Bot may do. */
export function ownerWhyKey(row: Pick<BotOwnerApprovalRow, "actionKind" | "target">): string {
  if (!row.target) return "botsApprovalCard.why.widen";
  if (row.actionKind && row.actionKind !== "other") return `botsApprovalCard.why.${row.actionKind}`;
  return "botsApprovalCard.why.rules";
}
