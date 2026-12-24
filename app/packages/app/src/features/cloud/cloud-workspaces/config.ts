/** Public service location only. Never derive cloud authority from the selected computer. */
export function cloudControlEndpoint(value: string | undefined): string | null {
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
    return url.href.replace(/\/$/, "");
  } catch {
    return null;
  }
}

/**
 * Public Amble Cloud control service, the same default the desktop app uses. Location only; it
 * carries no credential.
 */
export const DEFAULT_CLOUD_CONTROL_ORIGIN = "https://amble-cloud-control.fly.dev";

/**
 * Where phone and web builds reach Amble Cloud. A build may name another service, or set the
 * variable to an empty value to leave Cloud out. An invalid value is unavailable, never the default.
 */
export function configuredCloudControlEndpoint(
  value: string | undefined = process.env.EXPO_PUBLIC_AMBLE_CLOUD_CONTROL_URL,
): string | null {
  return cloudControlEndpoint(value === undefined ? DEFAULT_CLOUD_CONTROL_ORIGIN : value);
}
