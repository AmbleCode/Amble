import { describe, expect, it } from "vitest";
import { createAssistantMarkdownParser } from "../assistant-markdown-parser";

describe("streaming markdown on the upgraded parser", () => {
  it.each([
    ["\\*literal", "*literal"],
    ["&copy;", "©"],
  ])("keeps escaped and entity text literal while streaming: %s", (source, expected) => {
    expect(createAssistantMarkdownParser({ streaming: true }).renderInline(source)).toBe(expected);
  });

  it("keeps escaped and entity text through partial emphasis and link destinations", () => {
    const parser = createAssistantMarkdownParser({ streaming: true });

    for (const closing of ["", "*", "**"]) {
      expect(parser.renderInline("**&copy; \\*literal" + closing)).toBe(
        "<strong>© *literal</strong>",
      );
    }
    expect(parser.renderInline("[&copy; \\*literal](https://exam")).toBe("© *literal");
    expect(parser.renderInline("[&copy; \\*literal](https://example.com)")).toBe(
      '<a href="https://example.com">© *literal</a>',
    );
  });

  it("links nothing inside a label whose destination is still arriving", () => {
    const parser = createAssistantMarkdownParser({ streaming: true });

    expect(parser.renderInline("[see https://example.com](https://exam")).toBe(
      "see https://example.com",
    );
    expect(parser.renderInline("[www.example.com and a@b.com")).toBe("www.example.com and a@b.com");
    // The open-link count is restored for what follows.
    expect(parser.render("[a](b\n\nhttps://example.com")).toContain('href="https://example.com"');
  });
});
