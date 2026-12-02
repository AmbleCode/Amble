export {
  CredentialPool,
  CredentialNotSavedError,
  MAX_CONCURRENT_PER_CREDENTIAL,
  POOL_FILE_NAME,
  isBorrowedSource,
  type AddEntryInput,
  type AddEntryResult,
  type SelectOptions,
} from "./pool.js";
export { reconcilePool, type PoolConnection } from "./reconcile.js";
export { seedPool, numberedEnvKeys, ENV_KEY_PROVIDERS, type SeedResult } from "./seed.js";
export {
  previewHermesImport,
  importHermesPool,
  hermesHome,
  type HermesImportPreview,
  type HermesImportResult,
} from "./hermes-import.js";
export { refreshPoolEntry, type RefreshOutcome, type RefreshDeps } from "./refresh.js";
export {
  OAuthRefreshError,
  startAnthropicPkce,
  finishAnthropicPkce,
  startCodexDeviceLogin,
  pollCodexDeviceLogin,
  type FetchLike,
} from "./oauth.js";
export {
  POOL_STRATEGIES,
  type PoolAuthType,
  type PoolEntryStatus,
  type PoolStrategy,
  type PooledCredential,
} from "./types.js";
export { CredentialPoolRuntime, type CredentialPoolRuntimeOptions } from "./runtime.js";
export {
  projectPool,
  resolveCredential,
  POOL_ACCOUNT_PREFIX,
  POOL_KEY_PREFIX,
} from "./projection.js";
export { CredentialPoolService, type CredentialPoolServiceOptions } from "./service.js";
export type { PoolConnectionBridge, PoolConnectionHealth } from "./bridge.js";
export { createCredentialPool } from "./host.js";
export { CredentialPoolSessionPort } from "./session-port.js";
export {
  POOL_BENCH_MS,
  isTerminalGrantFailure,
  isModelEntitlementFailure,
  isUpstreamThrottle,
  planPoolRecovery,
  type PoolFailureScope,
  type PoolStatus,
  type PoolRecovery,
  type PoolBench,
  type PoolFailureReason,
  type PoolFailureInput,
} from "./failure-policy.js";
