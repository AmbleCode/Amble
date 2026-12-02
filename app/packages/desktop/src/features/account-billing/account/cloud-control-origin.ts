/** Public Amble Cloud control service. Location only; it carries no credential. */
export const DEFAULT_CLOUD_CONTROL_ORIGIN = "https://amble-cloud-control.fly.dev";

/**
 * Origin the desktop main process sends Cloud requests to. `AMBLE_CLOUD_CONTROL_URL` (or the earlier `LYRE_CLOUD_CONTROL_URL`) overrides
 * the default so a pilot or staging service can be selected, and an empty value turns Cloud
 * off. An invalid override resolves to unavailable rather than silently using the default.
 */
export function resolveCloudControlOrigin(env: NodeJS.ProcessEnv): string | null {
  // COMPAT(ambleEnvNames): the LYRE_ name is read until the dated removal.
  const override = env.AMBLE_CLOUD_CONTROL_URL ?? env.LYRE_CLOUD_CONTROL_URL;
  const value = override === undefined ? DEFAULT_CLOUD_CONTROL_ORIGIN : override;
  if (!value || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/"
    )
      return null;
    return url.origin;
  } catch {
    return null;
  }
}
