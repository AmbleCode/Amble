// Adapted from Hermes Agent (MIT, Copyright (c) 2025 Nous Research):
// apps/desktop/electron/preview-certificate-policy.ts.

// Problems a self-made or outdated certificate has. A revoked or malformed
// certificate stays refused, on a local address too.
const OVERRIDABLE = new Set([
  "ERR_CERT_AUTHORITY_INVALID",
  "ERR_CERT_COMMON_NAME_INVALID",
  "ERR_CERT_DATE_INVALID",
  "ERR_CERT_WEAK_KEY",
  "ERR_CERT_WEAK_SIGNATURE_ALGORITHM",
]);

/**
 * Loopback, private IPv4 and mDNS names, read off the address alone: a public
 * name that happens to resolve to a private address does not count. URL parsing
 * has already turned every IPv4 spelling into dotted decimal.
 */
export function isLocalNetworkUrl(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  const ipv4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host);
  if (!ipv4) {
    return host === "localhost" || host === "[::1]" || /[^.]\.local$/.test(host);
  }
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export function mayOpenUntrustedCertificate(url: string, error: string): boolean {
  return OVERRIDABLE.has(error.replace(/^net::/, "")) && isLocalNetworkUrl(url);
}
