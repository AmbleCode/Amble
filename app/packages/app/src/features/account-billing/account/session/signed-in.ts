import { useEffect, useSyncExternalStore } from "react";
import { useFetchQuery } from "@/data/query";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { getAccountBridge, getAccountSessionGeneration } from "../runtime";
import { subscribeAccountSession } from "../session-events";
import { requestAccountStatus, subscribeAccountStatusTicks } from "./status-poll";

/**
 * `unknown` only while the first read for the current sign-in generation is in flight, so a
 * caller can wait instead of treating a slow read as signed out.
 */
export type AccountSignedInState = "unknown" | "signed-in" | "signed-out";

/** Device account only; a connected computer's account cannot supply this fact. */
export function useAccountSignedIn(enabled = true): boolean {
  return useAccountSignedInState(enabled) === "signed-in";
}

export function useAccountSignedInState(enabled = true): AccountSignedInState {
  const state = useAccountServiceState(enabled);
  return state === "unconfigured" ? "signed-out" : state;
}

/** Also tells a build without account services apart, where signing in cannot work. */
export function useAccountServiceState(enabled = true): AccountSignedInState | "unconfigured" {
  const generation = useSyncExternalStore(
    subscribeAccountSession,
    getAccountSessionGeneration,
    getAccountSessionGeneration,
  );
  const bridge = getAccountBridge();
  const active = useRetainedPanelActive();
  const query = useFetchQuery({
    queryKey: ["account-signed-in", generation],
    dataShape: "value",
    staleTimeMs: 0,
    gcTime: 0,
    retry: false,
    enabled: enabled && active && !!bridge,
    refetchOnWindowFocus: "always",
    queryFn: async () => {
      const status = bridge ? await requestAccountStatus() : undefined;
      if (generation !== getAccountSessionGeneration()) throw new Error("ACCOUNT_AUTH_REQUIRED");
      if (status?.phase === "unconfigured") return "unconfigured" as const;
      return status?.phase === "connected" && status.userId
        ? ("signed-in" as const)
        : ("signed-out" as const);
    },
  });
  // The shared poller owns the 5 s cadence, foreground pause and sign-in/out ticks.
  const { refetch } = query;
  const polling = enabled && active && !!bridge;
  useEffect(
    () => (polling ? subscribeAccountStatusTicks(() => void refetch()) : undefined),
    [polling, refetch],
  );
  // A generation change selects a new query immediately, before effects run.
  // Failed reads must not keep the previous successful connected result visible.
  if (!bridge || query.isError) return "signed-out";
  return query.data ?? "unknown";
}

/** This device's signed-in account, or null while signed out, unread or unconfigured. */
export function useAccountUserId(): string | null {
  const signedIn = useAccountSignedIn();
  const generation = getAccountSessionGeneration();
  const query = useFetchQuery({
    queryKey: ["account-user-id", generation],
    dataShape: "value",
    staleTimeMs: 0,
    gcTime: 0,
    retry: false,
    enabled: signedIn,
    queryFn: async () => (await requestAccountStatus())?.userId ?? null,
  });
  return signedIn ? (query.data ?? null) : null;
}
