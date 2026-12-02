export { CrossHostOrchestrationSubsection } from "./cross-host-section";
export { CrossHostTargetsEditor } from "./cross-host-targets-editor";
export { CrossHostRunPanel, type CrossHostRunPanelProps } from "./cross-host-run-panel";
export { CrossHostTaskSheet, type CrossHostTaskSheetProps } from "./cross-host-task-sheet";
export { startDesktopCrossHostAgentBridge } from "./agent-bridge";
export {
  buildCrossHostDispatchRequests,
  formatDelegationContext,
  frameDelegationPrompt,
  runCrossHostDispatch,
  type CrossHostDelegationContext,
  type CrossHostDispatchClient,
  type CrossHostDispatchPlan,
  type CrossHostDispatchProblem,
  type CrossHostDispatchRequest,
  type CrossHostDispatchResult,
  type CrossHostWorkspaceRef,
} from "./dispatch";
export {
  buildOrchestratorPlanPrompt,
  CROSS_HOST_ORCHESTRATOR_OUTPUT_SCHEMA,
  extractJsonObject,
  parseOrchestratorPlan,
  requestOrchestratorAssignments,
  type CrossHostOrchestratorClient,
  type CrossHostOrchestratorResult,
  type CrossHostPlanHostDescriptor,
  type CrossHostPlanParseResult,
} from "./orchestrator-plan";
export {
  addCrossHostTargetModel,
  buildCrossHostDelegationPlan,
  findUnavailableCrossHostModels,
  formatCrossHostModelRef,
  isCrossHostModelAvailable,
  normalizeCrossHostTargets,
  removeCrossHostTarget,
  removeCrossHostTargetModel,
  resolveCrossHostCandidates,
  setCrossHostTargetModels,
  toggleCrossHostTarget,
  type CrossHostCandidate,
  type CrossHostDelegation,
  type CrossHostDelegationAssignment,
  type CrossHostDelegationPlan,
  type CrossHostDelegationProblem,
  type CrossHostDeviceContext,
} from "./plan";
export { useCrossHostOrchestration, useCrossHostOrchestrationStore } from "./store";
export {
  CrossHostTargetSchema,
  MAX_CROSS_HOST_MODELS,
  MAX_CROSS_HOST_TARGETS,
  type CrossHostTarget,
} from "./types";
export {
  resolveOrchestratorClient,
  useCrossHostDispatch,
  type CrossHostDispatchOutcome,
  type CrossHostDispatchRunInput,
  type CrossHostDispatchState,
} from "./use-cross-host-dispatch";

export {
  matchesCrossHostPermissionResolution,
  prepareCrossHostPermissionResponse,
} from "./agent-permission-response";
export { CrossHostAgentBridgeHost } from "./agent-bridge-host";
