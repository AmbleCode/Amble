/** Public entry for approval-card facts (ADR-0452). Hosts import from here only. */
export {
  annotateApprovalFacts,
  AnsweredRequests,
  APPROVAL_CARD_SETTINGS_FILE,
  APPROVAL_TARGET_CHANGED,
  changedApprovedTarget,
  clampSharedChatResponse,
  PERMISSION_ALREADY_ANSWERED,
  runsOnFor,
  sharedChatAlways,
} from "./facts.js";
export type { CardFactsContext } from "./facts.js";
export { recipientSignature, scanRecipients } from "./recipients.js";
