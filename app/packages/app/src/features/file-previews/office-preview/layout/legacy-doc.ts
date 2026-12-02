import {
  legacyBound,
  legacyEscape,
  legacyInvalid,
  legacyUnicode,
  type LegacyBudget,
  type LegacyContainer,
} from "./legacy-container";
import {
  wordFib,
  wordFonts,
  wordFormatting,
  wordPieces,
  wordSections,
  type WordFormatting,
  type WordPiece,
} from "./legacy-fib";
import { LegacyImages } from "./legacy-media";
import type { LegacyProperties } from "./legacy-sprm";

function containing<T extends { start: number; end: number }>(
  rows: readonly T[],
  position: number,
  budget: LegacyBudget,
): T | undefined {
  let low = 0,
    high = rows.length - 1;
  while (low <= high) {
    budget.step();
    const middle = (low + high) >>> 1,
      row = rows[middle];
    if (position < row.start) high = middle - 1;
    else if (position >= row.end) low = middle + 1;
    else return row;
  }
  return undefined;
}
function physical(pieces: readonly WordPiece[], cp: number, budget: LegacyBudget) {
  const piece = containing(pieces, cp, budget);
  if (!piece) legacyInvalid();
  return piece.fc + (cp - piece.start) * piece.stride;
}
function characterCss(properties: LegacyProperties, fonts: readonly string[]) {
  const css: string[] = [];
  if (properties.bold !== undefined) css.push(`font-weight:${properties.bold ? 700 : 400}`);
  if (properties.italic !== undefined)
    css.push(`font-style:${properties.italic ? "italic" : "normal"}`);
  if (properties.halfPoints !== undefined) css.push(`font-size:${properties.halfPoints / 2}pt`);
  if (properties.font !== undefined) {
    if (properties.font >= fonts.length) legacyInvalid();
    css.push(`font-family:'${fonts[properties.font]}',serif`);
  }
  if (properties.color) css.push(`color:${properties.color}`);
  if (properties.underline || properties.strike)
    css.push(
      `text-decoration:${properties.underline ? "underline " : ""}${properties.strike ? "line-through" : ""}`,
    );
  return css.join(";");
}
function paragraphCss(properties: LegacyProperties) {
  const css = ["margin:0", "min-height:1em", "white-space:pre-wrap"];
  if (properties.align) css.push(`text-align:${properties.align}`);
  for (const [key, name] of [
    ["left", "margin-left"],
    ["right", "margin-right"],
    ["first", "text-indent"],
    ["before", "margin-top"],
    ["after", "margin-bottom"],
  ] as const)
    if (properties[key] !== undefined) css.push(`${name}:${properties[key]! / 15}px`);
  return css.join(";");
}
function pageGeometry(properties: LegacyProperties) {
  const width = properties.pageWidth ?? 12240,
    height = properties.pageHeight ?? 15840;
  if (width < 144 || height < 144 || width > 31680 || height > 31680) legacyInvalid();
  const margins = [
    properties.marginTop ?? 1440,
    properties.marginRight ?? 1440,
    properties.marginBottom ?? 1440,
    properties.marginLeft ?? 1440,
  ].map((value) => Math.abs(value));
  if (margins[0] + margins[2] >= height || margins[1] + margins[3] >= width) legacyInvalid();
  return {
    width: width / 15,
    css: `box-sizing:border-box;width:${width / 15}px;min-height:${height / 15}px;padding:${margins.map((value) => `${value / 15}px`).join(" ")};background:white;color:black;font:12pt serif`,
  };
}
function paragraphs(text: string, budget: LegacyBudget) {
  const result: { start: number; end: number; pageBreak: boolean }[] = [];
  let start = 0;
  for (let cp = 0; cp < text.length; cp++) {
    budget.step();
    if (text[cp] !== "\r" && text[cp] !== "\f") continue;
    legacyBound(result.length + 1, 10000);
    result.push({ start, end: cp + 1, pageBreak: text[cp] === "\f" });
    start = cp + 1;
  }
  if (start < text.length) result.push({ start, end: text.length, pageBreak: false });
  return result;
}
interface WordContext {
  text: string;
  pieces: WordPiece[];
  characters: WordFormatting[];
  fonts: string[];
  data: Uint8Array;
  images: LegacyImages;
  budget: LegacyBudget;
  fields: boolean[];
}
function fieldControl(char: string, fields: boolean[]) {
  if (char === "\x13") {
    fields.push(false);
    legacyBound(fields.length, 100);
    return true;
  }
  if (char === "\x14") {
    if (!fields.length) legacyInvalid();
    fields[fields.length - 1] = true;
    return true;
  }
  if (char === "\x15") {
    if (!fields.length) legacyInvalid();
    fields.pop();
    return true;
  }
  return fields.includes(false) || char === "\r" || char === "\f";
}
function specialContent(
  char: string,
  properties: LegacyProperties,
  context: WordContext,
  flush: () => void,
) {
  const { budget } = context;
  if (char === "\x01") {
    flush();
    if (properties.picture === undefined) {
      budget.unsupported("unreferenced-picture");
      return true;
    }
    const picture = context.images.word(context.data, properties.picture);
    if (picture)
      budget.append(
        `<img alt="Embedded picture" src="${picture.uri}" style="width:${picture.width}px;height:${picture.height}px">`,
      );
    return true;
  }
  if (char === "\v" || char === "\x07") {
    flush();
    if (char === "\x07") budget.unsupported("table-layout");
    budget.append("<br>");
    return true;
  }
  return false;
}
function paragraphText(context: WordContext, start: number, end: number) {
  const { text, budget, fields } = context;
  let style: string | undefined,
    buffer = "",
    lastRun: WordFormatting | undefined;
  const flush = () => {
    if (buffer) {
      budget.append(legacyEscape(buffer));
      buffer = "";
    }
  };
  for (let cp = start; cp < end; cp++) {
    budget.step();
    const char = text[cp];
    budget.step(fields.length);
    if (fieldControl(char, fields)) continue;
    const fc = physical(context.pieces, cp, budget);
    if (!lastRun || fc < lastRun.start || fc >= lastRun.end)
      lastRun = containing(context.characters, fc, budget);
    const properties = lastRun?.properties ?? {};
    if (properties.hidden || properties.deleted || properties.fieldHidden) continue;
    const next = characterCss(properties, context.fonts);
    if (style !== next) {
      flush();
      if (style !== undefined) budget.append("</span>");
      budget.append(`<span style="${legacyEscape(next)}">`);
      style = next;
    }
    if (specialContent(char, properties, context, flush)) continue;
    if (char.charCodeAt(0) >= 32 || char === "\t") {
      const code = char.charCodeAt(0);
      buffer += code >= 0xd800 && code <= 0xdbff ? text.slice(cp, ++cp + 1) : char;
      if (buffer.length >= 1024) flush();
    }
  }
  flush();
  if (style !== undefined) budget.append("</span>");
}
/** MS-DOC FIB/CLX/PlcBte/FKP/SEPX/FFN direct authored layout; no text-record guessing. */
export function renderLegacyDoc(container: LegacyContainer, budget: LegacyBudget) {
  const word = container.get("WordDocument"),
    fib = wordFib(word),
    table = container.get(fib.flags & 0x200 ? "1Table" : "0Table");
  const pieces = wordPieces(word, fib.pair(33, table), fib.length, budget);
  const text = legacyUnicode(pieces.map((piece) => piece.text).join(""));
  const characters = wordFormatting(word, fib.pair(12, table), false, budget);
  const paragraph = wordFormatting(word, fib.pair(13, table), true, budget);
  const sections = wordSections(word, fib.pair(6, table), fib.length, budget);
  const fonts = wordFonts(fib.pair(15, table), budget),
    images = new LegacyImages(budget);
  if (fib.pair(1, table).length) budget.unsupported("named-style-inheritance");
  if (!characters.length || !paragraph.length) budget.unsupported("unavailable-direct-formatting");
  budget.unsupported("automatic-pagination-and-header-footer-layout");
  const context: WordContext = {
    text,
    pieces,
    characters,
    fonts,
    data: container.get("Data", true),
    images,
    budget,
    fields: [],
  };
  let pages = 0,
    width = 0,
    currentSection: WordFormatting | undefined,
    newPage = true;
  budget.append('<div class="legacy-document">');
  for (const row of paragraphs(text, budget)) {
    const section = containing(sections, row.start, budget);
    const properties =
      containing(paragraph, physical(pieces, row.end - 1, budget), budget)?.properties ?? {};
    if (section !== currentSection || properties.pageBreak) newPage = true;
    if (newPage) {
      if (pages) budget.append("</section>");
      legacyBound(++pages, 200);
      const geometry = pageGeometry(section?.properties ?? {});
      width = Math.max(width, geometry.width);
      budget.append(`<section class="docx legacy-word-page" style="${geometry.css}">`);
      currentSection = section;
      newPage = false;
    }
    budget.append(`<p style="${paragraphCss(properties)}">`);
    paragraphText(context, row.start, row.end);
    budget.append("</p>");
    newPage = row.pageBreak;
  }
  if (context.fields.length) legacyInvalid();
  if (pages) budget.append("</section>");
  budget.append("</div>");
  return { width: (width || 816) + 32, pages: pages || 1 };
}
