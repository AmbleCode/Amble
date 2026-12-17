// Test cases ported from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit,
// ConduitTests/SVGDiagramTests.swift at ac64adba.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: XCTest to vitest. Cases for SwiftUI layout, WKWebView objects and the iOS
// Markdown budget and selection plan have no counterpart in Amble.
import { describe, expect, it } from "vitest";
import { allowsPictureNavigation, svgPictureDocument } from "./picture-document";
import { sanitizeSvg, svgPicture, SVG_MAX_BYTES, SVG_MAX_USE_DEPTH } from "./picture-source";

const issue3823 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 60">
  <rect x="5" y="20" width="40" height="10" rx="4" fill="#888"/>
  <text x="60" y="30">label</text>
</svg>`;
const issue3573 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 80">
  <rect x="10" y="20" width="90" height="40" rx="5" fill="#ddd"/>
  <rect x="140" y="20" width="90" height="40" rx="5" fill="#ddd"/>
  <path d="M100 40 H140" stroke="#333" stroke-width="2"/>
  <text x="55" y="45" text-anchor="middle">Input</text>
  <text x="185" y="45" text-anchor="middle">Output</text>
</svg>`;
const markup = (source: string) => sanitizeSvg(source)?.svg ?? null;

describe("validation and preparation", () => {
  it("accepts the issue examples and builds a data address", () => {
    expect(svgPicture(issue3823)?.uri).toMatch(/^data:image\/svg\+xml/);
    expect(svgPicture(issue3573)).not.toBeNull();
  });

  it("injects a missing namespace on the root tag only", () => {
    expect(
      markup(
        '<svg viewBox="0 0 100 40"><text>xmlns="fake"</text><rect width="10" height="10"/></svg>',
      ),
    ).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 100 40">/);
    expect(
      markup('<svg data-note="xmlns=foo" viewBox="0 0 10 10"><rect width="5" height="5"/></svg>'),
    ).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" data-note="xmlns=foo"/);
    expect(markup(issue3823)!.split("xmlns=")).toHaveLength(2);
  });

  it("accepts an XML declaration, comments and a doctype", () => {
    const wrapped = `<?xml version="1.0" encoding="UTF-8"?>
<!-- leading comment -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">
<svg viewBox="0 0 100 40">
  <title>  Signal   Flow  </title>
  <rect width="100" height="40" fill="currentColor"/>
</svg>
<!-- trailing comment -->`;
    expect(svgPicture(wrapped)?.title).toBe("Signal Flow");
  });

  it("extracts and caps the root title only", () => {
    const titled = (body: string) => svgPicture(`<svg viewBox="0 0 10 10">${body}</svg>`)?.title;
    expect(titled(`<title>${"a".repeat(200)}</title>`)).toHaveLength(120);
    expect(titled("<title><![CDATA[  Circuit   Diagram  ]]></title>")).toBe("Circuit Diagram");
    expect(titled("<g><title>Inner</title></g>")).toBe("");
  });
});

describe("size, shape, XML and entity guards", () => {
  it.each([
    "",
    "   \n\t  ",
    "not an svg at all",
    '<svg viewBox="0 0 10 10"><rect width="5"',
    '<svg viewBox="0 0 10 10"/>',
    "<svg><rect></svg>",
    "<svg></svg><svg></svg>",
    '<svg xmlns="http://www.w3.org/1999/xhtml"><rect/></svg>',
  ])("rejects %j", (source) => {
    expect(svgPicture(source)).toBeNull();
  });

  it("enforces the cap in UTF-8 bytes", () => {
    const prefix = '<svg xmlns="http://www.w3.org/2000/svg"><text>';
    const suffix = "</text></svg>";
    const budget = SVG_MAX_BYTES - prefix.length - suffix.length;
    const body = "é".repeat(Math.floor(budget / 2)) + (budget % 2 ? "x" : "");
    expect(new TextEncoder().encode(prefix + body + suffix)).toHaveLength(SVG_MAX_BYTES);
    expect(svgPicture(prefix + body + suffix)).not.toBeNull();
    expect(svgPicture(prefix + body + "x" + suffix)).toBeNull();
  });

  it("rejects entity declarations (billion laughs)", () => {
    expect(
      svgPicture(`<?xml version="1.0"?>
<!DOCTYPE svg [
  <!ENTITY lol "lol">
  <!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">
]>
<svg xmlns="http://www.w3.org/2000/svg"><text>&lol2;</text></svg>`),
    ).toBeNull();
  });

  it("rejects excessive nesting", () => {
    expect(svgPicture("<svg>" + "<g>".repeat(517) + "</g>".repeat(517) + "</svg>")).toBeNull();
  });

  it("finishes quickly on pathological input near the cap", () => {
    const start = performance.now();
    expect(svgPicture("<svg>" + "<svg ".repeat(38_000))).toBeNull();
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("<use> expansion", () => {
  const svg = (body: string, namespace = "") =>
    `<svg xmlns="http://www.w3.org/2000/svg"${namespace}>${body}</svg>`;

  it("allows ordinary reuse, and a use with no href", () => {
    const icons = Array.from({ length: 40 }, (_, i) => `<use href="#dot" x="${i * 5}"/>`).join("");
    expect(
      svgPicture(svg(`<defs><g id="dot"><circle r="2"/><circle r="1"/></g></defs>${icons}`)),
    ).not.toBeNull();
    expect(svgPicture(svg("<use/>"))).not.toBeNull();
  });

  const bomb = (attribute: string, namespace = "") => {
    let defs = '<g id="u0"><rect width="1" height="1"/></g>';
    for (let level = 1; level <= 5; level++)
      defs += `<g id="u${level}">${`<use ${attribute}="#u${level - 1}"/>`.repeat(10)}</g>`;
    return svg(`<defs>${defs}</defs><use ${attribute}="#u5"/>`, namespace);
  };

  it("rejects a layered expansion bomb, with href and with xlink:href", () => {
    expect(svgPicture(bomb("href"))).toBeNull();
    expect(
      svgPicture(bomb("xlink:href", ' xmlns:xlink="http://www.w3.org/1999/xlink"')),
    ).toBeNull();
  });

  it("leaves nothing to expand when the bomb's href has another prefix for xlink", () => {
    // Amble drops an href under any prefix but `xlink`, so the drawing comes out without references.
    expect(markup(bomb("xl:href", ' xmlns:xl="http://www.w3.org/1999/xlink"'))).not.toMatch(/href/);
  });

  it("draws at the cap, refuses one past it, and counts both href attributes once", () => {
    const defs = `<defs><g id="g">${"<rect/>".repeat(99)}</g></defs>`;
    const uses = '<use href="#g"/>'.repeat(100);
    expect(svgPicture(svg(defs + uses))).not.toBeNull();
    expect(svgPicture(svg(defs + uses + '<use href="#g"/>'))).toBeNull();
    expect(
      svgPicture(
        svg(
          defs + '<use href="#g" xlink:href="#g"/>'.repeat(100),
          ' xmlns:xlink="http://www.w3.org/1999/xlink"',
        ),
      ),
    ).not.toBeNull();
  });

  it("enforces the depth limit even when targets are memoized in document order", () => {
    const chained = (depth: number) => {
      let defs = '<rect id="u0"/>';
      for (let i = 1; i <= depth; i++) defs += `<use id="u${i}" href="#u${i - 1}"/>`;
      return svg(`<defs>${defs}</defs>`);
    };
    expect(svgPicture(chained(SVG_MAX_USE_DEPTH))).not.toBeNull();
    expect(svgPicture(chained(SVG_MAX_USE_DEPTH + 1))).toBeNull();
  });

  it.each([
    svg('<use id="a" href="#a"/>'),
    svg(
      '<defs><g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g></defs><use href="#a"/>',
    ),
    ...[
      " #target",
      "#target ",
      "#tar&#10;get",
      "#tar&#9;get",
      "#tar&#13;get",
      "#%74arget",
      "https://evil.example/a.svg#target",
      "#missing",
      "",
      "target",
    ].map((reference) => svg(`<defs><rect id="target"/></defs><use href="${reference}"/>`)),
  ])("rejects %s", (source) => {
    expect(svgPicture(source)).toBeNull();
  });
});

describe("the phone's picture page", () => {
  it.each([
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="10" height="10"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="10" height="10"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject width="100" height="100"><iframe xmlns="http://www.w3.org/1999/xhtml" src="https://evil.example"></iframe></foreignObject></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/leak.png" width="10" height="10"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><style>@import url(https://evil.example/x.css);</style><rect width="10" height="10"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><text>&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt;</text></svg>',
  ])("holds only an image under a strict policy: %s", (hostile) => {
    const page = svgPictureDocument(svgPicture(hostile)!.uri);
    expect(page).toContain("default-src 'none'; img-src data:; style-src 'unsafe-inline'");
    expect(page).toContain('src="data:image/svg+xml;charset=utf-8,');
    for (const banned of ["<svg", "<foreignObject", "<iframe", "<script"]) {
      expect(page).not.toContain(banned);
    }
    expect(decodeURIComponent(svgPicture(hostile)!.uri)).not.toContain("evil.example");
  });

  it.each([
    "https://example.com/",
    "javascript:alert(1)",
    "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
    "file:///etc/passwd",
  ])("does not navigate to %s", (url) => {
    expect(allowsPictureNavigation(url)).toBe(false);
  });

  it("loads its own document", () => {
    expect(allowsPictureNavigation("about:blank")).toBe(true);
  });
});
