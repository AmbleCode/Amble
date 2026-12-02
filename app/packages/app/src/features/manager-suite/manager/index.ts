/** Shared/project surface only. The optional full page has its own ./page entry. */
export { ManagerConversation, ManagerReturn } from "./project";
export { ManagerWorkspaceProvider, useManagerConversationRole } from "./composer";
export { managerUnavailableReason, assertManagerSubmission } from "./readiness";
export {
  openManagerView,
  type ManagerClientPort,
  type ManagerView,
  type ManagerViewState,
} from "./state";
