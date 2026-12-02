/** Shown only when neither an explicit name nor an OS hostname is known. */
export const HOST_DISPLAY_NAME_FALLBACK = "Unknown computer";
const HOST_DISPLAY_NAME_MAX_LENGTH = 80;
const KNOWN_HOSTNAME_CASING: Readonly<Record<string, string>> = {
  pc: "PC",
  macbook: "MacBook",
  imac: "iMac",
  iphone: "iPhone",
  ipad: "iPad",
  thinkpad: "ThinkPad",
};

export interface HostDisplayNameSource {
  /** The connected daemon's own advertised name from server_info. */
  advertisedName?: string | null;
  label?: string | null;
  hostname?: string | null;
  serverId?: string | null;
}

function stripControlCharacters(value: string): string {
  let output = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    output += code <= 0x1f || code === 0x7f ? " " : character;
  }
  return output;
}

export function sanitizeHostDisplayName(value: string | null | undefined): string | null {
  if (!value) return null;
  const collapsed = stripControlCharacters(value).replace(/\s+/g, " ").trim();
  return collapsed.length > 0 ? collapsed.slice(0, HOST_DISPLAY_NAME_MAX_LENGTH) : null;
}

/** Turn a discovered network hostname into a readable fallback; the profile keeps the original. */
function friendlyHostname(hostname: string): string {
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/u.test(hostname) || hostname.includes(":")) {
    return HOST_DISPLAY_NAME_FALLBACK;
  }
  const firstLabel = hostname.replace(/\.$/u, "").split(".")[0] ?? hostname;
  const words = firstLabel.replace(/[-_]+/gu, " ").trim();
  if (!words) return hostname;
  const titled = words
    .split(/\s+/u)
    .map(
      (word) =>
        KNOWN_HOSTNAME_CASING[word.toLowerCase()] ?? word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(" ");
  return titled.replace(/^([A-Za-z]+)s (MacBook|Mac|PC|Laptop|Desktop)\b/u, "$1's $2");
}

function sameHostName(left: string, right: string): boolean {
  return (
    left.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "") ===
    right.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "")
  );
}

/**
 * The user-visible host name. The live daemon name wins when supplied, followed
 * by a saved local label, its OS hostname and a generic fallback. A stored label
 * equal to the server id is the "no name yet" sentinel and is never shown.
 */
export function resolveHostDisplayName(input: HostDisplayNameSource): string {
  const advertisedName = sanitizeHostDisplayName(input.advertisedName);
  const serverId = input.serverId?.trim() || null;
  const label = sanitizeHostDisplayName(input.label);
  const hostname = sanitizeHostDisplayName(input.hostname);
  const hostnameFallback = hostname ? friendlyHostname(hostname) : null;
  if (advertisedName) {
    const advertisedIsHostname =
      hostnameFallback &&
      (advertisedName === hostname || sameHostName(advertisedName, hostnameFallback));
    return advertisedIsHostname ? friendlyHostname(advertisedName) : advertisedName;
  }
  if (label && label !== serverId) {
    // A discovered hostname can also be persisted as the profile label. Preserve an
    // independently chosen alias, while presenting hostname-shaped labels consistently.
    if (hostnameFallback && sameHostName(label, hostnameFallback)) return hostnameFallback;
    if (/(?:\.local|\.ts\.net)\.?$/iu.test(label)) return friendlyHostname(label);
    return label;
  }
  if (hostnameFallback && hostname !== serverId) return hostnameFallback;
  return HOST_DISPLAY_NAME_FALLBACK;
}

export function hostDisplayName(host: {
  label?: string | null;
  hostname?: string | null;
  serverId: string;
}): string {
  return resolveHostDisplayName(host);
}
