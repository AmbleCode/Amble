import { describe, expect, it } from "vitest";
import { parsePublishedReleases } from "./published-releases";

const published = {
  tag_name: "v0.1.1-beta.1",
  draft: false,
  prerelease: true,
  published_at: "2026-09-12T12:00:00Z",
  body: "### Fixed\n\nA Amble release note.\n\n## 9.0.0\nA heading inside the note.",
};

describe("published Amble releases", () => {
  it("keeps published beta notes and does not interpret body headings as releases", () => {
    expect(parsePublishedReleases([published])).toEqual([
      {
        version: "0.1.1-beta.1",
        date: "2026-09-12",
        highlights: "",
        sections: [{ title: "", body: published.body }],
      },
    ]);
  });

  it("does not present drafts, missing notes or unpublished records as releases", () => {
    expect(
      parsePublishedReleases([
        { ...published, draft: true },
        { ...published, published_at: null },
        { ...published, body: " " },
        { ...published, tag_name: "" },
      ]),
    ).toEqual([]);
  });

  it("ignores invalid API responses and malformed records", () => {
    expect(parsePublishedReleases({ message: "Not Found" })).toEqual([]);
    expect(parsePublishedReleases([null, 3, {}, { ...published, body: 123 }])).toEqual([]);
  });
});
