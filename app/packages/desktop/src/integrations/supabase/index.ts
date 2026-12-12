export {
  AuthClientError,
  createSupabaseAuthClient,
  createAuthPkce,
  validateAuthRedirect,
} from "./auth-client.js";
export { createAccountDeletionTransport } from "./account-deletion.js";
export { createSafetyReportTransport } from "./safety-reports.js";
export { createAccountHostProofIssuer } from "./account-access.js";
export { createHostDirectoryTransport, type HostDirectoryTransport } from "./host-directory.js";
export type {
  AuthProvider,
  AuthFailureCode,
  AuthSession,
  SupabaseAuthClient,
} from "./auth-client.js";
export { createManagedVoiceTransport } from "./managed-voice.js";
export { createBillingTransport, publicBillingStatus, BillingError } from "./billing.js";
export type {
  BillingAction,
  BillingCode,
  BillingInterval,
  BillingReferral,
  BillingReferralRedemption,
  BillingRequest,
  BillingStatus,
  BillingTransport,
  BillingUpgrade,
} from "./billing.js";

export { createAccountListSyncTransport, ACCOUNT_SYNC_LIMIT } from "./account-list-sync.js";
export { createAccountUsageTransport } from "./account-usage.js";
export { createAccountVerificationTransport } from "./account-verification.js";
export { createPeopleTransport, type PeopleAuthorization } from "./teams-people.js";
export { createOrganizationTransport, type OrganizationAuthorization } from "./organizations.js";
export { createTeamProofIssuer } from "./team-proof.js";
