export {
  captureManagerAuthority,
  restoreManagerAuthority,
  type ManagerAuthorityPorts,
  type ManagerPrincipalSnapshot,
} from "./authority.js";
export { managerRequest, type ManagerRequestService } from "./request.js";
export {
  createManagerHostControl,
  prepareManagerPrompt,
  type ManagerHostControl,
  type ManagerRequestContext,
} from "./control.js";
export {
  createManagerHostRuntime,
  type ManagerRuntimePorts,
  type ManagerHostAgent,
  type ManagerHostWorkspace,
} from "./runtime.js";
export {
  readManagerSelectedKnowledge,
  type ManagerKnowledgeHostPorts,
  type ManagerSelectedManifest,
} from "./knowledge.js";
export {
  createManagerTurnBindings,
  type ManagerTurnPorts,
  type ManagerCurrentTurn,
} from "./turns.js";
export {
  createManagerEvidence,
  managerDeliverableId,
  type ManagerEvidencePorts,
  type ManagerFileReference,
} from "./evidence.js";
export { createManagerFileAccess } from "./files.js";
export { createLocalManagerHost, type LocalManagerPorts } from "./local.js";
export { createManagerOutcomeCheck } from "./outcome.js";
export { managerSupport } from "./support.js";
export {
  createManagerResourceDiscovery,
  createManagerResourceAdmission,
  assertManagerResourceCurrent,
} from "./resources.js";
export { createManagerAdaptation } from "./adaptation.js";
export { cancelOnPrincipalRevocation } from "./revocation.js";
export { createManagerProjects } from "./projects.js";
export type { ManagerRuntimePeers } from "./runtime.js";
export type { OutputReference } from "./output-producers.js";
export { managerSessionPrincipal } from "./session-principal.js";
export {
  combineTurnGuards,
  dispatchHostManagerMessage,
  managerFeatures,
  prepareInitialManagerCreate,
  prepareSessionManagerPrompt,
  prepareSessionManagerTurn,
  prepareSharedQueueManagerPrompt,
  type SessionManagerHostContext,
} from "./session-wiring.js";
