/**
 * Host-owned per-computer computer-use permission.
 *
 * Off by default. The switch alone grants nothing: every app-scoped call must
 * also name an app on the allowlist. The name check does not confine the call on
 * Windows (ADR-0398). There is no account-wide equivalent, the allowlist is meant
 * to be written only by the owner, and turning the switch off denies the next
 * call rather than tearing down a running helper.
 */
export interface ComputerUseSettings {
  enabled: boolean;
  appAllowlist: string[];
}

export const DEFAULT_COMPUTER_USE_SETTINGS: ComputerUseSettings = {
  enabled: false,
  appAllowlist: [],
};

export const MAX_ALLOWED_APPS = 50;
export const MAX_APP_NAME_LENGTH = 200;

/** Case- and whitespace-insensitive key for comparing app names across platforms. */
export function normalizeAppName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Coerce stored or submitted settings into one shape. Unknown keys are dropped,
 * duplicate apps collapse, and the list is bounded so a paired client cannot
 * grow it without limit. An absent `enabled` is off.
 */
export function normalizeComputerUseSettings(
  input: { enabled?: unknown; appAllowlist?: unknown } | undefined,
): ComputerUseSettings {
  const appAllowlist: string[] = [];
  const seen = new Set<string>();
  const candidates = Array.isArray(input?.appAllowlist) ? input.appAllowlist : [];
  for (const entry of candidates) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim().replace(/\s+/g, " ");
    if (!trimmed || trimmed.length > MAX_APP_NAME_LENGTH) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    appAllowlist.push(trimmed);
    if (appAllowlist.length >= MAX_ALLOWED_APPS) break;
  }
  return { enabled: input?.enabled === true, appAllowlist };
}

export function isAppAllowlisted(settings: ComputerUseSettings, app: string): boolean {
  const key = normalizeAppName(app);
  return settings.appAllowlist.some((entry) => normalizeAppName(entry) === key);
}
