export type TransferCode = "OWNER_ACCOUNT_DENIED" | "SUBSCRIPTION_TRANSFER_RETIRED";

/** Fixed diagnostic codes only; native errors and credential bytes never become messages. */
export class AccountTransferError extends Error {
  readonly code: TransferCode;
  constructor(code: TransferCode) {
    super(code);
    this.name = "AccountTransferError";
    this.code = code;
  }
}
