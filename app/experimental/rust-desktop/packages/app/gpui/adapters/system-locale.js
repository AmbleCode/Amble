// Strip POSIX codesets and modifiers before passing the host preference to Amble.
export function systemLocale(raw) {
  const tag = raw.trim().split(/[.@]/, 1)[0].replaceAll("_", "-");
  if (!tag || tag === "C" || tag === "POSIX") return "en-US";
  try {
    return Intl.getCanonicalLocales(tag)[0] ?? "en-US";
  } catch {
    return "en-US";
  }
}
