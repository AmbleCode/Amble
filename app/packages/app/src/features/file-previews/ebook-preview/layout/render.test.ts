import { describe, expect, it } from "vitest";
import { ebookFixture } from "../fixtures";
import { openEbook, type EbookModel } from "../model";
import { clampViewport, layoutChapter, lossCount } from "./render";

const PNG = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  ),
);
const OTF = (() => {
  const bytes = new Uint8Array(64);
  bytes.set([0x4f, 0x54, 0x54, 0x4f]);
  return bytes;
})();

const item = (id: string, href: string, type: string) =>
  `<item id="${id}" href="${href}" media-type="${type}"/>`;
const XHTML = "application/xhtml+xml";
it("retains admitted pre-paginated SVG spine geometry and bounds inline SVG aggregate area", async () => {
  const model = await openEbook(
    ebookFixture({
      "OPS/book.opf":
        '<package version="3.0"><metadata><meta property="rendition:layout">pre-paginated</meta></metadata><manifest><item id="page" href="page.svg" media-type="image/svg+xml"/></manifest><spine><itemref idref="page"/></spine></package>',
      "OPS/page.svg":
        '<svg width="600" height="800" viewBox="0 0 600 800"><rect width="600" height="800" fill="#174a7a"/></svg>',
    }),
  );
  const layout = await layoutChapter(model, model.chapters[0]);
  expect(layout.rendition).toBe("pre-paginated");
  expect(layout.size).toEqual({ width: 600, height: 800 });
  expect(layout.body).toContain("width:600px;height:800px");
  expect(layout.unsupported["fixed-layout-size"]).toBeUndefined();
  const noSize = await openEbook(
    ebookFixture({
      "OPS/book.opf":
        '<package version="3.0"><metadata><meta property="rendition:layout">pre-paginated</meta></metadata><manifest><item id="page" href="page.svg" media-type="image/svg+xml"/></manifest><spine><itemref idref="page"/></spine></package>',
      "OPS/page.svg": '<svg><rect width="100" height="100"/></svg>',
    }),
  );
  const flowing = await layoutChapter(noSize, noSize.chapters[0]);
  expect(flowing.rendition).toBe("reflowable");
  expect(flowing.size).toBeUndefined();
  expect(flowing.unsupported["fixed-layout-size"]).toBe(1);
  const inline = await book({
    chapters: {
      page: page('<svg width="4000" height="4000"><rect width="1" height="1"/></svg>'.repeat(3)),
    },
  });
  const guarded = await layoutChapter(inline, inline.chapters[0]);
  expect(guarded.body.match(/<svg/g)).toHaveLength(2);
  expect(guarded.unsupported["svg-limit"]).toBe(1);
});
const page = (body: string, head = "") =>
  `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>t</title>${head}</head><body>${body}</body></html>`;

async function book(options: {
  chapters: Record<string, string>;
  files?: Record<string, string | Uint8Array>;
  extra?: string;
  metadata?: string;
  itemref?: string;
}): Promise<EbookModel> {
  const ids = Object.keys(options.chapters);
  const manifest =
    ids.map((name) => item(name, `${name}.xhtml`, XHTML)).join("") + (options.extra ?? "");
  const spine = ids.map((name) => `<itemref idref="${name}" ${options.itemref ?? ""}/>`).join("");
  const files: Record<string, string | Uint8Array> = {
    "OPS/book.opf": `<package version="3.0" unique-identifier="u"><metadata><dc:identifier id="u" xmlns:dc="urn:dc">urn:uuid:12345678-90ab-cdef-1234-567890abcdef</dc:identifier>${options.metadata ?? ""}</metadata><manifest>${manifest}</manifest><spine>${spine}</spine></package>`,
    ...options.files,
  };
  for (const [name, body] of Object.entries(options.chapters)) files[`OPS/${name}.xhtml`] = body;
  return openEbook(ebookFixture(files));
}

describe("layoutChapter: styled reflowable chapters", () => {
  it("applies the publication's CSS, fonts and images from the package only", async () => {
    const model = await book({
      chapters: {
        c1: page(
          '<h1 class="t">Title</h1><p><img src="img/a.png" alt="cat"/></p><audio src="a.mp3"></audio>',
          '<link rel="stylesheet" href="css/book.css"/>',
        ),
      },
      extra:
        item("css", "css/book.css", "text/css") +
        item("img", "img/a.png", "image/png") +
        item("f", "fonts/f.otf", "font/otf") +
        item("a", "a.mp3", "audio/mpeg"),
      files: {
        "OPS/css/book.css":
          '@font-face{font-family:"Brand";src:url(../fonts/f.otf) format("opentype")}.t{font-family:"Brand";color:#a00}body{background:url(../img/a.png)}',
        "OPS/img/a.png": PNG,
        "OPS/fonts/f.otf": OTF,
        "OPS/a.mp3": new Uint8Array(32),
      },
    });
    const doc = await layoutChapter(model, model.chapters[0]);
    expect(doc.srcdoc).toContain('http-equiv="Content-Security-Policy"');
    expect(doc.srcdoc).toContain("script-src 'none'");
    expect(doc.srcdoc).toContain("color:#a00");
    expect(doc.srcdoc).toMatch(/@font-face\{font-family:"Brand";src:url\("data:font\/otf;base64,/);
    expect(doc.srcdoc).toMatch(/<img src="data:image\/png;base64,[^"]+" alt="cat">/);
    expect(doc.srcdoc).toMatch(/<audio src="data:audio\/mpeg;base64,/);
    expect(doc.srcdoc).toMatch(/background:url\("data:image\/png/);
    expect(doc.srcdoc).not.toMatch(/https?:|<script|<link|<iframe|onerror/i);
    expect(doc.unsupported).toEqual({});
    expect(doc.styled).toBe(true);
    expect(lossCount(doc)).toBe(0);
  });

  it("follows @import chains in cascade order and bounds their depth", async () => {
    const model = await book({
      chapters: { c1: page("<p>x</p>", '<link rel="stylesheet" href="a.css"/>') },
      extra: ["a", "b", "c", "d", "e"].map((n) => item(n, `${n}.css`, "text/css")).join(""),
      files: {
        "OPS/a.css": '@import "b.css";.a{order:3}',
        "OPS/b.css": '@import "c.css";.b{order:2}',
        "OPS/c.css": '@import "d.css";.c{order:1}',
        "OPS/d.css": '@import "e.css";.d{order:0}',
        "OPS/e.css": ".e{order:-1}",
      },
    });
    const doc = await layoutChapter(model, model.chapters[0]);
    expect(doc.srcdoc.indexOf(".d{order:0}")).toBeLessThan(doc.srcdoc.indexOf(".c{order:1}"));
    expect(doc.srcdoc.indexOf(".c{order:1}")).toBeLessThan(doc.srcdoc.indexOf(".b{order:2}"));
    expect(doc.srcdoc.indexOf(".b{order:2}")).toBeLessThan(doc.srcdoc.indexOf(".a{order:3}"));
    expect(doc.srcdoc).not.toContain(".e{order:-1}");
    expect(doc.unsupported.stylesheet).toBe(1);
  });

  it("reports what is missing instead of silently showing text only", async () => {
    const model = await book({
      chapters: {
        c1: page(
          '<img src="missing.png" alt="gone"/><img src="https://x.test/p.png" alt="remote"/><video src="v.webm"></video>',
          '<link rel="stylesheet" href="nope.css"/><link rel="stylesheet" href="https://x.test/a.css"/>',
        ),
      },
    });
    const doc = await layoutChapter(model, model.chapters[0]);
    expect(doc.unsupported.image).toBe(2);
    expect(doc.unsupported.video).toBe(1);
    expect(doc.unsupported.stylesheet).toBe(2);
    expect(lossCount(doc)).toBe(5);
    expect(doc.srcdoc).toContain("gone");
    expect(doc.srcdoc).not.toContain("x.test");
  });

  it("counts removed scripts and forms separately from visual losses", async () => {
    const model = await book({
      chapters: {
        c1: page('<p onclick="x()">t</p><script>alert(1)</script><form><input/></form>'),
      },
    });
    const doc = await layoutChapter(model, model.chapters[0]);
    expect(doc.removed.script).toBe(1);
    expect(doc.removed["form-control"]).toBeGreaterThan(0);
    expect(lossCount(doc)).toBe(0);
    expect(doc.srcdoc).not.toMatch(/alert|onclick|<form/);
  });

  it("renders an image-only chapter and a picture (SVG) chapter", async () => {
    const model = await book({
      chapters: { c1: page('<div><img src="cover.png" alt="Cover"/></div>') },
      extra: item("p", "cover.png", "image/png") + item("s", "s.svg", "image/svg+xml"),
      files: {
        "OPS/cover.png": PNG,
        "OPS/s.svg":
          '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>',
      },
    });
    const first = await layoutChapter(model, model.chapters[0]);
    expect(first.srcdoc).toMatch(/<div><img src="data:image\/png/);
    const svgModel = await openEbook(
      ebookFixture({
        "OPS/book.opf":
          '<package version="3.0"><metadata/><manifest><item id="s" href="s.svg" media-type="image/svg+xml"/></manifest><spine><itemref idref="s"/></spine></package>',
        "OPS/s.svg":
          '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>',
      }),
    );
    const svg = await layoutChapter(svgModel, svgModel.chapters[0]);
    expect(svg.srcdoc).toMatch(/<img src="data:image\/svg\+xml;base64,/);
  });

  it("fails visibly, without a text fallback, when a picture chapter is unusable", async () => {
    const model = await openEbook(
      ebookFixture({
        "OPS/book.opf":
          '<package version="3.0"><metadata/><manifest><item id="s" href="s.svg" media-type="image/svg+xml"/></manifest><spine><itemref idref="s"/></spine></package>',
        "OPS/s.svg": "<html/>",
      }),
    );
    await expect(layoutChapter(model, model.chapters[0])).rejects.toMatchObject({
      code: "EPUB_LAYOUT_ASSET",
    });
  });
});

describe("layoutChapter: fixed layout", () => {
  const fixedHead = '<meta name="viewport" content="width=600, height=800"/>';

  it("keeps the supplied page geometry for pre-paginated chapters", async () => {
    const model = await book({
      chapters: {
        c1: page('<div style="position:absolute;left:10px;top:20px">x</div>', fixedHead),
      },
      metadata: '<meta property="rendition:layout">pre-paginated</meta>',
    });
    const doc = await layoutChapter(model, model.chapters[0]);
    expect(doc.rendition).toBe("pre-paginated");
    expect(doc.size).toEqual({ width: 600, height: 800 });
    expect(doc.srcdoc).toContain("width:600px;height:800px");
    expect(doc.srcdoc).toContain("position:absolute;left:10px;top:20px");
  });

  it("honours a per-item reflowable override and reports a missing fixed viewport", async () => {
    const reflow = await book({
      chapters: { c1: page("<p>x</p>", fixedHead) },
      metadata: '<meta property="rendition:layout">pre-paginated</meta>',
      itemref: 'properties="rendition:layout-reflowable"',
    });
    const a = await layoutChapter(reflow, reflow.chapters[0]);
    expect(a.rendition).toBe("reflowable");
    const noViewport = await book({
      chapters: { c1: page("<p>x</p>") },
      metadata: '<meta property="rendition:layout">pre-paginated</meta>',
    });
    const b = await layoutChapter(noViewport, noViewport.chapters[0]);
    expect(b.rendition).toBe("reflowable");
    expect(b.unsupported["fixed-layout-size"]).toBe(1);
  });

  it("clamps the accepted viewport", () => {
    expect(clampViewport({ width: 600, height: 800 })).toEqual({ width: 600, height: 800 });
    expect(clampViewport({ width: 50, height: 800 })).toBeUndefined();
    expect(clampViewport({ width: 600, height: 99999 })).toBeUndefined();
    expect(clampViewport({ width: 600 })).toBeUndefined();
    expect(clampViewport(undefined)).toBeUndefined();
  });
});

describe("layoutChapter: retention and failure", () => {
  it("reuses a chapter's layout instead of reading the package again", async () => {
    const model = await book({ chapters: { c1: page("<p>x</p>") } });
    const first = layoutChapter(model, model.chapters[0]);
    expect(layoutChapter(model, model.chapters[0])).toBe(first);
    expect(await first).toBe(await layoutChapter(model, model.chapters[0]));
  });

  it("keeps only a few chapters and drops the least recently used", async () => {
    const chapters = Object.fromEntries(
      Array.from({ length: 6 }, (_, i) => [`c${i}`, page(`<p>${i}</p>`)]),
    );
    const model = await book({ chapters });
    const first = layoutChapter(model, model.chapters[0]);
    await first;
    for (const chapter of model.chapters.slice(1)) await layoutChapter(model, chapter);
    expect(layoutChapter(model, model.chapters[0])).not.toBe(first);
  });

  it("does not cache a failure", async () => {
    const model = await book({
      chapters: { c1: page("<!DOCTYPE html [<!ENTITY a 'b'>]><p>x</p>") },
    });
    await expect(layoutChapter(model, model.chapters[0])).rejects.toBeInstanceOf(Error);
    const again = layoutChapter(model, model.chapters[0]);
    await expect(again).rejects.toBeInstanceOf(Error);
  });
});
