import { ManagerProposalSchema, type ManagerProposal } from "@getpaseo/protocol/manager";
import {
  ManagerPeerExecutionRefSchema,
  type ManagerPeerExecutionRef,
} from "@getpaseo/protocol/manager-peer-execution-ref";
import {
  ManagerExecutionPlanSchema,
  type ManagerExecutionPlan,
} from "../manager/execution-plan/index.js";
import { managerPeerDigest, ManagerPeerError } from "../manager-peer/index.js";

export interface ManagerPeerExecutionIdentity {
  proposal: ManagerProposal;
  generation: number;
  plan?: ManagerExecutionPlan;
}

/** Hash the original global approved proposal, never a target-local projection or grant generation. */
export function managerPeerExecutionDigest(input: ManagerPeerExecutionIdentity): string {
  const proposal = ManagerProposalSchema.parse(input.proposal);
  const generation = ManagerPeerExecutionRefSchema.shape.generation.parse(input.generation);
  const plan = input.plan === undefined ? undefined : ManagerExecutionPlanSchema.parse(input.plan);
  if (
    (generation === 0 && plan !== undefined) ||
    (generation > 0 &&
      (!plan ||
        plan.generation !== generation ||
        plan.proposalRevision !== proposal.revision ||
        plan.proposalDigest !== proposal.digest))
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  return managerPeerDigest({ proposal, generation, plan: plan ?? null });
}

/** This binds execution metadata; the native current-plan and human-authority owners still admit it. */
export function managerPeerExecutionRef(
  input: ManagerPeerExecutionIdentity,
): ManagerPeerExecutionRef {
  return ManagerPeerExecutionRefSchema.parse({
    generation: input.generation,
    planDigest: managerPeerExecutionDigest(input),
  });
}
