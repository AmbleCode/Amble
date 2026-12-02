export { createBotsAutoReviewShadow } from "./service.js";
export type { BotsAutoReviewShadow, BotsAutoReviewShadowPorts } from "./service.js";
export { readAutoReviewShadowFlag, AUTOREVIEW_SHADOW_ENV } from "./flag.js";
export { shadowDecide } from "./verdict.js";
export { verifyChain } from "./chain.js";
export { FileShadowLog } from "./log.js";
export { BotsAutoReviewShadowError } from "./contracts.js";
export type {
  BotsAutoReviewShadowAccess,
  BotsAutoReviewShadowObserver,
  ShadowComputerObservation,
  ShadowReadResult,
} from "./contracts.js";
export type { BotsAutoReviewLogPort } from "./service.js";
export { isDecisionRecord, AUTO_DECISION_EVENTS } from "./contracts.js";
export type {
  ShadowLogRecord,
  ShadowDecisionRecord,
  ShadowLogDraft,
  AutoDecisionEvent,
} from "./contracts.js";
