interface Identity {
  userId: string;
  generation: number;
  accessToken: string;
  signal: AbortSignal;
}

export function createAccountVerificationHandler(deps: {
  trusted(event: unknown): boolean;
  identity(): Promise<Identity | null>;
  current(identity: Identity): boolean;
  read: ((identity: Identity) => Promise<boolean>) | null;
}) {
  return async (event: unknown) => {
    if (!deps.trusted(event)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const identity = await deps.identity();
    if (!identity || !deps.current(identity)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (!deps.read) throw new Error("ACCOUNT_VERIFICATION_SETUP_REQUIRED");
    try {
      const required = await deps.read(identity);
      if (!deps.current(identity)) throw new Error("ACCOUNT_AUTH_REQUIRED");
      if (typeof required !== "boolean") throw new Error("ACCOUNT_VERIFICATION_UNAVAILABLE");
      return required;
    } catch (cause) {
      // eslint-disable-next-line preserve-caught-error -- IPC must not serialize private service causes.
      throw new Error(
        !deps.current(identity) ||
          (cause instanceof Error && cause.message === "ACCOUNT_AUTH_REQUIRED")
          ? "ACCOUNT_AUTH_REQUIRED"
          : "ACCOUNT_VERIFICATION_UNAVAILABLE",
      );
    }
  };
}
