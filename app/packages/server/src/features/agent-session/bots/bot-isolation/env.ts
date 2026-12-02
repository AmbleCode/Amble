const DEFAULT_ALLOWED_ENV = ["PATH", "HOME", "LANG", "TZ", "TERM"] as const;

/** Drops everything not allow-listed so provider keys never reach a bot shell. */
export function sanitizeBotEnv(
  env: Readonly<Record<string, string | undefined>> | undefined,
  extraAllowed: readonly string[] = [],
): Record<string, string> {
  const allowed = new Set<string>([...DEFAULT_ALLOWED_ENV, ...extraAllowed]);
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env ?? {})) {
    if (allowed.has(key) && typeof value === "string") out[key] = value;
  }
  return out;
}
