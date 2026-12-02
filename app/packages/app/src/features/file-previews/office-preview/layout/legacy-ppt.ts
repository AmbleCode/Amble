import { OfficeReadError } from "../model";
import { decodeNarrowUnicode, decodeUtf16 } from "../text-codecs";
import {
  legacyBound,
  legacyEscape,
  legacyFont,
  legacyInvalid,
  legacyRange,
  legacyUnicode,
  legacyView,
  type LegacyBudget,
  type LegacyContainer,
} from "./legacy-container";
import {
  descendants,
  legacyRecord,
  legacyRecords,
  pptAnchor,
  type LegacyRecord,
} from "./legacy-records";
import { LegacyImages } from "./legacy-media";

function persistDirectory(
  record: LegacyRecord,
  map: Map<number, number>,
  oldestOffset: number,
  budget: LegacyBudget,
) {
  if (record.type !== 0x1772 || record.version !== 0) legacyInvalid();
  const view = legacyView(record.body),
    used = new Set<number>();
  for (let offset = 0; offset < record.body.length; ) {
    const packed = legacyView(legacyRange(record.body, offset, 4)).getUint32(0, true),
      first = packed & 0xfffff,
      count = packed >>> 20;
    if (!first || !count || first + count - 1 > 0xffffe) legacyInvalid();
    legacyRange(record.body, offset + 4, count * 4);
    for (let index = 0; index < count; index++) {
      budget.record();
      const id = first + index,
        target = view.getUint32(offset + 4 + index * 4, true);
      if (used.has(id) || target < oldestOffset || target >= record.offset) legacyInvalid();
      used.add(id);
      if (!map.has(id)) map.set(id, target); // Newest edits win; walking is newest -> oldest.
    }
    offset += 4 + count * 4;
  }
}
function currentEdit(current: Uint8Array, budget: LegacyBudget) {
  const user = legacyRecord(current, 0, budget);
  if (user.type !== 0x0ff6 || user.version !== 0 || user.instance !== 0) legacyInvalid();
  const header = legacyView(legacyRange(user.body, 0, 20)),
    token = header.getUint32(4, true);
  if (token === 0xf3d1c4df) throw new OfficeReadError("OFFICE_ENCRYPTED");
  if (token !== 0xe391c05f || header.getUint32(0, true) !== 20) legacyInvalid();
  return header.getUint32(8, true);
}
function currentGraph(data: Uint8Array, current: Uint8Array, budget: LegacyBudget) {
  const map = new Map<number, number>(),
    seen = new Set<number>();
  let offset = currentEdit(current, budget),
    documentId = 0;
  do {
    budget.step();
    if (seen.has(offset)) legacyInvalid();
    seen.add(offset);
    const edit = legacyRecord(data, offset, budget);
    if (
      edit.type !== 0x0ff5 ||
      edit.version !== 0 ||
      (edit.body.length !== 28 && edit.body.length !== 32)
    )
      legacyInvalid();
    const view = legacyView(edit.body);
    if (edit.body.length === 32 && view.getUint32(28, true))
      throw new OfficeReadError("OFFICE_ENCRYPTED");
    const previous = view.getUint32(8, true),
      directory = view.getUint32(12, true);
    if (previous >= offset || directory <= previous || directory >= offset) legacyInvalid();
    if (!documentId) documentId = view.getUint32(16, true);
    persistDirectory(legacyRecord(data, directory, budget), map, previous, budget);
    offset = previous;
  } while (offset);
  if (documentId !== 1 || !map.has(documentId)) legacyInvalid();
  const cache = new Map<number, LegacyRecord>();
  const get = (id: number) => {
    if (!map.has(id)) legacyInvalid();
    let record = cache.get(id);
    if (!record) {
      record = legacyRecord(data, map.get(id)!, budget);
      cache.set(id, record);
    }
    return record;
  };
  return { document: get(documentId), get };
}
interface TextBody {
  records: LegacyRecord[];
}
function slideLists(document: LegacyRecord, budget: LegacyBudget) {
  const list = document.children.find((record) => record.type === 0x0ff0 && record.instance === 0);
  if (!list) legacyInvalid();
  const result: { id: number; text: TextBody[] }[] = [];
  let current: (typeof result)[number] | undefined, group: TextBody | undefined;
  const seen = new Set<number>();
  for (const record of list.children) {
    if (record.type === 0x03f3) {
      const id = legacyView(legacyRange(record.body, 0, 20)).getUint32(0, true);
      if (!id || seen.has(id)) legacyInvalid();
      seen.add(id);
      legacyBound(result.length + 1, 200);
      current = { id, text: [] };
      result.push(current);
      group = undefined;
    } else if (record.type === 0x0f9f) {
      if (!current) legacyInvalid();
      group = { records: [record] };
      current.text.push(group);
      legacyBound(current.text.length, 10000);
    } else if (group) group.records.push(record);
  }
  budget.step(result.length);
  return result;
}
class TextCursor {
  offset = 0;
  constructor(readonly bytes: Uint8Array) {}
  u16() {
    const value = legacyView(legacyRange(this.bytes, this.offset, 2)).getUint16(0, true);
    this.offset += 2;
    return value;
  }
  i16() {
    const value = legacyView(legacyRange(this.bytes, this.offset, 2)).getInt16(0, true);
    this.offset += 2;
    return value;
  }
  u32() {
    const value = legacyView(legacyRange(this.bytes, this.offset, 4)).getUint32(0, true);
    this.offset += 4;
    return value;
  }
}
interface StyledRun {
  start: number;
  end: number;
  css: string;
}
function rgb(value: number) {
  return `#${[value & 255, (value >>> 8) & 255, (value >>> 16) & 255].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}
function paragraphBullets(cursor: TextCursor, mask: number, budget: LegacyBudget) {
  if (mask & 15) {
    cursor.u16();
    budget.unsupported("text-bullet-style");
  }
  for (const [bit, bytes] of [
    [7, 2],
    [4, 2],
    [6, 2],
    [5, 4],
  ] as const)
    if (mask & (1 << bit)) {
      if (bytes === 2) cursor.u16();
      else cursor.u32();
      budget.unsupported("text-bullet-style");
    }
}
function paragraphDistance(value: number, bit: number) {
  if (bit === 8 || bit === 10) return `${value / 6}px`;
  if (value < 0) return `${(-value * 4) / 3}px`;
  return `${value / 100}em`;
}
function paragraphException(cursor: TextCursor, budget: LegacyBudget) {
  const mask = cursor.u32(),
    css: string[] = [];
  if (mask & 0x03c00000) throw new OfficeReadError("OFFICE_UNSUPPORTED");
  paragraphBullets(cursor, mask, budget);
  if (mask & (1 << 11)) {
    const align = cursor.u16();
    if (align < 4) css.push(`text-align:${["left", "center", "right", "justify"][align]}`);
    else budget.unsupported("paragraph-alignment");
  }
  for (const [bit, property] of [
    [12, "line-height"],
    [13, "margin-top"],
    [14, "margin-bottom"],
    [8, "margin-left"],
    [10, "text-indent"],
  ] as const) {
    if (!(mask & (1 << bit))) continue;
    const n = cursor.i16();
    if (bit === 12) {
      budget.unsupported("paragraph-line-spacing");
      continue;
    }
    css.push(`${property}:${paragraphDistance(n, bit)}`);
  }
  if (mask & (1 << 15)) {
    cursor.u16();
    budget.unsupported("paragraph-tab-stops");
  }
  if (mask & (1 << 20)) {
    const count = cursor.u16();
    legacyBound(count, 256);
    for (let i = 0; i < count; i++) cursor.u32();
    budget.unsupported("paragraph-tab-stops");
  }
  if (mask & (1 << 16)) {
    cursor.u16();
    budget.unsupported("font-alignment");
  }
  if (mask & 0x000e0000) {
    cursor.u16();
    budget.unsupported("text-wrap-options");
  }
  if (mask & (1 << 21)) css.push(`direction:${cursor.u16() ? "rtl" : "ltr"}`);
  return css.join(";");
}
function characterEffects(cursor: TextCursor, mask: number, css: string[], budget: LegacyBudget) {
  if (mask & 0xffff) {
    const style = cursor.u16();
    if (mask & 1) css.push(`font-weight:${style & 1 ? 700 : 400}`);
    if (mask & 2) css.push(`font-style:${style & 2 ? "italic" : "normal"}`);
    if (mask & 4 && style & 4) css.push("text-decoration:underline");
    if (style & ~7) budget.unsupported("character-effect");
  }
}
function characterException(
  cursor: TextCursor,
  fonts: Map<number, string>,
  scheme: number[],
  budget: LegacyBudget,
) {
  const mask = cursor.u32(),
    css: string[] = [];
  if (mask & 0x07100000) throw new OfficeReadError("OFFICE_UNSUPPORTED");
  characterEffects(cursor, mask, css, budget);
  for (const bit of [16, 21, 22, 23])
    if (mask & (1 << bit)) {
      const index = cursor.u16();
      if (!fonts.has(index)) legacyInvalid();
      css.push(`font-family:'${fonts.get(index)}',sans-serif`);
    }
  if (mask & (1 << 17)) {
    const points = cursor.i16();
    if (points < 1 || points > 4000) legacyInvalid();
    css.push(`font-size:${points}pt`);
  }
  if (mask & (1 << 18)) {
    const color = cursor.u32(),
      index = color >>> 24;
    if (index === 0xfe) css.push(`color:${rgb(color)}`);
    else if (index < 8 && scheme[index] !== undefined) css.push(`color:${rgb(scheme[index])}`);
    else if (index !== 0xff) budget.unsupported("text-scheme-color");
  }
  if (mask & (1 << 19)) {
    const position = cursor.i16();
    if (position < -100 || position > 100) legacyInvalid();
    css.push(`vertical-align:${position}%`);
  }
  return css.join(";");
}
function textStyle(
  record: LegacyRecord,
  length: number,
  fonts: Map<number, string>,
  scheme: number[],
  budget: LegacyBudget,
) {
  const cursor = new TextCursor(record.body),
    paragraphs: StyledRun[] = [],
    characters: StyledRun[] = [];
  for (const paragraph of [true, false]) {
    let end = 0;
    while (end < length + 1) {
      budget.record();
      const start = end,
        count = cursor.u32();
      if (!count || count > length + 1 - end) legacyInvalid();
      end += count;
      if (paragraph) {
        const level = cursor.u16();
        if (level > 4) legacyInvalid();
      }
      const css = paragraph
        ? paragraphException(cursor, budget)
        : characterException(cursor, fonts, scheme, budget);
      (paragraph ? paragraphs : characters).push({ start, end, css });
    }
  }
  if (cursor.offset !== record.body.length) legacyInvalid();
  return { paragraphs, characters };
}
function renderText(
  records: LegacyRecord[],
  fonts: Map<number, string>,
  scheme: number[],
  budget: LegacyBudget,
) {
  const atom = records.find((record) => record.type === 0x0fa0 || record.type === 0x0fa8);
  if (!atom) return;
  if (atom.type === 0x0fa0 && atom.body.length % 2) legacyInvalid();
  const text = legacyUnicode(
    atom.type === 0x0fa0 ? decodeUtf16(atom.body) : decodeNarrowUnicode(atom.body),
  );
  budget.characters(text.length);
  const style = records.find((record) => record.type === 0x0fa1);
  if (!style) {
    budget.unsupported("master-text-formatting");
    budget.append(`<p style="white-space:pre-wrap;margin:0">${legacyEscape(text)}</p>`);
    return;
  }
  const runs = textStyle(style, text.length, fonts, scheme, budget);
  for (const run of [...runs.paragraphs, ...runs.characters]) {
    const code = text.charCodeAt(run.end - 1);
    if (run.end < text.length && code >= 0xd800 && code <= 0xdbff) legacyInvalid();
  }
  let character = 0;
  for (const paragraph of runs.paragraphs) {
    budget.append(`<p style="white-space:pre-wrap;margin:0;${legacyEscape(paragraph.css)}">`);
    let start = paragraph.start;
    while (start < Math.min(paragraph.end, text.length)) {
      budget.step();
      while (runs.characters[character].end <= start) character++;
      const run = runs.characters[character],
        end = Math.min(paragraph.end, run.end, text.length);
      budget.append(
        `<span style="${legacyEscape(run.css)}">${legacyEscape(text.slice(start, end).replace(/\r/g, "\n"))}</span>`,
      );
      start = end;
    }
    budget.append("</p>");
  }
}
function properties(shape: LegacyRecord, budget: LegacyBudget) {
  const result = new Map<number, number>();
  for (const record of shape.children.filter((item) =>
    [0xf00b, 0xf121, 0xf122].includes(item.type),
  )) {
    if (record.version !== 3) legacyInvalid();
    let complex = record.instance * 6,
      last = -1;
    const view = legacyView(legacyRange(record.body, 0, complex));
    for (let index = 0; index < record.instance; index++) {
      budget.record();
      const flags = view.getUint16(index * 6, true),
        key = flags & 0x3fff,
        value = view.getUint32(index * 6 + 2, true);
      if (key <= last) legacyInvalid();
      if (key === 4 && flags & 0xc000) legacyInvalid();
      last = key;
      if (flags & 0x8000) {
        legacyRange(record.body, complex, value);
        complex += value;
        budget.unsupported("complex-shape-property");
      } else result.set(key, value);
    }
    if (complex !== record.body.length) legacyInvalid();
  }
  return result;
}
interface PptContext {
  fonts: Map<number, string>;
  scheme: number[];
  images: LegacyImages;
  imageEntries: LegacyRecord[];
  pictures: Uint8Array;
  text: TextBody[];
  budget: LegacyBudget;
}
function shapeText(shape: LegacyRecord, context: PptContext) {
  const textbox = shape.children.find((record) => record.type === 0xf00d);
  if (!textbox) return;
  const records = legacyRecords(textbox.body, context.budget),
    ref = records.find((record) => record.type === 0x0f9e);
  if (ref) {
    const index = legacyView(legacyRange(ref.body, 0, 4)).getInt32(0, true);
    if (index < 0 || index >= context.text.length) legacyInvalid();
    renderText(context.text[index].records, context.fonts, context.scheme, context.budget);
  } else renderText(records, context.fonts, context.scheme, context.budget);
}
function shapePicture(picture: number | undefined, context: PptContext) {
  if (!picture) return;
  if (picture > context.imageEntries.length) legacyInvalid();
  const uri = context.images.entry(context.imageEntries[picture - 1], context.pictures);
  if (uri)
    context.budget.append(
      `<img alt="Embedded picture" src="${uri}" style="width:100%;height:100%;object-fit:contain">`,
    );
  else context.budget.unsupported("unavailable-picture");
}
function renderShape(shape: LegacyRecord, context: PptContext) {
  const { budget } = context,
    fsp = shape.children.find((record) => record.type === 0xf00a);
  if (!fsp) legacyInvalid();
  if (fsp.version !== 2 || fsp.body.length !== 8) legacyInvalid();
  const flags = legacyView(fsp.body).getUint32(4, true);
  if (flags & 0x0d) return; // group/patriarch/deleted, not standalone authored shapes
  const anchor = shape.children.find((record) => record.type === 0xf010);
  if (!anchor || flags & 2) {
    budget.unsupported("group-or-missing-shape-anchor");
    return;
  }
  if (anchor.version !== 0 || anchor.instance !== 0) legacyInvalid();
  const bounds = pptAnchor(anchor.body),
    options = properties(shape, budget);
  const css = [
    `position:absolute;box-sizing:border-box;left:${bounds.x}px;top:${bounds.y}px;width:${bounds.width}px;height:${bounds.height}px;overflow:hidden`,
  ];
  const rotation = options.get(4);
  if (rotation !== undefined)
    css.push(
      `transform-origin:center center;transform:rotate(${((rotation | 0) / 65536) % 360}deg)`,
    );
  if (fsp.instance === 3) css.push("border-radius:50%");
  else if (![1, 75, 202].includes(fsp.instance))
    budget.unsupported("preset-or-custom-shape-geometry");
  for (const [key, property] of [
    [0x181, "background-color"],
    [0x1c0, "border-color"],
  ] as const)
    if (options.has(key)) {
      const color = options.get(key)!;
      if (color >>> 24 === 0) css.push(`${property}:${rgb(color)}`);
      else budget.unsupported("shape-scheme-color");
    }
  if (options.has(0x1c0)) css.push("border-style:solid;border-width:1px");
  if (options.has(0x180) && options.get(0x180) !== 0) budget.unsupported("non-solid-shape-fill");
  if (flags & 0x1f0) budget.unsupported("shape-flip-master-connector-or-ole-effect");
  budget.append(`<div class="legacy-ppt-shape" style="${css.join(";")}">`);
  shapePicture(options.get(0x104), context);
  shapeText(shape, context);
  budget.append("</div>");
}
function presentationFonts(document: LegacyRecord) {
  const fonts = new Map<number, string>();
  for (const font of descendants(document.children, 0x0fb7)) {
    if (font.body.length !== 68 || font.instance > 128 || fonts.has(font.instance)) legacyInvalid();
    const decoded = legacyUnicode(decodeUtf16(font.body.subarray(0, 64)));
    if (!decoded.includes("\0")) legacyInvalid();
    const name = decoded.split("\0")[0];
    fonts.set(font.instance, legacyFont(name));
  }
  return fonts;
}
function slideScheme(record: LegacyRecord) {
  const source = descendants(record.children, 0x07f0).find((item) => item.instance === 1);
  const scheme: number[] = [];
  if (source) {
    if (source.body.length !== 32) legacyInvalid();
    const colors = legacyView(source.body);
    for (let i = 0; i < 8; i++) scheme.push(colors.getUint32(i * 4, true));
  }
  return scheme;
}
export function renderLegacyPpt(container: LegacyContainer, slide: number, budget: LegacyBudget) {
  const data = container.get("PowerPoint Document"),
    current = container.get("Current User", true);
  if (!current.length) throw new OfficeReadError("OFFICE_UNSUPPORTED"); // Keep the existing truthful saved-text Reading path.
  const graph = currentGraph(data, current, budget),
    document = graph.document;
  if (document.type !== 0x03e8) legacyInvalid();
  const slides = slideLists(document, budget);
  if (!slides.length) legacyInvalid();
  const selected = slides[Math.min(slides.length - 1, Math.max(0, slide))],
    record = graph.get(selected.id);
  if (record.type !== 0x03ee) legacyInvalid();
  const atom = document.children.find((item) => item.type === 0x03e9);
  if (!atom || atom.body.length !== 40 || atom.version !== 1) legacyInvalid();
  const size = legacyView(atom.body),
    w = size.getInt32(0, true),
    h = size.getInt32(4, true);
  if (w < 576 || h < 576 || w > 32256 || h > 32256) legacyInvalid();
  const fonts = presentationFonts(document),
    scheme = slideScheme(record);
  const imageEntries = descendants(document.children, 0xf007);
  const context: PptContext = {
    fonts,
    scheme,
    imageEntries,
    text: selected.text,
    images: new LegacyImages(budget),
    pictures: container.get("Pictures", true),
    budget,
  };
  const shapes = descendants(record.children, 0xf004);
  if (!shapes.length) throw new OfficeReadError("OFFICE_UNSUPPORTED");
  budget.append(
    `<div class="slide legacy-ppt-slide" style="position:relative;width:${w / 6}px;height:${h / 6}px;background:white;color:black;font:12pt sans-serif;overflow:hidden">`,
  );
  for (const shape of shapes) renderShape(shape, context);
  budget.append("</div>");
  if (descendants(record.children, 0x0ff1).length) budget.unsupported("slide-animation");
  return { width: w / 6 + 32, pages: slides.length };
}
