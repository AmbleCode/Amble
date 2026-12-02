/**
 * Who may answer an owner-only prompt (for example, "Allow this app" on the desktop-control
 * allowlist). Owner decision 2026-11-05: "owner-paired" (docs/adr/0109 "Decision").
 *
 * - "local-only": only the local owner session. The base build's behavior; kept for tests and as a fallback.
 * - "owner-paired" (default): additionally an owner-level paired device (not Developer, not app-only)
 *   whose principal still has `daemon.manage` when the answer arrives.
 *
 * Reverting the decision is the one-line change of PROMPT_OWNER_MODE.
 */
export type PromptOwnerMode = "local-only" | "owner-paired";

export const PROMPT_OWNER_MODE: PromptOwnerMode = "owner-paired";

export interface PromptOwnerSessionState {
  cleanedUp: boolean;
  /** Host owner session: `daemon.manage`, no Developer policy, not an app-only viewer. */
  hostOwner: boolean;
  remote: boolean;
  principalId?: string;
  revalidatePrincipal?: (principalId: string) => {
    developer?: unknown;
    permissions: readonly string[];
  } | null;
}

export function isPromptOwnerSession(
  state: PromptOwnerSessionState,
  mode: PromptOwnerMode = PROMPT_OWNER_MODE,
): boolean {
  if (state.cleanedUp || !state.hostOwner) return false;
  if (!state.remote) return true;
  if (mode !== "owner-paired" || !state.principalId) return false;
  try {
    const current = state.revalidatePrincipal?.(state.principalId);
    return !!current && !current.developer && current.permissions.includes("daemon.manage");
  } catch {
    return false;
  }
}
