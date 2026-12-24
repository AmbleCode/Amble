import { describe, expect, it } from "vitest";
import { normalizeProjectIconInitial, projectIconInitial } from "./project-icon-view";

describe("normalizeProjectIconInitial", () => {
  it("clamps multi-character names to a single uppercase character", () => {
    expect(normalizeProjectIconInitial("game")).toBe("G");
    expect(normalizeProjectIconInitial("leads")).toBe("L");
    expect(normalizeProjectIconInitial("amble")).toBe("P");
  });

  it("trims leading whitespace and preserves already-normalized single characters", () => {
    expect(normalizeProjectIconInitial("  amble  ")).toBe("P");
    expect(normalizeProjectIconInitial("P")).toBe("P");
    expect(normalizeProjectIconInitial("?")).toBe("?");
    expect(normalizeProjectIconInitial("   ")).toBe("");
    expect(normalizeProjectIconInitial("")).toBe("");
  });

  it("takes a full Unicode code point rather than splitting surrogate pairs", () => {
    expect(normalizeProjectIconInitial("🚀rocket")).toBe("🚀");
  });

  it("caps uppercase expansions (such as ß -> SS and ﬃ -> FFI) to a single character", () => {
    expect(normalizeProjectIconInitial("ßeta")).toBe("S");
    expect(normalizeProjectIconInitial("ﬃle")).toBe("F");
  });
});

describe("projectIconInitial", () => {
  it("extracts a single uppercase initial from plain and slash-delimited display names", () => {
    expect(projectIconInitial("game")).toBe("G");
    expect(projectIconInitial("leads")).toBe("L");
    expect(projectIconInitial("org/leads")).toBe("L");
    expect(projectIconInitial("  owner/amble/  ")).toBe("P");
    expect(projectIconInitial("")).toBe("");
  });
});
