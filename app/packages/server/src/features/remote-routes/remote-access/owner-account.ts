const verified = Symbol("verified owner account session");

/**
 * A live account session that the fixed service verified AND that matches this
 * host's locally bound owner account. Only `createOwnerAccountAuthorizer` can
 * produce it; a raw account id from a request is never trusted.
 */
export interface VerifiedOwnerAccount {
  readonly userId: string;
  readonly sessionId: string;
  readonly [verified]: true;
}

export function assertVerifiedOwnerAccount(value: unknown): asserts value is VerifiedOwnerAccount {
  if (!value || (value as VerifiedOwnerAccount)[verified] !== true)
    throw new Error("OWNER_ACCOUNT_DENIED");
}

/**
 * Account login as an admission method. The host's owner account is bound only by
 * trusted local sign-in (`AccountAccessStore.bindOwner`); this authorizer accepts
 * a remote session only when the verified account id equals that binding. The
 * token is resolved by the fixed account service, bounded and abortable, and is
 * never persisted here.
 */
export function createOwnerAccountAuthorizer(deps: {
  ownerAccountId: () => string | null;
  verify: (
    accessToken: string,
    signal: AbortSignal,
  ) => Promise<{ userId: string; sessionId: string }>;
}) {
  return async (accessToken: string, signal: AbortSignal): Promise<VerifiedOwnerAccount> => {
    const owner = deps.ownerAccountId();
    if (!owner) throw new Error("OWNER_ACCOUNT_DENIED");
    const value = await deps.verify(accessToken, signal);
    if (value.userId !== owner) throw new Error("OWNER_ACCOUNT_DENIED");
    const account: VerifiedOwnerAccount = {
      userId: value.userId,
      sessionId: value.sessionId,
      [verified]: true,
    };
    return Object.freeze(account);
  };
}
export type OwnerAccountAuthorizer = ReturnType<typeof createOwnerAccountAuthorizer>;
