export interface ShareAppPreparationInput {
  active: boolean;
  connected: boolean;
  appSharingAllowed: boolean;
  projectOnly: boolean;
  inFlight: boolean;
  open: boolean;
  mode: "viewer" | "developer";
}

/** Opening an agent's app review cannot replace an owner's Developer draft. */
export function shareAppPreparation(
  input: ShareAppPreparationInput,
): "open" | "already-open" | "unavailable" {
  if (
    !input.active ||
    !input.connected ||
    !input.appSharingAllowed ||
    input.projectOnly ||
    input.inFlight ||
    (input.open && input.mode !== "viewer")
  )
    return "unavailable";
  return input.open ? "already-open" : "open";
}
