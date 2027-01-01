// Amble product environment names. AMBLE_* is the Amble name for daemon settings that the
// core code reads as PASEO_* and earlier Amble builds read as LYRE_*. Core
// files keep reading PASEO_*: each process entry point calls applyProductEnvAliases() once,
// so a script that still sets PASEO_* or LYRE_* behaves as before.
//
// COMPAT(ambleEnvNames): remove the LYRE_ and PASEO_ fallbacks after 2027-03-20 once supported
// installs no longer set the old names.

// oxlint-disable-next-line paseo/no-sync-io -- one lookup at process entry, before any async work
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Settings that decide which data and port a daemon takes. Paseo reads the same PASEO_ names,
 * so where Paseo is installed they are taken to be Paseo's.
 */
const PASEO_OWNED_SETTINGS = ["HOME", "LISTEN"] as const;

/**
 * Set to "1" where PASEO_HOME and PASEO_LISTEN are meant for Amble even though Paseo's data is
 * present: Amble's container image, service module, development scripts and tests.
 */
export const INHERIT_PASEO_ENV = "AMBLE_INHERIT_PASEO_ENV";

/** Paseo's daemon writes this file the first time it starts. */
export function isPaseoInstalled(userHome: string = os.homedir()): boolean {
  // oxlint-disable-next-line paseo/no-sync-io -- one lookup at process entry, before any async work
  return existsSync(path.join(userHome, ".paseo", "config.json"));
}

function dropPaseoOwnedSettings(env: NodeJS.ProcessEnv, paseoInstalled: () => boolean): void {
  if (env[INHERIT_PASEO_ENV] === "1") return;
  for (const name of PASEO_OWNED_SETTINGS) {
    if (env[`PASEO_${name}`] === undefined) continue;
    // Launchers pass AMBLE_<NAME> beside PASEO_<NAME>; the alias step keeps the pair consistent.
    if (env[`AMBLE_${name}`] !== undefined || env[`LYRE_${name}`] !== undefined) continue;
    if (paseoInstalled()) delete env[`PASEO_${name}`];
  }
}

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

/** The settings a person sets by hand. The rest are passed between Amble's own processes. */
const OPERATOR_SETTINGS = PRODUCT_ENV_SETTINGS.filter((name) =>
  /^(HOME|LISTEN|HOST|HOSTNAMES|PASSWORD|WEB_UI_ENABLED|RELAY_|TRUSTED_PROXIES|CORS_ORIGINS|ALLOWED_HOSTS|LOG|LOCAL_MODELS_DIR|HUB_)/.test(
    name,
  ),
);

/**
 * One line for each setting that is still set only under an earlier name. Names variables and
 * never their values, which can be passwords or keys.
 */
export function earlierEnvNameWarnings(env: Readonly<NodeJS.ProcessEnv>): string[] {
  return OPERATOR_SETTINGS.flatMap((name) => {
    if (env[`AMBLE_${name}`] !== undefined) return [];
    const earlier = [`LYRE_${name}`, `PASEO_${name}`].find((key) => env[key] !== undefined);
    return earlier
      ? [`${earlier} is an earlier name and will stop working. Set AMBLE_${name} instead.`]
      : [];
  });
}

/**
 * Resolve a daemon setting from the environment.
 *
 * @param env Process environment (or a curated configuration environment).
 * @param name Setting suffix without the prefix, e.g. `"LISTEN"` for `AMBLE_LISTEN`.
 */
export function readAmbleEnv(env: Readonly<NodeJS.ProcessEnv>, name: string): string | undefined {
  return env[`AMBLE_${name}`] ?? env[`LYRE_${name}`] ?? env[`PASEO_${name}`];
}

/**
 * Every environment name for a value Amble injects for user scripts and agents.
 * New scripts read `AMBLE_*`; the `LYRE_*` and `PASEO_*` entries keep existing scripts working.
 */
export function ambleEnvPair(name: string, value: string): Record<string, string> {
  return {
    [`AMBLE_${name}`]: value,
    [`LYRE_${name}`]: value,
    [`PASEO_${name}`]: value,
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
 * Copy `AMBLE_<NAME>` (then `LYRE_<NAME>`) onto `PASEO_<NAME>` for the daemon settings above,
 * then copy every `AMBLE_<NAME>` onto `LYRE_<NAME>` for the settings Amble-only code reads.
 * Precedence is AMBLE_ over LYRE_ over PASEO_, and a name that is not set is never created.
 * Call once at a process entry point, before any configuration is read.
 *
 * Where Paseo is installed, a PASEO_HOME or PASEO_LISTEN with no Amble counterpart is removed
 * first, so Paseo's settings never move Amble's data or port.
 */
export function applyProductEnvAliases(
  env: NodeJS.ProcessEnv = process.env,
  paseoInstalled: () => boolean = isPaseoInstalled,
): void {
  dropPaseoOwnedSettings(env, paseoInstalled);
  for (const name of PRODUCT_ENV_SETTINGS) {
    const value = env[`AMBLE_${name}`] ?? env[`LYRE_${name}`];
    if (value !== undefined) {
      env[`PASEO_${name}`] = value;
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
