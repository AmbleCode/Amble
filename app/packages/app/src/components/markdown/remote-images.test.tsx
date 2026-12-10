import { describe, expect, it } from "vitest";
import { isRemoteImageSource, resolveMarkdownPreviewImageSource } from "./image-source";
import { prepareMarkdownSource } from "./source";

const LABEL = "Remote image blocked";

function renderBlocked(markdown: string, resolved: ReadonlyMap<string, string> = new Map()) {
  const prepared = prepareMarkdownSource(markdown, "/work");
  const sources = new Set(
    prepared.images.map((image) => image.source).filter((source) => isRemoteImageSource(source)),
  );
  return prepared.render(resolved, new Set(), new Set(), { sources, label: LABEL });
}

describe("blocking web images in documents", () => {
  it("refuses web sources and keeps data, blob and workspace sources", () => {
    const resolve = (source: string) =>
      resolveMarkdownPreviewImageSource({
        source,
        markdownPath: "/work/docs/a.md",
        workspaceRoot: "/work",
        remoteImages: "block",
      });

    expect(resolve("https://example.com/a.png")).toBeNull();
    expect(resolve(" HTTP://example.com/a.png")).toBeNull();
    expect(resolve("data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
    expect(resolve("blob:abc")).toBe("blob:abc");
    expect(resolve("b.png")).toBe("/work/docs/b.png");
  });

  it.each([
    "![chart](https://example.com/a.png)",
    '![chart](<https://example.com/a.png> "t")',
    "![chart][ref]\n\n[ref]: https://example.com/a.png",
    '<img src="https://example.com/a.png" alt="chart">',
    "[![chart](https://example.com/a.png)](https://example.com)",
    "| a |\n| - |\n| ![chart](https://example.com/a.png) |",
    "> - ![chart](https://example.com/a.png)",
  ])("leaves no image to request for %j", (markdown) => {
    const rendered = renderBlocked(markdown);

    expect(rendered).toContain(`*${LABEL}* chart`);
    expect(rendered).not.toMatch(/(?<!\\)!\[[^\]]*\](?:\(|\[)/);
  });

  it("makes image syntax it cannot vouch for literal", () => {
    expect(renderBlocked("![x][missing]")).toBe("\\![x][missing]");
  });

  it("keeps embedded and resolved workspace images", () => {
    const markdown = "![a](data:image/png;base64,AAAA)\n\n![b](b.png)";

    expect(renderBlocked(markdown, new Map([["b.png", "file:///cache/b.png"]]))).toBe(
      "![a](data:image/png;base64,AAAA)\n\n![b](<file:///cache/b.png>)",
    );
  });

  it("leaves code spelled as written", () => {
    const markdown = "`![a](https://x/a.png)`\n\n```md\n![b](https://x/b.png)\n```";

    expect(renderBlocked(markdown)).toBe(markdown);
  });

  it("changes nothing when web images are allowed", () => {
    const markdown = "![a](https://x/a.png)";

    expect(prepareMarkdownSource(markdown).render()).toBe(markdown);
  });
});
