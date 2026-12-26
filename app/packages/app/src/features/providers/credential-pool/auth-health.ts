// Live sign-in health for the credential pool (Amble 0.2.8).
// Based on Hermes Agent apps/shared/src/provider-auth-health.ts (applyProviderAuthEvent) at
// NousResearch/hermes-agent 7c55a190c (MIT, Copyright (c) 2025 Nous Research): a newer
// check always wins, only a change into "stale" is announced, and "healthy" clears it.
import type { ProviderAuthChangedMessage } from "@getpaseo/protocol/credential-pool";

export type AuthHealthChange = ProviderAuthChangedMessage["payload"];

export interface AuthHealthState {
  readonly entries: Readonly<Record<string, AuthHealthChange>>;
}

export const EMPTY_AUTH_HEALTH: AuthHealthState = { entries: {} };

export function authHealthKey(change: Pick<AuthHealthChange, "provider" | "entryId">): string {
  return `${change.provider}\u0000${change.entryId}`;
}

/** Applies one pushed change. `announce` is set when the person should be told. */
export function applyAuthHealthChange(
  state: AuthHealthState,
  change: AuthHealthChange,
): { state: AuthHealthState; announce: boolean } {
  const key = authHealthKey(change);
  const previous = state.entries[key];
  if (previous && change.checkedAt < previous.checkedAt) return { state, announce: false };
  const entries = { ...state.entries, [key]: change };
  const announce =
    change.status === "stale" &&
    (previous?.status !== "stale" || previous.reason !== change.reason);
  return { state: { entries }, announce };
}
