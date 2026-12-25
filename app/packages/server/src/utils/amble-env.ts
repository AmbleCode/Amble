// Amble product environment names. AMBLE_* is the only name read. Earlier names
// were removed in 0.2.9 (ADR-0453 D6) and are ignored.

/**
 * Resolve a daemon setting from the environment.
 *
 * @param env Process environment (or a curated configuration environment).
 * @param name Setting suffix without the prefix, e.g. `"LISTEN"` for `AMBLE_LISTEN`.
 */
export function readAmbleEnv(env: Readonly<NodeJS.ProcessEnv>, name: string): string | undefined {
  return env[`AMBLE_${name}`];
}

/**
 * The environment entries for a value Amble injects for user scripts and agents.
 */
export function ambleEnvPair(name: string, value: string): Record<string, string> {
  return {
    [`AMBLE_${name}`]: value,
  };
}

/** Assign every name onto an env object, including dynamic `SERVICE_<NAME>_*` keys. */
export function assignAmbleEnv(
  target: Record<string, string | undefined>,
  name: string,
  value: string,
): void {
  for (const [key, entry] of Object.entries(ambleEnvPair(name, value))) {
    target[key] = entry;
  }
}
