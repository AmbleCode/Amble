import type { PairingSnapshot, Principal } from "../../pairing/client-identity/index.js";
import { isReviewerPrincipal } from "../../pairing/reviewer-pairing/index.js";

/**
 * The Developer access role is retired (owner decision 2026-11-16, ADR-0146). Only Owner and
 * Viewer remain, and a stored Developer record is read as a Viewer, never as an Owner and never
 * revoked. The conversion lives here, in the host layer; protocol schemas stay pure and keep
 * parsing the old Developer values for older peers (COMPAT(developerRole), retire 2027-05-16).
 *
 * A stored record is a Developer record when it carries a project scope. The operator-signed
 * Reviewer principal (ADR-0075) has the same shape but is not a user-facing role and is left alone.
 */
export const VIEWER_STORED_PERMISSIONS: readonly string[] = ["daemon.read"];

export function isDeveloperRecord(principal: Principal): boolean {
  return (
    !principal.viewer &&
    !isReviewerPrincipal(principal.id) &&
    Array.isArray(principal.projectIds) &&
    principal.projectIds.length > 0
  );
}

/**
 * Pure, narrowing-only conversion. Keeps the credential hash, label, provenance and explicit
 * native preview (app) grants. Drops the project scope, the workspace/daemon permissions and the
 * Wake-on-LAN opt-in: a Developer grant with no Viewer equivalent loses that capability.
 */
export function viewerFromDeveloper(principal: Principal): Principal {
  const { projectIds: _projectIds, ...rest } = principal;
  return {
    ...rest,
    permissions: [...VIEWER_STORED_PERMISSIONS],
    wakeOnLan: false,
    viewer: true,
  };
}

/**
 * Convert every stored Developer record in one pairing transaction and return the converted
 * principal ids. Safe to call repeatedly: a converted record is no longer a Developer record.
 */
export function convertStoredDevelopers(
  store: Pick<PairingSnapshot, "read" | "transaction">,
): string[] {
  if (!store.read().owners.some(isDeveloperRecord)) return [];
  const converted: string[] = [];
  store.transaction((state) => {
    state.owners.forEach((principal, index) => {
      if (!isDeveloperRecord(principal)) return;
      converted.push(principal.id);
      state.owners[index] = viewerFromDeveloper(principal);
    });
  });
  return converted;
}
