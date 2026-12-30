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
  /**
   * Whether an agent may target Amble itself. Absent means off, which is the original rule: Amble
   * is never a target. Written only by the owner route, like the allowlist.
   */
  ambleControl?: Partial<AmbleControlSettings>;
}

/**
 * Every action on Amble shows the owner an approval first, each time, and an Allow adds nothing to
 * the allowlist. `allowed_apps` (no per-action prompt) let an agent click its own permission mode,
 * so it is no longer honoured: it is still accepted from older clients and saved files and read as
 * `ask`.
 */
export const AMBLE_CONTROL_MODES = ["ask", "allowed_apps"] as const;
export type AmbleControlMode = (typeof AMBLE_CONTROL_MODES)[number];

export interface AmbleControlSettings {
  enabled: boolean;
  mode: AmbleControlMode;
  /**
   * Whether a Bot may also target Amble. Needs `enabled` too; a Bot then follows `mode`. Agents
   * and Talk, it clicks follow `enabled` alone.
   */
  bots: boolean;
}

export const DEFAULT_AMBLE_CONTROL: AmbleControlSettings = {
  enabled: false,
  mode: "ask",
  bots: false,
};

export const DEFAULT_COMPUTER_USE_SETTINGS: ComputerUseSettings = {
  enabled: false,
  appAllowlist: [],
  ambleControl: DEFAULT_AMBLE_CONTROL,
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
  input: { enabled?: unknown; appAllowlist?: unknown; ambleControl?: unknown } | undefined,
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
  return {
    enabled: input?.enabled === true,
    appAllowlist,
    ambleControl: normalizeAmbleControl(input?.ambleControl),
  };
}

/**
 * Only an explicit `enabled: true` turns Amble control on, and only a known mode counts. An old
 * stored config has neither, so it stays off; an unknown mode falls back to the stricter `ask`.
 */
export function normalizeAmbleControl(input: unknown): AmbleControlSettings {
  if (typeof input !== "object" || input === null) return { ...DEFAULT_AMBLE_CONTROL };
  const record = input as { enabled?: unknown; mode?: unknown; bots?: unknown };
  return {
    enabled: record.enabled === true,
    mode: "ask",
    bots: record.bots === true,
  };
}

export function ambleControlOf(settings: ComputerUseSettings): AmbleControlSettings {
  return normalizeAmbleControl(settings.ambleControl);
}

/**
 * True when `next` gives an agent more reach on this computer than `prev`: computer use or Amble
 * control turned on, Bots newly allowed, or an application newly listed. Any of them is a way out
 * of its own permissions for an agent clicking through Settings. Narrowing is never widening.
 */
export function widensComputerUse(prev: ComputerUseSettings, next: ComputerUseSettings): boolean {
  const before = ambleControlOf(prev);
  const after = ambleControlOf(next);
  if (next.enabled && !prev.enabled) return true;
  if (after.enabled && !before.enabled) return true;
  if (after.bots && !before.bots) return true;
  return next.appAllowlist.some((entry) => !isAppAllowlisted(prev, entry));
}

export function isAppAllowlisted(settings: ComputerUseSettings, app: string): boolean {
  const key = normalizeAppName(app);
  return settings.appAllowlist.some((entry) => normalizeAppName(entry) === key);
}
