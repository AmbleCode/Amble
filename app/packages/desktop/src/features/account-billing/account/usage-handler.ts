import type { AccountUsage } from "@getpaseo/protocol/account-usage";

interface Identity {
  userId: string;
  generation: number;
  accessToken: string;
  signal: AbortSignal;
}
export function createAccountUsageHandler(deps: {
  trusted(event: unknown): boolean;
  identity(): Promise<Identity | null>;
  current(identity: Identity): boolean;
  read: ((identity: Identity) => Promise<AccountUsage>) | null;
}) {
  return async (event: unknown) => {
    if (!deps.trusted(event)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const identity = await deps.identity();
    if (!identity) throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (!deps.read) throw new Error("ACCOUNT_REQUEST_FAILED");
    try {
      const report = await deps.read(identity);
      if (!deps.current(identity) || report.userId !== identity.userId)
        throw new Error("ACCOUNT_AUTH_REQUIRED");
      return report;
    } catch (error) {
      // eslint-disable-next-line preserve-caught-error -- IPC diagnostics must not serialize private service causes.
      throw new Error(
        !deps.current(identity) ||
          (error instanceof Error && error.message === "ACCOUNT_AUTH_REQUIRED")
          ? "ACCOUNT_AUTH_REQUIRED"
          : "ACCOUNT_REQUEST_FAILED",
      );
    }
  };
}
