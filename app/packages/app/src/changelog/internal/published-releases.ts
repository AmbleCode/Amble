import type { ChangelogRelease } from "./parse-changelog";

/** Only published Amble release records can become release cards. */
export function parsePublishedReleases(value: unknown): ChangelogRelease[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null) return [];
    const release = item as Record<string, unknown>;
    if (
      release.draft !== false ||
      typeof release.tag_name !== "string" ||
      release.tag_name.trim().length === 0 ||
      typeof release.published_at !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T/.test(release.published_at) ||
      typeof release.body !== "string" ||
      release.body.trim().length === 0
    ) {
      return [];
    }
    return [
      {
        version: release.tag_name.replace(/^v(?=\d)/i, ""),
        date: release.published_at.slice(0, 10),
        // A release body may contain arbitrary heading levels; none may create
        // a second release card or an invented installed-version badge.
        highlights: "",
        sections: [{ title: "", body: release.body }],
      },
    ];
  });
}
