import { describe, expect, it } from "vitest";
import { sanitizeXhtml, type MarkupAssets } from "./xhtml";

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const MP3 = "data:audio/mpeg;base64,BBBB";
const MP4 = "data:video/mp4;base64,CCCC";

const assets: MarkupAssets = {
  image: (href) => (href.endsWith(".png") ? PNG : undefined),
  media: (href, kind) => {
    if (kind === "audio" && href.endsWith(".mp3")) return MP3;
    if (kind === "video" && href.endsWith(".mp4")) return MP4;
    return undefined;
  },
  css: { resolve: () => undefined },
};

const page = (body: string, head = "") =>
  `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" lang="en"><head><title>T</title>${head}</head><body class="b">${body}</body></html>`;

describe("sanitizeXhtml: keeps the publication's content", () => {
  it("keeps structure, classes, ids, tables and lists and drops the document wrapper", async () => {
    const r = await sanitizeXhtml(
      page(
        '<h1 id="t" class="x">Title</h1><p>One <em>two</em> &amp; <b>three</b></p><table><tr><td colspan="2">c</td></tr></table><ol start="3"><li>a</li></ol>',
      ),
      assets,
    );
    expect(r.body).toBe(
      '<h1 id="t" class="x">Title</h1><p>One <em>two</em> &amp; <b>three</b></p><table><tr><td colspan="2">c</td></tr></table><ol start="3"><li>a</li></ol>',
    );
    expect(r.bodyAttributes).toBe(' class="b"');
    expect(r.htmlAttributes).toBe(' lang="en"');
    expect(r.unsupported).toEqual({});
  });

  it("escapes text so entities cannot reintroduce markup", async () => {
    const r = await sanitizeXhtml(page("<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>"), assets);
    expect(r.body).toBe("<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>");
  });

  it("collects stylesheets, inline styles and the fixed-layout viewport from the head", async () => {
    const r = await sanitizeXhtml(
      page(
        "<p>x</p>",
        '<link rel="stylesheet" type="text/css" href="../css/a.css"/><link rel="icon" href="i.png"/><style>p{color:red}</style><meta name="viewport" content="width=600, height=800"/>',
      ),
      assets,
    );
    expect(r.styleSheets).toEqual(["../css/a.css"]);
    expect(r.inlineStyles).toEqual(["p{color:red}"]);
    expect(r.viewport).toEqual({ width: 600, height: 800 });
    expect(r.body).toBe("<p>x</p>");
  });

  it("renames legacy presentational elements and keeps centered text", async () => {
    const r = await sanitizeXhtml(page("<center>c</center><font>f</font><tt>t</tt>"), assets);
    expect(r.body).toBe('<div style="text-align:center">c</div><span>f</span><code>t</code>');
  });

  it("keeps fragment links and removes every other link target", async () => {
    const r = await sanitizeXhtml(
      page(
        '<a href="#n1">note</a><a href="ch2.xhtml">next</a><a href="https://x.test/">web</a><a href="javascript:alert(1)">js</a>',
      ),
      assets,
    );
    expect(r.body).toBe('<a href="#n1">note</a><a>next</a><a>web</a><a>js</a>');
  });
});

describe("sanitizeXhtml: images", () => {
  it("embeds admitted images and keeps dimensions and alt", async () => {
    const r = await sanitizeXhtml(
      page('<img src="p.png" alt="A cat" width="120" height="80"/>'),
      assets,
    );
    expect(r.body).toBe(`<img src="${PNG}" alt="A cat" width="120" height="80">`);
  });

  it("shows alt text for an image that was not admitted and reports it", async () => {
    const r = await sanitizeXhtml(
      page('<p><img src="https://x.test/a.png" alt="Remote"/></p>'),
      assets,
    );
    expect(r.body).toContain('data-missing="image"');
    expect(r.body).toContain(">Remote</span>");
    expect(r.body).not.toContain("x.test");
    expect(r.unsupported.image).toBe(1);
  });

  it("never lets a srcset or a data attribute carry a source through", async () => {
    const r = await sanitizeXhtml(
      page('<img src="p.png" srcset="https://x.test/a.png 2x" data-src="http://x.test"/>'),
      assets,
    );
    expect(r.body).not.toMatch(/srcset|data-src|x\.test/);
  });
});

describe("sanitizeXhtml: inline SVG", () => {
  it("keeps case-sensitive SVG names through the shared safe subset and embeds package images", async () => {
    const r = await sanitizeXhtml(
      page(
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient></defs><rect width="10" height="10" fill="url(#g)"/><image xlink:href="p.png" width="4" height="4"/></svg>',
      ),
      assets,
    );
    expect(r.body).toContain("viewBox=");
    expect(r.body).toContain("linearGradient");
    expect(r.body).toContain(PNG);
    expect(r.unsupported).toEqual({});
  });

  it("removes scripts, handlers and remote images from SVG and reports lost images", async () => {
    const r = await sanitizeXhtml(
      page(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect onclick="x()" width="1" height="1"/><image href="https://x.test/a.png"/></svg>',
      ),
      assets,
    );
    expect(r.body).not.toMatch(/script|onclick|x\.test|alert/);
    expect(r.unsupported["svg-image"]).toBe(1);
  });
});

describe("sanitizeXhtml: media", () => {
  it("renders admitted audio and video with controls and an admitted poster", async () => {
    const r = await sanitizeXhtml(
      page(
        '<audio src="a.mp3"></audio><video poster="p.png"><source src="v.mp4" type="video/mp4"/></video>',
      ),
      assets,
    );
    expect(r.body).toContain(`<audio src="${MP3}" controls preload="metadata"></audio>`);
    expect(r.body).toContain(
      `<video controls preload="metadata" poster="${PNG}"><source src="${MP4}" type="video/mp4"></video>`,
    );
  });

  it("replaces media without an admitted source by a placeholder and reports it", async () => {
    const r = await sanitizeXhtml(
      page('<audio src="https://x.test/a.mp3"></audio><video><source src="gone.webm"/></video>'),
      assets,
    );
    expect(r.body).toContain('data-missing="audio"');
    expect(r.body).toContain('data-missing="video"');
    expect(r.body).not.toContain("x.test");
    expect(r.unsupported.audio).toBe(1);
    expect(r.unsupported.video).toBe(1);
  });
});

describe("sanitizeXhtml: removes active content", () => {
  it("drops scripts with their content, forms and controls, and counts what was removed", async () => {
    const r = await sanitizeXhtml(
      page(
        '<p>keep</p><script>alert(1)</script><form action="x"><input value="v"/><button>b</button></form><noscript>n</noscript><select><option>o</option></select>',
      ),
      assets,
    );
    expect(r.body).toBe("<p>keep</p>");
    expect(r.removed.script).toBe(1);
    expect(r.removed["form-control"]).toBeGreaterThanOrEqual(2);
    expect(r.unsupported).toEqual({});
  });

  it("drops iframes, objects and embeds as unsupported content", async () => {
    const r = await sanitizeXhtml(
      page(
        '<iframe src="x"></iframe><object data="x"><p>fallback</p></object><embed src="x"/><canvas></canvas>',
      ),
      assets,
    );
    expect(r.body).toBe("");
    expect(Object.keys(r.unsupported).sort()).toEqual([
      "embedded:canvas",
      "embedded:embed",
      "embedded:iframe",
      "embedded:object",
    ]);
  });

  it("removes event handlers, unknown attributes and unsafe style values", async () => {
    const r = await sanitizeXhtml(
      page(
        '<p onclick="x()" onmouseover="y()" data-a="b" style="color:red;background:url(https://x.test/a.png);behavior:url(a.htc)" class="ok">t</p>',
      ),
      assets,
    );
    expect(r.body).toBe('<p style="color:red" class="ok">t</p>');
  });

  it("does not execute head-level hazards", async () => {
    const r = await sanitizeXhtml(
      page(
        "<p>x</p>",
        '<base href="https://x.test/"/><meta http-equiv="refresh" content="0;url=https://x.test"/><script>1</script>',
      ),
      assets,
    );
    expect(r.body).toBe("<p>x</p>");
    expect(r.styleSheets).toEqual([]);
  });

  it("ignores html-case tricks", async () => {
    const r = await sanitizeXhtml(
      page('<SCRIPT>alert(1)</SCRIPT><P ONCLICK="x()" CLASS="c">t</P>'),
      assets,
    );
    expect(r.body).toBe('<p class="c">t</p>');
  });
});

describe("sanitizeXhtml: limits and refusals", () => {
  it("refuses entity declarations and doctype subsets", async () => {
    await expect(
      sanitizeXhtml('<!DOCTYPE html [<!ENTITY a "b">]><html><body>&a;</body></html>', assets),
    ).rejects.toThrow();
  });

  it("refuses over-deep or over-large chapters", async () => {
    await expect(sanitizeXhtml(page("<div>".repeat(200)), assets)).rejects.toThrow();
    await expect(sanitizeXhtml(`<p>${"x".repeat(1024 * 1024 + 1)}</p>`, assets)).rejects.toThrow();
  });

  it("bounds visible text", async () => {
    const chunk = `<p>${"y".repeat(60_000)}</p>`;
    await expect(sanitizeXhtml(page(chunk.repeat(12)), assets)).rejects.toThrow();
  });
});

describe("sanitizeXhtml: MathML", () => {
  it("keeps a presentation subset without attributes that can carry urls", async () => {
    const r = await sanitizeXhtml(
      page(
        '<math display="block" href="javascript:x" xlink:href="http://x.test"><mfrac><mi>a</mi><mn>2</mn></mfrac></math>',
      ),
      assets,
    );
    expect(r.body).toBe('<math display="block"><mfrac><mi>a</mi><mn>2</mn></mfrac></math>');
  });
});
