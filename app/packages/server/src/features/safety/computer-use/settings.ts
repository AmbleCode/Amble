/**
 * Host-owned per-computer computer-use permission.
 *
 * Off by default. The switch alone grants nothing: every app-scoped call must
 * also name an app on the allowlist. On Windows the service resolves that name to
 * a running process and sends its pid, so a window title cannot carry the call to
 * another app. There is no account-wide equivalent, the allowlist is meant to be
 * written only by the owner, and turning the switch off denies the next call
 * rather than tearing down a running helper.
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

/**
 * Case-, whitespace- and `.exe`-insensitive key for comparing app names across platforms. The
 * Windows helper accepts "Notepad.exe" for "Notepad"; the allowlist and the Stop allowance must
 * treat both as the same application or an Owner's Allow would not cover the retry.
 */
export function normalizeAppName(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/\.exe$/, "");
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
    const key = normalizeAppName(trimmed);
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
