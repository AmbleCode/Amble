import { describe, expect, it } from "vitest";
import { requiresAmbleMarkdownRenderer } from "./compatibility";
import { prepareMarkdownSource } from "./source";

describe("Amble Markdown compatibility", () => {
  it.each([String.raw`Inline \(x^2\)`, String.raw`\[x^2\]`, "$$x^2$$"])(
    "retains actual math on its formula renderer: %s",
    (source) => {
      expect(requiresAmbleMarkdownRenderer(source)).toBe(true);
    },
  );
  it.each([String.raw`Literal \(open`, String.raw`\(math\)`, "$$x$$"])(
    "keeps code examples on the enriched engine: %s",
    (source) => {
      expect(requiresAmbleMarkdownRenderer("```tex\n" + source + "\n```")).toBe(false);
      expect(requiresAmbleMarkdownRenderer("`" + source + "`")).toBe(false);
    },
  );
  it("retains interactive details and explicit HTML image sizing", () => {
    expect(requiresAmbleMarkdownRenderer("<details><summary>More</summary>Body</details>")).toBe(
      true,
    );
    expect(requiresAmbleMarkdownRenderer('<img src="a.png" width="100" />')).toBe(true);
    expect(requiresAmbleMarkdownRenderer("**Ordinary** prose with [docs](a.md)")).toBe(false);
  });
  it.each(["<details><summary>Example</summary></details>", '<img src="a.png" width="100" />'])(
    "keeps literal HTML examples on the enriched engine: %s",
    (source) => {
      expect(requiresAmbleMarkdownRenderer("```html\n" + source + "\n```")).toBe(false);
      expect(requiresAmbleMarkdownRenderer("`" + source + "`")).toBe(false);
      expect(requiresAmbleMarkdownRenderer("    " + source)).toBe(false);
    },
  );
});
