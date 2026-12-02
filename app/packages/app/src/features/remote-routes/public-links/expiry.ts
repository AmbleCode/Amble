export type LinkLifetime = "never" | "hour" | "day" | "week" | "custom";

export const LINK_LIFETIMES = [
  { id: "never", value: "never", label: "Until I stop sharing" },
  { id: "hour", value: "hour", label: "1 hour" },
  { id: "day", value: "day", label: "1 day" },
  { id: "week", value: "week", label: "1 week" },
  { id: "custom", value: "custom", label: "Custom hours" },
] satisfies { id: string; value: LinkLifetime; label: string }[];

export function publicLinkExpiry(
  lifetime: LinkLifetime,
  hours: string,
  now = Date.now(),
): { expiresAt: number | null; error: string | null } {
  if (lifetime === "never") return { expiresAt: null, error: null };
  const durations = { hour: 1, day: 24, week: 168 };
  const duration = lifetime === "custom" ? Number(hours) : durations[lifetime];
  const expiresAt = now + Math.round(duration * 3_600_000);
  if (
    (lifetime === "custom" && !/^\d+(?:\.\d+)?$/.test(hours.trim())) ||
    duration <= 0 ||
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= now ||
    expiresAt > 8_640_000_000_000_000
  ) {
    return { expiresAt: null, error: "Enter a positive number of hours, such as 2 or 0.5." };
  }
  return { expiresAt, error: null };
}

/** Refresh exactly at access expiry; long lifetimes must not overflow browser timers. */
export function schedulePublicLinkExpiry(expiresAt: number, onExpire: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const check = () => {
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) onExpire();
    else timer = setTimeout(check, Math.min(remaining, 2_147_483_647));
  };
  check();
  return () => {
    if (timer !== undefined) clearTimeout(timer);
  };
}
