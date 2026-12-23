import {
  BotComputerPolicyRequestSchema,
  type BotComputerPolicy,
  type BotComputerPolicyRequest,
  type BotComputerPolicyResult,
} from "@getpaseo/protocol/bot-computer";
import type { BotsComputerRefusal } from "../computer-actions/contracts.js";
import type { BotsRunAuditWriter } from "../run-audit/contracts.js";
import { evaluateComputerChain, parseComputerPolicy, type ComputerPolicy } from "./evaluator.js";
import { basicComputerPolicy, DEFAULT_PROTECTED_LOOPBACK_PORTS } from "./basic-policy.js";
import { changeComputerPolicy } from "./change.js";
import { ComputerPolicyStoreError, type ComputerPolicyStore } from "./store.js";
import type { BotsComputerStandingAnswers } from "./standing.js";

/**
 * Owner session entry for the computer rules editor (ADR-0173): read, save and "would this be
 * allowed" on the existing `bot.computer.request`. Only the Owner reaches it (the session's Owner gate
 * and the check here); an agent or Viewer is refused before anything is read. A save goes through
 * `changeComputerPolicy`, the same path as `set_bot_computer_policy`, so loosening is never applied
 * from here: it prepares the existing Owner approval. Check evaluates with `evaluateComputerChain`, the
 * engine's own function with the engine's own inputs (kind and address), and opens nothing.
 */
import { explainComputerAction } from "./what-if.js";
export interface BotsComputerPolicyRpcAccess {
  ownerId: string;
  callerId: string;
  actor: "owner" | "agent";
  authorize(): Promise<boolean>;
}
export interface BotsComputerPolicyRpcPorts {
  serverId: string;
  store: Pick<ComputerPolicyStore, "get" | "set">;
  approvals: {
    prepare(input: {
      kind: "computer_policy";
      targetBotId: string;
      preparedBy: string;
      summary: string;
      stamp: string;
      payload: { policy: Omit<ComputerPolicy, "revision"> };
    }): Promise<{ id: string; expiresAt: number }>;
  };
  /**
   * The owner-authorized Bot conversation on this computer; null when it is not available to this
   * caller, `not_set_up` when the computer has no record of it as any Bot's.
   */
  scope(
    access: BotsComputerPolicyRpcAccess,
    agentId: string,
  ): Promise<{ dotId: string; workspaceId: string } | "not_set_up" | null>;
  /** Host log for every request that fails; the caller only ever receives the code. */
  diagnose?(refusal: BotsComputerRefusal): void;
  /** ADR-0160: the Owner's saved computer answers, listed and removable here. */
  standing?: Pick<BotsComputerStandingAnswers, "list" | "revoke" | "clearStale">;
  /** ADR-0444: the kinds set to ask every time, so "What if" says what will happen. */
  askKinds?(): Promise<readonly string[]>;
  /** Best-effort row for a removal; the answer is already off, so a failure never turns it back on. */
  audit?: BotsRunAuditWriter;
  /** The Bot's display name for the approval summary; never trusted from the request. */
  botName?(agentId: string): Promise<string | null>;
  /** This computer's own listening ports, which the action gate never lets a Bot open. */
  protectedLoopbackPorts?: readonly number[];
}

const toWire = (policy: ComputerPolicy | null): BotComputerPolicy | null =>
  policy
    ? {
        revision: policy.revision,
        rules: policy.rules.map((rule) => ({
          effect: rule.effect,
          kinds: [...rule.kinds],
          pattern: rule.pattern,
        })),
        ...(policy.defaultEffect ? { defaultEffect: policy.defaultEffect } : {}),
        ...(policy.preview ? { preview: true } : {}),
      }
    : null;

const fail = (code: string): never => {
  throw new Error(code);
};

/** A refusal keeps its reason for the host log; only the code leaves the host. */
class Refusal extends Error {
  constructor(
    code: string,
    readonly reason: string,
  ) {
    super(code);
  }
}
const refuse = (reason: string, code = "BOT_COMPUTER_DENIED"): never => {
  throw new Refusal(code, reason);
};
const assertCurrent = async (access: BotsComputerPolicyRpcAccess, signal?: AbortSignal) => {
  if (signal?.aborted || !(await access.authorize()) || signal?.aborted)
    refuse("owner_not_current");
};

export function createBotsComputerPolicyRpc(ports: BotsComputerPolicyRpcPorts) {
  const protectedPorts = [
    ...DEFAULT_PROTECTED_LOOPBACK_PORTS,
    ...(ports.protectedLoopbackPorts ?? []),
  ];
  async function validate(
    access: BotsComputerPolicyRpcAccess,
    request: BotComputerPolicyRequest,
    signal?: AbortSignal,
  ) {
    if (access.actor !== "owner" || access.ownerId !== "owner") refuse("not_owner");
    if (request.serverId !== ports.serverId) refuse("other_computer");
    await assertCurrent(access, signal);
    const scope = await ports.scope(access, request.agentId);
    // Checked again before anything about the conversation is answered.
    await assertCurrent(access, signal);
    if (!scope) return refuse("conversation_unavailable");
    if (scope === "not_set_up") return refuse("bot_not_set_up", "BOT_COMPUTER_NOT_SET_UP");
    if (scope.dotId !== request.dotId) refuse("other_bot");
    if (scope.workspaceId !== request.workspaceId) refuse("other_workspace");
  }
  const draft = (policy: unknown): ComputerPolicy => {
    const parsed = parseComputerPolicy({ ...(policy as object), revision: 0 });
    return parsed ?? fail("BOT_COMPUTER_INVALID");
  };
  const read = async (agentId: string) => {
    try {
      return await ports.store.get(agentId);
    } catch {
      return fail("BOT_COMPUTER_POLICY_UNAVAILABLE");
    }
  };

  async function run(
    access: BotsComputerPolicyRpcAccess,
    request: BotComputerPolicyRequest,
    signal?: AbortSignal,
  ): Promise<BotComputerPolicyResult> {
    await validate(access, request, signal);
    const { serverId, agentId, dotId, workspaceId } = request;
    const target = { serverId, agentId, dotId, workspaceId };

    if (request.action === "policy_read")
      return {
        type: "bot_computer_policy",
        target,
        outcome: "read",
        policy: toWire(await read(agentId)),
        ...(ports.standing
          ? {
              standing: await ports.standing
                .list(agentId)
                .catch(() => fail("BOT_COMPUTER_POLICY_UNAVAILABLE")),
            }
          : {}),
      };

    // COMPAT(botApprovalStanding, ADR-0160): remove one saved answer. A tightening, so audit is
    // best effort; another Bot's id is "not found" and removes nothing.
    if (request.action === "policy_revoke_standing") {
      if (!ports.standing) return fail("BOT_COMPUTER_UNSUPPORTED");
      let removed: Awaited<ReturnType<BotsComputerStandingAnswers["revoke"]>>;
      try {
        removed = await ports.standing.revoke(request.standingId, agentId);
      } catch {
        return fail("BOT_COMPUTER_POLICY_UNAVAILABLE");
      }
      if (removed) {
        try {
          await ports.audit?.startRun({
            botId: agentId,
            initiator: { kind: "person", sourceId: access.callerId },
            action: `computer.standing.off:${removed.verb}:${removed.host}`,
          });
        } catch {
          // The answer is already off; a missing row never turns it back on.
        }
      }
      return {
        type: "bot_computer_policy",
        target,
        outcome: "read",
        policy: toWire(await read(agentId)),
        standing: await ports.standing
          .list(agentId)
          .catch(() => fail("BOT_COMPUTER_POLICY_UNAVAILABLE")),
      };
    }

    if (request.action === "policy_check") {
      // ADR-0250: with nothing saved, the answer is the BASIC policy's, as the action gate would give.
      const policy = request.policy
        ? draft(request.policy)
        : ((await read(agentId)) ?? basicComputerPolicy(protectedPorts));
      const decision = evaluateComputerChain(policy, request.kind, [request.url]);
      return {
        type: "bot_computer_policy",
        target,
        outcome: "check",
        decision: {
          effect: decision.effect,
          reason: decision.reason,
          ruleIndex: decision.ruleIndex,
        },
      };
    }

    if (request.action === "policy_what_if") {
      const policy = request.policy
        ? draft(request.policy)
        : ((await read(agentId)) ?? basicComputerPolicy(protectedPorts));
      return {
        type: "bot_computer_policy",
        target,
        outcome: "what_if",
        whatIf: explainComputerAction({
          policy,
          step: request.step,
          url: request.url,
          label: request.label,
          protectedPorts,
          askKinds: await ports.askKinds?.(),
        }),
      };
    }

    // Invalid rules (including a pattern the engine cannot compile) are refused before any approval.
    const { revision: _revision, ...input } = draft(request.policy);
    const name = (await ports.botName?.(agentId).catch(() => null)) ?? "this Bot";
    let change;
    try {
      change = await changeComputerPolicy(
        {
          read: (id) => read(id),
          write: (id, policy, expectedRevision) => ports.store.set(id, policy, expectedRevision),
          prepare: (record) => ports.approvals.prepare(record),
        },
        {
          agentId,
          expectedRevision: request.expectedRevision,
          policy: input,
          preparedBy: access.callerId,
          summary: `Loosen computer rules for ${name}`,
        },
      );
    } catch (error) {
      if (error instanceof ComputerPolicyStoreError) {
        if (error.code === "BOT_COMPUTER_POLICY_CONFLICT") {
          const current = await read(agentId);
          return {
            type: "bot_computer_policy",
            target,
            outcome: "conflict",
            revision: current?.revision ?? 0,
            policy: toWire(current),
          };
        }
        return fail("BOT_COMPUTER_POLICY_UNAVAILABLE");
      }
      // Too many approvals already waiting keeps its meaning; everything else is unavailable.
      return fail(
        error instanceof Error && error.message === "OWNER_APPROVAL_LIMIT"
          ? "BOT_COMPUTER_LIMIT"
          : "BOT_COMPUTER_POLICY_UNAVAILABLE",
      );
    }
    await assertCurrent(access, signal);
    if (change.status === "saved") {
      await ports.standing?.clearStale(agentId, change.policy.revision).catch(() => undefined);
      return {
        type: "bot_computer_policy",
        target,
        outcome: "saved",
        policy: toWire(change.policy),
        ...(ports.standing
          ? {
              standing: await ports.standing
                .list(agentId)
                .catch(() => fail("BOT_COMPUTER_POLICY_UNAVAILABLE")),
            }
          : {}),
      };
    }
    if (change.status === "conflict")
      return {
        type: "bot_computer_policy",
        target,
        outcome: "conflict",
        revision: change.revision,
        policy: toWire(await read(agentId)),
      };
    return {
      type: "bot_computer_policy",
      target,
      outcome: "awaiting_owner_approval",
      approvalId: change.approvalId,
      expiresAt: change.expiresAt,
    };
  }

  return {
    async execute(
      access: BotsComputerPolicyRpcAccess,
      raw: BotComputerPolicyRequest,
      signal?: AbortSignal,
    ): Promise<BotComputerPolicyResult> {
      const parsed = BotComputerPolicyRequestSchema.safeParse(raw);
      if (!parsed.success) {
        ports.diagnose?.({ code: "BOT_COMPUTER_INVALID", reason: "invalid_request" });
        return fail("BOT_COMPUTER_INVALID");
      }
      const request = parsed.data;
      try {
        return await run(access, request, signal);
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        ports.diagnose?.({
          code: /^BOT_[A-Z_]+$/.test(message) ? message : "BOT_COMPUTER_UNAVAILABLE",
          reason: error instanceof Refusal ? error.reason : "failed",
          agentId: request.agentId,
          action: request.action,
        });
        throw error;
      }
    },
  };
}
export type BotsComputerPolicyRpc = ReturnType<typeof createBotsComputerPolicyRpc>;
