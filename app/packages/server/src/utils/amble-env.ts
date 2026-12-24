// Amble product environment names. AMBLE_* is the only name core code reads. The PASEO_* names
// were removed in 0.2.9 (ADR-0453 D6); LYRE_* is the name earlier Amble builds used and is copied
// onto AMBLE_* at each entry point.
//
// COMPAT(ambleEnvNames): remove the LYRE_ fallbacks after 2027-03-20 once supported installs no
// longer set the old names.

/**
 * Daemon settings an operator may set under an Amble or Amble name. Only these are mapped;
 * other LYRE_ and AMBLE_ variables belong to Amble-only features and are read by name.
 */
export const PRODUCT_ENV_SETTINGS = [
  "HOME",
  "LISTEN",
  "HOST",
  "PASSWORD",
  "WEB_UI_ENABLED",
  "RELAY_ENABLED",
  "RELAY_ENDPOINT",
  "RELAY_PUBLIC_ENDPOINT",
  "RELAY_USE_TLS",
  "RELAY_PUBLIC_USE_TLS",
  "TRUSTED_PROXIES",
  "CORS_ORIGINS",
  "ALLOWED_HOSTS",
  "HOSTNAMES",
  "LOG",
  "LOG_LEVEL",
  "LOG_FORMAT",
  "LOG_FILE_PATH",
  "LOCAL_MODELS_DIR",
  "DESKTOP_MANAGED",
  "ELECTRON_USER_DATA_DIR",
  "ELECTRON_FLAGS",
  "DESKTOP_SANDBOX_REASON",
  "DEBUG",
  "APP_BASE_URL",
  "TEST_APP_NAME",
  "SUPERVISED",
  "NODE_ENV",
  "PLUGIN_REGISTRY",
  "SKIP_PLUGIN_LICENSE_CHECK",
  "PRIMARY_LAN_IP",
  "OPENCODE_BRIDGE_URL",
  "DICTATION_ENABLED",
  "TERMINAL_SURVIVAL",
  "HUB_URL",
  "HUB_API_KEY",
] as const;

/**
 * Resolve a daemon setting from the environment.
 *
 * @param env Process environment (or a curated configuration environment).
 * @param name Setting suffix without the prefix, e.g. `"LISTEN"` for `AMBLE_LISTEN`.
 */
export function readAmbleEnv(env: Readonly<NodeJS.ProcessEnv>, name: string): string | undefined {
  return env[`AMBLE_${name}`] ?? env[`LYRE_${name}`];
}

/**
 * Every environment name for a value Amble injects for user scripts and agents.
 * New scripts read `AMBLE_*`; the `LYRE_*` entries keep existing scripts working.
 */
export function ambleEnvPair(name: string, value: string): Record<string, string> {
  return {
    [`AMBLE_${name}`]: value,
    [`LYRE_${name}`]: value,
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

/**
 * Copy `LYRE_<NAME>` onto `AMBLE_<NAME>` for the daemon settings above when only the older name is set,
 * then copy every `AMBLE_<NAME>` onto `LYRE_<NAME>` for the settings Amble-only code reads.
 * Precedence is AMBLE_ over LYRE_, and a name that is not set is never created.
 * Call once at a process entry point, before any configuration is read.
 */
export function applyProductEnvAliases(env: NodeJS.ProcessEnv = process.env): void {
  for (const name of PRODUCT_ENV_SETTINGS) {
    const value = env[`AMBLE_${name}`] ?? env[`LYRE_${name}`];
    if (value !== undefined) {
      env[`AMBLE_${name}`] = value;
    }
  }
  // Amble-only features (cloud, account, routing, previews, build tooling) still read their
  // settings as LYRE_<NAME>. An AMBLE_<NAME> value takes precedence over LYRE_<NAME>, so a
  // person can use the Amble name for any of them while an existing script that sets
  // LYRE_<NAME> keeps working. Nothing is created for a name that is not set.
  for (const key of Object.keys(env)) {
    if (!key.startsWith("AMBLE_") || key.length === "AMBLE_".length) continue;
    const value = env[key];
    if (value !== undefined) env[`LYRE_${key.slice("AMBLE_".length)}`] = value;
  }
}
