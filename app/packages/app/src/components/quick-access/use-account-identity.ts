import { useEffect, useSyncExternalStore } from "react";
import { useFetchQuery } from "@/data/query";
import {
  getAccountBridge,
  getAccountSessionGeneration,
  requestAccountStatus,
  subscribeAccountSession,
  subscribeAccountStatusTicks,
} from "@/features/account-billing/account/session";

/** Who is signed in on this device, for the profile picture and account menu. */
export interface AccountIdentity {
  signedIn: boolean;
  email: string | null;
}

const SIGNED_OUT: AccountIdentity = { signedIn: false, email: null };

export function useAccountIdentity(): AccountIdentity {
  const generation = useSyncExternalStore(
    subscribeAccountSession,
    getAccountSessionGeneration,
    getAccountSessionGeneration,
  );
  const bridge = getAccountBridge();
  const query = useFetchQuery({
    queryKey: ["quick-access-account", generation],
    dataShape: "value",
    staleTimeMs: 0,
    gcTime: 0,
    retry: false,
    enabled: Boolean(bridge),
    refetchOnWindowFocus: "always",
    queryFn: async (): Promise<AccountIdentity> => {
      const status = await requestAccountStatus();
      if (generation !== getAccountSessionGeneration()) throw new Error("ACCOUNT_AUTH_REQUIRED");
      return status?.phase === "connected" && status.userId
        ? { signedIn: true, email: status.email }
        : SIGNED_OUT;
    },
  });
  const { refetch } = query;
  const polling = Boolean(bridge);
  useEffect(
    () => (polling ? subscribeAccountStatusTicks(() => void refetch()) : undefined),
    [polling, refetch],
  );
  if (!bridge || query.isError) return SIGNED_OUT;
  return query.data ?? SIGNED_OUT;
}
