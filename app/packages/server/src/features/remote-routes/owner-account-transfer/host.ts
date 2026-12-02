import type {
  OwnerAccountTransferInput,
  OwnerAccountTransferResult,
} from "@getpaseo/protocol/owner-account-transfer";
import { AccountTransferError } from "./contracts.js";

/**
 * Subscription logins are no longer inspected, repackaged, sent or stored on another computer.
 * The RPC and its feature flag stay so previous-release peers get a clear diagnostic instead of
 * an unknown-message failure (see app/docs/protocol-compatibility.md, protocol beta.176).
 */
export class OwnerAccountTransferHost {
  session(
    assertOwner: () => void,
    transport: () => "local" | "relay" | null,
  ): OwnerAccountTransferSession {
    return new OwnerAccountTransferSession(assertOwner, transport);
  }
}

export class OwnerAccountTransferSession {
  private closed = false;
  constructor(
    private readonly requireOwner: () => void,
    private readonly transport: () => "local" | "relay" | null,
  ) {}

  async execute(
    input: OwnerAccountTransferInput,
  ): Promise<Omit<OwnerAccountTransferResult, "requestId">> {
    try {
      if (this.closed || this.transport() === null)
        throw new AccountTransferError("OWNER_ACCOUNT_DENIED");
      try {
        this.requireOwner();
      } catch {
        throw new AccountTransferError("OWNER_ACCOUNT_DENIED");
      }
      // Cancelling something that can no longer start is always safe.
      if (input.operation === "cancel") return { cancelled: true };
      throw new AccountTransferError("SUBSCRIPTION_TRANSFER_RETIRED");
    } catch (error) {
      return {
        diagnostic:
          error instanceof AccountTransferError ? error.code : "SUBSCRIPTION_TRANSFER_RETIRED",
      };
    }
  }
  dispose(): void {
    this.closed = true;
  }
}
