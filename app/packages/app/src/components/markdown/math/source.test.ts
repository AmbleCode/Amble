import { describe, expect, it } from "vitest";
import { replaceMarkdownMath } from "./source";

const place = (markdown: string) => replaceMarkdownMath(markdown, "placeholders");

describe("replaceMarkdownMath", () => {
  it("leaves a link where a formula sat inside a line", () => {
    const result = place(String.raw`Before \(x_1\) and $a_b$ after.`);
    expect(result.markdown).toBe("Before [](amble-math:0) and [](amble-math:1) after.");
    expect(result.formulas).toEqual([
      { tex: "x_1", source: String.raw`\(x_1\)`, display: false },
      { tex: "a_b", source: "$a_b$", display: false },
    ]);
  });

  it("leaves a fenced block where a formula stood on its own lines", () => {
    const result = place(["An integral:", "", "$$", "x = 1", "=", "$$", "", "Done."].join("\n"));
    expect(result.markdown).toBe(
      ["An integral:", "", "```amble-math", "0", "```", "", "Done."].join("\n"),
    );
    expect(result.formulas).toEqual([
      { tex: "\nx = 1\n=\n", source: "$$\nx = 1\n=\n$$", display: true },
    ]);
  });

  it("keeps a block formula inside its quote or list item", () => {
    expect(place("> $$x$$").markdown).toBe("> ```amble-math\n> 0\n> ```");
    expect(place("- $$\n  x\n  $$").markdown).toBe("- ```amble-math\n  0\n  ```");
  });

  it("leaves money, shell variables and code alone", () => {
    for (const source of [
      "Cost $5 and $10. echo $HOME:$PATH",
      "`$x$` and `\\(x\\)`",
      "```tex\n\\(not math\\)\n$$x$$\n```",
      "Unfinished $x",
    ]) {
      expect(place(source)).toEqual({ markdown: source, formulas: [] });
    }
  });

  it("tells a formula apart from the same text in code earlier on the line", () => {
    expect(place("Write `$x$` to get $x$.").markdown).toBe("Write `$x$` to get [](amble-math:0).");
  });

  it("finds formulas in headings, table cells and later lines of a paragraph", () => {
    expect(place("# Area $r^2$").markdown).toBe("# Area [](amble-math:0)");
    expect(place("| a | b |\n| - | - |\n| $x$ | $x$ |").markdown).toBe(
      "| a | b |\n| - | - |\n| [](amble-math:0) | [](amble-math:1) |",
    );
    expect(place("> one\n> two $y$").markdown).toBe("> one\n> two [](amble-math:0)");
  });

  it("does not turn a formula after an exclamation mark into an image", () => {
    expect(place("Wow!$x$").markdown).toBe("Wow\\![](amble-math:0)");
  });

  it("shows a formula in a link label as its source", () => {
    const result = place("[see $x$](https://example.com)");
    expect(result.markdown).toBe("[see \\$x\\$](https://example.com)");
    expect(result.formulas).toEqual([]);
  });

  it("escapes formulas where nothing draws them", () => {
    const result = replaceMarkdownMath(String.raw`Inline \(x_1\).`, "source");
    expect(result).toEqual({ markdown: String.raw`Inline \\\(x\_1\\\).`, formulas: [] });
  });

  it("gives TeX the bars the author wrote, not the renderer's escaped ones", () => {
    const result = replaceMarkdownMath(String.raw`$\|\|x$`, "placeholders", "$||x$");
    expect(result.formulas[0]?.source).toBe("$||x$");
  });
});
