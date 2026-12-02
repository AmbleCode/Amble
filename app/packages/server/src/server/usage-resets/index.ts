import type { UsageResetAvailability, UsageResetOutcome } from "@getpaseo/protocol/usage-resets";
type UnavailableReason = Extract<UsageResetAvailability, { status: "unavailable" }>["reason"];
export class UsageResetError extends Error {
  constructor(
    readonly code: string,
    readonly reason?: UnavailableReason,
  ) {
    super(code);
  }
}

export interface UsageResetProvider {
  read(input: unknown, accountId: string): Promise<UsageResetAvailability>;
  consume(
    input: unknown,
    accountId: string,
    idempotencyKey: string,
    authorized: () => boolean,
  ): Promise<UsageResetOutcome>;
}
