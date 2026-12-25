import {
  createAccountSessionAuthorizer,
  createOwnerSessionVerifier,
  type AccountAccessPolicy,
  type AccountAccessStore,
  type AccountSessionVerifier,
} from "../features/pairing/account-access/index.js";
import {
  createOwnerAccountAuthorizer,
  type OwnerAccountAuthorizer,
} from "../features/remote-routes/remote-access/owner-account.js";

/**
 * Host-authoritative account admission for `amble.owner.account`. The account
 * session resolves through the persisted store on every call, so owner binding,
 * stable app identity and live grant revocation are rechecked before enrollment.
 * App users resolve but are refused here: app-only admission needs a wire
 * response this host does not have, so they fail closed at the owner surface.
 */
export function createConfiguredAccountOwnerAdmission(input: {
  store: Pick<AccountAccessStore, "resolve"> | null;
  verify: AccountSessionVerifier | null;
  ownerAccountId: () => string | null;
  allowsTesterGrant: AccountAccessPolicy["allowsTesterGrant"];
  syncApps?: () => void;
}): OwnerAccountAuthorizer | null {
  if (!input.store || !input.verify) return null;
  const sessions = createAccountSessionAuthorizer({
    store: input.store,
    verify: input.verify,
    allowsTesterGrant: input.allowsTesterGrant,
  });
  return createOwnerAccountAuthorizer({
    ownerAccountId: input.ownerAccountId,
    verify: createOwnerSessionVerifier({ sessions, syncApps: input.syncApps }),
  });
}
