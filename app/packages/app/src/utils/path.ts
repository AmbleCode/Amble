// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export function isAbsolutePath(value: string): boolean {
  return value.startsWith("/") || value.startsWith("\\\\") || /^[A-Za-z]:[\\/]/.test(value);
}

/** File URLs may retain a leading slash before a Windows drive. Host policy still authorizes access. */
export function normalizeHostFileLinkPath(path: string, workspaceRoot?: string): string {
  const value = path.trim();
  return workspaceRoot &&
    /^[A-Za-z]:[\\/]/.test(workspaceRoot.trim()) &&
    /^\/[A-Za-z]:[\\/]/.test(value)
    ? value.slice(1)
    : value;
}
