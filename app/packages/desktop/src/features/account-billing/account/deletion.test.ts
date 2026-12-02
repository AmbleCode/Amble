import { expect, test, vi } from "vitest";
import type {
  AccountDeletionRequest,
  AccountDeletionResult,
} from "@getpaseo/protocol/account-deletion";
import { createAccountDeletionController, type DeletionAuthorization } from "./deletion.js";
import type { DeletionReceipt } from "./deletion-storage.js";
const account = {
  userId: "11111111-1111-4111-8111-111111111111",
  generation: 1,
  accessToken: "private-access",
};
const other = { ...account, userId: "22222222-2222-4222-8222-222222222222", generation: 2 };
const review: AccountDeletionResult = {
  phase: "review",
  policy: {
    version: "fixture",
    stripeDisposition: "cancel-now",
    replayDenial: "permanent-source-digest",
    billingDays: 0,
    replayDays: 10,
    receiptDays: 5,
    backupNotice: "Fixture only.",
  },
  hostCount: 1,
  stripeSubscriptions: 0,
  externalStores: ["apple"],
  billingWaitUntil: null,
};
const request = { action: "request", confirm: true, policyVersion: "fixture" } as const;
function fixture() {
  let identity: DeletionAuthorization | null = account;
  let receipts: DeletionReceipt[] = [];
  const storage = {
    read: vi.fn(async () => receipts),
    write: vi.fn(async (value: DeletionReceipt[]) => {
      receipts = value;
    }),
  };
  const send = vi.fn(
    async (
      input: AccountDeletionRequest,
      _credentials: { accessToken?: string; receipt?: string },
      _signal: AbortSignal,
    ): Promise<AccountDeletionResult> =>
      input.action === "prepare" ? review : { phase: "requested" },
  );
  const clear = vi.fn(async () => {
    identity = null;
  });
  const controller = createAccountDeletionController({
    current: () => identity,
    authorize: async () => identity,
    clear,
    storage,
    send,
  });
  return {
    controller,
    storage,
    send,
    clear,
    receipts: () => receipts,
    change: (value: typeof identity) => {
      identity = value;
    },
  };
}
test("main rejects injected target/receipt and binds confirmation to the reviewed account generation", async () => {
  const f = fixture();
  await expect(f.controller.request({ ...request, userId: other.userId })).rejects.toThrow(
    "REQUEST_INVALID",
  );
  await expect(f.controller.request({ ...request, receipt: "a".repeat(64) })).rejects.toThrow(
    "REQUEST_INVALID",
  );
  await expect(f.controller.request(request)).rejects.toThrow("REVIEW_REQUIRED");
  await f.controller.request({ action: "prepare" });
  f.change(other);
  await expect(f.controller.request(request)).rejects.toThrow("REVIEW_REQUIRED");
  expect(f.storage.write).not.toHaveBeenCalled();
});
test("main durably saves a generated receipt before send and reuses it after a lost response", async () => {
  const f = fixture();
  await f.controller.request({ action: "prepare" });
  f.send.mockImplementationOnce(async (_, credentials) => {
    expect(f.receipts()).toEqual([{ userId: account.userId, receipt: credentials.receipt }]);
    expect(credentials.receipt).toMatch(/^[a-f0-9]{64}$/);
    throw new Error("offline");
  });
  await expect(f.controller.request(request)).rejects.toThrow("offline");
  const saved = f.receipts()[0]?.receipt;
  expect(await f.controller.request(request)).toEqual({ phase: "requested" });
  expect(f.send.mock.calls.at(-1)?.[1].receipt).toBe(saved);
  expect(f.storage.write).toHaveBeenCalledOnce();
  expect(f.clear).not.toHaveBeenCalled();
});
test("secure-storage failure and account change during persistence deny the outgoing request", async () => {
  for (const change of [false, true]) {
    const f = fixture();
    await f.controller.request({ action: "prepare" });
    f.storage.write.mockImplementationOnce(async () => {
      if (change) f.change(other);
      else throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
    });
    await expect(f.controller.request(request)).rejects.toThrow(
      change ? "AUTH_REQUIRED" : "STORAGE_UNAVAILABLE",
    );
    expect(f.send).toHaveBeenCalledOnce();
  }
});
test("completion clears only the matching account; late responses and shutdown cannot clear a new sign-in", async () => {
  const f = fixture();
  await f.controller.request({ action: "prepare" });
  await f.controller.request(request);
  f.send.mockImplementationOnce(async () => {
    f.change(other);
    return { phase: "completed" };
  });
  await expect(f.controller.request({ action: "status" })).rejects.toThrow("AUTH_REQUIRED");
  expect(f.clear).not.toHaveBeenCalled();
  expect(f.receipts()).toHaveLength(1);
  f.change(account);
  f.send.mockResolvedValueOnce({ phase: "completed" });
  expect(await f.controller.request({ action: "status" })).toEqual({ phase: "completed" });
  expect(f.clear).toHaveBeenCalledWith(account);
  expect(f.receipts()).toEqual([]);
  const closed = fixture();
  closed.send.mockImplementationOnce(async (_, _credentials, signal) => {
    closed.controller.close();
    expect(signal.aborted).toBe(true);
    return review;
  });
  await expect(closed.controller.request({ action: "prepare" })).rejects.toThrow("AUTH_REQUIRED");
});
