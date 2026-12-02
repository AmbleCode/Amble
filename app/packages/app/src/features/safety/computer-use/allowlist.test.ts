import { describe, expect, it } from "vitest";
import { extraAllowedApps, filterApps, parseAllowlist, toggleAllowlistApp } from "./allowlist";

describe("toggleAllowlistApp", () => {
  it("adds an app on its own line", () => {
    expect(toggleAllowlistApp("TextEdit", "Google Chrome")).toBe("TextEdit\nGoogle Chrome");
    expect(toggleAllowlistApp("", "Finder")).toBe("Finder");
  });

  it("removes an app regardless of case and spacing", () => {
    expect(toggleAllowlistApp("TextEdit\nGoogle Chrome", " google  chrome ")).toBe("TextEdit");
  });
});

describe("filterApps", () => {
  it("matches case-insensitively and returns everything for a blank search", () => {
    expect(filterApps(["Finder", "Google Chrome"], "CHROME")).toEqual(["Google Chrome"]);
    expect(filterApps(["Finder", "Google Chrome"], "  ")).toEqual(["Finder", "Google Chrome"]);
  });
});

describe("extraAllowedApps", () => {
  it("returns allowed apps the scan did not find", () => {
    expect(extraAllowedApps(["TextEdit", "My Tool"], ["textedit", "Finder"])).toEqual(["My Tool"]);
  });
});

describe("parseAllowlist", () => {
  it("accepts one app per line or comma separated", () => {
    expect(parseAllowlist("TextEdit\nGoogle Chrome")).toEqual(["TextEdit", "Google Chrome"]);
    expect(parseAllowlist("TextEdit,Google Chrome")).toEqual(["TextEdit", "Google Chrome"]);
  });

  it("collapses whitespace, blanks and case-insensitive duplicates", () => {
    expect(parseAllowlist("  Google   Chrome ,, textedit\n\ntextedit ")).toEqual([
      "Google Chrome",
      "textedit",
    ]);
  });

  it("returns an empty list for blank input", () => {
    expect(parseAllowlist("   \n , ")).toEqual([]);
  });
});
