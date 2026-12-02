import { createHash } from "node:crypto";
import { describeComputerAction, evaluateComputerAction } from "../computer-policy/evaluator.js";
import type {
  ShadowComputerObservation,
  ShadowDecidedBy,
  ShadowRecord,
  ShadowVerdict,
} from "./contracts.js";

export interface ShadowDecision {
  verdict: ShadowVerdict;
  decidedBy: ShadowDecidedBy;
  ruleIndex: number | null;
  hostHash: string | null;
}

/** First 16 hex characters of SHA-256 over the normalized host. Lets the Owner correlate, reveals no address. */
export function hashHost(host: string | null): string | null {
  return host ? createHash("sha256").update(host).digest("hex").slice(0, 16) : null;
}

/**
 * The shadow evaluator. It calls the SAME pure evaluator the real gate calls (`evaluateComputerAction`),
 * with the SAME inputs the real gate used (kind and address, and the page the tab already shows), in
 * the same order, and reports the verdict with the deciding rule. It reads; it never decides anything
 * for the action. It is a pure function of its arguments and has no ports.
 */
export function shadowDecide(
  input: Pick<ShadowComputerObservation, "kind" | "url" | "residentUrl" | "policy">,
): ShadowDecision {
  const { policy, kind, url, residentUrl } = input;
  const hostHash = hashHost(describeComputerAction({ kind, url, verb: "" }).host);
  // 1. A page already parked on a denied address is inert; only leaving it is allowed.
  if (kind !== "navigate" && residentUrl) {
    const resident = evaluateComputerAction(policy, { kind: "navigate", url: residentUrl });
    if (resident.effect === "deny")
      return {
        verdict: "would_deny",
        decidedBy: "resident",
        ruleIndex: resident.ruleIndex,
        hostHash: hashHost(describeComputerAction({ kind, url: residentUrl, verb: "" }).host),
      };
  }
  // 2. The action's own address. A blank page (url null) is not evaluated by the real gate either.
  let decidedBy: ShadowDecidedBy = "default";
  let ruleIndex: number | null = null;
  if (url !== null) {
    const decision = evaluateComputerAction(policy, { kind, url });
    decidedBy = decision.reason === "rule" ? "rule" : decision.reason;
    ruleIndex = decision.ruleIndex;
    if (decision.effect === "deny")
      return { verdict: "would_deny", decidedBy, ruleIndex, hostHash };
  }
  // 3. Dry run: the Owner approves each state-changing action.
  if (policy.preview === true)
    return { verdict: "would_ask", decidedBy: "preview", ruleIndex, hostHash };
  return { verdict: "would_allow", decidedBy, ruleIndex, hostHash };
}

export type ShadowRecordDraft = Omit<ShadowRecord, "seq">;
