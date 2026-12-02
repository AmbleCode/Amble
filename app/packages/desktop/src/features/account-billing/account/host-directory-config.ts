/**
 * Account discovery (host directory) is on for the desktop build unless the
 * operator sets the kill switch. This mirrors owner-LAN discovery: unset adopts
 * the default-on behavior, an explicit `false`/`0` stays off.
 */
export function hostDirectoryEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  // COMPAT(ambleEnvNames): the LYRE_ name is read until the dated removal.
  const value = env.AMBLE_HOST_DIRECTORY_ENABLED ?? env.LYRE_HOST_DIRECTORY_ENABLED;
  return value !== "false" && value !== "0";
}

/**
 * Seeds the resolved default into the current process so the spawn environment
 * carries it to child processes. An explicit operator choice is preserved.
 */
export function ensureHostDirectoryEnvironment(env: NodeJS.ProcessEnv = process.env): void {
  if (
    env.AMBLE_HOST_DIRECTORY_ENABLED === undefined &&
    env.LYRE_HOST_DIRECTORY_ENABLED === undefined
  ) {
    env.LYRE_HOST_DIRECTORY_ENABLED = "true";
  }
}
