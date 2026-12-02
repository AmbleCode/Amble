// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import { isAbsolutePath, normalizeHostFileLinkPath } from "./path";

describe("normalizeHostFileLinkPath", () => {
  it("normalizes only a slash-prefixed drive path for a known Windows host", () => {
    expect(normalizeHostFileLinkPath(" /D:/Downloads/report.md ", " C:\\Repo ")).toBe(
      "D:/Downloads/report.md",
    );
    expect(normalizeHostFileLinkPath("/C:/report.md", "/repo")).toBe("/C:/report.md");
    expect(normalizeHostFileLinkPath("/C:/report.md")).toBe("/C:/report.md");
    expect(normalizeHostFileLinkPath("/reports/file.md", "C:/Repo")).toBe("/reports/file.md");
    expect(normalizeHostFileLinkPath("../report.md", "C:/Repo")).toBe("../report.md");
    expect(normalizeHostFileLinkPath("C:\\Downloads\\report.md", "C:/Repo")).toBe(
      "C:\\Downloads\\report.md",
    );
  });
});

describe("isAbsolutePath", () => {
  it("returns true for Unix absolute paths", () => {
    expect(isAbsolutePath("/")).toBe(true);
    expect(isAbsolutePath("/home/user")).toBe(true);
    expect(isAbsolutePath("/tmp/file.txt")).toBe(true);
  });

  it("returns true for Windows drive letter paths", () => {
    expect(isAbsolutePath("C:\\Users")).toBe(true);
    expect(isAbsolutePath("C:/Users")).toBe(true);
    expect(isAbsolutePath("d:\\projects")).toBe(true);
  });

  it("returns true for UNC paths", () => {
    expect(isAbsolutePath("\\\\server\\share")).toBe(true);
    expect(isAbsolutePath("\\\\\\\\host\\path")).toBe(true);
  });

  it("returns false for relative paths", () => {
    expect(isAbsolutePath("foo/bar")).toBe(false);
    expect(isAbsolutePath("./relative")).toBe(false);
    expect(isAbsolutePath("../parent")).toBe(false);
    expect(isAbsolutePath("")).toBe(false);
    expect(isAbsolutePath("file.txt")).toBe(false);
  });

  it("returns false for edge cases that are not absolute paths", () => {
    expect(isAbsolutePath("")).toBe(false);
    expect(isAbsolutePath("C:")).toBe(false);
  });

  it("handles mixed separators in absolute paths", () => {
    expect(isAbsolutePath("C:/Users\\mixed/path")).toBe(true);
    expect(isAbsolutePath("/tmp\\mixed/path")).toBe(true);
  });
});
