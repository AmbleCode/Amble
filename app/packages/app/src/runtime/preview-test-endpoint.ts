/** Only test web bundles opt into the bounded sample session on their own origin. */
export function previewTestEndpoint(input: {
  enabled: boolean;
  metroPort: string | undefined;
  location?: { hostname: string; host: string; port: string; protocol: string };
  override: string | null;
}): string | null {
  const page = input.location;
  if (!input.enabled || !page || !["http:", "https:"].includes(page.protocol))
    return input.override;
  const direct =
    ["localhost", "127.0.0.1", "[::1]"].includes(page.hostname) && page.port === input.metroPort;
  return direct ? input.override : page.host;
}

export function isPreviewTestEndpoint(endpoint: string): boolean {
  return previewTestWebSocketUrl(endpoint) !== null;
}

export function previewTestWebSocketUrl(endpoint: string): string | null {
  if (process.env.EXPO_PUBLIC_AMBLE_TEST_HOST_BRIDGE !== "1" || typeof window === "undefined")
    return null;
  const page = window.location;
  const matches =
    endpoint === page.host ||
    (["127.0.0.1", "[::1]"].includes(page.hostname) && endpoint === `localhost:${page.port}`);
  if (
    !(
      matches &&
      previewTestEndpoint({
        enabled: true,
        metroPort: process.env.EXPO_PUBLIC_AMBLE_TEST_METRO_PORT,
        location: page,
        override: null,
      }) === page.host
    )
  )
    return null;
  return `${page.protocol === "https:" ? "wss" : "ws"}://${page.host}/ws`;
}
