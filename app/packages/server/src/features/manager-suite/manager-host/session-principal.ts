/** Compose only authenticated Session metadata; string labels alone cannot select local Owner authority. */
export function managerSessionPrincipal(input: {
  principalId?: string;
  isRemote: boolean;
  isDeveloper: boolean;
  managesDaemon: boolean;
}): { principalId?: string; localOwner: boolean } {
  if (input.principalId === "owner" && !input.isRemote && !input.isDeveloper && input.managesDaemon)
    return { localOwner: true };
  return { principalId: input.principalId, localOwner: false };
}
