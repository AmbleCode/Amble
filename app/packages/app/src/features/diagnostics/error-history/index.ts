export { stripSecretsFromText } from "./sanitize";
export {
  ERROR_HISTORY_CATALOGUE,
  ERROR_HISTORY_CODES,
  ERROR_HISTORY_FALLBACK_MESSAGE,
  ERROR_HISTORY_NETWORK_CODES,
  ERROR_HISTORY_OWNER_TRANSPORT_CODES,
  ERROR_HISTORY_PAIRING_CODES,
  describeErrorCode,
} from "./catalogue";
export {
  createErrorHistoryStore,
  filterErrorEntries,
  getErrorHistoryEntries,
  groupErrorEntriesByDevice,
  MAX_ERROR_ENTRIES_PER_DEVICE,
  MAX_ERROR_HISTORY_ENTRIES,
  selectErrorHistoryCodes,
  selectErrorHistoryDeviceIds,
  useErrorHistoryStore,
} from "./store";
export {
  recordDeviceError,
  resetErrorHistoryDeviceIdentity,
  resolveDeviceFields,
  setErrorHistoryDeviceIdentity,
} from "./record";
export { formatErrorHistoryReport, redactDeviceErrorEntry, redactErrorHistoryText } from "./redact";
export { filterAuthorizedEntries, isEmptyScope, scopeAllowsEntry } from "./scope";
export {
  authorizedScopeFromConnections,
  deriveAuthorizedScope,
  type ErrorHistoryAuthorizationSource,
  type ViewerAuthorizedConnection,
} from "./authorization";
export { ErrorHistorySection, type ErrorHistoryFollowUp } from "./error-history-section";
export { ViewerErrorHistorySection } from "./viewer-error-history";
export type { ErrorHistoryStore, ErrorHistoryState, RecordErrorInput } from "./store";
export type { ErrorHistoryDeviceIdentity, RecordDeviceErrorInput } from "./record";
export type {
  DeviceErrorEntry,
  DeviceKind,
  ErrorAction,
  ErrorHistoryAuthorizedScope,
  ErrorHistoryDeviceGroup,
  ErrorHistoryFilters,
  ErrorResolutionState,
  ErrorSeverity,
  ErrorTransport,
} from "./types";
