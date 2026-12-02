export { ClientErrorCaptureHost } from "./capture-host";
export { installGlobalClientErrorCapture } from "./capture";
export {
  captureClientError,
  getClientErrorEntries,
  getClientErrorEntriesForHost,
  getLatestClientErrorEntry,
  useClientErrorStore,
  MAX_CLIENT_ERROR_ENTRIES,
} from "./store";
export {
  buildClientErrorAgentPrompt,
  buildConnectionErrorEntry,
  formatClientErrorEntry,
  formatClientErrorSection,
  CLIENT_ERROR_PROMPT_MAX_CHARS,
  CLIENT_ERROR_SECTION_TITLE,
} from "./report";
export {
  createDefaultClientErrorHandoffDeps,
  selectClientErrorHandoff,
  sendClientErrorToAgent,
} from "./handoff";
export { redactClientErrorReport } from "./redact";
export { copyClientErrorText, sendClientErrorReport } from "./lazy";
export { useClientErrorHandoff } from "./use-client-error-handoff";
export type { ClientErrorEntry, ClientErrorSource } from "./types";
export type { ClientErrorCaptureEnvironment } from "./capture";
export type { CaptureClientErrorInput } from "./store";
export type { ClientErrorPromptContext } from "./report";
export type {
  ClientErrorAgentCandidate,
  ClientErrorHandoffDeps,
  ClientErrorHandoffResult,
  ClientErrorHandoffSelection,
  ClientErrorHandoffUnavailableReason,
} from "./handoff";
