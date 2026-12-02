import { z } from "zod";
import type { AccountAccessPolicy } from "./policy.js";
import {
  createAccountSessionAuthorizer,
  createAccountSessionResolver,
  type AccountSessionVerifier,
} from "./session-authorizer.js";
import type { AccountAccessStore } from "./store.js";

/** Host-owned target; never a client-selected app or authority. */
export interface AppUserTarget {
  workspaceId: string;
  scriptName: string;
}

/** One host-resolved app an account may restore. */
export interface AppUserApp {
  appId: string;
  workspaceId: string;
  scriptName: string;
}

export interface AppUserAdmission {
  /** Live recheck for host-issued app-only grants; a refusal must deny. */
  stillAuthorized(accountId: string, appId: string): boolean;
  /** Associate an authenticated original device grant with the verified account session. */
  associate(input: {
    accessToken: string;
    signal: AbortSignal;
    deviceGrantId: string;
    target: AppUserTarget;
  }): Promise<{ appId: string }>;
  /** Resolve exactly the apps the account may restore; owners and empty results are refused. */
  restore(input: {
    accessToken: string;
    signal: AbortSignal;
  }): Promise<{ accountId: string; apps: readonly AppUserApp[] }>;
}

const Target = z
  .object({ workspaceId: z.string().min(1).max(200), scriptName: z.string().min(1).max(200) })
  .strict();
const DeviceGrantId = z.string().min(1).max(200);

/**
 * App-only account lane for the preview channel. Identity comes from the fixed
 * service verifier, the stable app id from the host-owned target mapping, and
 * the live original-grant check from the same `allowsTesterGrant` owner
 * admission uses. No client field selects an account, app, grant or role, and
 * nothing here persists. An owner session is refused: owners restore through
 * the existing owner/developer admission.
 */
export function createAppUserAdmission(deps: {
  store: Pick<AccountAccessStore, "resolve" | "associateTester" | "appFor"> | null;
  verify: AccountSessionVerifier | null;
  allowsTesterGrant: AccountAccessPolicy["allowsTesterGrant"];
  syncApps?: () => void;
}): AppUserAdmission | null {
  if (!deps.store || !deps.verify) return null;
  const store = deps.store;
  const resolveSession = createAccountSessionResolver({ verify: deps.verify });
  const sessions = createAccountSessionAuthorizer({
    store,
    verify: deps.verify,
    allowsTesterGrant: deps.allowsTesterGrant,
  });
  return {
    stillAuthorized(accountId, appId) {
      try {
        return store
          .resolve(accountId, deps.allowsTesterGrant)
          .apps.some((app) => app.appId === appId);
      } catch {
        // A failed live decision is a denial, never a grant.
        return false;
      }
    },
    async associate(input) {
      deps.syncApps?.();
      const target = Target.parse(input.target);
      const verified = await resolveSession(input.accessToken, input.signal);
      const app = store.appFor(target);
      if (!app) throw new Error("ACCOUNT_ACCESS_DENIED");
      store.associateTester(
        {
          accountId: verified.userId,
          appId: app.appId,
          deviceGrantId: DeviceGrantId.parse(input.deviceGrantId),
        },
        deps.allowsTesterGrant,
      );
      return { appId: app.appId };
    },
    async restore(input) {
      deps.syncApps?.();
      const admitted = await sessions(input.accessToken, input.signal);
      if (admitted.role !== "tester") throw new Error("ACCOUNT_ACCESS_DENIED");
      // Project to the app-only shape so host storage identifiers never travel.
      return {
        accountId: admitted.accountId,
        apps: admitted.apps.map(({ appId, workspaceId, scriptName }) => ({
          appId,
          workspaceId,
          scriptName,
        })),
      };
    },
  };
}
