/** Password managers and credential prompts. Amble's own windows are always excluded. */
export const BUILT_IN_EXCLUDED_APPS = [
  "1password",
  "bitwarden",
  "keepass",
  "keepassxc",
  "lastpass",
  "dashlane",
  "keeper",
  "nordpass",
  "protonpass",
  "enpass",
  "roboform",
  "passwords",
  "keychainaccess",
  "credentialuibroker",
  "consent",
  "securityagent",
  "amble",
] as const;

function normalize(name: string): string {
  return name
    .toLowerCase()
    .replace(/\.(exe|app)$/u, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Matches from the start of the app name, so "1Password 8" and helper processes count. */
export function isExcludedApp(appName: string, added: readonly string[] = []): boolean {
  const name = normalize(appName);
  if (!name) return false;
  return [...BUILT_IN_EXCLUDED_APPS, ...added].some((entry) => {
    const token = normalize(entry);
    return token.length > 0 && name.startsWith(token);
  });
}
