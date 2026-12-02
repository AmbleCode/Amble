// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { shareCheckoutDiff } from "./diff-sharing";
import { useSessionStore } from "@/stores/session-store";
import { useMemo } from "react";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useReplicaQuery } from "@/data/query";
import { checkoutDiffPushRoute } from "@/data/push-router";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import {
  checkoutDiffComparisonError,
  deriveCheckoutDiffResult,
  type CheckoutDiffResult,
  type CheckoutDiffSnapshot,
} from "./diff-snapshot";
export { deriveCheckoutDiffResult } from "./diff-snapshot";
import type { ParsedDiffFile } from "@getpaseo/protocol/messages";
import { checkoutDiffQueryKey } from "@/git/query-keys";

interface UseCheckoutDiffQueryOptions {
  serverId: string;
  cwd: string;
  mode: "uncommitted" | "base" | "all";
  baseRef?: string;
  comparisonBaseRef?: string;
  ignoreWhitespace?: boolean;
  enabled?: boolean;
  queryScope?: string;
}

type CheckoutDiffQueryPayload = CheckoutDiffSnapshot;

// Re-export the canonical protocol type so all consumers share one definition.
export type { ParsedDiffFile };
export type DiffHunk = ParsedDiffFile["hunks"][number];
export type DiffLine = DiffHunk["lines"][number];
export type HighlightToken = NonNullable<DiffLine["tokens"]>[number];

export function normalizeCheckoutDiffCompare(compare: {
  mode: "uncommitted" | "base" | "all";
  baseRef?: string;
  comparisonBaseRef?: string;
  ignoreWhitespace?: boolean;
}): {
  mode: "uncommitted" | "base" | "all";
  baseRef?: string;
  comparisonBaseRef?: string;
  ignoreWhitespace?: boolean;
} {
  const ignoreWhitespace = compare.ignoreWhitespace === true;
  if (compare.mode === "uncommitted") {
    return { mode: "uncommitted", ignoreWhitespace };
  }
  const trimmedBaseRef = compare.baseRef?.trim();
  return {
    mode: compare.mode,
    ignoreWhitespace,
    ...(trimmedBaseRef ? { baseRef: trimmedBaseRef } : {}),
    ...(compare.mode === "base" && compare.comparisonBaseRef
      ? { comparisonBaseRef: compare.comparisonBaseRef }
      : {}),
  };
}

export function useCheckoutDiffQuery({
  serverId,
  cwd,
  mode,
  baseRef,
  comparisonBaseRef,
  ignoreWhitespace,
  enabled = true,
  queryScope,
}: UseCheckoutDiffQueryOptions): CheckoutDiffResult {
  // COMPAT(checkoutDiffAll): added in v0.12.0, remove after 2027-04-21 once host floor includes All changes.
  const allSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.checkoutDiffAll === true,
  );
  const requiresUpdate = mode === "all" && !allSupported;
  const comparisonSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.checkoutComparisonBase === true,
  );
  const retainedPanelActive = useRetainedPanelActive();
  const queryEnabled = enabled && retainedPanelActive;
  const isConnected = useHostRuntimeIsConnected(serverId);
  const normalizedCompare = useMemo(
    () => normalizeCheckoutDiffCompare({ mode, baseRef, comparisonBaseRef, ignoreWhitespace }),
    [mode, baseRef, comparisonBaseRef, ignoreWhitespace],
  );
  const compareMode = normalizedCompare.mode;
  const compareBaseRef = normalizedCompare.baseRef;
  const compareOverride = normalizedCompare.comparisonBaseRef;
  const compareIgnoreWhitespace = normalizedCompare.ignoreWhitespace;
  const queryKey = useMemo(() => {
    const comparisonKey = checkoutDiffQueryKey(
      serverId,
      cwd,
      compareMode,
      compareBaseRef,
      compareIgnoreWhitespace,
      compareOverride,
    );
    const normalizedScope = queryScope?.trim();
    return normalizedScope ? [...comparisonKey, "scope", normalizedScope] : comparisonKey;
  }, [
    serverId,
    cwd,
    compareMode,
    compareBaseRef,
    compareIgnoreWhitespace,
    compareOverride,
    queryScope,
  ]);
  const subscriptionId = useMemo(() => `checkoutDiff:${JSON.stringify(queryKey)}`, [queryKey]);
  const comparisonError =
    queryEnabled && isConnected ? checkoutDiffComparisonError(normalizedCompare) : null;
  // An older host must never receive an override, or have default results labelled as it.
  const unsupportedComparison = isUnsupportedOverride(
    compareMode,
    compareOverride,
    comparisonSupported,
  );
  const routeEnabled = Boolean(
    queryEnabled &&
    isConnected &&
    cwd &&
    !requiresUpdate &&
    !comparisonError &&
    !unsupportedComparison,
  );

  const query = useReplicaQuery<CheckoutDiffQueryPayload>({
    queryKey,
    structuralSharing: shareCheckoutDiff,
    enabled: routeEnabled,
    pushEvent: "checkout_diff_update",
    meta: checkoutDiffPushRoute({
      enabled: routeEnabled,
      serverId,
      subscriptionId,
      cwd,
      compare: {
        mode: compareMode,
        ...(compareBaseRef ? { baseRef: compareBaseRef } : {}),
        ...overrideField(compareOverride, comparisonSupported),
        ignoreWhitespace: compareIgnoreWhitespace,
      },
    }),
  });

  const boundaryError =
    requiresUpdate && isConnected
      ? { code: "UNKNOWN" as const, message: "Update the host to view All changes" }
      : comparisonError;
  return resolveDiffResult({
    payload: unsupportedComparison ? null : (query.data ?? null),
    boundaryError,
    cwd,
    liveRoute: routeEnabled && query.isFetchedAfterMount,
  });
}

/**
 * Review authority only comes from the live subscription of the current compare, never a
 * cached snapshot from another base or a disconnected/hidden route.
 */
function resolveDiffResult(input: {
  payload: CheckoutDiffQueryPayload | null;
  boundaryError: ReturnType<typeof checkoutDiffComparisonError>;
  cwd: string;
  liveRoute: boolean;
}): CheckoutDiffResult {
  const { payload, boundaryError, cwd, liveRoute } = input;
  const result = deriveCheckoutDiffResult(
    boundaryError ? { requestId: "unavailable", cwd, files: [], error: boundaryError } : payload,
  );
  const { reviewContext: _cached, ...rest } = result;
  const reviewContext = !boundaryError && liveRoute ? payload?.reviewContext : undefined;
  return reviewContext ? { ...rest, reviewContext } : rest;
}

function isUnsupportedOverride(
  mode: string,
  override: string | undefined,
  supported: boolean,
): boolean {
  return mode === "base" && Boolean(override) && !supported;
}

/** An older host must never receive an override field. */
function overrideField(override: string | undefined, supported: boolean) {
  return override && supported ? { comparisonBaseRef: override } : {};
}
