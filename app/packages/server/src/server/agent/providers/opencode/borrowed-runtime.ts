import type { ProviderRuntimeSettings } from "../../provider-launch-config.js";

/** Borrow the configured CLI and storage, without borrowing its account/configuration. */
export function borrowedOpenCodeRuntime(
  configured: ProviderRuntimeSettings | undefined,
  env: Record<string, string>,
): ProviderRuntimeSettings {
  const launchEnv: Record<string, string> = {};
  for (const key of ["PATH", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME", "OPENCODE_DB"]) {
    const value = configured?.env?.[key];
    if (value !== undefined) launchEnv[key] = value;
  }
  return { command: configured?.command, env: { ...launchEnv, ...env } };
}
