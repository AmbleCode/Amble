import type { AgentLearningTask, LearningAccess, LearningModel } from "./contracts.js";
import { assertAccess } from "./service.js";

export interface ConfiguredBotsLearner {
  learningAgentId: string | null;
  model: { provider: string; model: string } | null;
  current(): Promise<boolean>;
}
export interface BotsLearnerOwners {
  /** Adapt the existing BotsLearningService status/configuration and its binding proof. */
  readConfiguration(access: LearningAccess): Promise<ConfiguredBotsLearner>;
  /** Existing canonical agent owner verifies live independent enrollment and the actual model. */
  validateLearningAgent(access: LearningAccess, learner: LearningModel): Promise<boolean>;
  /** Existing owner selection/consent record, never inferred from a model name or guessed price. */
  validateCheaperChoice(access: LearningAccess, learner: LearningModel): Promise<boolean>;
}

/** Reuse Song's configured canonical learner; requests cannot replace its provider or model. */
export function createBotsLearnerValidator(
  owners: BotsLearnerOwners,
): (
  access: LearningAccess,
  learner: LearningModel,
  purpose: AgentLearningTask["purpose"],
) => Promise<boolean> {
  return async (access, learner, purpose) => {
    await assertAccess(access);
    const configuration = await owners.readConfiguration(access);
    await assertAccess(access);
    const matches =
      configuration.learningAgentId === learner.agentId &&
      configuration.model?.provider === learner.provider &&
      configuration.model.model === learner.model;
    if (!matches || learner.agentId === access.agentId || !(await configuration.current()))
      return false;
    if (!(await owners.validateLearningAgent(access, learner))) return false;
    if (purpose === "refine" && !(await owners.validateCheaperChoice(access, learner)))
      return false;
    await assertAccess(access);
    return configuration.current();
  };
}
