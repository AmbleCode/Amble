import { describe, expect, it } from "vitest";
import { projectAgentArtifacts } from "./projection";
import { arrangeArtifacts, clampArtifactName } from "./sort";

const file = (label: string, capturedAt: number) => ({
  id: label,
  label,
  capturedAt,
  mimeType: "application/pdf",
  path: `/uploads/${label}`,
});
const buckets = projectAgentArtifacts({
  files: [file("b10.pdf", 1), file("a.pdf", 2), file("b2.pdf", 3)],
});
const labels = (query: string, sort: "newest" | "oldest" | "name") =>
  arrangeArtifacts(buckets, query, sort).flatMap((bucket) =>
    bucket.items.map((item) => item.label),
  );

describe("arrangeArtifacts", () => {
  it("orders by time or by name", () => {
    expect(labels("", "newest")).toEqual(["b2.pdf", "a.pdf", "b10.pdf"]);
    expect(labels("", "oldest")).toEqual(["b10.pdf", "a.pdf", "b2.pdf"]);
    expect(labels("", "name")).toEqual(["a.pdf", "b2.pdf", "b10.pdf"]);
  });

  it("filters by name ignoring case and drops empty sections", () => {
    expect(labels(" B ", "name")).toEqual(["b2.pdf", "b10.pdf"]);
    expect(arrangeArtifacts(buckets, "zzz", "name")).toEqual([]);
  });
});

describe("clampArtifactName", () => {
  it("keeps the extension of a long name", () => {
    expect(clampArtifactName("short.pdf", 28)).toBe("short.pdf");
    const clamped = clampArtifactName("a-very-long-quarterly-report-name.docx", 20);
    expect(clamped).toBe("a-very-long-qu….docx");
    expect(clamped).toHaveLength(20);
  });
});
