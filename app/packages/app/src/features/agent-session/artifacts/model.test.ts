import { describe, expect, it } from "vitest";
import type { ArtifactVersion } from "@getpaseo/protocol/artifacts";
import {
  artifactKindLabel,
  artifactLineCount,
  artifactVersionLabel,
  latestVersion,
  mergeVersions,
  selectVersion,
  artifactDownload,
} from "./model";

function version(id: string, number: number): ArtifactVersion {
  return {
    id,
    artifactId: "a1",
    version: number,
    title: "Report",
    content: `body ${number}`,
    contentHash: "a".repeat(64),
    createdAt: `2026-11-0${number}T00:00:00.000Z`,
  };
}

describe("published artifact versions", () => {
  it("selects the latest or an exact older version", () => {
    const versions = [version("v1", 1), version("v2", 2)];
    expect(latestVersion(versions)?.id).toBe("v2");
    expect(selectVersion(versions)?.id).toBe("v2");
    expect(selectVersion(versions, "v1")?.content).toBe("body 1");
    expect(selectVersion(versions, "missing")).toBeNull();
    expect(latestVersion([])).toBeNull();
  });

  it("merges one version without duplicating it, oldest first", () => {
    const merged = mergeVersions([version("v2", 2)], version("v1", 1));
    expect(mergeVersions(merged, version("v2", 2)).map((entry) => entry.id)).toEqual(["v1", "v2"]);
  });

  it("labels kinds and versions for display", () => {
    expect(artifactKindLabel("diagram")).toBe("Diagram");
    expect(artifactVersionLabel(version("v2", 2))).toBe("v2 · 2026-11-02");
  });

  it("counts content lines without inventing one for empty content", () => {
    expect(artifactLineCount("")).toBe(0);
    expect(artifactLineCount("one")).toBe(1);
    expect(artifactLineCount("one\ntwo\n")).toBe(3);
  });
});

describe("artifactDownload", () => {
  const saved = { id: "v", version: 1, createdAt: "2026-12-21T00:00:00.000Z", content: "# Hi" };
  const save = (kind: "markdown" | "html" | "diagram" | "image", title = "Q3 / plan") =>
    artifactDownload({ kind, title }, saved as never);

  it("names a file after the title with the kind's extension", () => {
    expect(save("markdown")).toEqual({
      name: "Q3 plan.md",
      mimeType: "text/markdown",
      content: "# Hi",
    });
    expect(save("html")?.name).toBe("Q3 plan.html");
    expect(save("diagram")?.name).toBe("Q3 plan.md");
    expect(save("markdown", " / ")?.name).toBe("artifact.md");
  });

  it("offers nothing for a kind without file bytes", () => {
    expect(save("image")).toBeNull();
  });
});
