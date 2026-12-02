/**
 * One app per line, or comma separated. Blanks collapse and duplicates fold
 * case-insensitively, matching the host's normalization so the saved text looks
 * like what the host will store.
 */
export function parseAllowlist(value: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of value.split(/[\n,]/)) {
    const trimmed = entry.trim().replace(/\s+/g, " ");
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

/** Same comparison the host uses: case and whitespace do not distinguish two apps. */
function appKey(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * The textarea text with `app` added or removed, one app per line. The picker edits the
 * draft rather than saving, so Save stays the only write and a half-edited list is not stored.
 */
export function toggleAllowlistApp(draft: string, app: string): string {
  const key = appKey(app);
  const current = parseAllowlist(draft);
  const next = current.some((entry) => appKey(entry) === key)
    ? current.filter((entry) => appKey(entry) !== key)
    : [...current, app.trim().replace(/\s+/g, " ")];
  return next.join("\n");
}

/** Installed apps matching the search text, selected ones kept in the list so they can be undone. */
export function filterApps(apps: readonly string[], query: string): string[] {
  const needle = query.trim().toLowerCase();
  return needle ? apps.filter((app) => app.toLowerCase().includes(needle)) : [...apps];
}

/** Apps already allowed but absent from the scan (renamed, portable, typed by hand). */
export function extraAllowedApps(
  allowed: readonly string[],
  installed: readonly string[],
): string[] {
  const known = new Set(installed.map(appKey));
  return allowed.filter((app) => !known.has(appKey(app)));
}
