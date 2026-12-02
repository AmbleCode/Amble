/** Trusted host policy inputs, never an HTTP/relay request or decoded JWT. */
export interface AccountApp {
  hostId: string;
  appId: string;
  workspaceId: string;
  scriptName: string;
}
export interface AccountTesterGrant {
  accountId: string;
  hostId: string;
  appId: string;
  deviceGrantId: string;
}
export interface AccountAccessPolicy {
  /** Verified and active account session, supplied by the authentication owner. */
  accountId: string;
  hostId: string;
  /** Bound only by a trusted sign-in on this host, not by a connected client. */
  hostOwnerAccountId: string | null;
  apps: readonly AccountApp[];
  testerGrants: readonly AccountTesterGrant[];
  /** Recheck the original device grant, including its target and revocation. */
  allowsTesterGrant(grantId: string, target: { workspaceId: string; scriptName: string }): boolean;
}
// Compatibility: "tester" is the existing internal role value for app users; it grants no development authority.
export type RestoredAccountAccess =
  | { role: "owner"; hostId: string; apps: AccountApp[] }
  | { role: "tester"; hostId: string; apps: AccountApp[] };

/** Decision only: does not authenticate, persist, enroll a device or issue credentials. */
export function resolveAccountAccess(policy: AccountAccessPolicy): RestoredAccountAccess {
  if (!policy.accountId || !policy.hostId) throw new Error("ACCOUNT_ACCESS_DENIED");
  const apps = policy.apps.filter((app) => app.hostId === policy.hostId);
  const ids = new Set<string>();
  for (const app of apps) {
    if (!app.appId || !app.workspaceId || !app.scriptName || ids.has(app.appId))
      throw new Error("ACCOUNT_APP_ID_INVALID");
    ids.add(app.appId);
  }
  // An owner binding is local-host authority. An app-user grant can never create it.
  if (policy.hostOwnerAccountId === policy.accountId)
    return {
      role: "owner",
      hostId: policy.hostId,
      apps: apps.map((app) => Object.assign({}, app)),
    };
  return {
    role: "tester",
    hostId: policy.hostId,
    apps: apps
      .filter((app) =>
        policy.testerGrants.some(
          (grant) =>
            grant.accountId === policy.accountId &&
            grant.hostId === policy.hostId &&
            grant.appId === app.appId &&
            policy.allowsTesterGrant(grant.deviceGrantId, app),
        ),
      )
      .map((app) => Object.assign({}, app)),
  };
}
