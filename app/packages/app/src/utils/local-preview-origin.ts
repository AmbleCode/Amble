// Loopback origins may use the local preview gateway. Amble serves its own web
// client through a "<script>--<workspace>.localhost" proxy, which is loopback by
// definition; requiring the bare "localhost" hostname made private app viewing
// unavailable inside the embedded Studio.
export function isLocalPreviewHost(
  location: { hostname: string; protocol: string } | null | undefined,
): boolean {
  if (!location || location.protocol !== "http:") return false;
  const hostname = location.hostname.toLowerCase();
  return hostname === "localhost" || hostname.endsWith(".localhost");
}
