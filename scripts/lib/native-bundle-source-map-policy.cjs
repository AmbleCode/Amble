'use strict';

const MAX_BYTES = 32 * 1024 ** 2;
const VENDORED_TOOLCHAIN = /(?:^|\/)(?:Contents\/Resources\/)?fastlane\//;
const MACH_MAGICS = new Set([
  'cffaedfe',
  'cefaedfe',
  'feedfacf',
  'feedface',
  'cafebabe',
  'bebafeca',
  'cafebabf',
  'bfbafeca',
]);

// The Mach-O header identity of each Mac build. A bundle must match the application it ships in.
const TARGETS = new Map([
  ['arm64', { cputype: 0x0100000c, cpusubtype: 0, format: 'mach-o64-arm64-mh-bundle' }],
  ['x64', { cputype: 0x01000007, cpusubtype: 3, format: 'mach-o64-x86_64-mh-bundle' }],
]);

function qualifiesBundle(bytes, target) {
  if (bytes.length < 32 || bytes.length > MAX_BYTES) return false;
  if (
    bytes.readUInt32LE(0) !== 0xfeedfacf ||
    bytes.readUInt32LE(4) !== target.cputype ||
    bytes.readUInt32LE(8) !== target.cpusubtype ||
    bytes.readUInt32LE(12) !== 8 ||
    bytes.readUInt32LE(24) !== 0x85 ||
    bytes.readUInt32LE(28) !== 0
  )
    return false;
  const count = bytes.readUInt32LE(16),
    size = bytes.readUInt32LE(20),
    end = 32 + size;
  if (!count || count > 128 || count > size / 8 || end > bytes.length) return false;
  const range = (offset, length) =>
    Number.isSafeInteger(offset) &&
    Number.isSafeInteger(length) &&
    offset >= 0 &&
    length >= 0 &&
    offset <= bytes.length &&
    length <= bytes.length - offset;
  const bounded64 = (offset) => {
    const value = bytes.readBigUInt64LE(offset);
    return value <= BigInt(bytes.length) ? Number(value) : NaN;
  };
  const segments = [];
  let sectionCount = 0;
  const table = range; // Bounded file extents, not a semantic Mach-O loader.
  let offset = 32,
    covered = 0;
  for (let index = 0; index < count; index++) {
    if (offset + 8 > end) return false;
    const command = bytes.readUInt32LE(offset),
      length = bytes.readUInt32LE(offset + 4);
    if (length < 8 || length % 8 || length > end - offset) return false;
    if (command === 0x19) {
      // LC_SEGMENT_64, including all section file ranges.
      if (length < 72) return false;
      const sections = bytes.readUInt32LE(offset + 64);
      sectionCount += sections;
      if (sectionCount > 4096 || length !== 72 + 80 * sections) return false;
      const start = bounded64(offset + 40),
        fileSize = bounded64(offset + 48);
      if (!range(start, fileSize)) return false;
      if (fileSize) {
        segments.push([start, start + fileSize]);
        covered = Math.max(covered, start + fileSize);
      }
      for (let section = offset + 72; section < offset + length; section += 80) {
        const sectionSize = bounded64(section + 40),
          sectionOffset = bytes.readUInt32LE(section + 48);
        const type = bytes.readUInt32LE(section + 64) & 0xff;
        // Zerofill sections occupy VM space and have no on-disk body.
        if (
          ![1, 0x0c, 0x12].includes(type) &&
          (!range(sectionOffset, sectionSize) ||
            (sectionSize &&
              (sectionOffset < start || sectionSize > start + fileSize - sectionOffset)))
        )
          return false;
        if (!table(bytes.readUInt32LE(section + 56), 8 * bytes.readUInt32LE(section + 60)))
          return false;
      }
    } else if ([0x1d, 0x1e, 0x26, 0x29, 0x2b, 0x2e, 0x80000033, 0x80000034].includes(command)) {
      if (length !== 16 || !table(bytes.readUInt32LE(offset + 8), bytes.readUInt32LE(offset + 12)))
        return false;
    } else if (command === 2) {
      // LC_SYMTAB: nlist_64 and strings.
      if (
        length !== 24 ||
        !table(bytes.readUInt32LE(offset + 8), 16 * bytes.readUInt32LE(offset + 12)) ||
        !table(bytes.readUInt32LE(offset + 16), bytes.readUInt32LE(offset + 20))
      )
        return false;
    } else if (command === 0xb) {
      // LC_DYSYMTAB file tables.
      if (length !== 80) return false;
      for (const [field, width] of [
        [32, 8],
        [40, 56],
        [48, 4],
        [56, 4],
        [64, 8],
        [72, 8],
      ])
        if (
          !table(bytes.readUInt32LE(offset + field), width * bytes.readUInt32LE(offset + field + 4))
        )
          return false;
    } else if (command === 0x80000022 || command === 0x22) {
      if (length !== 48) return false;
      for (let field = 8; field < 48; field += 8)
        if (!table(bytes.readUInt32LE(offset + field), bytes.readUInt32LE(offset + field + 4)))
          return false;
    } else if ([0xc, 0x80000018, 0x8000001f, 0x80000023, 0x8000001c].includes(command)) {
      const minimum = command === 0x8000001c ? 12 : 24;
      if (length < minimum) return false;
      const stringOffset = bytes.readUInt32LE(offset + 8);
      if (
        stringOffset < minimum ||
        stringOffset >= length ||
        !bytes.subarray(offset + stringOffset, offset + length).includes(0)
      )
        return false;
    } else if (command === 0x32) {
      if (length < 24 || length !== 24 + 8 * bytes.readUInt32LE(offset + 20)) return false;
    } else if (command === 0x1b) {
      if (length !== 24) return false;
    } else if (command === 0x24 || command === 0x2a) {
      if (length !== 16) return false;
    } else return false; // Unsupported native commands need explicit evidence/review.
    offset += length;
  }
  if (offset !== end || covered !== bytes.length || !segments.some(([a, b]) => a === 0 && b >= end))
    return false;
  segments.sort((a, b) => a[0] - b[0]);
  for (let index = 1; index < segments.length; index++)
    if (segments[index][0] < segments[index - 1][1]) return false;
  return true;
}

function normalizeEscapes(text, budget) {
  const pieces = [];
  let index = 0,
    literal = 0;
  while (index < text.length) {
    let next = index,
      value = null;
    if (text.charCodeAt(index) === 92) {
      let suffix = index + 1;
      while (text.charCodeAt(suffix) === 92) suffix++;
      const rest = text.slice(suffix, suffix + 10);
      const match = /^(?:u\{([0-9a-f]{1,6})\}|u([0-9a-f]{4})|x([0-9a-f]{2}))/i.exec(rest);
      if (!match && /^u\{/i.test(rest)) return null; // Unsupported/truncated braced escape is uncertain.
      if (match) {
        const code = Number.parseInt(match[1] ?? match[2] ?? match[3], 16);
        if (code <= 0x7f) {
          value = code === 0 ? '' : String.fromCharCode(code);
          next = suffix + match[0].length;
        }
      } else if ('"\'/'.includes(text[suffix] ?? '\0')) {
        value = text[suffix];
        next = suffix + 1;
      }
      if (value === null) {
        index = suffix;
        continue;
      } // Consume each complete run once.
    } else if (text[index] === '%' && /^[0-9a-f]{2}$/i.test(text.slice(index + 1, index + 3))) {
      const code = Number.parseInt(text.slice(index + 1, index + 3), 16);
      if (code <= 0x7f) {
        value = code === 0 ? '' : String.fromCharCode(code);
        next = index + 3;
      }
    }
    if (value !== null) {
      if (++budget.changes > 65536) return null;
      pieces.push(text.slice(literal, index), value);
      literal = next;
      index = next;
    } else index++;
  }
  return pieces.length ? pieces.join('') + text.slice(literal) : text;
}

function markerFinding(bytes) {
  // Whole-file ASCII/Latin1 and aligned/unaligned UTF16LE/BE signatures.
  // Escape-introduced NULs are also removed, never allowed to hide a marker.
  let text = bytes.toString('latin1').replaceAll('\0', '');
  const budget = { changes: 0 };
  let stable = false;
  for (let pass = 0; pass < 4; pass++) {
    const next = normalizeEscapes(text, budget);
    if (next === null) return 'unverifiable source-map policy';
    if (next === text) {
      stable = true;
      break;
    }
    text = next;
  }
  if (!stable && normalizeEscapes(text, budget) !== text) return 'unverifiable source-map policy';
  if (
    /sourceMapping|sourcesContent|data:(?:application\/(?:json|source-map\+json)|text\/json)/i.test(
      text,
    ) ||
    /["']\s*(?:mappings|sections)\s*["']\s*:/i.test(text)
  )
    return 'inline source map';
  return null;
}

function inspectNativeBundle(bytes, name, architecture = 'arm64') {
  if (
    typeof name !== 'string' ||
    !VENDORED_TOOLCHAIN.test(name) ||
    !/\.bundle$/i.test(name) ||
    !Buffer.isBuffer(bytes) ||
    !MACH_MAGICS.has(bytes.subarray(0, 4).toString('hex'))
  )
    return null;
  const target = TARGETS.get(architecture);
  if (!target || !qualifiesBundle(bytes, target))
    return { kind: 'native-bundle', findings: ['unverifiable source-map policy'] };
  const finding = markerFinding(bytes);
  return {
    kind: 'native-bundle',
    findings: finding ? [finding] : [],
    format: target.format,
  };
}

module.exports = { inspectNativeBundle };
