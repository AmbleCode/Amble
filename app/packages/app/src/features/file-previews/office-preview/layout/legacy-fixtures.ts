/** Rich typed binary fixtures, not proof of Word/PowerPoint authoring-app parity. */
import { CFB } from "xlsx";
import { Buffer } from "buffer";
export const LEGACY_PNG = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  ),
);
export function legacyConcat(...parts: Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}
export function legacyU16(...values: number[]) {
  const data = new Uint8Array(values.length * 2),
    view = new DataView(data.buffer);
  values.forEach((value, index) => view.setUint16(index * 2, value, true));
  return data;
}
export function legacyU32(...values: number[]) {
  const data = new Uint8Array(values.length * 4),
    view = new DataView(data.buffer);
  values.forEach((value, index) => view.setUint32(index * 4, value, true));
  return data;
}
export function legacyUtf16(text: string) {
  return legacyU16(...Array.from({ length: text.length }, (_, index) => text.charCodeAt(index)));
}
export function legacyOle(streams: Record<string, Uint8Array>) {
  const container = CFB.utils.cfb_new();
  for (const [name, data] of Object.entries(streams)) CFB.utils.cfb_add(container, name, data);
  return Uint8Array.from(CFB.write(container, { type: "array" }));
}
export function legacyAtom(type: number, body: Uint8Array, version = 0, instance = 0) {
  return legacyConcat(legacyU16((instance << 4) | version, type), legacyU32(body.length), body);
}
const sprm = (code: number, operand: Uint8Array) => legacyConcat(legacyU16(code), operand);
function pngBlip(png = LEGACY_PNG) {
  return legacyAtom(0xf01e, legacyConcat(new Uint8Array(16), new Uint8Array([255]), png), 0, 0x6e0);
}
function bse(png = LEGACY_PNG) {
  const blip = pngBlip(png),
    header = new Uint8Array(36),
    view = new DataView(header.buffer);
  header[0] = header[1] = 6;
  view.setUint32(20, blip.length, true);
  view.setUint32(24, 1, true);
  view.setUint32(28, 0xffffffff, true);
  return legacyAtom(0xf007, legacyConcat(header, blip), 2, 6);
}
function fkp(
  word: Uint8Array,
  page: number,
  boundaries: number[],
  modifiers: Uint8Array[],
  paragraph: boolean,
) {
  const data = word.subarray(page * 512, (page + 1) * 512),
    view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  boundaries.forEach((value, index) => view.setUint32(index * 4, value, true));
  let offset = 128;
  modifiers.forEach((prl, index) => {
    data[boundaries.length * 4 + index * (paragraph ? 13 : 1)] = offset / 2;
    const payload = paragraph ? legacyConcat(legacyU16(0), prl) : prl;
    if (paragraph) {
      data[offset] = 0;
      data[offset + 1] = payload.length / 2;
      data.set(payload, offset + 2);
      offset += 2 + payload.length;
    } else {
      data[offset] = payload.length;
      data.set(payload, offset + 1);
      offset += payload.length + 1;
    }
    if (offset % 2) offset++;
  });
  data[511] = modifiers.length;
}
export function richLegacyDocStreams(
  options: { encrypted?: boolean; invalidUtf?: boolean; hidden?: boolean } = {},
) {
  const title = "Legacy authored title\r",
    body = "Styled body Ω",
    text = title + body + "\x01\r\fSecond authored page\r";
  const word = new Uint8Array(8192),
    view = new DataView(word.buffer),
    main = legacyUtf16(text);
  word.set(main, 1024);
  if (options.invalidUtf) view.setUint16(1024, 0xd800, true);
  view.setUint16(0, 0xa5ec, true);
  view.setUint16(2, 0xc1, true);
  view.setUint16(10, options.encrypted ? 0x304 : 0x204, true);
  view.setUint32(24, 1024, true);
  view.setUint32(28, 1024 + main.length, true);
  view.setUint16(32, 14, true);
  view.setUint16(62, 22, true);
  view.setUint32(64, word.length, true);
  view.setUint32(76, text.length, true);
  view.setUint16(152, 93, true);
  const clx = legacyConcat(
    new Uint8Array([2]),
    legacyU32(16),
    legacyU32(0, text.length),
    legacyU16(0),
    legacyU32(1024),
    legacyU16(0),
  );
  const name = legacyUtf16("Arial\0"),
    ffn = new Uint8Array(39);
  ffn[0] = 0x22;
  const fonts = legacyConcat(
    legacyU16(1, 0),
    new Uint8Array([ffn.length + name.length]),
    ffn,
    name,
  );
  const end = 1024 + main.length,
    pictureCp = title.length + body.length;
  const titleProps = legacyConcat(
    sprm(0x0835, new Uint8Array([1])),
    sprm(0x4a43, legacyU16(48)),
    sprm(0x4a4f, legacyU16(0)),
    sprm(0x6870, new Uint8Array([23, 74, 122, 0])),
  );
  const bodyProps = legacyConcat(
    sprm(0x0836, new Uint8Array([1])),
    sprm(0x4a43, legacyU16(24)),
    sprm(0x4a4f, legacyU16(0)),
    sprm(0x6870, new Uint8Array([176, 36, 36, 0])),
    options.hidden ? sprm(0x083c, new Uint8Array([1])) : new Uint8Array(),
  );
  const pictureProps = legacyConcat(sprm(0x6a03, legacyU32(0)), sprm(0x0855, new Uint8Array([1])));
  fkp(
    word,
    3,
    [1024, 1024 + title.length * 2, 1024 + pictureCp * 2, 1024 + (pictureCp + 1) * 2, end],
    [titleProps, bodyProps, pictureProps, bodyProps],
    false,
  );
  const boundaries = [1024];
  for (let i = 0; i < text.length; i++)
    if (text[i] === "\r" || text[i] === "\f") boundaries.push(1024 + (i + 1) * 2);
  const paraProps = legacyConcat(
    sprm(0x2403, new Uint8Array([1])),
    sprm(0x2461, new Uint8Array([1])),
    sprm(0xa413, legacyU16(240)),
    sprm(0x840f, legacyU16(360)),
    sprm(0x840e, legacyU16(0)),
    sprm(0xa414, legacyU16(0)),
  );
  fkp(
    word,
    4,
    boundaries,
    boundaries.slice(1).map(() => paraProps),
    true,
  );
  const section = legacyConcat(
    sprm(0xb01f, legacyU16(12240)),
    sprm(0xb020, legacyU16(15840)),
    sprm(0xb021, legacyU16(1440)),
    sprm(0xb022, legacyU16(1440)),
    sprm(0x9023, legacyU16(1440)),
    sprm(0x9024, legacyU16(1440)),
  );
  word.set(legacyConcat(legacyU16(section.length), section), 2560);
  const sed = legacyConcat(
    legacyU32(0, text.length),
    legacyU16(0),
    legacyU32(2560),
    legacyU16(0),
    legacyU32(0xffffffff),
  );
  const chunks = [
    new Uint8Array([0]),
    clx,
    fonts,
    legacyU32(1024, end, 3),
    legacyU32(1024, end, 4),
    sed,
  ];
  const table = legacyConcat(...chunks);
  let at = 1;
  for (const [index, data] of [
    [33, clx],
    [15, fonts],
    [12, chunks[3]],
    [13, chunks[4]],
    [6, sed],
  ] as const) {
    view.setUint32(154 + index * 8, at, true);
    view.setUint32(158 + index * 8, data.length, true);
    at += data.length;
  }
  const picture = new Uint8Array(68),
    p = new DataView(picture.buffer),
    blip = pngBlip();
  p.setInt32(0, picture.length + blip.length, true);
  p.setUint16(4, 68, true);
  p.setUint16(6, 0x64, true);
  p.setInt16(28, 1440, true);
  p.setInt16(30, 720, true);
  p.setUint16(32, 1000, true);
  p.setUint16(34, 1000, true);
  return { WordDocument: word, "1Table": table, Data: legacyConcat(picture, blip) };
}
export const richLegacyDoc = (options?: Parameters<typeof richLegacyDocStreams>[0]) =>
  legacyOle(richLegacyDocStreams(options));
function styledText(text: string) {
  const pf = legacyConcat(
    legacyU32(text.length + 1),
    legacyU16(0),
    legacyU32(1 << 11),
    legacyU16(1),
  );
  const cf = legacyConcat(
    legacyU32(text.length + 1, 0x00070003),
    legacyU16(1, 0, 32),
    new Uint8Array([23, 74, 122, 254]),
  );
  return legacyConcat(
    legacyAtom(0x0f9f, legacyU32(0)),
    legacyAtom(0x0fa0, legacyUtf16(text)),
    legacyAtom(0x0fa1, legacyConcat(pf, cf)),
  );
}
function shape(
  type: number,
  anchor: number[],
  text: string | null,
  image = false,
  small = false,
  rotation = 0,
) {
  let options = image
    ? legacyConcat(legacyU16(0x4104), legacyU32(1))
    : legacyConcat(legacyU16(0x181), legacyU32(0x00eacc33));
  if (rotation)
    options = legacyConcat(legacyU16(4), legacyU32(Math.round(rotation * 65536)), options);
  const location = small ? legacyU16(...anchor) : legacyU32(...anchor);
  return legacyAtom(
    0xf004,
    legacyConcat(
      legacyAtom(0xf00a, legacyU32(1024 + type, 0xa00), 2, type),
      legacyAtom(0xf00b, options, 3, options.length / 6),
      legacyAtom(0xf010, location),
      text === null ? new Uint8Array() : legacyAtom(0xf00d, styledText(text)),
    ),
    15,
  );
}
function slide(text: string, rotation = 0) {
  return legacyAtom(
    0x03ee,
    legacyAtom(
      0x040c,
      legacyAtom(
        0xf002,
        legacyConcat(
          shape(202, [288, 576, 4608, 864], text, false, true, rotation),
          shape(1, [1440, 576, 2880, 2592], null),
          shape(75, [1440, 3240, 4392, 2592], null, true),
        ),
        15,
      ),
      15,
    ),
    15,
  );
}
function document(order: number[]) {
  const atom = new Uint8Array(40),
    view = new DataView(atom.buffer);
  view.setInt32(0, 5760, true);
  view.setInt32(4, 4320, true);
  view.setInt32(8, 5760, true);
  view.setInt32(12, 4320, true);
  view.setInt32(16, 1, true);
  view.setInt32(20, 1, true);
  view.setUint16(32, 1, true);
  const font = new Uint8Array(68);
  font.set(legacyUtf16("Arial\0"));
  const list = legacyConcat(
    ...order.map((id) => legacyAtom(0x03f3, legacyConcat(legacyU32(id, 0, 0, 256 + id, 0)))),
  );
  return legacyAtom(
    0x03e8,
    legacyConcat(
      legacyAtom(0x03e9, atom, 1),
      legacyAtom(0x03f2, legacyAtom(0x07d5, legacyAtom(0x0fb7, font), 15), 15),
      legacyAtom(0x040b, legacyAtom(0xf000, legacyAtom(0xf001, bse(), 15, 1), 15), 15),
      legacyAtom(0x0ff0, list, 15),
    ),
    15,
  );
}
function directory(entries: [number, number][]) {
  return legacyAtom(
    0x1772,
    legacyConcat(...entries.map(([id, offset]) => legacyU32((1 << 20) | id, offset))),
  );
}
function edit(previous: number, directoryOffset: number) {
  const data = new Uint8Array(28),
    view = new DataView(data.buffer);
  view.setUint32(8, previous, true);
  view.setUint32(12, directoryOffset, true);
  view.setUint32(16, 1, true);
  view.setUint32(20, 4, true);
  return legacyAtom(0x0ff5, data);
}
export function richLegacyPptStreams(
  options: { encrypted?: boolean; cycle?: boolean; rotation?: number } = {},
) {
  const parts: Uint8Array[] = [];
  let length = 0;
  const add = (bytes: Uint8Array) => {
    const offset = length;
    parts.push(bytes);
    length += bytes.length;
    return offset;
  };
  const firstDoc = add(document([2, 3])),
    obsolete = add(slide("Obsolete A must not render")),
    retained = add(slide("Current B comes first", options.rotation));
  const oldDirectory = add(
      directory([
        [1, firstDoc],
        [2, obsolete],
        [3, retained],
      ]),
    ),
    oldEdit = add(edit(0, oldDirectory));
  const currentDoc = add(document([3, 2])),
    currentSlide = add(slide("Current styled A Ω"));
  const newDirectory = add(
      directory([
        [1, currentDoc],
        [2, currentSlide],
      ]),
    ),
    newEdit = add(edit(oldEdit, newDirectory));
  if (options.cycle) new DataView(parts[parts.length - 1].buffer).setUint32(16, newEdit, true);
  const user = legacyConcat(
    legacyU32(20, options.encrypted ? 0xf3d1c4df : 0xe391c05f, newEdit),
    legacyU16(0, 0x03f4),
    new Uint8Array([3, 0, 0, 0]),
    legacyU32(8),
  );
  return {
    "PowerPoint Document": legacyConcat(...parts),
    "Current User": legacyAtom(0x0ff6, user),
  };
}
export const richLegacyPpt = (options?: Parameters<typeof richLegacyPptStreams>[0]) =>
  legacyOle(richLegacyPptStreams(options));
