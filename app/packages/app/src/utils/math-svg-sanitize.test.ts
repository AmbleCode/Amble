import { describe, expect, it } from "vitest";
import { sanitizeMathSvgString } from "./math-svg-sanitize";

describe("geometry-only math SVG", () => {
  it.each([
    '<image href="https://evil.test/pixel"/>',
    '<use xlink:href="https://evil.test/a.svg#x"/>',
    "<style>path { fill: url(https://evil.test/x) }</style>",
    '<g style="background:url(https://evil.test/x)" onclick="alert(1)"><path fill="url(https://evil.test/y)" d="M0 0L1 1"/></g>',
    '<animate attributeName="href" to="https://evil.test/x"/>',
    '<foreignObject><img src="https://evil.test/x"/></foreignObject>',
    '<a href="javascript:alert(1)"><path d="M0 0"/></a>',
    '<g fill="url(&#104;ttps://evil.test/x)"><script>alert(1)</script></g>',
  ])("removes active content and network references: %s", (payload) => {
    const result = sanitizeMathSvgString(`<svg>${payload}</svg>`);
    expect(result).not.toMatch(
      /evil|href|url\(|style|animate|foreignObject|script|onclick|javascript/,
    );
  });
  it("retains currentColor geometry and nested SVG", () => {
    const result = sanitizeMathSvgString(
      '<svg viewBox="0 -10 20 30" fill="currentColor" stroke="none"><g transform="translate(0,-20) scale(1,-1)"><svg width="2ex"><path d="M0 0L1 1Z"/></svg></g></svg>',
    );
    expect(result).toContain('fill="currentColor"');
    expect(result).toContain('d="M0 0L1 1Z"');
    expect(result.match(/<svg/g)).toHaveLength(2);
  });
  it("keeps escaped literal text for Unicode without accepting text markup", () => {
    expect(
      sanitizeMathSvgString('<svg><text font-size="900px">当 x &lt; 0</text></svg>'),
    ).toContain('<text font-size="900px">当 x &lt; 0</text>');
  });
});
