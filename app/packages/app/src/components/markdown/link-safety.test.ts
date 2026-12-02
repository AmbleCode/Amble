import { describe, expect, it } from "vitest";
import { isSafeMarkdownLink } from "./link-safety";

describe("Markdown URL dispatch", () => {
  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "java\nscript:alert(1)",
    "\u0000vbscript:run",
    "data:text/html,unsafe",
    "data:image/svg+xml,unsafe",
  ])("denies executable schemes: %s", (url) => {
    expect(isSafeMarkdownLink(url)).toBe(false);
  });
  it.each([
    "https://example.com",
    "http://localhost:3000",
    "file:///repo/note.md",
    "C:\\repo\\note.md",
    "notes/report.md",
    "../images/a.png",
    "#heading",
    "mailto:person@example.com",
  ])("retains permitted destinations for the existing resolver: %s", (url) => {
    expect(isSafeMarkdownLink(url)).toBe(true);
  });
});
