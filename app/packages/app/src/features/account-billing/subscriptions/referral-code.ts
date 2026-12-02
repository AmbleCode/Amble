import { useSyncExternalStore } from "react";
import { useFetchQuery } from "@/data/query";
import {
  getAccountBridge,
  getAccountSessionGeneration,
  subscribeAccountSession,
} from "@/features/account-billing/account/session/index";
import { publicBillingStatus } from "./billing-status";

/**
 * The referral code for surfaces outside the billing panel (Share Amble). Billing
 * stays the only owner: this key caches the code the existing bridge action
 * returns, and nothing here invents, persists or extends it.
 */
export const REFERRAL_CODE_QUERY_KEY = ["subscriptions", "referral-code"] as const;

/**
 * The fetch wrapper still reads on mount. There is no interval, focus refetch
 * or reconnect refresh: sharing a link must never start billing polling.
 */
const REFERRAL_CODE_STALE_MS = 10 * 60_000;

/**
 * One read through the existing account bridge. Signed out, a build without
 * billing, or a failed read all resolve to null so the caller keeps the plain
 * link. A failure throws instead of caching null, so a later visit retries once
 * rather than showing a stale "no code" for the whole window.
 */
async function readReferralCode(generation: number, signal: AbortSignal): Promise<string | null> {
  const bridge = getAccountBridge();
  if (typeof bridge?.billing !== "function") return null;
  if (signal.aborted || generation !== getAccountSessionGeneration()) return null;
  const reply = await bridge.billing({ action: "referral" });
  // The bridge need not support cancellation; retired replies cannot enter the cache.
  if (signal.aborted || generation !== getAccountSessionGeneration()) return null;
  const status = publicBillingStatus(reply);
  return status.referral?.code ?? null;
}

export function useReferralCode(): string | null {
  const generation = useSyncExternalStore(
    subscribeAccountSession,
    getAccountSessionGeneration,
    getAccountSessionGeneration,
  );
  const bridge = getAccountBridge();
  const canRead = typeof bridge?.billing === "function";
  const { data, isError } = useFetchQuery<string | null>({
    dataShape: "value",
    queryKey: [...REFERRAL_CODE_QUERY_KEY, generation],
    queryFn: ({ signal }) => readReferralCode(generation, signal),
    enabled: canRead,
    staleTimeMs: REFERRAL_CODE_STALE_MS,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  if (!canRead || isError || generation !== getAccountSessionGeneration()) return null;
  return data ?? null;
}
