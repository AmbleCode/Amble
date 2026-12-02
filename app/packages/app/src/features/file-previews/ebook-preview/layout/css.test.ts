import { describe, expect, it } from "vitest";
import {
  decodeCssEscapes,
  extractImports,
  sanitizeCss,
  sanitizeStyleAttribute,
  type CssOptions,
} from "./css";

const IMG = "data:image/png;base64,AAAA";
const FONT = "data:font/ttf;base64,BBBB";
const requests: string[] = [];
const options: CssOptions = {
  resolve(url, kind) {
    requests.push(`${kind}:${url}`);
    if (kind === "image" && url.endsWith(".png")) return IMG;
    if (kind === "font" && url.endsWith(".ttf")) return FONT;
    return undefined;
  },
};
const clean = (css: string, o: CssOptions = options) => sanitizeCss(css, o);

describe("sanitizeCss: keeps publication styling", () => {
  it("keeps selectors, declarations, !important, media queries and normalizes whitespace", () => {
    const { css, dropped } = clean(
      "h1 , .t  p{ color:#123; font-size: 1.2em !important }\n@media (min-width: 40em){ p{margin:0} }",
    );
    expect(css).toBe(
      "h1 , .t p{color:#123;font-size:1.2em !important}@media (min-width: 40em){p{margin:0}}",
    );
    expect(dropped).toEqual({});
  });

  it("strips comments and handles strings containing braces, semicolons and comment markers", () => {
    const { css } = clean('/* x */ p::before{content:"a;}/* not a comment */b"; color:red}/*y*/');
    expect(css).toBe('p::before{content:"a;}/* not a comment */b";color:red}');
  });

  it("rewrites resolvable urls to data URLs and keeps fragment references", () => {
    const { css } = clean(
      'div{background:url("pic.png") no-repeat;filter:url(#blur);clip-path:url(#c)}',
    );
    expect(css).toContain(`background:url("${IMG}") no-repeat`);
    expect(css).toContain("filter:url(#blur)");
    expect(css).toContain("clip-path:url(#c)");
  });
});

describe("sanitizeCss: removes everything active or external", () => {
  it("drops only the declaration whose url cannot be admitted", () => {
    const { css, dropped } = clean(
      "p{color:red;background:url(https://evil.test/x.png);margin:0;cursor:url(a.cur),auto}",
    );
    expect(css).toBe("p{color:red;margin:0}");
    expect(dropped["css-url"]).toBe(2);
  });

  it("drops @import, @charset, @namespace, @keyframes, @page, @supports and unknown at-rules", () => {
    const { css, dropped } = clean(
      '@charset "utf-8";@import "other.css";@namespace svg url(http://x);@keyframes k{from{top:0}to{top:9px}}@page{margin:1cm}@supports (display:grid){p{display:grid}}@weird{p{color:red}}p{color:blue}',
    );
    expect(css).toBe("p{color:blue}");
    expect(Object.keys(dropped).sort()).toEqual(
      ["@charset", "@import", "@keyframes", "@namespace", "@page", "@supports", "@weird"].sort(),
    );
  });

  it("drops animation and transition properties (with prefixes) and legacy script hooks", () => {
    const { css, dropped } = clean(
      "p{animation:spin 1s infinite;-webkit-animation-name:a;transition:all 1s;-moz-binding:url(x);behavior:url(x.htc);color:red}",
    );
    expect(css).toBe("p{color:red}");
    expect(dropped["css-animation"]).toBe(3);
    expect(dropped["css-blocked-property"]).toBe(2);
  });

  it("refuses active values, including ones hidden by CSS escapes and comments", () => {
    const attacks = [
      "width:expression(alert(1))",
      "background:url(javascript:alert(1))",
      "background:url(\\6a avascript:alert(1))",
      "content:'x';background:image-set(url(a.png) 1x)",
      "background:-webkit-image-set(url(a.png) 1x)",
      "background:element(#x)",
      "width:src(a)",
      "color:red;x:y</style><script>alert(1)</script>",
    ];
    for (const attack of attacks) {
      const { css } = clean(`p{${attack}}`);
      expect(css).not.toMatch(/expression|javascript|image-set|element\(|src\(|<script|<\/style/i);
    }
  });

  it("never lets a style element end early, even inside strings", () => {
    const { css } = clean('p::after{content:"</style><script>alert(1)</script>";content:"a < b"}');
    expect(css).not.toContain("<");
    expect(css).toContain("\\3c ");
  });

  it("rejects selectors with markup or at-signs and bounds selector length", () => {
    expect(clean("a<b{color:red}p{color:blue}").css).toBe("p{color:blue}");
    expect(clean(`${"a".repeat(2500)}{color:red}`).css).toBe("");
  });

  it("drops custom properties that carry urls and keeps plain ones", () => {
    const { css, dropped } = clean(":root{--bg:url(pic.png);--gap:4px}");
    expect(css).toBe(":root{--gap:4px}");
    expect(dropped["css-custom-url"]).toBe(1);
  });

  it("stops at the byte and rule bounds and reports it", () => {
    const rules = Array.from({ length: 50 }, (_, i) => `.c${i}{color:red}`).join("");
    const small = sanitizeCss(rules, { ...options, maxBytes: 120 });
    expect(small.css.length).toBeLessThanOrEqual(120);
    expect(small.dropped["css-size"]).toBe(1);
    const few = sanitizeCss(rules, { ...options, maxRules: 3 });
    expect(few.css.match(/\{/g)).toHaveLength(3);
  });

  it("tolerates unterminated blocks, strings and comments without throwing", () => {
    for (const broken of [
      "p{color:red",
      'p{content:"abc',
      "p{/* never closed",
      "}}{{",
      "@media{",
      "p",
    ])
      expect(() => clean(broken)).not.toThrow();
  });
});

describe("@font-face", () => {
  it("keeps the family and style and rewrites url sources with their format hint", () => {
    const { css } = clean(
      '@font-face{font-family:"Brand";font-weight:700;src:local(Arial),url(fonts/brand.ttf) format("truetype"),url(missing.woff)}',
    );
    expect(css).toBe(
      `@font-face{font-family:"Brand";font-weight:700;src:url("${FONT}") format("truetype")}`,
    );
  });

  it("drops the whole rule when no source can be admitted or the family is missing", () => {
    const none = clean('@font-face{font-family:"X";src:url(https://evil.test/f.woff2)}');
    expect(none.css).toBe("");
    expect(none.dropped["font-face-unusable"]).toBe(1);
    expect(clean("@font-face{src:url(a.ttf)}").css).toBe("");
  });

  it("ignores properties a font face does not take", () => {
    const { css } = clean('@font-face{font-family:"B";color:red;src:url(a.ttf);behavior:url(x)}');
    expect(css).not.toContain("color");
    expect(css).not.toContain("behavior");
  });
});

describe("style attributes and imports", () => {
  it("cleans declaration lists the same way", () => {
    const { css } = sanitizeStyleAttribute(
      "color:red;background:url(https://x.test/a.png);margin : 0 ; animation:a 1s",
      options,
    );
    expect(css).toBe("color:red;margin:0");
  });

  it("extracts only leading imports and ignores media-conditioned ones", () => {
    const parsed = extractImports(
      '@charset "utf-8";\n@import url("a.css");@import \'b.css\' screen;@import "print.css" print;p{color:red}@import "late.css";',
    );
    expect(parsed.imports).toEqual(["a.css", "b.css"]);
    expect(parsed.rest).toBe('p{color:red}@import "late.css";');
    expect(extractImports("p{color:red}").imports).toEqual([]);
  });

  it("decodes CSS escapes", () => {
    expect(decodeCssEscapes("\\6a avascript")).toBe("javascript");
    expect(decodeCssEscapes("a\\:b")).toBe("a:b");
    expect(decodeCssEscapes("\\0 x")).toBe("x");
  });
});
