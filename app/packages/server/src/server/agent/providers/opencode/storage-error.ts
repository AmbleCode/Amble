/** Explain the known startup guard without exposing other native process output. */
export function openCodeStorageError(output: string): string | undefined {
  if (!output.includes("Database is not empty and has no session table")) return undefined;
  return (
    "OpenCode cannot open its database. A newer OpenCode version may have migrated it. " +
    "Keep the existing database. Use an Amble-supported OpenCode version compatible with it, or configure a separate " +
    "XDG_DATA_HOME for new Amble sessions. A separate directory has separate history and may require signing in again."
  );
}
