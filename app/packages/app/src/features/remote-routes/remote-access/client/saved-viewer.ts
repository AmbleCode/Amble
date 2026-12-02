/**
 * Saved-connection conversion for the retired Developer access level (owner decision
 * 2026-11-16: only Owner and Viewer remain; existing Developer pairings become Viewer).
 *
 * A saved Developer connection is recognised by its granted permission set, which is exactly
 * the old Developer preset and never an Owner grant. It is read as a Viewer: the Developer scope
 * is dropped and the permissions shrink to the single read marker the host also keeps. The
 * conversion only narrows; it never widens a record to Owner and never touches an Owner record.
 *
 * COMPAT(developerRole): remove after 2027-05-16, when previous-release hosts have retired the
 * Developer record shape (docs/protocol-compatibility.md).
 */
const DEVELOPER_PRESET = ["workspace.read", "workspace.write", "daemon.read"] as const;
export const VIEWER_SAVED_PERMISSIONS = ["daemon.read"] as const;

function isDeveloperPreset(permissions: readonly string[]): boolean {
  const unique = new Set(permissions);
  return unique.size === DEVELOPER_PRESET.length && DEVELOPER_PRESET.every((p) => unique.has(p));
}

export function isSavedDeveloperRecord(record: {
  permissions: readonly string[];
  developer?: unknown;
}): boolean {
  return record.developer !== undefined || isDeveloperPreset(record.permissions);
}

/** Returns the same object when nothing changes, so callers can detect a conversion by identity. */
export function savedRecordAsViewer<
  T extends { permissions: readonly string[]; developer?: unknown },
>(record: T): T {
  if (!isSavedDeveloperRecord(record)) return record;
  const { developer: _scope, ...rest } = record;
  return { ...rest, permissions: [...VIEWER_SAVED_PERMISSIONS] } as unknown as T;
}
