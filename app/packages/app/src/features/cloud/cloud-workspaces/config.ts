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

export function configuredCloudControlEndpoint(): string | null {
  return cloudControlEndpoint(process.env.EXPO_PUBLIC_LYRE_CLOUD_CONTROL_URL);
}
