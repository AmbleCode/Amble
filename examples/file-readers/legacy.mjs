import { CFB } from '../../app/node_modules/xlsx/xlsx.mjs';
import { strToU8 } from '../../app/node_modules/fflate/esm/index.mjs';
import { concat } from './assets.mjs';
function ole(streams) {
  const cfb = CFB.utils.cfb_new();
  for (const [name, bytes] of Object.entries(streams)) CFB.utils.cfb_add(cfb, name, bytes);
  return Uint8Array.from(CFB.write(cfb, { type: 'array' }));
}
/** Minimal typed FIB/piece-table demo, not an external Word authoring acceptance file. */
export function legacyDoc() {
  const first = 'Legacy Unicode memo\rThis typed demo preserves the logical piece order.\r',
    second = 'Unicode: α Ω — 日本語\rReview by Friday; no macros or links are included.\r';
  const word = new Uint8Array(4096),
    w = new DataView(word.buffer);
  w.setUint16(0, 0xa5ec, true);
  w.setUint16(2, 0xc1, true);
  w.setUint16(10, 0x200, true);
  w.setUint16(32, 14, true);
  w.setUint16(62, 22, true);
  w.setUint32(76, first.length + second.length, true);
  w.setUint16(152, 93, true);
  w.setUint32(418, 0, true);
  w.setUint32(422, 33, true);
  word.set(strToU8(first), 1024);
  for (let i = 0; i < second.length; i++) w.setUint16(2048 + i * 2, second.charCodeAt(i), true);
  const table = new Uint8Array(33),
    t = new DataView(table.buffer);
  table[0] = 2;
  t.setUint32(1, 28, true);
  t.setUint32(5, 0, true);
  t.setUint32(9, first.length, true);
  t.setUint32(13, first.length + second.length, true);
  t.setUint32(19, 0x40000000 | 2048, true);
  t.setUint32(27, 2048, true);
  return ole({ WordDocument: word, '1Table': table });
}
function record(type, payload, container = false) {
  const out = new Uint8Array(payload.length + 8),
    v = new DataView(out.buffer);
  v.setUint16(0, container ? 15 : 0, true);
  v.setUint16(2, type, true);
  v.setUint32(4, payload.length, true);
  out.set(payload, 8);
  return out;
}
function utf16(text) {
  const bytes = new Uint8Array(text.length * 2),
    v = new DataView(bytes.buffer);
  for (let i = 0; i < text.length; i++) v.setUint16(i * 2, text.charCodeAt(i), true);
  return bytes;
}
/** Typed SlideListWithText atoms in saved record order, not a current-persist-graph demo. */
export function legacyPpt() {
  const parts = [];
  for (const [i, text] of [
    'Legacy slide demo\rBuild a small, useful first delivery.',
    'Next steps Ω\rReview accessibility\rShare the result',
  ].entries()) {
    const persist = new Uint8Array(20),
      v = new DataView(persist.buffer);
    v.setUint32(0, i + 1, true);
    v.setUint32(12, 256 + i, true);
    parts.push(record(0x03f3, persist), record(0x0fa0, utf16(text)));
  }
  return ole({
    'PowerPoint Document': record(0x03e8, record(0x0ff0, concat(...parts), true), true),
  });
}
