import { wideningComputerPolicy, type ComputerPolicy } from "./evaluator.js";

/**
 * The one way a Bot's computer rules change, shared by the `set_bot_computer_policy` tool and the
 * Owner's rules editor (ADR-0173) so they cannot drift: a change that only tightens is saved at once;
 * anything that loosens prepares the existing `computer_policy` owner approval and saves nothing; a
 * stale revision is a conflict. Authority is the caller's: this does not decide who may ask.
 */
export type ComputerPolicyChange =
  | { status: "saved"; policy: ComputerPolicy }
  | { status: "awaiting_owner_approval"; approvalId: string; expiresAt: number }
  | { status: "conflict"; revision: number };

export interface ComputerPolicyChangePorts {
  read(agentId: string): Promise<ComputerPolicy | null>;
  write(
    agentId: string,
    policy: Omit<ComputerPolicy, "revision">,
    expectedRevision: number,
  ): Promise<ComputerPolicy>;
  prepare(input: {
    kind: "computer_policy";
    targetBotId: string;
    preparedBy: string;
    summary: string;
    stamp: string;
    payload: { policy: Omit<ComputerPolicy, "revision"> };
  }): Promise<{ id: string; expiresAt: number }>;
}

export async function changeComputerPolicy(
  ports: ComputerPolicyChangePorts,
  input: {
    agentId: string;
    expectedRevision: number;
    policy: Omit<ComputerPolicy, "revision">;
    preparedBy: string;
    summary: string;
  },
): Promise<ComputerPolicyChange> {
  const { agentId, expectedRevision, policy } = input;
  const current = await ports.read(agentId);
  if ((current?.revision ?? 0) !== expectedRevision)
    return { status: "conflict", revision: current?.revision ?? 0 };
  if (!wideningComputerPolicy(current, { ...policy, revision: 0 }))
    return { status: "saved", policy: await ports.write(agentId, policy, expectedRevision) };
  const record = await ports.prepare({
    kind: "computer_policy",
    targetBotId: agentId,
    preparedBy: input.preparedBy,
    summary: input.summary,
    stamp: `computer-policy:${current?.revision ?? 0}`,
    payload: { policy },
  });
  return { status: "awaiting_owner_approval", approvalId: record.id, expiresAt: record.expiresAt };
}
