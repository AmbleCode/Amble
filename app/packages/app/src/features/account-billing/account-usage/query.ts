import type { AccountUsage } from "@getpaseo/protocol/account-usage";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useFetchQuery } from "@/data/query";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { getAccountSessionGeneration } from "@/features/account-billing/account";
import { readAccountUsage } from "./transport";
import { mergeUsageSnapshots } from "./snapshot";

/** Retire an earlier read before re-reading this account's server-verified tier. */
export async function refreshAccountUsage(
  queryClient: QueryClient,
  accountIdentity: string,
  generation: number,
) {
  if (generation !== getAccountSessionGeneration()) return;
  const query = { queryKey: ["account-usage", accountIdentity, generation], exact: true };
  await queryClient.cancelQueries(query);
  if (generation !== getAccountSessionGeneration()) return;
  await queryClient.invalidateQueries(query, { cancelRefetch: false });
}

/** Shared account/generation read; the selected computer never supplies this data. */
export function useAccountUsage(
  accountIdentity: string | null,
  reader: (userId: string, signal?: AbortSignal) => Promise<AccountUsage> = readAccountUsage,
) {
  const active = useRetainedPanelActive();
  const generation = getAccountSessionGeneration();
  const queryClient = useQueryClient();
  const queryKey = ["account-usage", accountIdentity, generation] as const;
  useEffect(() => {
    if (Platform.OS === "web" || !active || !accountIdentity) return;
    let previous = AppState.currentState;
    const subscription = AppState.addEventListener("change", (state) => {
      const resumed = state === "active" && previous !== "active";
      previous = state;
      if (resumed) void refreshAccountUsage(queryClient, accountIdentity, generation);
    });
    return () => subscription.remove();
  }, [active, accountIdentity, generation, queryClient]);
  return useFetchQuery({
    queryKey,
    dataShape: "value",
    // A retained Account return must verify a recent cached Free/paid label again.
    staleTimeMs: 0,
    refetchOnWindowFocus: "always",
    gcTime: 0,
    enabled: active && !!accountIdentity,
    retry: false,
    // Usage is a read-only display. Open, focus and manual refresh still read at
    // once; while the panel stays visible, five minutes is enough (ADR 0190).
    refetchInterval: active && accountIdentity ? 5 * 60_000 : false,
    queryFn: async ({ signal }) =>
      mergeUsageSnapshots(
        await reader(accountIdentity!, signal),
        queryClient.getQueryData<AccountUsage>(queryKey),
      ),
  });
}
