import type { DaemonPermission } from "@getpaseo/protocol/daemon-permissions";
import { OWNER_PERMISSIONS } from "./owner-permissions.js";

/** Host-stamped local admissions; these never come from a request argument. */
export const LOCAL_OWNER_PRINCIPAL_ID = "owner";

export function isLocalOwnerPrincipalId(principalId: string | undefined): boolean {
  return principalId === LOCAL_OWNER_PRINCIPAL_ID || principalId === "local-owner";
}

export interface LocalOwnerPrincipal {
  permissions: readonly DaemonPermission[];
  developer?: undefined;
}

/**
 * The local owner is not a registered device principal, so revalidation lookups do
 * not know it. Resolve it to the owner permission set and never a Developer grant.
 */
export function localOwnerPrincipal(principalId: string | undefined): LocalOwnerPrincipal | null {
  return isLocalOwnerPrincipalId(principalId) ? { permissions: OWNER_PERMISSIONS } : null;
}
