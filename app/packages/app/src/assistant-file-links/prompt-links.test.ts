import { describe, expect, it } from "vitest";
import { splitPromptLinkSegments } from "./prompt-links";
import { classifyForResolution } from "./resolver";

describe("prompt links", () => {
  it("preserves Windows separators before Markdown punctuation and resolves the original paths", () => {
    const text = String.raw`Read C:\Projects\_temp\app.ts and C:\Projects\(demo)\app.ts.`;
    const options = { workspaceRoot: "C:/Projects" };
    const segments = splitPromptLinkSegments(text, options);
    expect(segments.map((segment) => segment.text).join("")).toBe(text);
    const links = segments.filter((segment) => segment.kind === "link");
    expect(links).toEqual([
      {
        kind: "link",
        text: String.raw`C:\Projects\_temp\app.ts`,
        href: String.raw`C:\Projects\_temp\app.ts`,
        target: "file",
      },
      {
        kind: "link",
        text: String.raw`C:\Projects\(demo)\app.ts`,
        href: String.raw`C:\Projects\(demo)\app.ts`,
        target: "file",
      },
    ]);
    expect(links.map((link) => classifyForResolution(link, options))).toEqual([
      {
        kind: "resolved",
        value: {
          kind: "file",
          target: expect.objectContaining({ path: "C:/Projects/_temp/app.ts" }),
        },
      },
      {
        kind: "resolved",
        value: {
          kind: "file",
          target: expect.objectContaining({ path: "C:/Projects/(demo)/app.ts" }),
        },
      },
    ]);
  });

  it("preserves ordinary escaped punctuation and backslashes beside a valid Markdown link", () => {
    const prefix = String.raw`Keep \_ \( \) \* \[literal\] \\ and escaped \[label](https://example.com) as written. `;
    const segments = splitPromptLinkSegments(`${prefix}[guide](https://example.com/docs)`);
    expect(segments.map((segment) => segment.text).join("")).toBe(`${prefix}guide`);
    expect(segments.find((segment) => segment.kind === "link" && segment.text === "guide")).toEqual(
      {
        kind: "link",
        text: "guide",
        href: "https://example.com/docs",
        target: "external",
      },
    );
    expect(segments.some((segment) => segment.kind === "link" && segment.text === "label")).toBe(
      false,
    );
  });

  it("keeps Markdown escapes inside labeled links and destinations working", () => {
    expect(
      splitPromptLinkSegments(
        String.raw`[guide \[new\] \_ \(setup\)](https://example.com/docs/guide_\(new\))`,
      ),
    ).toEqual([
      {
        kind: "link",
        text: "guide [new] _ (setup)",
        href: "https://example.com/docs/guide_(new)",
        target: "external",
      },
    ]);
    const options = { workspaceRoot: "C:/Projects" };
    const [fileLink] = splitPromptLinkSegments(
      String.raw`[notes \[draft\]](docs/a\_b\(draft\).md)`,
      options,
    );
    expect(fileLink).toEqual({
      kind: "link",
      text: "notes [draft]",
      href: "docs/a_b(draft).md",
      target: "file",
    });
    if (fileLink.kind !== "link") throw new Error("expected a file link");
    expect(classifyForResolution(fileLink, options)).toEqual({
      kind: "resolved",
      value: {
        kind: "file",
        target: expect.objectContaining({ path: "C:/Projects/docs/a_b(draft).md" }),
      },
    });
  });

  it("retains Windows punctuation paths inside backticks", () => {
    const text =
      String.raw`Read ` +
      "`" +
      String.raw`C:\Projects\_temp\app.ts` +
      "` and `" +
      String.raw`C:\Projects\(demo)\app.ts` +
      "`.";
    const segments = splitPromptLinkSegments(text, { workspaceRoot: "C:/Projects" });
    expect(segments.map((segment) => segment.text).join("")).toBe(text);
    expect(segments.filter((segment) => segment.kind === "link").map((link) => link.href)).toEqual([
      String.raw`C:\Projects\_temp\app.ts`,
      String.raw`C:\Projects\(demo)\app.ts`,
    ]);
  });

  it("renders a labeled Windows host file link without its Markdown syntax", () => {
    expect(
      splitPromptLinkSegments("Read [instructions.txt](/C:/Projects/Demo/instructions.txt)."),
    ).toEqual([
      { kind: "text", text: "Read " },
      {
        kind: "link",
        text: "instructions.txt",
        href: "/C:/Projects/Demo/instructions.txt",
        target: "file",
      },
      { kind: "text", text: "." },
    ]);
  });

  it("handles labeled URLs with balanced parentheses and file paths with spaces", () => {
    expect(
      splitPromptLinkSegments(
        "[Guide](https://example.com/guide_(new)) and [notes](<C:/Projects/My App/notes.txt>)",
      ).filter((segment) => segment.kind === "link"),
    ).toEqual([
      { kind: "link", text: "Guide", href: "https://example.com/guide_(new)", target: "external" },
      { kind: "link", text: "notes", href: "C:/Projects/My%20App/notes.txt", target: "file" },
    ]);
  });

  it("retains bare URLs, relative file paths and line breaks", () => {
    expect(
      splitPromptLinkSegments("Visit https://example.com.\nRead src/app.ts:12.", {
        workspaceRoot: "C:/Projects/Demo",
      }),
    ).toEqual([
      { kind: "text", text: "Visit " },
      {
        kind: "link",
        text: "https://example.com",
        href: "https://example.com",
        target: "external",
      },
      { kind: "text", text: ".\nRead " },
      { kind: "link", text: "src/app.ts:12", href: "src/app.ts:12", target: "file" },
      { kind: "text", text: "." },
    ]);
  });

  it("keeps ordinary formatting and code examples literal", () => {
    const text = "**Read this**: `[file](src/app.ts)`";
    expect(
      splitPromptLinkSegments(text)
        .map((segment) => segment.text)
        .join(""),
    ).toBe(text);
    expect(splitPromptLinkSegments(text).every((segment) => segment.kind === "text")).toBe(true);
  });

  it("retains clickable bare file references inside backticks", () => {
    expect(
      splitPromptLinkSegments("Read `src/app.ts:12`.", { workspaceRoot: "C:/Projects/Demo" }),
    ).toEqual([
      { kind: "text", text: "Read " },
      { kind: "text", text: "`" },
      { kind: "link", text: "src/app.ts:12", href: "src/app.ts:12", target: "file" },
      { kind: "text", text: "`" },
      { kind: "text", text: "." },
    ]);
  });

  it("does not turn unsafe Markdown destinations into links", () => {
    for (const text of [
      "[open](javascript:alert(1))",
      "[open](data:text/html,test)",
      String.raw`[open](javascript\:alert\(1\))`,
      "[open](jav&#x61;script:alert(1))",
    ]) {
      expect(splitPromptLinkSegments(text)).toEqual([{ kind: "text", text }]);
    }
  });
});
