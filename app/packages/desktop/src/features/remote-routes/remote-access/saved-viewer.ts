/**
 * Saved owner-connection conversion for the retired Developer access level (owner decision
 * 2026-11-16: only Owner and Viewer remain; existing Developer pairings become Viewer).
 *
 * A record is a Developer record when it still carries a Developer scope or its permissions are
 * exactly the old Developer preset. It is read as a Viewer: the scope is dropped and the
 * permissions shrink to the read marker. The conversion only narrows and never touches an Owner
 * record.
 *
 * COMPAT(developerRole): remove after 2027-05-16 (docs/protocol-compatibility.md).
 */
const DEVELOPER_PRESET = ["workspace.read", "workspace.write", "daemon.read"] as const;

export function isSavedDeveloperRecord(record: {
  permissions: readonly string[];
  developer?: unknown;
}): boolean {
  const unique = new Set(record.permissions);
  return (
    record.developer !== undefined ||
    (unique.size === DEVELOPER_PRESET.length && DEVELOPER_PRESET.every((p) => unique.has(p)))
  );
}

/** Returns the same object when nothing changes. */
export function savedRecordAsViewer<
  T extends { permissions: readonly string[]; developer?: unknown },
>(record: T): T {
  if (!isSavedDeveloperRecord(record)) return record;
  const { developer: _scope, ...rest } = record;
  return { ...rest, permissions: ["daemon.read"] } as unknown as T;
}
