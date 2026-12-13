import { describe, expect, it } from "vitest";
import { formatMessageTimestamp } from "@/utils/time";
import { artifactDetails, splitArtifactName } from "./row-details";

const upload = { kind: "file" as const, id: "a", path: "/uploads/a", mimeType: "" };

describe("splitArtifactName", () => {
  it.each([
    ["lyrestudio-audit-brief.md", "lyrestudio-audit-brief", ".md"],
    ["backup.tar.gz", "backup.tar", ".gz"],
    ["Makefile", "Makefile", ""],
    [".gitignore", ".gitignore", ""],
    ["Version 2. final draft", "Version 2. final draft", ""],
  ])("splits %s", (name, stem, extension) => {
    expect(splitArtifactName(name)).toEqual({ stem, extension });
  });
});

describe("artifactDetails", () => {
  const capturedAt = new Date(2026, 11, 7, 15, 40).getTime();
  const now = new Date(2026, 11, 7, 18, 0);
  const time = formatMessageTimestamp(new Date(capturedAt), now);

  it("lists type, size and time", () => {
    expect(
      artifactDetails({ ...upload, label: "notes.pdf", byteSize: 2048, capturedAt }, now),
    ).toBe(`PDF · 2.0 KB · ${time}`);
  });

  it("leaves out what the conversation does not carry", () => {
    expect(artifactDetails({ ...upload, label: "brief.md" }, now)).toBe("Markdown");
    expect(artifactDetails({ ...upload, label: "Makefile", capturedAt }, now)).toBe(time);
  });

  it("reads a replayed screenshot's type from its data URI", () => {
    expect(
      artifactDetails(
        { kind: "screenshot", id: "s", label: "Screenshot", dataUri: "data:image/png;base64,AA" },
        now,
      ),
    ).toBe("PNG");
  });
});
