/** @vitest-environment jsdom */
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const account = vi.hoisted(() => ({
  bridge: null as null | { billing?: unknown },
  generation: 0,
}));
vi.mock("@/features/account-billing/account/runtime", () => ({
  getAccountBridge: () => account.bridge,
  getAccountSessionGeneration: () => account.generation,
}));

import { REFERRAL_CODE_QUERY_KEY, useReferralCode } from "./referral-code";
import { notifyAccountSession } from "@/features/account-billing/account/session-events";

const CODE = "AMBLE-AB2C3D";
const REFERRAL = {
  code: CODE,
  amountCents: 500,
  friendsRedeemed: 0,
  friendsPaid: 0,
  creditGrantedCents: 0,
  creditPendingCents: 0,
  myRedemption: null,
};
let client: QueryClient;

function wrapper({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  account.generation = 0;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => {
  cleanup();
  client.clear();
  account.bridge = null;
});

test("the query key is scoped to the billing-owned referral read", () => {
  expect(REFERRAL_CODE_QUERY_KEY).toEqual(["subscriptions", "referral-code"]);
});

test("no account bridge yields no code and makes no read", async () => {
  const { result } = renderHook(() => useReferralCode(), { wrapper });
  await act(async () => {});
  expect(result.current).toBeNull();
});

test("a bridge without billing yields no code", async () => {
  account.bridge = {};
  const { result } = renderHook(() => useReferralCode(), { wrapper });
  await act(async () => {});
  expect(result.current).toBeNull();
});

test("a signed-out refusal yields no code", async () => {
  const billing = vi.fn(async () => ({ code: "ACCOUNT_AUTH_REQUIRED", status: "free" }));
  account.bridge = { billing };
  const { result } = renderHook(() => useReferralCode(), { wrapper });
  await vi.waitFor(() => expect(billing).toHaveBeenCalledWith({ action: "referral" }));
  await vi.waitFor(() => expect(result.current).toBeNull());
  expect(billing).toHaveBeenCalledTimes(1);
});

test("a failed read yields no code and is not retried", async () => {
  const billing = vi.fn(async () => {
    throw new Error("billing unavailable");
  });
  account.bridge = { billing };
  const { result } = renderHook(() => useReferralCode(), { wrapper });
  await vi.waitFor(() => expect(billing).toHaveBeenCalledTimes(1));
  await act(async () => {});
  expect(result.current).toBeNull();
  expect(billing).toHaveBeenCalledTimes(1);
});

test("the billing reply supplies one cached code", async () => {
  const billing = vi.fn(async () => ({ code: null, status: "free", referral: REFERRAL }));
  account.bridge = { billing };
  const { result, rerender } = renderHook(() => useReferralCode(), { wrapper });
  await vi.waitFor(() => expect(result.current).toBe(CODE));
  rerender();
  expect(result.current).toBe(CODE);
  expect(billing).toHaveBeenCalledTimes(1);
  expect(billing).toHaveBeenCalledWith({ action: "referral" });
});

test("nothing re-reads the service while the surface stays mounted", async () => {
  const billing = vi.fn(async () => ({ code: null, status: "free", referral: REFERRAL }));
  account.bridge = { billing };
  const { result } = renderHook(() => useReferralCode(), { wrapper });
  await vi.waitFor(() => expect(result.current).toBe(CODE));
  vi.useFakeTimers();
  try {
    await act(async () => {
      vi.advanceTimersByTime(30 * 60_000);
    });
    expect(billing).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

test("a code the billing projection rejects is not shared", async () => {
  const billing = vi.fn(async () => ({
    code: null,
    status: "free",
    referral: { ...REFERRAL, code: "not-a-amble-code" },
  }));
  account.bridge = { billing };
  const { result } = renderHook(() => useReferralCode(), { wrapper });
  await vi.waitFor(() => expect(billing).toHaveBeenCalledTimes(1));
  await act(async () => {});
  expect(result.current).toBeNull();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function retireAccount() {
  account.generation += 1;
  notifyAccountSession();
}

const REPLY = { code: null, status: "free", referral: REFERRAL };
const NEXT_CODE = "AMBLE-Z9Y8X7";
const NEXT_REPLY = { ...REPLY, referral: { ...REFERRAL, code: NEXT_CODE } };

test("account retirement immediately hides a cached code while the next read is pending", async () => {
  const next = deferred<unknown>();
  const billing = vi.fn().mockResolvedValueOnce(REPLY).mockReturnValueOnce(next.promise);
  account.bridge = { billing };
  const { result } = renderHook(() => useReferralCode(), { wrapper });
  await vi.waitFor(() => expect(result.current).toBe(CODE));

  act(retireAccount);
  expect(result.current).toBeNull();
  await vi.waitFor(() => expect(billing).toHaveBeenCalledTimes(2));
  await act(async () => {
    next.resolve({ code: "ACCOUNT_AUTH_REQUIRED", status: "free" });
  });
  await vi.waitFor(() => expect(client.isFetching()).toBe(0));
  expect(result.current).toBeNull();
});

test("a late reply from a retired account cannot replace the current account's code", async () => {
  const retired = deferred<unknown>();
  const billing = vi.fn().mockReturnValueOnce(retired.promise).mockResolvedValueOnce(NEXT_REPLY);
  account.bridge = { billing };
  const { result } = renderHook(() => useReferralCode(), { wrapper });
  await vi.waitFor(() => expect(billing).toHaveBeenCalledTimes(1));

  act(retireAccount);
  await vi.waitFor(() => expect(result.current).toBe(NEXT_CODE));
  await act(async () => {
    retired.resolve(REPLY);
  });
  expect(result.current).toBe(NEXT_CODE);
  expect(client.getQueryData([...REFERRAL_CODE_QUERY_KEY, 0])).not.toBe(CODE);
  expect(billing).toHaveBeenCalledTimes(2);
});

test("a superseded read cannot replace a newer read after remount in the same account", async () => {
  const superseded = deferred<unknown>();
  const billing = vi.fn().mockReturnValueOnce(superseded.promise).mockResolvedValueOnce(NEXT_REPLY);
  account.bridge = { billing };
  const first = renderHook(() => useReferralCode(), { wrapper });
  await vi.waitFor(() => expect(billing).toHaveBeenCalledTimes(1));
  first.unmount();

  const next = renderHook(() => useReferralCode(), { wrapper });
  await vi.waitFor(() => expect(next.result.current).toBe(NEXT_CODE));
  await act(async () => {
    superseded.resolve(REPLY);
  });
  expect(next.result.current).toBe(NEXT_CODE);
  expect(client.getQueryData([...REFERRAL_CODE_QUERY_KEY, 0])).toBe(NEXT_CODE);
  expect(billing).toHaveBeenCalledTimes(2);
});

test("a failed later read hides the previously cached code", async () => {
  const billing = vi.fn().mockResolvedValueOnce(REPLY).mockRejectedValueOnce(new Error("offline"));
  account.bridge = { billing };
  const first = renderHook(() => useReferralCode(), { wrapper });
  await vi.waitFor(() => expect(first.result.current).toBe(CODE));
  first.unmount();

  const next = renderHook(() => useReferralCode(), { wrapper });
  await vi.waitFor(() => expect(billing).toHaveBeenCalledTimes(2));
  await vi.waitFor(() => expect(client.isFetching()).toBe(0));
  await vi.waitFor(() => expect(next.result.current).toBeNull());
});
