import { describe, expect, it } from "vitest";
import { OFFICE_LIMITS, OfficeReadError } from "../model";
import { LAYOUT_LIMITS } from "./package";
import { enhancedPathToSvg, lengthToPx, renderOdfLayout, renderOdfLayoutReport } from "./odf";
import {
  PNG_1X1,
  classOf,
  classesWith,
  content,
  odfFiles,
  pageLayout,
  pngWithSize,
  ruleFor,
  sameEnvelopePictures,
  styles,
} from "./odf-fixtures";

const render = (body: string, s?: string, extra?: Record<string, Uint8Array | string>) =>
  renderOdfLayoutReport(odfFiles({ content: content(body), styles: s, extra }), "ODT", 0);
const renderDoc = (document: string) =>
  renderOdfLayoutReport(odfFiles({ content: document }), "ODT", 0);
const renderSlide = (
  c: string,
  s?: string,
  slide = 0,
  extra?: Record<string, Uint8Array | string>,
) => renderOdfLayoutReport(odfFiles({ content: c, styles: s, extra }), "ODP", slide);
const code = async (promise: Promise<unknown>) =>
  promise.then(
    () => "resolved",
    (error) => (error instanceof OfficeReadError ? error.code : String(error)),
  );

describe("lengths", () => {
  it("converts ODF units to CSS pixels at 96 dpi", () => {
    expect(lengthToPx("2.54cm")).toBeCloseTo(96);
    expect(lengthToPx("25.4mm")).toBeCloseTo(96);
    expect(lengthToPx("1in")).toBe(96);
    expect(lengthToPx("72pt")).toBeCloseTo(96);
    expect(lengthToPx("6pc")).toBe(96);
    expect(lengthToPx("10px")).toBe(10);
    expect(lengthToPx("50%", 200)).toBe(100);
  });

  it("rejects unknown units, exponents, percentages without a base and absurd sizes", () => {
    for (const bad of ["abc", "1e5cm", "10em", "50%", "9999999cm", "", "1cm;color:red"])
      expect(lengthToPx(bad)).toBeUndefined();
    expect(lengthToPx(undefined)).toBeUndefined();
  });
});

describe("ODT styles", () => {
  const named = `
    <style:style style:name="Base" style:family="paragraph"><style:text-properties style:font-name="Serif Font"/></style:style>
    <style:style style:name="Body" style:family="paragraph" style:parent-style-name="Base">
      <style:paragraph-properties fo:text-align="justify" fo:margin-bottom="0.2cm" fo:margin-left="1cm" fo:text-indent="0.5cm" fo:line-height="150%"/>
      <style:text-properties fo:font-size="12pt" fo:color="#333333"/>
    </style:style>
    <style:style style:name="Strong" style:family="text"><style:text-properties fo:font-weight="bold" style:text-underline-style="solid" style:text-underline-color="#ff0000"/></style:style>
    <style:default-style style:family="paragraph"><style:paragraph-properties style:tab-stop-distance="2cm"/><style:text-properties fo:font-size="10pt"/></style:default-style>`;
  const fonts =
    '<style:font-face style:name="Serif Font" svg:font-family="\'Libre Serif\'" style:font-family-generic="roman"/>';

  it("merges default, parent, named and automatic styles into one class", async () => {
    const result = await render(
      '<text:p text:style-name="Body">Hello <text:span text:style-name="Strong">world</text:span></text:p>',
      styles({ fonts, named }),
    );
    const css = ruleFor(result.body, classOf(result.body, "<p"));
    expect(css).toContain("font-size:12pt");
    expect(css).toContain("color:#333333");
    expect(css).toContain("text-align:justify");
    expect(css).toContain("margin-bottom:0.2cm");
    expect(css).toContain("margin-left:1cm");
    expect(css).toContain("text-indent:0.5cm");
    expect(css).toContain("line-height:150%");
    expect(css).toContain("font-family:'Libre Serif', serif");
    expect(result.partial).toBe(0);
  });

  it("applies automatic styles from content.xml over named styles of the same family", async () => {
    const automatic =
      '<style:style style:name="P1" style:family="paragraph" style:parent-style-name="Body"><style:text-properties fo:font-size="20pt" fo:font-style="italic"/></style:style>';
    const result = await renderOdfLayoutReport(
      odfFiles({
        content: content('<text:p text:style-name="P1">Hi</text:p>', automatic),
        styles: styles({ fonts, named }),
      }),
      "ODT",
      0,
    );
    const css = ruleFor(result.body, classOf(result.body, "<p"));
    expect(css).toContain("font-size:20pt");
    expect(css).toContain("font-style:italic");
    expect(css).toContain("color:#333333");
  });

  it("styles spans without re-applying paragraph defaults and maps decorations", async () => {
    const result = await renderOdfLayoutReport(
      odfFiles({
        content: content('<text:p>A <text:span text:style-name="Strong">bold</text:span></text:p>'),
        styles: styles({ named }),
      }),
      "ODT",
      0,
    );
    const css = ruleFor(result.body, classOf(result.body, "<span"));
    expect(css).toContain("font-weight:bold");
    expect(css).toContain("text-decoration:underline");
    expect(css).toContain("text-decoration-color:#ff0000");
    expect(css).not.toContain("font-size");
  });

  it("survives parent cycles and over-deep chains", async () => {
    const cyc = `
      <style:style style:name="A" style:family="paragraph" style:parent-style-name="B"><style:text-properties fo:color="#111111"/></style:style>
      <style:style style:name="B" style:family="paragraph" style:parent-style-name="A"><style:text-properties fo:font-size="9pt"/></style:style>`;
    const chain = Array.from(
      { length: 40 },
      (_, i) =>
        `<style:style style:name="C${i}" style:family="paragraph" style:parent-style-name="C${i + 1}"><style:text-properties fo:font-size="${i + 1}pt"/></style:style>`,
    ).join("");
    const result = await render(
      '<text:p text:style-name="A">x</text:p><text:p text:style-name="C0">y</text:p>',
      styles({ named: cyc + chain }),
    );
    expect(ruleFor(result.body, classOf(result.body, "<p", 0))).toContain("color:#111111");
    expect(result.body).toContain(">y</p>");
  });

  it("maps headings to heading elements and collapses whitespace but keeps explicit spaces, tabs and breaks", async () => {
    const result = await render(
      '<text:h text:outline-level="2">Chapter   one</text:h><text:p>a<text:s text:c="3"/>b<text:tab/>c<text:line-break/>d  e</text:p>',
      styles({ named }),
    );
    expect(result.body).toContain("<h2");
    expect(result.body).toContain(">Chapter one</h2>");
    expect(result.body).toContain("a   b");
    expect(result.body).toContain('<span class="odf-tab"></span>');
    expect(result.body).toContain("<br>d e");
    expect(result.body).toContain(".odf .odf-tab{display:inline-block;width:75.59px}");
  });

  it("supports superscript position, hidden text and transforms", async () => {
    const named2 = `
      <style:style style:name="Sup" style:family="text"><style:text-properties style:text-position="super 58%" fo:text-transform="uppercase"/></style:style>
      <style:style style:name="Hid" style:family="text"><style:text-properties text:display="none"/></style:style>`;
    const result = await render(
      '<text:p><text:span text:style-name="Sup">2</text:span><text:span text:style-name="Hid">secret</text:span></text:p>',
      styles({ named: named2 }),
    );
    const sup = ruleFor(result.body, classOf(result.body, "<span", 0));
    expect(sup).toContain("vertical-align:super");
    expect(sup).toContain("font-size:58%");
    expect(sup).toContain("text-transform:uppercase");
    expect(ruleFor(result.body, classOf(result.body, "<span", 1))).toContain("display:none");
  });
});

describe("ODT pages", () => {
  const master = (name: string, layout: string, extra = "") =>
    `<style:master-page style:name="${name}" style:page-layout-name="${layout}">${extra}</style:master-page>`;

  it("uses the page layout size, margins and background and reports the widest page", async () => {
    const result = await render(
      "<text:p>Body text</text:p>",
      styles({
        automatic: pageLayout("PL1", "21cm", "29.7cm", 'fo:background-color="#fffff0"'),
        master: master(
          "Standard",
          "PL1",
          "<style:header><text:p>Head</text:p></style:header><style:footer><text:p>Foot <text:page-number>9</text:page-number></text:p></style:footer>",
        ),
      }),
    );
    expect(result.pages).toBe(1);
    expect(result.width).toBeCloseTo(793.7 + 32, 1);
    const section = classOf(result.body, "<section");
    const css = ruleFor(result.body, section);
    expect(css).toContain("width:793.7px");
    expect(css).toContain("min-height:1122.52px");
    expect(css).toContain("padding-top:2cm");
    expect(css).toContain("padding-left:2cm");
    expect(css).toContain("background-color:#fffff0");
    const html = result.body;
    expect(html.indexOf("Head")).toBeLessThan(html.indexOf("Body text"));
    expect(html.indexOf("Body text")).toBeLessThan(html.indexOf("Foot 1"));
    expect(html).toContain('data-odf-flow="continuous"');
    expect(html).toContain('class="docx odf-page');
  });

  it("starts a new page for explicit breaks and master-page changes, each with its own layout", async () => {
    const automatic = `
      <style:style style:name="P2" style:family="paragraph"><style:paragraph-properties fo:break-before="page"/></style:style>
      <style:style style:name="P3" style:family="paragraph" style:master-page-name="Small"/>
      <style:style style:name="P1" style:family="paragraph" style:master-page-name="Standard"/>`;
    const result = await renderOdfLayoutReport(
      odfFiles({
        content: content(
          '<text:p text:style-name="P1">one</text:p><text:p>still one</text:p><text:p text:style-name="P2">two</text:p><text:p text:style-name="P3">three</text:p>',
          automatic,
        ),
        styles: styles({
          automatic: pageLayout("PL1") + pageLayout("PL2", "14.8cm", "21cm"),
          master:
            master("Standard", "PL1") +
            master("Small", "PL2", "<style:header><text:p>Small header</text:p></style:header>"),
        }),
      }),
      "ODT",
      0,
    );
    expect(result.pages).toBe(3);
    expect(result.body.match(/<section/g)).toHaveLength(3);
    expect(result.body.match(/Small header/g)).toHaveLength(1);
    expect(result.body.indexOf("still one")).toBeLessThan(result.body.indexOf(">two<"));
    expect(result.width).toBeCloseTo(793.7 + 32, 1);
  });

  it("honors break-after and ignores a trailing empty page", async () => {
    const automatic =
      '<style:style style:name="B" style:family="paragraph"><style:paragraph-properties fo:break-after="page"/></style:style>';
    const result = await renderOdfLayoutReport(
      odfFiles({
        content: content('<text:p text:style-name="B">a</text:p><text:p>b</text:p>', automatic),
      }),
      "ODT",
      0,
    );
    expect(result.pages).toBe(2);
    const trailing = await renderOdfLayoutReport(
      odfFiles({ content: content('<text:p text:style-name="B">a</text:p>', automatic) }),
      "ODT",
      0,
    );
    expect(trailing.pages).toBe(1);
  });

  it("falls back to A4 without styles and collects footnotes under the page", async () => {
    const result = await render(
      '<text:p>Text<text:note text:note-class="footnote"><text:note-citation>1</text:note-citation><text:note-body><text:p>Note text</text:p></text:note-body></text:note></text:p>',
    );
    expect(result.width).toBeCloseTo(793.7 + 32, 1);
    expect(result.body).toContain('<sup class="odf-note-ref">1</sup>');
    expect(result.body.indexOf("Text")).toBeLessThan(result.body.indexOf("Note text"));
    expect(result.body).toContain('class="odf-notes"');
  });
});

describe("tables", () => {
  const automatic = `
    <style:style style:name="Tbl" style:family="table"><style:table-properties style:width="10cm" table:align="center"/></style:style>
    <style:style style:name="ColA" style:family="table-column"><style:table-column-properties style:column-width="2cm"/></style:style>
    <style:style style:name="ColB" style:family="table-column"><style:table-column-properties style:column-width="6cm"/></style:style>
    <style:style style:name="Row" style:family="table-row"><style:table-row-properties style:row-height="1cm"/></style:style>
    <style:style style:name="Cell" style:family="table-cell"><style:table-cell-properties fo:background-color="#eeeeee" fo:border="0.5pt solid #000000" fo:padding="0.1cm" style:vertical-align="middle"/></style:style>`;

  it("renders widths, spans, covered cells, header rows and repeats within the cell budget", async () => {
    const table = `<table:table table:style-name="Tbl">
      <table:table-column table:style-name="ColA" table:number-columns-repeated="2"/><table:table-column table:style-name="ColB"/>
      <table:table-header-rows><table:table-row><table:table-cell table:number-columns-spanned="3"><text:p>Head</text:p></table:table-cell><table:covered-table-cell/><table:covered-table-cell/></table:table-row></table:table-header-rows>
      <table:table-row table:style-name="Row">
        <table:table-cell table:style-name="Cell" table:number-rows-spanned="2"><text:p>A</text:p></table:table-cell>
        <table:table-cell><text:p>B</text:p></table:table-cell><table:table-cell><text:p>C</text:p></table:table-cell></table:table-row>
      <table:table-row table:number-rows-repeated="2"><table:covered-table-cell/><table:table-cell table:number-columns-repeated="2"><text:p>R</text:p></table:table-cell></table:table-row>
    </table:table>`;
    const result = await renderOdfLayoutReport(
      odfFiles({ content: content(table, automatic) }),
      "ODT",
      0,
    );
    const { body } = result;
    expect(result.partial).toBe(0);
    expect(body.match(/<col style="width:2cm">/g)).toHaveLength(2);
    expect(body).toContain('<col style="width:6cm">');
    expect(body).toContain("<thead>");
    expect(body).toContain('colspan="3"');
    expect(body).toContain('rowspan="2"');
    expect(body.match(/<td/g)).toHaveLength(1 + 3 + 2 * 2);
    const tableCss = ruleFor(body, classOf(body, "<table"));
    expect(tableCss).toContain("width:10cm");
    expect(tableCss).toContain("table-layout:fixed");
    expect(tableCss).toContain("margin-left:auto");
    const cellCss = ruleFor(body, classOf(body, "<td", 0));
    expect(cellCss).toContain("background-color:#eeeeee");
    expect(cellCss).toContain("border:0.5pt solid #000000");
    expect(cellCss).toContain("vertical-align:middle");
    expect(ruleFor(body, classOf(body, "<tr", 0))).toContain("height:1cm");
  });

  it("refuses tables whose expanded cells exceed the shared bound, counted across repeats", async () => {
    const wide = `<table:table><table:table-column/><table:table-row><table:table-cell table:number-columns-repeated="${OFFICE_LIMITS.tableCells + 1}"><text:p>x</text:p></table:table-cell></table:table-row></table:table>`;
    expect(await code(render(wide))).toBe("OFFICE_LIMIT");
    const tall = `<table:table><table:table-row table:number-rows-repeated="500"><table:table-cell table:number-columns-repeated="60"><text:p>x</text:p></table:table-cell></table:table-row></table:table>`;
    expect(await code(render(tall))).toBe("OFFICE_LIMIT");
    const ok = `<table:table><table:table-row table:number-rows-repeated="100"><table:table-cell table:number-columns-repeated="100"><text:p>x</text:p></table:table-cell></table:table-row></table:table>`;
    expect(await code(render(ok))).toBe("resolved");
  });

  it("limits column definitions", async () => {
    const columns = `<table:table><table:table-column table:number-columns-repeated="1025"/></table:table>`;
    expect(await code(render(columns))).toBe("OFFICE_LIMIT");
  });

  it("renders nested tables and lists inside cells", async () => {
    const nested = `<table:table><table:table-row><table:table-cell><table:table><table:table-row><table:table-cell><text:p>inner</text:p></table:table-cell></table:table-row></table:table></table:table-cell></table:table-row></table:table>`;
    const result = await render(nested);
    expect(result.body.match(/<table/g)).toHaveLength(2);
    expect(result.body).toContain(">inner</p>");
  });
});

describe("lists", () => {
  const named = `
    <text:list-style style:name="L1">
      <text:list-level-style-number text:level="1" style:num-format="1" style:num-suffix="." text:start-value="1"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment fo:margin-left="1cm" fo:text-indent="-0.5cm"/></style:list-level-properties></text:list-level-style-number>
      <text:list-level-style-bullet text:level="2" text:bullet-char="–"><style:list-level-properties text:space-before="1cm" text:min-label-width="0.5cm"/></text:list-level-style-bullet>
      <text:list-level-style-number text:level="3" style:num-format="a" style:num-prefix="(" style:num-suffix=")"/>
    </text:list-style>`;

  it("renders numbered and bulleted levels with marker content and relative indentation", async () => {
    const list = `<text:list text:style-name="L1"><text:list-item><text:p>one</text:p><text:list><text:list-item><text:p>sub</text:p><text:list><text:list-item><text:p>deep</text:p></text:list-item></text:list></text:list-item></text:list></text:list-item><text:list-item text:start-value="5"><text:p>five</text:p></text:list-item></text:list>`;
    const result = await render(list, styles({ named }));
    expect(result.body).toContain("<ol");
    expect(result.body.match(/<ul/g)).toHaveLength(1);
    expect(result.body.match(/<ol/g)).toHaveLength(2);
    expect(result.body).toContain('<li value="5">');
    expect(result.body).toContain('content:"" counter(list-item,decimal) ". "');
    expect(result.body).toContain('content:"– "');
    expect(result.body).toContain('content:"(" counter(list-item,lower-alpha) ") "');
    const ol = ruleFor(result.body, classOf(result.body, "<ol", 0).split(" ")[0]);
    expect(result.body).toMatch(/class="o\d+ m\d+"/);
    expect(ol).toBe("");
  });

  it("indents each level by the difference from its parent and drops paragraph indents inside lists", async () => {
    const automatic =
      '<style:style style:name="P" style:family="paragraph"><style:paragraph-properties fo:margin-left="3cm" fo:text-indent="1cm" fo:margin-top="0.1cm"/></style:style>';
    const list = `<text:list text:style-name="L1"><text:list-item><text:p text:style-name="P">one</text:p><text:list><text:list-item><text:p>two</text:p></text:list-item></text:list></text:list-item></text:list>`;
    const result = await renderOdfLayoutReport(
      odfFiles({ content: content(list, automatic), styles: styles({ named }) }),
      "ODT",
      0,
    );
    expect(result.body).toContain("padding-left:37.8px");
    expect(result.body).toContain("padding-left:18.9px");
    const paragraph = ruleFor(result.body, classOf(result.body, "<p"));
    expect(paragraph).toContain("margin-top:0.1cm");
    expect(paragraph).not.toContain("margin-left");
    expect(paragraph).not.toContain("text-indent");
  });

  it("continues numbering across lists of the same style", async () => {
    const list = (continued: boolean) =>
      `<text:list text:style-name="L1"${continued ? ' text:continue-numbering="true"' : ""}><text:list-item><text:p>a</text:p></text:list-item><text:list-item><text:p>b</text:p></text:list-item></text:list>`;
    const result = await render(
      `${list(false)}<text:p>mid</text:p>${list(true)}`,
      styles({ named }),
    );
    expect(result.body).toContain('start="3"');
  });
});

describe("media", () => {
  const frame = (href: string, extra = "") =>
    `<draw:frame draw:name="F" text:anchor-type="as-char" svg:width="2cm" svg:height="1cm"><draw:image xlink:href="${href}" ${extra}/><svg:title>Logo</svg:title></draw:frame>`;

  it("embeds package images as data URLs with size and alt text", async () => {
    const result = await render(`<text:p>${frame("Pictures/a.png")}</text:p>`, undefined, {
      "Pictures/a.png": PNG_1X1,
    });
    expect(result.body).toMatch(/<img[^>]*alt="Logo"[^>]*src="data:image\/png;base64,/);
    expect(result.body).toContain("width:75.59px;height:37.8px;display:inline-block");
    expect(result.partial).toBe(0);
  });

  it("embeds office:binary-data images and reuses repeated sources", async () => {
    const inline = `<draw:frame svg:width="1cm" svg:height="1cm"><draw:image><office:binary-data>${Buffer.from(PNG_1X1).toString("base64")}</office:binary-data></draw:image></draw:frame>`;
    const result = await render(
      `<text:p>${inline}${frame("Pictures/a.png")}${frame("Pictures/a.png")}</text:p>`,
      undefined,
      {
        "Pictures/a.png": PNG_1X1,
      },
    );
    expect(result.body.match(/<img/g)).toHaveLength(3);
    expect(result.partial).toBe(0);
  });

  it("rejects external URLs, traversal and missing members and accounts for each", async () => {
    const result = await render(
      `<text:p>${frame("http://example.invalid/a.png")}${frame("../secret.png")}${frame("/abs/a.png")}${frame("Pictures/missing.png")}${frame("Pictures/a.png?x=1")}</text:p>`,
      undefined,
      { "secret.png": PNG_1X1, "abs/a.png": PNG_1X1 },
    );
    expect(result.body).not.toContain("<img");
    expect(result.body).not.toContain("example.invalid");
    expect(result.unsupported).toMatchObject({
      "image-external": 1,
      "image-path": 3,
      "image-missing": 1,
    });
    expect(result.partial).toBe(5);
    expect(result.body.match(/data-odf-fallback="image"/g)).toHaveLength(5);
  });

  it("refuses unknown formats, malformed rasters and unsafe SVG without failing the document", async () => {
    const svg = (text: string) => text;
    const result = await render(
      `<text:p>${frame("Pictures/a.emf")}${frame("Pictures/bad.png")}${frame("Pictures/evil.svg")}${frame("Pictures/ok.svg")}</text:p>`,
      undefined,
      {
        "Pictures/a.emf": new Uint8Array([1, 0, 0, 0, 9, 9]),
        "Pictures/bad.png": pngWithSize(0, 0),
        "Pictures/evil.svg": svg(
          '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
        ),
        "Pictures/ok.svg": svg(
          '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1"/></svg>',
        ),
      },
    );
    expect(result.body.match(/<img/g)).toHaveLength(1);
    expect(result.body).toContain("data:image/svg+xml;base64,");
    expect(result.unsupported).toMatchObject({
      "image-format:emf": 1,
      "image-invalid": 1,
      "image-unsafe-svg": 1,
    });
  });

  it("throws for rasters over the pixel limits and caps the image count", async () => {
    expect(
      await code(
        render(`<text:p>${frame("Pictures/huge.png")}</text:p>`, undefined, {
          "Pictures/huge.png": pngWithSize(20000, 20000),
        }),
      ),
    ).toBe("OFFICE_LIMIT");
    const count = LAYOUT_LIMITS.images + 5;
    const frames = Array.from({ length: count }, (_, i) => frame(`Pictures/${i}.png`)).join("");
    const extra = Object.fromEntries(
      Array.from({ length: count }, (_, i) => [`Pictures/${i}.png`, PNG_1X1]),
    );
    const result = await render(`<text:p>${frames}</text:p>`, undefined, extra);
    expect(result.body.match(/<img/g)).toHaveLength(LAYOUT_LIMITS.images);
    expect(result.unsupported["image-limit"]).toBe(5);
  });

  it("counts every use of an image against the element limit, not only distinct images", async () => {
    const uses = LAYOUT_LIMITS.images + 7;
    const frames = Array.from({ length: uses }, () => frame("Pictures/a.png")).join("");
    const result = await render(`<text:p>${frames}</text:p>`, undefined, {
      "Pictures/a.png": PNG_1X1,
    });
    expect(result.body.match(/<img/g)).toHaveLength(LAYOUT_LIMITS.images);
    expect(result.unsupported["image-limit"]).toBe(7);
  });

  it("embeds fonts as data URLs within a byte budget", async () => {
    const fonts =
      '<style:font-face style:name="Brand" svg:font-family="Brand Sans"><svg:font-face-src><svg:font-face-uri xlink:href="Fonts/brand.ttf"/></svg:font-face-src></style:font-face>';
    const result = await render("<text:p>x</text:p>", styles({ fonts }), {
      "Fonts/brand.ttf": new Uint8Array([0, 1, 0, 0, 7]),
    });
    expect(result.body).toContain(
      "@font-face{font-family:'Brand Sans';src:url(data:font/ttf;base64,AAEAAAc=)}",
    );
  });
});

describe("inert output", () => {
  it("escapes text, drops links and rejects CSS and markup injection attempts", async () => {
    const named = `
      <style:style style:name="Evil" style:family="paragraph">
        <style:text-properties fo:color="red;background:url(http://evil.invalid/x)" fo:font-size="12pt;position:fixed" fo:font-family="x'};&lt;/style&gt;&lt;script&gt;alert(1)&lt;/script&gt;" fo:font-weight="bold;x:y"/>
        <style:paragraph-properties fo:margin-left="1cm}body{display:none" fo:border="1px solid red;x:y" fo:text-align="center;color:red"/>
      </style:style>
      <text:list-style style:name="LE"><text:list-level-style-number text:level="1" style:num-format="1" style:num-prefix="&lt;/style&gt;&lt;script&gt;alert(2)&lt;/script&gt;"/></text:list-style>`;
    const result = await render(
      '<text:p text:style-name="Evil">&lt;script&gt;alert(0)&lt;/script&gt;<text:a xlink:href="javascript:alert(3)" text:style-name="Evil">link</text:a></text:p><text:list text:style-name="LE"><text:list-item><text:p>x</text:p></text:list-item></text:list>',
      styles({ named }),
    );
    expect(result.body).not.toMatch(
      /<script|<iframe|<object|<embed|\son\w+\s*=|javascript:|href=|http:\/\/evil/i,
    );
    expect(result.body.match(/<\/style>/g)).toHaveLength(1);
    expect(result.body).toContain("&lt;script&gt;alert(0)&lt;/script&gt;");
    const css = ruleFor(result.body, classOf(result.body, "<p"));
    expect(css).not.toMatch(/color:red|position:fixed|display:none|background/);
    expect(css).not.toContain("x:y");
  });

  it("emits only data URLs and fragment references for resources", async () => {
    const result = await renderSlide(
      content(
        `<draw:page draw:name="p" draw:master-page-name="M"><draw:rect draw:style-name="gr" svg:x="0cm" svg:y="0cm" svg:width="3cm" svg:height="2cm"/></draw:page>`,
        `<style:style style:name="gr" style:family="graphic"><style:graphic-properties draw:fill="gradient" draw:fill-gradient-name="G" draw:stroke="solid" svg:stroke-color="#112233"/></style:style>`,
        "presentation",
      ),
      styles({
        named:
          '<draw:gradient draw:name="G" draw:style="linear" draw:start-color="#ff0000" draw:end-color="#0000ff" draw:angle="0"/>',
        automatic: pageLayout("PL", "28cm", "15.75cm"),
        master: '<style:master-page style:name="M" style:page-layout-name="PL"/>',
      }),
    );
    const urls = [...result.body.matchAll(/url\(([^)]*)\)/g)].map((m) => m[1]);
    for (const url of urls) expect(url).toMatch(/^(?:#odfg\d+|data:)/);
    expect(result.body).not.toMatch(/https?:|file:|ftp:/i);
  });
});

describe("ODP slides", () => {
  const layout = pageLayout("PL", "28cm", "15.75cm");
  const master = (inner = "") =>
    `<style:master-page style:name="M" style:page-layout-name="PL" draw:style-name="bg0">${inner}</style:master-page>`;
  const auto = `
    <style:style style:name="gr1" style:family="graphic"><style:graphic-properties draw:fill="solid" draw:fill-color="#ff8800" draw:stroke="solid" svg:stroke-color="#000000" svg:stroke-width="0.1cm" fo:padding-left="0.2cm" draw:textarea-vertical-align="middle" draw:textarea-horizontal-align="center"/></style:style>
    <style:style style:name="gr2" style:family="graphic"><style:graphic-properties draw:fill="none" draw:stroke="none"/></style:style>
    <style:style style:name="dp1" style:family="drawing-page"><style:drawing-page-properties draw:fill="solid" draw:fill-color="#102030"/></style:style>
    <style:style style:name="dp2" style:family="drawing-page"><style:drawing-page-properties draw:fill="gradient" draw:fill-gradient-name="G"/></style:style>`;
  const stylesXml = styles({
    named:
      '<draw:gradient draw:name="G" draw:style="linear" draw:start-color="#ff0000" draw:end-color="#0000ff" draw:angle="0"/>',
    automatic:
      layout +
      '<style:style style:name="bg0" style:family="drawing-page"><style:drawing-page-properties draw:fill="solid" draw:fill-color="#eeeeee"/></style:style>',
    master: master(
      '<draw:frame draw:style-name="gr2" presentation:class="title" svg:x="1cm" svg:y="1cm" svg:width="5cm" svg:height="1cm"><draw:text-box><text:p>MASTER TITLE PLACEHOLDER</text:p></draw:text-box></draw:frame><draw:rect draw:style-name="gr1" svg:x="0cm" svg:y="14cm" svg:width="28cm" svg:height="1.75cm"/>',
    ),
  });
  const slideOne = `<draw:page draw:name="one" draw:style-name="dp1" draw:master-page-name="M">
      <draw:frame draw:style-name="gr2" presentation:class="title" svg:x="2cm" svg:y="1cm" svg:width="10cm" svg:height="2cm"><draw:text-box><text:p>Slide One</text:p></draw:text-box></draw:frame>
      <draw:rect draw:style-name="gr1" svg:x="3cm" svg:y="5cm" svg:width="6cm" svg:height="3cm"><text:p>In rect</text:p></draw:rect>
      <draw:ellipse draw:style-name="gr1" svg:x="10cm" svg:y="5cm" svg:width="4cm" svg:height="4cm"/>
      <presentation:notes><draw:frame><draw:text-box><text:p>Speaker notes</text:p></draw:text-box></draw:frame></presentation:notes>
    </draw:page>`;
  const slideTwo = `<draw:page draw:name="two" draw:style-name="dp2" draw:master-page-name="M"><draw:frame draw:style-name="gr2" svg:x="1cm" svg:y="1cm" svg:width="5cm" svg:height="1cm"><draw:text-box><text:p>Slide Two</text:p></draw:text-box></draw:frame></draw:page>`;

  it("renders one slide in source order at the page-layout size with the master background and shapes", async () => {
    const first = await renderSlide(
      content(slideOne + slideTwo, auto, "presentation"),
      stylesXml,
      0,
    );
    expect(first.pages).toBe(2);
    expect(first.width).toBeCloseTo(1058.27 + 32, 1);
    expect(first.body).toContain('<div class="slide">');
    expect(first.body).toContain("Slide One");
    expect(first.body).not.toContain("Slide Two");
    expect(first.body).not.toContain("Speaker notes");
    expect(first.body).not.toContain("MASTER TITLE PLACEHOLDER");
    const surface = ruleFor(first.body, classesWith(first.body, "odf-slide")[0]);
    expect(surface).toContain("width:1058.27px");
    expect(surface).toContain("height:595.28px");
    expect(surface).toContain("background-color:#102030");
    expect(first.body).toContain("left:0px;top:529.13px;width:1058.27px;height:66.14px");
    const second = await renderSlide(
      content(slideOne + slideTwo, auto, "presentation"),
      stylesXml,
      1,
    );
    expect(second.body).toContain("Slide Two");
    expect(second.body).not.toContain("Slide One");
    expect(ruleFor(second.body, classesWith(second.body, "odf-slide")[0])).toContain(
      "background-image:linear-gradient(180deg,#ff0000,#0000ff)",
    );
  });

  it("positions shapes absolutely from their svg lengths and styles fill, stroke, padding and alignment", async () => {
    const result = await renderSlide(content(slideOne, auto, "presentation"), stylesXml, 0);
    expect(result.body).toContain(
      "position:absolute;left:75.59px;top:37.8px;width:377.95px;height:75.59px",
    );
    const rect = ruleFor(result.body, classesWith(result.body, "odf-shape")[2]);
    expect(rect).toContain("background-color:#ff8800");
    expect(rect).toContain("border:3.78px solid #000000");
    expect(rect).toContain("padding-left:0.2cm");
    expect(rect).toContain("justify-content:center");
    expect(rect).toContain("text-align:center");
    expect(ruleFor(result.body, classesWith(result.body, "odf-shape")[3])).toContain(
      "border-radius:50%",
    );
    expect(result.partial).toBe(0);
  });

  it("clamps the slide index and rejects empty presentations and mismatched bodies", async () => {
    const doc = content(slideOne + slideTwo, auto, "presentation");
    expect((await renderSlide(doc, stylesXml, 99)).body).toContain("Slide Two");
    expect((await renderSlide(doc, stylesXml, -4)).body).toContain("Slide One");
    expect((await renderSlide(doc, stylesXml, Number.NaN)).body).toContain("Slide One");
    expect(await code(renderSlide(content("", "", "presentation"), stylesXml))).toBe(
      "OFFICE_INVALID",
    );
    expect(await code(renderSlide(content("<text:p>x</text:p>"), stylesXml))).toBe(
      "OFFICE_INVALID",
    );
    expect(await code(renderDoc(content("<draw:page/>", "", "presentation")))).toBe(
      "OFFICE_INVALID",
    );
  });

  it("applies draw:transform lists and accounts for transforms it cannot express", async () => {
    const shape = (t: string) =>
      content(
        `<draw:page draw:master-page-name="M"><draw:rect draw:style-name="gr1" svg:width="2cm" svg:height="1cm" draw:transform="${t}"/></draw:page>`,
        auto,
        "presentation",
      );
    const ok = await renderSlide(shape("rotate (0.5) translate (3cm 4cm)"), stylesXml);
    expect(ok.body).toContain(
      "transform:rotate(0.5rad) translate(113.39px,151.18px);transform-origin:0 0",
    );
    expect(ok.partial).toBe(0);
    const bad = await renderSlide(shape("rotate (0.5) wobble (3)"), stylesXml);
    expect(bad.body).not.toContain("transform:");
    expect(bad.unsupported.transform).toBe(1);
  });

  it("renders vector shapes and accounts for what it cannot draw", async () => {
    const body = `<draw:page draw:master-page-name="M">
      <draw:line draw:style-name="gr1" svg:x1="1cm" svg:y1="1cm" svg:x2="5cm" svg:y2="3cm"/>
      <draw:polygon draw:style-name="gr1" svg:x="1cm" svg:y="1cm" svg:width="2cm" svg:height="2cm" svg:viewBox="0 0 100 100" draw:points="0,0 100,0 50,100"/>
      <draw:path draw:style-name="gr1" svg:x="1cm" svg:y="1cm" svg:width="2cm" svg:height="2cm" svg:viewBox="0 0 10 10" svg:d="M 0 0 L 10 10"/>
      <draw:path draw:style-name="gr1" svg:width="2cm" svg:height="2cm" svg:viewBox="0 0 10 10" svg:d="M 0 0 L 10 10 &lt;script&gt;"/>
      <draw:connector draw:style-name="gr1" draw:type="standard" svg:x1="1cm" svg:y1="1cm" svg:x2="5cm" svg:y2="3cm"/>
      <draw:custom-shape draw:style-name="gr1" svg:x="1cm" svg:y="1cm" svg:width="3cm" svg:height="3cm"><draw:enhanced-geometry draw:type="rectangle" svg:viewBox="0 0 21600 21600" draw:enhanced-path="M 0 0 L 21600 0 21600 21600 0 21600 0 0 Z N"/></draw:custom-shape>
      <draw:custom-shape draw:style-name="gr1" svg:width="3cm" svg:height="3cm"><draw:enhanced-geometry draw:type="diamond" svg:viewBox="0 0 21600 21600" draw:enhanced-path="M 10800 0 L 21600 10800 ?f0 ?f1 Z N"/></draw:custom-shape>
      <draw:custom-shape draw:style-name="gr1" svg:width="3cm" svg:height="3cm"><draw:enhanced-geometry draw:type="star5" svg:viewBox="0 0 21600 21600" draw:enhanced-path="M $0 $1 Z"/></draw:custom-shape>
      <dr3d:scene svg:width="3cm" svg:height="3cm"/>
      <draw:control svg:width="3cm" svg:height="1cm"/>
      <draw:measure svg:x1="0cm" svg:y1="0cm" svg:x2="1cm" svg:y2="1cm"/>
    </draw:page>`;
    const result = await renderSlide(content(body, auto, "presentation"), stylesXml);
    expect(result.body).toContain('<polygon points="0,0 100,0 50,100"');
    expect(result.body).toContain('<path d="M 0 0 L 10 10"');
    expect(result.body).toContain('d="M 0 0 L 21600 0 L 21600 21600 L 0 21600 L 0 0 Z"');
    expect(result.body).toContain("<polyline");
    expect(result.body).not.toContain("<script");
    expect(result.unsupported).toMatchObject({
      "draw:path": 1,
      "connector-routing": 1,
      "custom-shape-approximated": 1,
      "custom-shape": 1,
      "dr3d:scene": 1,
      "draw:control": 1,
      "draw:measure": 1,
    });
    expect(result.partial).toBe(7);
  });

  it("uses a chart or object's saved preview image but still counts it as partial", async () => {
    const body = `<draw:page draw:master-page-name="M">
      <draw:frame draw:style-name="gr2" svg:x="1cm" svg:y="1cm" svg:width="8cm" svg:height="5cm"><draw:object xlink:href="./Object 1"/><draw:image xlink:href="ObjectReplacements/Object 1"/></draw:frame>
      <draw:frame draw:style-name="gr2" svg:x="1cm" svg:y="8cm" svg:width="8cm" svg:height="5cm"><draw:object xlink:href="./Object 2"/></draw:frame>
      <draw:frame draw:style-name="gr2" svg:x="10cm" svg:y="1cm" svg:width="3cm" svg:height="2cm"><draw:image xlink:href="Pictures/p.png"/></draw:frame>
    </draw:page>`;
    const result = await renderSlide(content(body, auto, "presentation"), stylesXml, 0, {
      "ObjectReplacements/Object 1": PNG_1X1,
      "Pictures/p.png": PNG_1X1,
    });
    expect(result.body.match(/<img/g)).toHaveLength(2);
    expect(result.body).toContain('data-odf-fallback="object-preview"');
    expect(result.body).toContain('data-odf-fallback="object"');
    expect(result.unsupported).toMatchObject({ "object-preview": 1, object: 1 });
    expect(result.partial).toBe(2);
  });

  it("converts numeric enhanced paths, including rounded corners and full ellipses", () => {
    expect(enhancedPathToSvg("M 0 0 L 100 0 100 100 0 100 Z N")).toBe(
      "M 0 0 L 100 0 L 100 100 L 0 100 Z",
    );
    const rounded = enhancedPathToSvg(
      "M 3590 0 X 0 3590 L 0 18010 Y 3590 21600 L 18010 21600 X 21600 18010 L 21600 3590 Y 18010 0 Z N",
    );
    expect(rounded).toBe(
      "M 3590 0 A 3590 3590 0 0 0 0 3590 L 0 18010 A 3590 3590 0 0 0 3590 21600 L 18010 21600 A 3590 3590 0 0 0 21600 18010 L 21600 3590 A 3590 3590 0 0 0 18010 0 Z",
    );
    expect(enhancedPathToSvg("U 10800 10800 10800 10800 0 360 Z N")).toContain(
      "A 10800 10800 0 1 0",
    );
    expect(enhancedPathToSvg("M 0 0 C 1 1 2 2 3 3 Q 1 1 2 2")).toBe(
      "M 0 0 C 1 1 2 2 3 3 Q 1 1 2 2",
    );
  });

  it("rejects enhanced paths with references, partial arcs, unknown commands and bad numbers", () => {
    expect(enhancedPathToSvg("M 0 0 B 1 2 3 4 5 6 7 8")).toBeUndefined();
    expect(enhancedPathToSvg("U 1 1 1 1 0 90")).toBeUndefined();
    expect(enhancedPathToSvg("M 0 x")).toBeUndefined();
    expect(enhancedPathToSvg("1 2 3")).toBeUndefined();
    expect(enhancedPathToSvg("M 0")).toBeUndefined();
  });

  it("shows master footer placeholders only when the slide asks for them", async () => {
    const withFooter = styles({
      automatic: layout,
      master: `<style:master-page style:name="M" style:page-layout-name="PL"><draw:frame presentation:class="footer" svg:x="1cm" svg:y="14cm" svg:width="5cm" svg:height="1cm" draw:style-name="gr2"><draw:text-box><text:p>Footer text</text:p></draw:text-box></draw:frame></style:master-page>`,
    });
    const style = (display: string) =>
      `<style:style style:name="gr2" style:family="graphic"><style:graphic-properties draw:fill="none"/></style:style><style:style style:name="dpX" style:family="drawing-page"><style:drawing-page-properties presentation:display-footer="${display}"/></style:style>`;
    const page = '<draw:page draw:style-name="dpX" draw:master-page-name="M"/>';
    expect(
      (await renderSlide(content(page, style("true"), "presentation"), withFooter)).body,
    ).toContain("Footer text");
    expect(
      (await renderSlide(content(page, style("false"), "presentation"), withFooter)).body,
    ).not.toContain("Footer text");
  });
});

describe("budgets and failures", () => {
  it("reserves repeated inline decoding work even when malformed images produce no URL", async () => {
    const binary = Buffer.from(new Uint8Array(100000)).toString("base64");
    const frame = `<draw:frame svg:width="1cm" svg:height="1cm"><draw:image><office:binary-data>${binary}</office:binary-data></draw:image></draw:frame>`;
    expect(
      await code(
        render(
          `<table:table><table:table-row><table:table-cell table:number-columns-repeated="1000"><text:p>${frame}</text:p></table:table-cell></table:table-row></table:table>`,
        ),
      ),
    ).toBe("OFFICE_LIMIT");
  });

  it("rejects huge empty-row repeats, including unsafe integers, before expanding rows", async () => {
    for (const repeat of [
      "1000000000000",
      "9007199254740993",
      "1e309",
      String(OFFICE_LIMITS.tableCells + 1),
    ]) {
      expect(
        await code(
          render(
            `<table:table><table:table-row table:number-rows-repeated="${repeat}"/></table:table>`,
          ),
        ),
      ).toBe("OFFICE_LIMIT");
    }
  });

  it("bounds total empty rows independently of cells across separate tables", async () => {
    const table =
      '<table:table><table:table-row table:number-rows-repeated="15000"/></table:table>';
    expect(await code(render(table + table))).toBe("OFFICE_LIMIT");
  });

  it("reserves long-text and escaped-text output before repeated cell or row rendering", async () => {
    for (const [text, repeat] of [
      ["x".repeat(700000), 40],
      ["&amp;".repeat(600000), 10],
    ] as const) {
      const cell = `<table:table-cell><text:p>${text}</text:p></table:table-cell>`;
      expect(
        await code(
          render(
            `<table:table><table:table-row table:number-rows-repeated="${repeat}">${cell}</table:table-row></table:table>`,
          ),
        ),
      ).toBe("OFFICE_LIMIT");
      expect(
        await code(
          render(
            `<table:table><table:table-row><table:table-cell table:number-columns-repeated="${repeat}"><text:p>${text}</text:p></table:table-cell></table:table-row></table:table>`,
          ),
        ),
      ).toBe("OFFICE_LIMIT");
    }
  });

  it("reserves repeated subtree and raw-text scanning work even when rendered output is tiny", async () => {
    for (const inner of ["<text:span/>".repeat(1200), " ".repeat(400000)]) {
      expect(
        await code(
          render(
            `<table:table><table:table-row><table:table-cell table:number-columns-repeated="1000"><text:p>${inner}</text:p></table:table-cell></table:table-row></table:table>`,
          ),
        ),
      ).toBe("OFFICE_LIMIT");
    }
  });

  it("bounds nested repetition before rendering and retains modest repeated long text exactly", async () => {
    const inner =
      '<table:table><table:table-row table:number-rows-repeated="100"><table:table-cell><text:p>x</text:p></table:table-cell></table:table-row></table:table>';
    expect(
      await code(
        render(
          `<table:table><table:table-row table:number-rows-repeated="1000"><table:table-cell>${inner}</table:table-cell></table:table-row></table:table>`,
        ),
      ),
    ).toBe("OFFICE_LIMIT");
    const text = "readable ".repeat(2000);
    const result = await render(
      `<table:table><table:table-row table:number-rows-repeated="3"><table:table-cell table:number-columns-repeated="2"><text:p>${text}</text:p></table:table-cell></table:table-row></table:table>`,
    );
    expect(result.body.match(/<tr/g)).toHaveLength(3);
    expect(result.body.match(/<td/g)).toHaveLength(6);
    expect(result.body.split(text)).toHaveLength(7);
    expect(result.partial).toBe(0);
  });

  it("keeps distinct inline pictures whose length and base64 envelope collide", async () => {
    const pictures = sameEnvelopePictures().map((bytes) => Buffer.from(bytes).toString("base64"));
    expect(pictures[0]).not.toBe(pictures[1]);
    expect(pictures[0].length).toBe(pictures[1].length);
    expect(pictures[0].slice(0, 32)).toBe(pictures[1].slice(0, 32));
    expect(pictures[0].slice(-32)).toBe(pictures[1].slice(-32));
    const frame = (data: string) =>
      `<draw:frame svg:width="1cm" svg:height="1cm"><draw:image><office:binary-data>${data}</office:binary-data></draw:image></draw:frame>`;
    const result = await render(
      `<text:p>${frame(pictures[0])}${frame(pictures[1])}${frame(pictures[0])}</text:p>`,
    );
    const urls = [...result.body.matchAll(/<img[^>]*src="([^"]+)"/g)].map((match) => match[1]);
    expect(urls).toEqual([
      `data:image/png;base64,${pictures[0]}`,
      `data:image/png;base64,${pictures[1]}`,
      `data:image/png;base64,${pictures[0]}`,
    ]);
    expect(result.partial).toBe(0);
  });

  it("fails closed without content.xml, with the wrong body type and with oversize output", async () => {
    expect(await code(renderOdfLayout(new Map(), "ODT", 0))).toBe("OFFICE_INVALID");
    expect(
      await code(renderOdfLayout(odfFiles({ content: content("<text:p>x</text:p>") }), "ODP", 0)),
    ).toBe("OFFICE_INVALID");
    const big = `<text:p>${"x".repeat(1_000_000)}</text:p>`.repeat(30);
    expect(await code(render(big))).toBe("OFFICE_LIMIT");
  });

  it("shares one XML node budget between content.xml and styles.xml", async () => {
    const spans = (n: number) => "<text:s/>".repeat(n);
    const half = Math.floor(OFFICE_LIMITS.nodes * 0.6);
    expect(await code(render(`<text:p>${spans(half)}</text:p>`))).toBe("resolved");
    const named = `<style:style style:name="X" style:family="text">${"<style:text-properties/>".repeat(half)}</style:style>`;
    expect(await code(render(`<text:p>${spans(half)}</text:p>`, styles({ named })))).toBe(
      "OFFICE_LIMIT",
    );
  });

  it("rejects DTDs and malformed XML through the shared parser", async () => {
    const files = odfFiles({ content: '<!DOCTYPE x [<!ENTITY a "b">]><office:document-content/>' });
    expect(await code(renderOdfLayout(files, "ODT", 0))).toBe("OFFICE_INVALID");
  });

  it("counts unknown block elements as partial instead of dropping them silently", async () => {
    const result = await render(
      '<text:p>x</text:p><text:mystery/><draw:control svg:width="1cm" svg:height="1cm"/>',
    );
    expect(result.unsupported).toMatchObject({ "text:mystery": 1, "draw:control": 1 });
    expect(result.partial).toBe(2);
  });

  it("returns exactly the four documented fields from the public entry point", async () => {
    const result = await renderOdfLayout(
      odfFiles({ content: content("<text:p>x</text:p>") }),
      "ODT",
      0,
    );
    expect(Object.keys(result).sort()).toEqual(["body", "pages", "partial", "width"]);
    expect(result.body.startsWith('<div class="odf"><style>')).toBe(true);
  });
});
