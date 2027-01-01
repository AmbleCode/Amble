// Test cases ported from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// test/svgReply.test.ts at 400e2399.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: run against Amble's sanitising parser, so a hostile drawing is asserted clean
// as well as drawn as an image. The text colour comes from Amble's theme, as in the iOS app, so
// the case that reads Desktop's theme.css is left out.
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { createCodeFenceRegistry } from "../registry";
import { splitCodeFences } from "../split";
import { svgPicture, SVG_MAX_BYTES } from "./picture-source";
import { createSvgCodeFenceRenderer } from "./renderer";

const good =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="red"/></svg>';
const fence = (svg: string, lang = "svg") => "```" + lang + "\n" + svg + "\n```";
const registry = createCodeFenceRegistry([
  createSvgCodeFenceRenderer((code) => createElement("svg", { code })),
]);
const drawn = (text: string) =>
  splitCodeFences(text, { registry, streaming: false, messagePhase: "complete" }).some(
    (part) => part.kind === "fence",
  );
const decoded = (svg: string) => {
  const uri = svgPicture(svg)!.uri;
  return decodeURIComponent(uri.slice(uri.indexOf(",") + 1));
};

describe("a fenced svg block in a reply", () => {
  it("draws as a picture from a data address", () => {
    expect(drawn(fence(good))).toBe(true);
    expect(svgPicture(good)!.uri).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
  });

  it("adds the svg namespace a picture needs when the reply left it out", () => {
    expect(decoded('<svg viewBox="0 0 1 1"><circle r="1"/></svg>')).toContain(
      'xmlns="http://www.w3.org/2000/svg"',
    );
  });

  it("keeps other languages, and mermaid, out of the drawing path", () => {
    expect(drawn(fence(good, "xml"))).toBe(false);
    expect(drawn(fence("graph TD; A-->B", "mermaid"))).toBe(false);
  });

  it("keeps an open block, an oversized one and a non-svg one as code", () => {
    expect(drawn('```svg\n<svg xmlns="http://www.w3.org/2000/svg"><rect/>\n')).toBe(false);
    const big = good.replace("<rect", `<!--${"x".repeat(SVG_MAX_BYTES)}--><rect`);
    expect(svgPicture(big)).toBeNull();
    expect(drawn(fence("<div>hello</div>"))).toBe(false);
  });

  const hostile: Record<string, string> = {
    "a script tag": "<svg NS><script>alert(1)</script></svg>",
    "an onload attribute": '<svg NS onload="alert(1)"><rect/></svg>',
    "an onclick on a child": '<svg NS><rect onclick = "alert(1)"/></svg>',
    "a javascript: link": '<svg NS><a href="javascript:alert(1)"><rect/></a></svg>',
    "an entity-hidden javascript: link":
      '<svg NS><a xlink:href="&#106;avascript:alert(1)"><rect/></a></svg>',
    "a foreignObject holding HTML":
      '<svg NS><foreignObject><iframe src="https://example.com"></iframe><img src="x" onerror="alert(1)"/></foreignObject></svg>',
    "a prefixed script":
      '<svg NS xmlns:s="http://www.w3.org/2000/svg"><s:script>alert(1)</s:script></svg>',
    "a prefixed foreignObject with an iframe":
      '<svg NS xmlns:h="http://www.w3.org/1999/xhtml"><foreignObject><h:iframe src="http://example.com"/></foreignObject></svg>',
    "an external image": '<svg NS><image href="https://example.com/track.png"/></svg>',
    "an external xlink:href image":
      '<svg NS><image xlink:href="http://example.com/track.png"/></svg>',
    "a CSS url()": '<svg NS><rect style="fill:url(https://example.com/a.png)"/></svg>',
    "an entity-hidden CSS url()":
      '<svg NS><rect style="background:u&#114;l(http://example.com/a.png)"/></svg>',
    "an image-set":
      "<svg NS><rect style=\"background:image-set('http://example.com/a.png' 1x)\"/></svg>",
    "a CSS @import": '<svg NS><style>@import "https://example.com/a.css";</style></svg>',
    "an animate that sets href":
      '<svg NS><a><animate attributeName="href" values="javascript:alert(1)"/></a></svg>',
    "an xml-stylesheet":
      '<?xml version="1.0"?><?xml-stylesheet href="http://example.com/a.css"?><svg NS><rect/></svg>',
    "an html data link":
      '<svg NS><a href="data:text/html,%3Cscript%3Ealert(1)%3C/script%3E"/></svg>',
  };

  it.each(Object.entries(hostile))("draws %s only as a clean image", (_name, raw) => {
    const svg = raw.replace("NS", 'xmlns="http://www.w3.org/2000/svg"');
    expect(drawn(fence(svg))).toBe(true);
    const out = decoded(svg).replace(/ xmlns(:xlink)?="[^"]*"/g, "");
    expect(out).not.toMatch(/<(script|foreignObject|iframe|img)\b|<\w+:/i);
    expect(out).not.toMatch(/\son[a-z]+=|alert|javascript:|example\.com|@import|text\/html/i);
  });

  const wrap = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
  it.each([
    wrap("<text>JavaScript: the language</text>"),
    wrap("<text>set online = true</text>"),
    wrap("<text>curl (7) failed</text>"),
    wrap("<text>the @import rule</text>"),
    wrap('<a href="https://example.com"><text>docs</text></a>'),
    wrap('<image href="data:image/png;base64,iVBORw0KGgo="/>'),
    wrap('<rect style="fill:url(&quot;#g&quot;)"/>'),
    `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">${wrap("<rect/>")}`,
    `<?xml version="1.0" encoding="UTF-8"?>\n<!-- made by a tool -->\n${wrap("<rect/>")}\n<!-- end -->`,
  ])("draws the ordinary diagram %s", (svg) => {
    expect(svgPicture(svg)).not.toBeNull();
    expect(drawn(fence(svg))).toBe(true);
  });

  it("reads only the root tag for the namespace, and keeps one that is there", () => {
    expect(
      decoded('<svg viewBox="0 0 1 1"><svg xmlns="http://www.w3.org/2000/svg"/></svg>'),
    ).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox/);
    const gt = decoded('<svg title="a > b" xmlns="http://www.w3.org/2000/svg"><rect/></svg>');
    expect(gt.match(/xmlns=/g)).toHaveLength(1);
    expect(decoded('<svg title=" xmlns=x"><rect/></svg>')).toMatch(
      /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" title/,
    );
  });

  it("gives a diagram that leaves its colour to the page the theme's text colour", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="currentColor"/></svg>';
    for (const color of ["#111318", "#ffffff"]) {
      expect(decodeURIComponent(svgPicture(svg, color)!.uri)).toContain(
        `><style>:where(:root:not([color])){color:${color}}</style><rect`,
      );
    }
  });

  it("leaves a colour the diagram sets itself alone", () => {
    const own =
      '<svg xmlns="http://www.w3.org/2000/svg" color="#ff0000"><g fill="currentColor"><rect/></g></svg>';
    expect(decoded(own)).toContain('color="#ff0000"');
    const styled =
      '<svg xmlns="http://www.w3.org/2000/svg"><style>svg { color: #00ff00 }</style><rect fill="currentColor"/></svg>';
    expect(decoded(styled)).toContain("<style>svg { color: #00ff00 }</style>");
  });

  it("reads the title and keeps one complete root", () => {
    const titled =
      '<svg xmlns="http://www.w3.org/2000/svg"><title>Sales by month</title><rect fill="currentColor"/></svg>';
    expect(svgPicture(titled)?.title).toBe("Sales by month");
    const prefixed = decoded(
      '<?xml version="1.0"?><!-- made by a tool --><svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>',
    );
    expect(prefixed).toMatch(/^<svg .*<\/svg>$/);
  });

  it("stays fast on crafted input", () => {
    const tail = "></svg>";
    const nest = "<svg " + "<svg".repeat(Math.floor((SVG_MAX_BYTES - 20) / 4)) + tail;
    const near = "<svg " + " xmlns ".repeat(Math.floor((SVG_MAX_BYTES - 20) / 8)) + tail;
    for (const crafted of [nest, near]) {
      const start = performance.now();
      const picture = svgPicture(crafted);
      expect(performance.now() - start).toBeLessThan(200);
      expect(picture).toBeNull();
    }
    expect(svgPicture("<svg " + 'a="1" '.repeat(1000) + "></svg")).toBeNull();
  });

  it("keeps a block with a lone surrogate as code instead of throwing", () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>\uD83D</text></svg>';
    expect(svgPicture(svg)).toBeNull();
    expect(drawn(fence(svg))).toBe(false);
    expect(
      svgPicture('<svg xmlns="http://www.w3.org/2000/svg"><text>😀</text></svg>'),
    ).not.toBeNull();
  });

  it("counts bytes, not characters, against the size cap", () => {
    const cjk = `<svg xmlns="http://www.w3.org/2000/svg"><text>${"字".repeat(SVG_MAX_BYTES / 2)}</text></svg>`;
    expect(cjk.length).toBeLessThan(SVG_MAX_BYTES);
    expect(svgPicture(cjk)).toBeNull();
  });
});
