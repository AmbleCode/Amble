import type {
  SongComputerPolicyRequest,
  SongComputerPolicyResult,
  SongComputerTarget,
} from "@getpaseo/protocol/song-computer";
import type {
  BotComputerRulesPort,
  RulesCheckResult,
  RulesPolicy,
  RulesSaveResult,
  StandingEntry,
} from "./rules-model";

/** The editor's `unsupported` state: the host does not know the policy actions (an older release). */
export const RULES_UNSUPPORTED = "SONG_COMPUTER_UNSUPPORTED";
/** The host has no record of this conversation as any Bot's, so there is nothing to put rules on. */
export const RULES_NOT_SET_UP = "SONG_COMPUTER_NOT_SET_UP";

/**
 * An older host answers an action it does not know with its own protocol failure ("Unknown request"
 * or "Invalid message"), correlated to the request. That is "not available on this computer", not a
 * broken connection; every other failure keeps its own code.
 */
function failure(error: unknown): Error {
  const message = error instanceof Error ? error.message : "";
  if (/^(Unknown request|Invalid message)/i.test(message)) return new Error(RULES_UNSUPPORTED);
  return /^SONG_[A-Z_]+$/.test(message)
    ? new Error(message)
    : new Error("SONG_COMPUTER_UNAVAILABLE");
}

/**
 * Host port for one Bot's computer rules, over the existing computer request. Pure transport: the host
 * validates, authorizes (Owner only), saves or prepares the Owner approval, and evaluates.
 */
export function createBotComputerRulesPort(
  target: SongComputerTarget,
  request: (request: SongComputerPolicyRequest) => Promise<SongComputerPolicyResult>,
): BotComputerRulesPort {
  const send = async (body: SongComputerPolicyRequest) => {
    try {
      const result = await request(body);
      if (result.type !== "song_computer_policy") throw new Error("SONG_COMPUTER_UNAVAILABLE");
      return result;
    } catch (error) {
      throw failure(error);
    }
  };
  const unexpected = () => new Error("SONG_COMPUTER_UNAVAILABLE");
  return {
    async load() {
      const result = await send({ action: "policy_read", ...target });
      if (result.outcome !== "read") throw unexpected();
      return (result.policy ?? null) as RulesPolicy | null;
    },
    async save(policy, expectedRevision): Promise<RulesSaveResult> {
      const result = await send({
        action: "policy_write",
        ...target,
        expectedRevision,
        policy: policy as Extract<SongComputerPolicyRequest, { action: "policy_write" }>["policy"],
      });
      if (result.outcome === "saved" && result.policy)
        return { status: "saved", policy: result.policy as RulesPolicy };
      if (result.outcome === "awaiting_owner_approval" && result.approvalId)
        return { status: "awaiting_owner_approval", approvalId: result.approvalId };
      if (result.outcome === "conflict")
        return { status: "conflict", revision: result.revision ?? result.policy?.revision ?? 0 };
      throw unexpected();
    },
    async check(input): Promise<RulesCheckResult> {
      const result = await send({
        action: "policy_check",
        ...target,
        kind: input.kind,
        url: input.url,
        ...(input.policy
          ? {
              policy: input.policy as Extract<
                SongComputerPolicyRequest,
                { action: "policy_check" }
              >["policy"],
            }
          : {}),
      });
      if (result.outcome !== "check" || !result.decision) throw unexpected();
      return result.decision;
    },
    async whatIf(input) {
      const result = await send({
        action: "policy_what_if",
        ...target,
        step: input.step,
        url: input.url,
        ...(input.label ? { label: input.label } : {}),
        ...(input.policy
          ? {
              policy: input.policy as Extract<
                SongComputerPolicyRequest,
                { action: "policy_what_if" }
              >["policy"],
            }
          : {}),
      });
      if (result.outcome !== "what_if" || !result.whatIf) throw unexpected();
      return result.whatIf;
    },
    // COMPAT(botApprovalStanding, ADR-0160): an older host sends no `standing` on read; that is an
    // empty list, not an error. Removing one is unsupported there and reports so.
    async standing() {
      const result = await send({ action: "policy_read", ...target });
      if (result.outcome !== "read") throw unexpected();
      return (result.standing ?? []).map((entry) => Object.assign({}, entry)) as StandingEntry[];
    },
    async revokeStanding(id) {
      const result = await send({ action: "policy_revoke_standing", ...target, standingId: id });
      if (result.outcome !== "read") throw unexpected();
      return (result.standing ?? []).map((entry) => Object.assign({}, entry)) as StandingEntry[];
    },
  };
}
