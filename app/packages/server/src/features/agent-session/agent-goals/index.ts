export {
  ManagedGoalSchema,
  createManagedGoal,
  managedGoalSnapshot,
  changeManagedGoalStatus,
  changeManagedGoalMode,
  reportManagedGoal,
  restoreManagedGoal,
  type ManagedGoal,
} from "./state.js";
export { parseManagedGoalCommand, withGoalCommand } from "./commands.js";
export { carriedManagedGoal, nativeGoalCommands } from "./carry.js";
export { hasNativeGoalRuntime, projectGoalRuntimeInfo } from "./runtime.js";
export {
  ManagedGoalController,
  type GoalAgent,
  type GoalAdmission,
  type GoalJudgeRequest,
} from "./controller.js";
export { prepareManagedGoalPrompt, readGoalTurnReport, type GoalTurnReport } from "./prompt.js";
export { authorizeManagedGoal } from "./admission.js";
export {
  GoalHistoryProofSchema,
  sanitizeGoalHistoryItem,
  type GoalHistoryProof,
} from "./history.js";

export {
  judgeGoal,
  GoalJudgeSettingsSchema,
  type GoalJudgeSettings,
  type GoalJudgeVerdict,
} from "./judge.js";
