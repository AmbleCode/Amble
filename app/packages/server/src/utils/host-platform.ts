import { platform as getPlatform } from "node:os";

/** The closed set the app renders a platform icon for. Never a raw OS string. */
export type HostPlatform = "macos" | "windows" | "linux";

const PLATFORM_BY_OS: Record<string, HostPlatform> = {
  darwin: "macos",
  win32: "windows",
  linux: "linux",
};

/**
 * Map an OS platform identifier to the bounded display set. Anything else
 * (android, ios, freebsd, an unexpected value) returns null so callers omit the
 * field rather than emit an unbounded string. Like the host display name this
 * is display-only, never an identity, admission or routing field.
 */
export function sanitizeHostPlatform(value: string | null | undefined): HostPlatform | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return Object.hasOwn(PLATFORM_BY_OS, normalized) ? (PLATFORM_BY_OS[normalized] ?? null) : null;
}

/** Resolve this daemon's platform, or null when the OS is outside the set. */
export function resolveDaemonPlatform(): HostPlatform | null {
  return sanitizeHostPlatform(getPlatform());
}
