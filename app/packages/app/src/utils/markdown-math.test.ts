// Contains work by derrickzhde, Apache-2.0. Modified by Amble.
import { describe, expect, it } from "vitest";
import MarkdownIt from "markdown-it";
import { createMarkdownParser } from "./markdown-parser";
import { markdownMathPlugin } from "./markdown-math";

interface MathToken {
  type: string;
  content: string;
  markup?: string;
}

interface ParsedToken {
  type: string;
  content: string;
  markup?: string;
  block?: boolean;
  children?: ParsedToken[] | null;
}

function collectMathTokens(tokens: ParsedToken[]): MathToken[] {
  return tokens.flatMap((token) => {
    const nested =
      token.children && token.children.length > 0 ? collectMathTokens(token.children) : [];
    if (token.type === "math_inline" || token.type === "math_block") {
      return [
        {
          type: token.type,
          content: token.content,
          markup: token.markup,
        },
        ...nested,
      ];
    }
    return nested;
  });
}

function parseMathTokens(markdown: string): MathToken[] {
  const parser = new MarkdownIt({ html: false, linkify: false }).use(markdownMathPlugin);
  return collectMathTokens(parser.parse(markdown, {}));
}

function createBaselineParsers() {
  const base = new MarkdownIt({ html: false, linkify: true });
  const withMath = new MarkdownIt({ html: false, linkify: true }).use(markdownMathPlugin);
  return { base, withMath };
}

function findTopLevelMathBlocks(tokens: ParsedToken[]): ParsedToken[] {
  return tokens.filter((token) => token.type === "math_block");
}

function measureParse(parser: MarkdownIt, input: string): number {
  const start = performance.now();
  parser.parse(input, {});
  return performance.now() - start;
}

function buildUnclosedBracketInput(lineCount: number): string {
  return Array.from({ length: lineCount }, (_, index) => String.raw`\[ line ${index}`).join("\n");
}

function buildUnclosedDollarInput(lineCount: number): string {
  return ["$$", ...Array.from({ length: lineCount }, (_, index) => `line ${index}`)].join("\n");
}

function buildImageMathOscillationInput(repeatCount: number): string {
  return Array.from({ length: repeatCount }, () => String.raw`![\(z\)](x) \(a\)`).join(" ");
}

function buildVariableParagraphMathSource(
  expressions: string[],
  wrap: (expression: string) => string,
): string {
  return expressions
    .map((expression, index) => `${"long".repeat(8 + index * 11)} ${wrap(expression)} end`)
    .join("\n\n");
}

function expectMathContents(source: string, expected: string[]): void {
  expect(parseMathTokens(source).map((token) => token.content)).toEqual(expected);
}

describe("markdownMathPlugin", () => {
  it("recognizes closed single-dollar formulas and retains their exact source", () => {
    expect(parseMathTokens(String.raw`Inline math: $E = mc^2$ and $e^{i\pi} + 1 = 0$.`)).toEqual([
      { type: "math_inline", content: "E = mc^2", markup: "$E = mc^2$" },
      {
        type: "math_inline",
        content: String.raw`e^{i\pi} + 1 = 0`,
        markup: String.raw`$e^{i\pi} + 1 = 0$`,
      },
    ]);
  });

  it.each(["$$", String.raw`\[`])(
    "gives closed %s display math precedence over Setext headings",
    (open) => {
      const close = open === "$$" ? "$$" : String.raw`\]`;
      const body = String.raw`
\begin{pmatrix}
1 & 2 \\
3 & 4
\end{pmatrix}
\begin{pmatrix}
x \\
y
\end{pmatrix}
=
\begin{pmatrix}
x + 2y \\
3x + 4y
\end{pmatrix}
`;
      const source = `${open}${body}${close}`;
      const parser = createMarkdownParser({ linkify: true });
      expect(parser.parse(source, {})).toEqual([
        expect.objectContaining({ type: "math_block", block: true, content: body, markup: source }),
      ]);
    },
  );

  it("preserves ambiguous dollars, shell variables, escaped dollars, code and link destinations", () => {
    const { base, withMath } = createBaselineParsers();
    for (const source of [
      "Cost $5 and $10. Save $1,000.50 today.",
      "$5$",
      "$10.00$",
      "echo $HOME:$PATH",
      "echo $HOME:${PATH}",
      "echo ${HOME}:$PATH",
      "echo ${HOME}:${PATH}",
      "echo $HOME:$(pwd)",
      "echo $HOME and $PATH",
      "$ x$",
      "$x $",
      "$x",
      "$x\ny$",
      String.raw`\$x\$`,
      "`$x$`",
      "```tex\n$x$\n```",
      "    $x$",
      "[link](https://example.com/$HOME:$PATH)",
      "[label $](url) tail $",
      "Price US$5 and US$10",
    ]) {
      expect(withMath.render(source), source).toBe(base.render(source));
      expect(parseMathTokens(source), source).toEqual([]);
    }
    expectMathContents("[formula $x^2$](url) and $$y$$", ["x^2", "y"]);
    expectMathContents("$(x + y)$ and ${x}$", ["(x + y)", "{x}"]);
    expectMathContents(String.raw`$2x + 1$ and $\frac{a}{b}$ and $x\$y$`, [
      "2x + 1",
      String.raw`\frac{a}{b}`,
      String.raw`x\$y`,
    ]);
  });

  it("retains ordinary headings, unfinished displays and container/code owners", () => {
    const { base, withMath } = createBaselineParsers();
    for (const source of [
      "Title\n=",
      "# Title",
      "$$\nx\n=",
      "\\[\nx\n=",
      "```tex\n$$\nx\n=\n$$\n```",
      "    $$\n    x\n    =\n    $$",
    ]) {
      expect(withMath.render(source)).toBe(base.render(source));
    }
    for (const source of ["> $$\n> x\n> =\n> y\n> $$", "- $$\n  x\n  =\n  y\n  $$"]) {
      expectMathContents(source, ["\nx\n=\ny\n"]);
      expect(withMath.render(source)).not.toContain("<h");
    }
  });

  it("does not repeatedly scan long unmatched single-dollar input", () => {
    const { base, withMath } = createBaselineParsers();
    for (const count of [1000, 4000, 16000]) {
      for (const source of ["$x ".repeat(count), "$HOME:$PATH ".repeat(count)]) {
        expect(collectMathTokens(withMath.parse(source, {}))).toEqual([]);
        expect(measureParse(withMath, source)).toBeLessThan(measureParse(base, source) * 5 + 100);
      }
    }
  });

  it("retains formula source in actual image alt HTML and AST serialization", () => {
    const parser = createMarkdownParser({ linkify: true });
    const source = String.raw`![formula \(x+1\) shown](local.png)`;
    const tokens = parser.parse(source, {});
    const image = tokens[1].children![0];
    expect(image.type).toBe("image");
    expect(image.children!.map((token) => token.type)).toContain("math_inline");
    expect(parser.renderer.renderInlineAsText(image.children!, parser.options, {})).toBe(
      String.raw`formula \(x+1\) shown`,
    );
    expect(parser.renderer.render(tokens, parser.options, {})).toContain(
      String.raw`alt="formula \(x+1\) shown"`,
    );
  });

  it("preserves existing non-math alt formatting and escapes math alt HTML", () => {
    const parser = createMarkdownParser({ linkify: false });
    expect(parser.render("![**bold** and `code`](a.png)")).toBe(
      new MarkdownIt().render("![**bold** and `code`](a.png)"),
    );
    expect(parser.render(String.raw`![\(x < y & z\)](a.png)`)).toContain(
      String.raw`alt="\(x &lt; y &amp; z\)"`,
    );
  });
  it("keeps escaped and entity characters in image alt text", () => {
    const parser = createMarkdownParser({ linkify: false });
    expect(parser.render(String.raw`![a\*b &amp; &copy; ![c\_d](c.png)](a.png)`)).toContain(
      'alt="a*b &amp; © c_d"',
    );
  });

  it("recognizes inline \\( … \\) delimiters", () => {
    const tokens = parseMathTokens(String.raw`prefix \(E=mc^2\) suffix`);

    expect(tokens).toEqual([
      {
        type: "math_inline",
        content: "E=mc^2",
        markup: String.raw`\(E=mc^2\)`,
      },
    ]);
  });

  it("recognizes block \\[ … \\] delimiters", () => {
    const tokens = parseMathTokens(String.raw`\[\int_0^1 x\,dx\]`);

    expect(tokens).toEqual([
      {
        type: "math_block",
        content: String.raw`\int_0^1 x\,dx`,
        markup: String.raw`\[\int_0^1 x\,dx\]`,
      },
    ]);
  });

  it("recognizes block $$ … $$ delimiters", () => {
    const tokens = parseMathTokens("$$\n\\alpha + \\beta\n$$");

    expect(tokens).toEqual([
      {
        type: "math_block",
        content: "\n\\alpha + \\beta\n",
        markup: "$$\n\\alpha + \\beta\n$$",
      },
    ]);
  });

  it("keeps currency and shell dollar variables literal", () => {
    const dollarCases = ["价格是 $5 和 $10", "echo $HOME:$PATH"];

    for (const source of dollarCases) {
      expect(parseMathTokens(source)).toEqual([]);
    }
  });

  it("does not parse math inside fenced code blocks", () => {
    const source = ["```", String.raw`\[x\]`, "$$x$$", "```"].join("\n");

    expect(parseMathTokens(source)).toEqual([]);
  });

  it("does not parse math inside inline code", () => {
    expect(parseMathTokens("`\\(x\\)`")).toEqual([]);
  });

  it("leaves unclosed block delimiters as plain text", () => {
    const source = String.raw`\[ 未完成`;

    expect(parseMathTokens(source)).toEqual([]);
    expect(new MarkdownIt({ html: false }).use(markdownMathPlugin).render(source)).toBe(
      "<p>[ 未完成</p>\n",
    );
  });

  it("matches baseline HTML when no paired math delimiters are present", () => {
    const { base, withMath } = createBaselineParsers();
    const sources = [
      String.raw`\( 未完成`,
      String.raw`a \(b c`,
      String.raw`答案是 \[ \frac{a}{b}`,
      "echo $HOME:$PATH 和 $5",
      String.raw`[链接](https://x.com/a\(b\)c)`,
      String.raw`a \\(b\\) c`,
      String.raw`    \[x\]`,
      ["```", String.raw`\[x\]`, "$$x$$", "```"].join("\n"),
    ];

    for (const source of sources) {
      expect(withMath.render(source)).toBe(base.render(source));
    }
  });

  it("keeps trailing text after same-line block delimiters", () => {
    const parser = new MarkdownIt({ html: false }).use(markdownMathPlugin);

    expect(parser.render("$$a$$ 后面的字")).toContain("后面的字");
    expect(parser.render(String.raw`\[a\] 后面的字`)).toContain("后面的字");
    expect(parser.render("$$a$$")).toBe(`${escapeHtml("$$a$$")}\n`);
  });

  it("marks standalone block math tokens with block: true", () => {
    const tokens = new MarkdownIt({ html: false })
      .use(markdownMathPlugin)
      .parse("前段\n\n$$\nx = 1\n$$\n\n后段", {});

    expect(tokens.filter((token) => token.type === "math_block")).toEqual([
      expect.objectContaining({
        type: "math_block",
        block: true,
      }),
    ]);
  });

  it("marks inline-position math_block tokens with block: false", () => {
    const tokens = new MarkdownIt({ html: false }).use(markdownMathPlugin).parse("前 $$x$$ 后", {});

    const inlineToken = tokens.find((token) => token.type === "inline");
    const inlineMathBlocks = (inlineToken?.children ?? []).filter(
      (token) => token.type === "math_block",
    );
    expect(inlineMathBlocks).toEqual([
      expect.objectContaining({
        type: "math_block",
        block: false,
      }),
    ]);
  });

  it("parses multiline block math as a top-level block token", () => {
    const source = "结果如下：\n$$\nx = 1\n$$";
    const tokens = new MarkdownIt({ html: false }).use(markdownMathPlugin).parse(source, {});

    expect(findTopLevelMathBlocks(tokens)).toEqual([
      expect.objectContaining({
        type: "math_block",
        block: true,
        content: "\nx = 1\n",
      }),
    ]);
  });

  it("renders math HTML with the original TeX source", () => {
    const parser = new MarkdownIt({ html: false }).use(markdownMathPlugin);

    expect(parser.render(String.raw`see \(x^2\) now`)).toBe(
      `<p>${escapeHtml(String.raw`see \(x^2\) now`)}</p>\n`,
    );
    expect(parser.render(String.raw`\[\sum_i x_i\]`)).toBe(
      `${escapeHtml(String.raw`\[\sum_i x_i\]`)}\n`,
    );
    expect(parser.render("$$a+b$$")).toBe(`${escapeHtml("$$a+b$$")}\n`);
  });

  it("is wired through createMarkdownParser", () => {
    const parser = createMarkdownParser({ linkify: false });
    const tokens = collectMathTokens(parser.parse(String.raw`inline \(a\) and block $$b$$`, {}));

    expect(tokens.map((token) => token.type)).toEqual(["math_inline", "math_block"]);
  });

  it("does not break markdown links when parentheses appear inside link labels", () => {
    const { base, withMath } = createBaselineParsers();
    const cases = [
      String.raw`[label \(](url) tail \)`,
      String.raw`见 [文档 \(](https://x.com) 说明 \)`,
    ];

    for (const source of cases) {
      expect(withMath.render(source)).toBe(base.render(source));
    }
  });

  it("recognizes inline math inside link labels", () => {
    const parser = new MarkdownIt({ html: false, linkify: false }).use(markdownMathPlugin);
    const source = String.raw`[见 \(x\) 文档](url)`;

    expect(collectMathTokens(parser.parse(source, {}))).toEqual([
      {
        type: "math_inline",
        content: "x",
        markup: String.raw`\(x\)`,
      },
    ]);
    expect(parser.render(source)).toBe(
      `<p><a href="url">${escapeHtml(String.raw`见 \(x\) 文档`)}</a></p>\n`,
    );
  });

  it("keeps links and inline math in the same paragraph", () => {
    const parser = new MarkdownIt({ html: false, linkify: false }).use(markdownMathPlugin);
    const source = String.raw`[a](u1) 和 \(x\) 和 [b](u2)`;

    expect(collectMathTokens(parser.parse(source, {}))).toEqual([
      {
        type: "math_inline",
        content: "x",
        markup: String.raw`\(x\)`,
      },
    ]);
    expect(parser.render(source)).toBe(
      `<p><a href="u1">a</a> 和 ${escapeHtml(String.raw`\(x\)`)} 和 <a href="u2">b</a></p>\n`,
    );
  });

  it("parses image alt text and body math without cache thrashing", () => {
    const baseline = new MarkdownIt({ html: false, linkify: false });
    const withMath = createMarkdownParser({ linkify: false });

    for (const repeatCount of [500, 2000, 8000, 16000]) {
      const input = buildImageMathOscillationInput(repeatCount);
      const baselineMs = measureParse(baseline, input);
      const withMathMs = measureParse(withMath, input);
      expect(withMathMs).toBeLessThan(baselineMs * 5 + 50);
    }
  });

  it("parses inline math in every paragraph when paragraph lengths differ", () => {
    const expressions = ["p0", "p1", "p2", "p3", "p4"];

    expectMathContents(
      buildVariableParagraphMathSource(expressions, (expression) => String.raw`\(${expression}\)`),
      expressions,
    );
    expectMathContents(
      buildVariableParagraphMathSource(expressions, (expression) => `$$${expression}$$`),
      expressions,
    );
    expectMathContents(
      buildVariableParagraphMathSource(expressions, (expression) => String.raw`\[${expression}\]`),
      expressions,
    );
  });

  it("does not reuse close-position indexes across paragraphs", () => {
    const cases = [
      {
        source: "这是很长很长很长很长很长很长的第一段 \\(a\\) 结束了\n\n短 \\(b\\) 完",
        contents: ["a", "b"],
      },
      {
        source: "短 \\(a\\) 完\n\n这是很长很长很长很长很长很长的第二段 \\(b\\) 结束了",
        contents: ["a", "b"],
      },
      {
        source: "第一段 \\(a\\) 完\n\n第二段稍长一点点 \\(b\\) 完\n\n三 \\(c\\) 完",
        contents: ["a", "b", "c"],
      },
      {
        source: "第一段很长很长很长很长 $$a$$ 完\n\n二 $$b$$ 完",
        contents: ["a", "b"],
      },
      {
        source: String.raw`第一段很长很长很长很长 \[a\] 完\n\n二 \[b\] 完`,
        contents: ["a", "b"],
      },
    ];

    for (const { source, contents } of cases) {
      expectMathContents(source, contents);
    }
  });

  it("strips container prefixes from block math content", () => {
    const parser = new MarkdownIt({ html: false }).use(markdownMathPlugin);
    const blockquote = "> \\[\n> x = 1\n> \\]";
    const list = "- \\[\n  x = 1\n  \\]";

    expect(collectMathTokens(parser.parse(blockquote, {}))[0]?.content).toBe("\nx = 1\n");
    expect(parser.render(blockquote)).not.toContain("&gt;");
    expect(collectMathTokens(parser.parse(list, {}))[0]?.content).toBe("\nx = 1\n");
  });

  it("parses unclosed block delimiters without pathological slowdown", () => {
    const baseline = new MarkdownIt({ html: false, linkify: false });
    const withMath = createMarkdownParser({ linkify: false });

    for (const lineCount of [250, 500, 1000, 2000]) {
      for (const input of [
        buildUnclosedBracketInput(lineCount),
        buildUnclosedDollarInput(lineCount),
      ]) {
        const baselineMs = measureParse(baseline, input);
        const withMathMs = measureParse(withMath, input);
        expect(withMathMs).toBeLessThan(baselineMs * 5 + 50);
      }
    }
  });

  it("does not append a newline for inline-position math_block HTML", () => {
    const parser = new MarkdownIt({ html: false }).use(markdownMathPlugin);

    expect(parser.render(String.raw`before \[x\] after`)).toBe(
      `<p>${escapeHtml(String.raw`before \[x\] after`)}</p>\n`,
    );
  });
});

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
