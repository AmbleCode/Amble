import { randomBytes } from "node:crypto";
import {
  AccountDeletionRequestSchema,
  type AccountDeletionRequest,
  type AccountDeletionResult,
} from "@getpaseo/protocol/account-deletion";
import { parseDeletionReceipts, type DeletionReceiptStorage } from "./deletion-storage.js";

export interface DeletionIdentity {
  userId: string;
  generation: number;
}
export interface DeletionAuthorization extends DeletionIdentity {
  accessToken: string;
}
const same = (a: DeletionIdentity | null, b: DeletionIdentity | null) =>
  a?.userId === b?.userId && a?.generation === b?.generation;

/** Trusted main owns both authorization and receipt capabilities. */
export function createAccountDeletionController(options: {
  current(): DeletionIdentity | null;
  authorize(): Promise<DeletionAuthorization | null>;
  clear(identity: DeletionIdentity): Promise<void>;
  storage: DeletionReceiptStorage;
  send(
    input: AccountDeletionRequest,
    credentials: { accessToken?: string; receipt?: string },
    signal: AbortSignal,
  ): Promise<AccountDeletionResult>;
}) {
  const lifetime = new AbortController();
  let busy = false;
  let review: { identity: DeletionIdentity; policyVersion: string } | null = null;
  const requireCurrent = (identity: DeletionIdentity | null) => {
    if (lifetime.signal.aborted || !same(identity, options.current()))
      throw new Error("ACCOUNT_AUTH_REQUIRED");
  };
  async function readStatus(): Promise<AccountDeletionResult> {
    const input = { action: "status" } as const;
    const identity = options.current();
    const receipts = parseDeletionReceipts(await options.storage.read());
    requireCurrent(identity);
    const selected = identity
      ? receipts.find((item) => item.userId === identity.userId)
      : receipts.at(-1);
    if (!selected) return { phase: "none" };
    const result = await options.send(input, { receipt: selected.receipt }, lifetime.signal);
    requireCurrent(identity);
    if (result.phase === "review" || result.phase === "none")
      throw new Error("ACCOUNT_DELETION_RETRY_REQUIRED");
    if (result.phase === "completed") {
      if (identity?.userId === selected.userId) await options.clear(identity);
      await options.storage.write(receipts.filter((item) => item.userId !== selected.userId));
      const current = options.current();
      if (lifetime.signal.aborted || (current && !same(identity, current)))
        throw new Error("ACCOUNT_AUTH_REQUIRED");
    }
    return result;
  }
  async function submit(
    input: Exclude<AccountDeletionRequest, { action: "status" }>,
  ): Promise<AccountDeletionResult> {
    const authority = await options.authorize();
    if (!authority) throw new Error("ACCOUNT_AUTH_REQUIRED");
    requireCurrent(authority);
    if (input.action === "prepare") review = null;
    if (
      input.action === "request" &&
      (!review || !same(review.identity, authority) || review.policyVersion !== input.policyVersion)
    )
      throw new Error("ACCOUNT_DELETION_REVIEW_REQUIRED");
    let receipt: string | undefined;
    if (input.action === "request") {
      const receipts = parseDeletionReceipts(await options.storage.read());
      requireCurrent(authority);
      receipt = receipts.find((item) => item.userId === authority.userId)?.receipt;
      if (!receipt) {
        if (receipts.length >= 8) throw new Error("ACCOUNT_DELETION_BUSY");
        receipt = randomBytes(32).toString("hex");
        await options.storage.write([...receipts, { userId: authority.userId, receipt }]);
        requireCurrent(authority);
      }
    }
    const result = await options.send(
      input,
      { accessToken: authority.accessToken, receipt },
      lifetime.signal,
    );
    requireCurrent(authority);
    if (
      input.action === "prepare"
        ? result.phase !== "review"
        : !["requested", "processing", "completed"].includes(result.phase)
    )
      throw new Error("ACCOUNT_DELETION_RETRY_REQUIRED");
    if (result.phase === "review")
      review = {
        identity: { userId: authority.userId, generation: authority.generation },
        policyVersion: result.policy.version,
      };
    return result;
  }
  return {
    close: () => lifetime.abort(),
    async request(raw: unknown): Promise<AccountDeletionResult> {
      const parsed = AccountDeletionRequestSchema.safeParse(raw);
      if (!parsed.success) throw new Error("ACCOUNT_DELETION_REQUEST_INVALID");
      if (busy || lifetime.signal.aborted) throw new Error("ACCOUNT_DELETION_BUSY");
      busy = true;
      try {
        return await (parsed.data.action === "status" ? readStatus() : submit(parsed.data));
      } finally {
        busy = false;
      }
    },
  };
}
