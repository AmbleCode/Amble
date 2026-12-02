/** Revalidate the original remote principal before starting or completing OAuth. */
export function canManageServiceConnections(input: {
  active: boolean;
  hostManagement: boolean;
  developer: boolean;
  viewer: boolean;
  remote: boolean;
  principalId?: string;
  revalidatePrincipal?: (
    id: string,
  ) => { permissions: readonly string[]; developer?: unknown } | null | undefined;
}): boolean {
  if (!input.active || !input.hostManagement || input.developer || input.viewer) return false;
  if (!input.remote) return true;
  if (!input.principalId) return false;
  try {
    const principal = input.revalidatePrincipal?.(input.principalId);
    return !principal?.developer && principal?.permissions.includes("daemon.manage") === true;
  } catch {
    return false;
  }
}
