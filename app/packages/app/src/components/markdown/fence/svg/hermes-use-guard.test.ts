// Test cases ported from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// test/svgUseGuard.test.ts at 400e2399.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: run against Amble's DOM-free counter, so instance counts are asserted through
// whether the drawing is accepted rather than on a parsed Document.
import { describe, expect, it } from "vitest";
import { svgPicture, SVG_MAX_USE_INSTANCES } from "./picture-source";

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const XL = 'xmlns:xlink="http://www.w3.org/1999/xlink"';

const layered = (levels: number) => {
  let defs = '<rect id="u0" width="1" height="1"/>';
  for (let i = 1; i <= levels; i++)
    defs += `<g id="u${i}">${`<use href="#u${i - 1}"/>`.repeat(10)}</g>`;
  return `<svg ${NS} width="100" height="50"><defs>${defs}</defs><use href="#u${levels}"/></svg>`;
};
const asXlink = (svg: string) =>
  svg.replace(/ href="/g, ' xlink:href="').replace("<svg ", `<svg ${XL} `);
const doc = (body: string, attributes = "") => `<svg ${NS}${attributes}>${body}</svg>`;

describe("the nested <use> guard", () => {
  it.each([
    [5, 1.1],
    [6, 1.2],
    [9, 1.8],
  ])("refuses the %i-level sample (about %f KB)", (levels, kilobytes) => {
    const svg = layered(levels);
    expect(svg.length / 1024).toBeCloseTo(kilobytes, 0);
    expect(svgPicture(svg)).toBeNull();
  });

  it("refuses it written with xlink:href, and with a prefixed use element", () => {
    expect(svgPicture(asXlink(layered(6)))).toBeNull();
    const prefixed = layered(6)
      .replace("<svg ", '<svg xmlns:s="http://www.w3.org/2000/svg" ')
      .replace(/<(\/?)(defs|g|rect|use)\b/g, "<$1s:$2");
    expect(prefixed.startsWith("<svg ")).toBe(true);
    expect(svgPicture(prefixed)).toBeNull();
  });

  const spellings: Array<[string, (id: string) => string]> = [
    ["a leading space", (id) => ` #${id}`],
    ["a trailing space", (id) => `#${id} `],
    ["a line feed inside", (id) => `#${id.slice(0, 1)}&#10;${id.slice(1)}`],
    ["a tab inside", (id) => `#${id.slice(0, 1)}&#9;${id.slice(1)}`],
    ["a carriage return inside", (id) => `#${id.slice(0, 1)}&#13;${id.slice(1)}`],
    ["a line feed before the #", (id) => `&#10;#${id}`],
    [
      "a percent-encoded digit",
      (id) => `#${id.slice(0, 1)}%${id.charCodeAt(1).toString(16)}${id.slice(2)}`,
    ],
    ["a percent-encoded first letter", (id) => `#%75${id.slice(1)}`],
  ];

  describe.each(["href", "xlink:href"])("in %s", (attribute) => {
    it.each(spellings)("refuses the layered sample with %s", (_name, spell) => {
      const svg = layered(6).replace(
        /href="#([^"]+)"/g,
        (_m, id: string) => `href="${spell(id)}"`,
      );
      expect(svgPicture(attribute === "href" ? svg : asXlink(svg))).toBeNull();
    });
  });

  const using = (reference: string, id = "u3") =>
    doc(`<rect id="${id}"/><use href="${reference}"/>`);

  it.each([
    ["#u3", "u3"],
    ["#icon-check_2", "icon-check_2"],
  ])("reads %s as a reference", (reference, id) => {
    expect(svgPicture(using(reference, id))).not.toBeNull();
  });

  it.each([
    " #u3",
    "#u3 ",
    "#u&#10;3",
    "#u&#9;3",
    "#u&#13;3",
    "&#10;#u3",
    "#u%33",
    "#%753",
    "#%E2%98%85%30%zz",
    "#u 3",
    "doc#u3",
    "/#u3",
    "https://example.com/a.svg#u3",
    "#",
    "",
  ])("does not read %j as a reference", (reference) => {
    expect(svgPicture(using(reference))).toBeNull();
  });

  it("refuses the layered sample spelled with a multi-byte escape and a malformed one", () => {
    const svg = layered(6)
      .replace(/href="#u(\d)"/g, (_m, n: string) => `href="#%E2%98%85%3${n}%zz"`)
      .replace(/id="u(\d)"/g, (_m, n: string) => `id="★${n}%zz"`);
    expect(svgPicture(svg)).toBeNull();
  });

  it("refuses a use whose xlink:href is odd even where its href is plain", () => {
    expect(svgPicture(doc('<rect id="a"/><use href="#a" xlink:href=" #a"/>', ` ${XL}`))).toBeNull();
  });

  it("draws an ordinary diagram that reuses icons and markers", () => {
    const uses = Array.from({ length: 40 }, (_, i) => `<use href="#icon" x="${i * 12}"/>`).join("");
    expect(
      svgPicture(doc(`<defs><g id="icon"><circle r="4"/><path d="M0 0L4 4"/></g></defs>${uses}`)),
    ).not.toBeNull();
    expect(
      svgPicture(
        doc(
          '<defs><g id="a"><rect/></g><g id="b"><use href="#a"/><use href="#a"/></g></defs><use href="#b"/><use href="#b"/>',
        ),
      ),
    ).not.toBeNull();
  });

  it("has headroom: a small fan-out draws, one at the cap does not", () => {
    expect(SVG_MAX_USE_INSTANCES).toBe(10_000);
    const fan = (n: number) =>
      doc(`<defs><rect id="r"/><g id="g">${'<use href="#r"/>'.repeat(n)}</g></defs><use href="#g"/>`);
    expect(svgPicture(fan(100))).not.toBeNull();
    expect(svgPicture(fan(SVG_MAX_USE_INSTANCES))).toBeNull();
  });

  it.each([
    ["a reference cycle", '<g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g>'],
    ["a use of itself", '<use id="s" href="#s"/>'],
    ["a missing target", '<use href="#nothing"/>'],
    ["an outside target", '<use href="https://example.com/a.svg#x"/>'],
  ])("refuses %s", (_name, body) => {
    expect(svgPicture(doc(body))).toBeNull();
  });

  it("draws a use with no reference", () => {
    expect(svgPicture(doc('<rect id="a"/><use/><use href="#a"/>'))).not.toBeNull();
  });

  it("keeps malformed XML as code", () => {
    expect(svgPicture(doc("<rect>"))).toBeNull();
    expect(svgPicture(`${doc("<rect/>")}<svg ${NS}/>`)).toBeNull();
  });

  it("still draws a 200 KB flat svg, quickly", () => {
    const rect = '<rect width="1" height="1"/>';
    const flat = doc(rect.repeat(Math.floor((200 * 1024 - 100) / rect.length)));
    expect(flat.length).toBeGreaterThan(199 * 1024);
    const start = performance.now();
    expect(svgPicture(flat)).not.toBeNull();
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it("takes alt text from the root title, plain, trimmed and capped", () => {
    expect(svgPicture(doc("<title>  Sales\n by month </title><rect/>"))?.title).toBe(
      "Sales by month",
    );
    expect(svgPicture(doc(`<title>${"x".repeat(500)}</title>`))?.title).toHaveLength(120);
    expect(svgPicture(doc("<g><title>inner</title></g>"))?.title).toBe("");
  });

  it("counts a <use> with both href and xlink:href once", () => {
    const rects = "<rect/>".repeat(99);
    const uses = '<use href="#a" xlink:href="#a"/>'.repeat(100);
    expect(svgPicture(doc(`<defs><g id="a">${rects}</g></defs>${uses}`, ` ${XL}`))).not.toBeNull();
  });

  it("draws an SVG that names a parsererror element of its own, and refuses malformed XML", () => {
    expect(svgPicture(doc('<parsererror/><rect width="10" height="10"/>'))).not.toBeNull();
    expect(svgPicture(doc('<rect width="10">'))).toBeNull();
  });
});
