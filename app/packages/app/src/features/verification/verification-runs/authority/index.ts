/** Public authority adapter: existing owners supply state; no credentials or services are retained. */
export interface VerificationAuthorityState {
  permissions?: readonly string[];
  clientGeneration: number | null;
  runtimeGeneration: number | null;
  connectionEpoch: number | null;
  connected: boolean;
  authFailed: boolean;
  clientMatches: boolean;
  workspacePresent: boolean;
  projectId: string | null;
  cwd: string;
}

export function verificationAuthorityKey(state: VerificationAuthorityState): string {
  return JSON.stringify([
    state.permissions === undefined ? null : [...state.permissions].sort(),
    state.clientGeneration,
    state.runtimeGeneration,
    state.connectionEpoch,
    state.connected,
    state.authFailed,
    state.clientMatches,
    state.workspacePresent,
    state.projectId,
    state.cwd,
  ]);
}

function access(state: VerificationAuthorityState): "allowed" | "denied" | "offline" {
  if (!state.connected || state.authFailed || !state.clientMatches) return "offline";
  // Older peers omit this advertisement. Fresh host scope/development reads still authorize every restore.
  return state.permissions === undefined || state.permissions.includes("workspace.read")
    ? "allowed"
    : "denied";
}

export function createVerificationAuthority(read: () => VerificationAuthorityState) {
  const state = read();
  const revision = verificationAuthorityKey(state);
  let retired = false;
  return {
    revision,
    access: access(state),
    isCurrent: () => {
      if (retired) return false;
      const live = read();
      if (
        access(live) !== "allowed" ||
        verificationAuthorityKey(live) !== revision ||
        live.permissions !== state.permissions
      ) {
        retired = true;
        return false;
      }
      return true;
    },
  };
}
