import { describe, expect, it } from "vitest";
import { splitPlainTextLinkSegments } from "./plain-text-links";

const WORKSPACE_ROOT = "/Users/test/project";

describe("splitPlainTextLinkSegments", () => {
  it("returns no segments for empty text", () => {
    expect(splitPlainTextLinkSegments("")).toEqual([]);
  });

  it("keeps plain text as one segment", () => {
    expect(splitPlainTextLinkSegments("No links here.")).toEqual([
      { kind: "text", text: "No links here." },
    ]);
  });

  it("links a URL and leaves trailing punctuation outside", () => {
    const text = "Enable it at https://example.com/console?project=1, then retry.";

    expect(splitPlainTextLinkSegments(text)).toEqual([
      { kind: "text", text: "Enable it at " },
      {
        kind: "link",
        text: "https://example.com/console?project=1",
        href: "https://example.com/console?project=1",
        target: "external",
      },
      { kind: "text", text: ", then retry." },
    ]);
  });

  it("links a bare domain through linkify", () => {
    expect(splitPlainTextLinkSegments("console.cloud.google.com")).toEqual([
      {
        kind: "link",
        text: "console.cloud.google.com",
        href: "http://console.cloud.google.com",
        target: "external",
      },
    ]);
  });

  it("links a workspace file path with a line range", () => {
    expect(
      splitPlainTextLinkSegments("See app/src/foo.ts:12-20 for details.", {
        workspaceRoot: WORKSPACE_ROOT,
      }),
    ).toEqual([
      { kind: "text", text: "See " },
      {
        kind: "link",
        text: "app/src/foo.ts:12-20",
        href: "app/src/foo.ts:12-20",
        target: "file",
      },
      { kind: "text", text: " for details." },
    ]);
  });

  it("prefers a file token over a fuzzy URL match", () => {
    expect(
      splitPlainTextLinkSegments("Check (README.md) now.", { workspaceRoot: WORKSPACE_ROOT }),
    ).toEqual([
      { kind: "text", text: "Check (" },
      { kind: "link", text: "README.md", href: "README.md", target: "file" },
      { kind: "text", text: ") now." },
    ]);
  });

  it("keeps relative paths plain without a workspace root", () => {
    expect(splitPlainTextLinkSegments("See app/src/foo.ts:12 for details.")).toEqual([
      { kind: "text", text: "See app/src/foo.ts:12 for details." },
    ]);
  });

  it("strips sentence punctuation around an absolute file path", () => {
    expect(
      splitPlainTextLinkSegments("Open /Users/test/project/src/app.ts.", {
        workspaceRoot: WORKSPACE_ROOT,
      }),
    ).toEqual([
      { kind: "text", text: "Open " },
      {
        kind: "link",
        text: "/Users/test/project/src/app.ts",
        href: "/Users/test/project/src/app.ts",
        target: "file",
      },
      { kind: "text", text: "." },
    ]);
  });
});
