import { hostname as getHostname } from "node:os";
import { getHostName } from "../server/host-name.js";

/** Shown only when the OS reports no usable hostname. Never a server id. */
export const UNKNOWN_COMPUTER_NAME = "Unknown computer";
/**
 * Explicit display-name override. A container's OS hostname is its opaque Docker
 * id and cannot carry spaces or capitals (RFC 1123), so a container recipe sets
 * this to advertise a readable name instead. Sanitized like any other value, so
 * an unusable override falls back rather than being published raw.
 */
export const HOST_DISPLAY_NAME_ENV = "AMBLE_HOST_DISPLAY_NAME";
const MAX_HOST_DISPLAY_NAME_LENGTH = 80;

/**
 * The daemon's human host name is its OS hostname, trimmed of control
 * characters and collapsed whitespace so it is safe in logs, JSON, the web UI
 * title and the account directory entry. Returns null when nothing usable
 * remains.
 */
function stripControlCharacters(value: string): string {
  let output = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    output += code <= 0x1f || code === 0x7f ? " " : character;
  }
  return output;
}

export function sanitizeHostDisplayName(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const collapsed = stripControlCharacters(value).replace(/\s+/g, " ").trim();
  if (collapsed.length === 0) return null;
  return collapsed.slice(0, MAX_HOST_DISPLAY_NAME_LENGTH);
}

/**
 * Resolve this daemon's display name with a stable fallback. Precedence is an
 * explicit env override (containers), then the user's saved name, then the OS
 * name (ComputerName on macOS). Every candidate is sanitized; an unusable one
 * falls through rather than being published.
 */
export function resolveDaemonHostDisplayName(
  override: string | undefined = process.env[HOST_DISPLAY_NAME_ENV],
  persisted?: string | null,
): string {
  return (
    sanitizeHostDisplayName(override) ??
    sanitizeHostDisplayName(persisted) ??
    sanitizeHostDisplayName(getHostName()) ??
    sanitizeHostDisplayName(getHostname()) ??
    UNKNOWN_COMPUTER_NAME
  );
}

/**
 * The DNS-SD TXT label other devices find this computer by. A user-chosen or
 * env-override name is advertised on its own; the OS-hostname default keeps the
 * historical `name (hostname)` suffix so two machines with the same hostname
 * stay distinguishable.
 */
export function resolveDaemonDiscoveryLabel(persisted?: string | null): string {
  const explicit =
    sanitizeHostDisplayName(process.env[HOST_DISPLAY_NAME_ENV]) ??
    sanitizeHostDisplayName(persisted);
  if (explicit) return explicit;
  return `${resolveDaemonHostDisplayName()} (${getHostname()})`;
}
