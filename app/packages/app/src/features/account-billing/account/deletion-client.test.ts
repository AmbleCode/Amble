import { expect, test, vi } from "vitest";
import type {
  AccountDeletionRequest,
  AccountDeletionResult,
} from "@getpaseo/protocol/account-deletion";
import {
  createDeletionClient,
  sendDeletionRequest,
  type DeletionReceipt,
  type DeletionAuthorization,
} from "./deletion-client";

const identity = {
  userId: "11111111-1111-4111-8111-111111111111",
  generation: 1,
  accessToken: "private-access",
};
const other = { ...identity, userId: "22222222-2222-4222-8222-222222222222", generation: 2 };
const receipt = "a".repeat(64);
const review: AccountDeletionResult = {
  phase: "review",
  policy: {
    version: "fixture",
    stripeDisposition: "cancel-renewal",
    replayDenial: "permanent-source-digest",
    billingDays: 1,
    replayDays: 2,
    receiptDays: 3,
    backupNotice: "Fixture only.",
  },
  hostCount: 1,
  stripeSubscriptions: 0,
  externalStores: ["google"],
  billingWaitUntil: null,
};
const request = { action: "request", confirm: true, policyVersion: "fixture" } as const;
function fixture() {
  let current: DeletionAuthorization | null = identity;
  let records: DeletionReceipt[] = [];
  const send = vi.fn(
    async (
      input: AccountDeletionRequest,
      _authorization?: DeletionAuthorization | null,
      _receipt?: string,
    ): Promise<unknown> => (input.action === "prepare" ? review : { phase: "requested" }),
  );
  const clear = vi.fn(async () => {
    current = null;
  });
  const store = {
    read: vi.fn(async () => records),
    write: vi.fn(async (value: DeletionReceipt[]) => {
      records = value;
    }),
  };
  const client = createDeletionClient({
    current: () => current,
    authorize: async () => current,
    clear,
    store,
    newReceipt: () => receipt,
    send,
  });
  return {
    client,
    send,
    clear,
    store,
    change: (value: typeof current) => {
      current = value;
    },
    records: () => records,
  };
}
test("native deletion requires review of the same account generation and rejects IPC-only secret fields", async () => {
  const f = fixture();
  await expect(f.client(request)).rejects.toThrow("REVIEW_REQUIRED");
  await f.client({ action: "prepare" });
  f.change(other);
  await expect(f.client(request)).rejects.toThrow("REVIEW_REQUIRED");
  await expect(f.client({ ...request, receipt } as never)).rejects.toThrow("REQUEST_INVALID");
  expect(f.store.write).not.toHaveBeenCalled();
});
test("receipt is stored before submission and reused after uncertain failure; success does not expose it", async () => {
  const f = fixture();
  await f.client({ action: "prepare" });
  f.send.mockImplementationOnce(async () => {
    expect(f.records()).toEqual([{ userId: identity.userId, receipt }]);
    throw new Error("offline");
  });
  await expect(f.client(request)).rejects.toThrow();
  expect(await f.client(request)).toEqual({ phase: "requested" });
  expect(f.store.write).toHaveBeenCalledTimes(1);
  expect(f.send.mock.calls.at(-1)?.[2]).toBe(receipt);
  expect(f.clear).not.toHaveBeenCalled();
});
test("failed secure persistence blocks the whole deletion request", async () => {
  const f = fixture();
  await f.client({ action: "prepare" });
  f.store.write.mockRejectedValueOnce(new Error("ACCOUNT_STORAGE_UNAVAILABLE"));
  await expect(f.client(request)).rejects.toThrow("STORAGE_UNAVAILABLE");
  expect(f.send).toHaveBeenCalledTimes(1);
});
test("late response after account switch cannot update or sign out the new account", async () => {
  const f = fixture();
  await f.client({ action: "prepare" });
  await f.client(request);
  f.send.mockImplementationOnce(async () => {
    f.change(other);
    return { phase: "completed" };
  });
  await expect(f.client({ action: "status" })).rejects.toThrow("AUTH_REQUIRED");
  expect(f.clear).not.toHaveBeenCalled();
  expect(f.records()).toHaveLength(1);
});
test("completed receipt clears only the matching local account and receipt, and survives sign-out until checked", async () => {
  const f = fixture();
  await f.client({ action: "prepare" });
  await f.client(request);
  f.send.mockResolvedValueOnce({ phase: "completed" });
  expect(await f.client({ action: "status" })).toEqual({ phase: "completed" });
  expect(f.clear).toHaveBeenCalledWith(identity);
  expect(f.records()).toEqual([]);
  const signedOut = fixture();
  await signedOut.client({ action: "prepare" });
  await signedOut.client(request);
  signedOut.change(null);
  signedOut.send.mockResolvedValueOnce({ phase: "completed" });
  expect(await signedOut.client({ action: "status" })).toEqual({ phase: "completed" });
  expect(signedOut.clear).not.toHaveBeenCalled();
});
test("native bounded transport aborts HTTP on metadata/body failures and keeps credentials out of errors", async () => {
  for (const response of [
    Response.json({ phase: "requested", secret: "private-fixture" }),
    new Response("x".repeat(9000)),
    Response.json({ code: "raw private error" }, { status: 500 }),
  ]) {
    let signal: AbortSignal | undefined;
    const fetcher = vi.fn(async (_url: RequestInfo | URL, options?: RequestInit) => {
      signal = options?.signal as AbortSignal;
      return response;
    });
    const operation = sendDeletionRequest({
      config: { url: "https://abcdefghijklmnopqrst.supabase.co", key: "sb_publishable_fixture" },
      fetcher,
      input: request,
      authorization: identity,
      receipt,
    });
    if (response.status === 200 && response.headers.get("content-type")?.includes("json"))
      await operation;
    else await expect(operation).rejects.toThrow("ACCOUNT_DELETION_RETRY_REQUIRED");
    expect(signal?.aborted).toBe(true);
    expect(fetcher.mock.calls[0]?.[1]?.redirect).toBe("error");
    expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({
      Accept: "application/json, application/vnd.lyre.deletion-policy-v2+json",
    });
  }
});

test("native prepare opts into policy v2 without changing the request body", async () => {
  const fetcher = vi.fn(async (_url: RequestInfo | URL, _options?: RequestInit) =>
    Response.json(review),
  );
  await sendDeletionRequest({
    config: { url: "https://abcdefghijklmnopqrst.supabase.co", key: "sb_publishable_fixture" },
    fetcher,
    input: { action: "prepare" },
    authorization: identity,
  });
  const options = fetcher.mock.calls[0]?.[1];
  expect(options?.headers).toMatchObject({
    Accept: "application/json, application/vnd.lyre.deletion-policy-v2+json",
  });
  expect(typeof options?.body).toBe("string");
  expect(JSON.parse(String(options?.body))).toEqual({ action: "prepare" });
});
