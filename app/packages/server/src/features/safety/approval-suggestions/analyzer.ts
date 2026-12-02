import { createHash } from "node:crypto";
import type { AgentPermissionRequest } from "../../../server/agent/agent-sdk-types.js";
import {
  ReadCommandSchema,
  RECEIPT_TTL_MS,
  PROPOSAL_TTL_MS,
  type ApprovalProposal,
  type DecisionReceipt,
  type ReadCommand,
} from "./contracts.js";

export function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function eligibleCommand(request: AgentPermissionRequest): ReadCommand | null {
  if (request.provider !== "claude" || request.kind !== "tool" || request.name !== "Bash")
    return null;
  const command = request.input?.command;
  if (typeof command !== "string" || command.length > 128 || /[^\x20-\x7e\t]/.test(command))
    return null;
  // Extra environment/input overrides cannot become permission-rule evidence.
  if (
    Object.keys(request.input ?? {}).some(
      (key) => !["command", "description", "timeout"].includes(key),
    )
  )
    return null;
  const parsed = ReadCommandSchema.safeParse(command.trim().replace(/[ \t]+/g, " "));
  return parsed.success ? parsed.data : null;
}

/** Pure: no provider calls, timestamps from history, or input-derived rule fragments. */
export function analyzeApprovalReceipts(
  receipts: readonly DecisionReceipt[],
  projectKey: string,
  now: number,
): ApprovalProposal[] {
  const valid = receipts.filter((receipt) => {
    return (
      receipt.projectKey === projectKey &&
      receipt.at <= now &&
      receipt.at > now - RECEIPT_TTL_MS &&
      receipt.command !== null &&
      receipt.provider === "claude" &&
      receipt.tool === "Bash"
    );
  });
  const proposals: ApprovalProposal[] = [];
  for (const command of ReadCommandSchema.options) {
    const matching = valid.filter((receipt) => receipt.command === command);
    // A denial is negative evidence even when a later request was approved.
    if (matching.some((receipt) => receipt.behavior === "deny")) continue;
    const sources = new Map<string, DecisionReceipt>();
    const nativeSources = new Set<string>();
    const ids = new Set<string>();
    for (const receipt of matching) {
      if (receipt.actor !== "owner" || !receipt.independentSource) continue;
      if (ids.has(receipt.id)) continue;
      const previous = sources.get(receipt.sourceKey);
      if (previous) continue;
      if (nativeSources.has(receipt.nativeSourceKey)) continue;
      sources.set(receipt.sourceKey, receipt);
      nativeSources.add(receipt.nativeSourceKey);
      ids.add(receipt.id);
    }
    if (sources.size < 3) continue;
    const evidence = [...sources.values()].sort((a, b) => a.id.localeCompare(b.id));
    const expiresAt = Math.min(
      ...evidence.map((receipt) => receipt.at + RECEIPT_TTL_MS),
      Math.max(...evidence.map((receipt) => receipt.at)) + PROPOSAL_TTL_MS,
    );
    if (expiresAt <= now) continue;
    proposals.push({
      id: digest(JSON.stringify([projectKey, command, evidence.map((receipt) => receipt.id)])),
      provider: "claude",
      tool: "Bash",
      normalizedCommandPrefix: command,
      independentApprovals: sources.size,
      expiresAt,
    });
  }
  return proposals;
}
