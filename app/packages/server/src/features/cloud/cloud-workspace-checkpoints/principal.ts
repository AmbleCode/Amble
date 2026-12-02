/**
 * A paired device must still hold workspace.write now, not only when its socket was admitted.
 * Local sessions are admitted by the caller's own checks. A remote session with no principal
 * cannot be revalidated, so it has no checkpoint authority.
 */
export function cloudPrincipalCurrent(
  isRemote: boolean | undefined,
  principalId: string | undefined,
  revalidatePrincipal:
    | ((principalId: string) => { permissions: readonly string[] } | null | undefined)
    | undefined,
): boolean {
  if (!isRemote) return true;
  if (!principalId) return false;
  try {
    return revalidatePrincipal?.(principalId)?.permissions.includes("workspace.write") === true;
  } catch {
    return false;
  }
}
