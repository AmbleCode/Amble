'use strict';
function parseData(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > 32 * 1024 ** 2)
    throw new Error('SOURCE_MAP_DATA_LIMIT');
  let pos = text.charCodeAt(0) === 0xfeff ? 1 : 0,
    nodes = 0,
    trailingCommas = 0;
  const comments = [];
  function fail(code) {
    const error = new Error(code);
    error.pos = pos;
    throw error;
  }
  function space() {
    for (;;) {
      while (/^[\x20\t\r\n]$/.test(text[pos] || '')) pos++;
      if (text[pos] !== '/') return;
      const start = pos;
      if (text[pos + 1] === '/') {
        pos += 2;
        const valueStart = pos;
        while (pos < text.length && !/[\r\n\u2028\u2029]/.test(text[pos])) pos++;
        comments.push({ start, end: pos, value: text.slice(valueStart, pos) });
      } else if (text[pos + 1] === '*') {
        pos += 2;
        const valueStart = pos;
        const end = text.indexOf('*/', pos);
        if (end < 0) fail('SOURCE_MAP_DATA_UNTERMINATED_COMMENT');
        pos = end + 2;
        comments.push({ start, end: pos, value: text.slice(valueStart, end) });
      } else fail('SOURCE_MAP_DATA_TOKEN');
      if (comments.length > 100000) fail('SOURCE_MAP_DATA_STRUCTURE_LIMIT');
    }
  }
  function string() {
    if (text[pos] !== '"') fail('SOURCE_MAP_DATA_STRING');
    const start = pos++;
    while (pos < text.length) {
      const code = text.charCodeAt(pos),
        char = text[pos++];
      if (char === '"') return JSON.parse(text.slice(start, pos));
      if (code < 0x20) fail('SOURCE_MAP_DATA_STRING_CONTROL');
      if (char === '\\') {
        const escaped = text[pos++];
        if (escaped === 'u') {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(pos, pos + 4))) fail('SOURCE_MAP_DATA_ESCAPE');
          pos += 4;
        } else if (!escaped || !'"\\/bfnrt'.includes(escaped)) fail('SOURCE_MAP_DATA_ESCAPE');
      }
    }
    fail('SOURCE_MAP_DATA_UNTERMINATED_STRING');
  }
  function value(depth) {
    if (++nodes > 100000 || depth > 64) fail('SOURCE_MAP_DATA_STRUCTURE_LIMIT');
    space();
    const char = text[pos];
    if (char === '"') return string();
    if (char === '{' || char === '[') {
      const object = char === '{',
        close = object ? '}' : ']';
      const result = object ? Object.create(null) : [],
        keys = new Set();
      pos++;
      space();
      if (text[pos] === close) {
        pos++;
        return result;
      }
      for (;;) {
        if (object) {
          const key = string();
          if (keys.has(key)) fail('SOURCE_MAP_DATA_DUPLICATE_KEY');
          keys.add(key);
          space();
          if (text[pos++] !== ':') fail('SOURCE_MAP_DATA_COLON');
          result[key] = value(depth + 1);
        } else result.push(value(depth + 1));
        space();
        if (text[pos] === close) {
          pos++;
          return result;
        }
        if (text[pos++] !== ',') fail('SOURCE_MAP_DATA_DELIMITER');
        space();
        if (text[pos] === close) {
          trailingCommas++;
          pos++;
          return result;
        }
      }
    }
    for (const [word, parsed] of [
      ['true', true],
      ['false', false],
      ['null', null],
    ]) {
      if (text.startsWith(word, pos)) {
        pos += word.length;
        return parsed;
      }
    }
    const number = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/.exec(text.slice(pos));
    if (!number) fail('SOURCE_MAP_DATA_TOKEN');
    pos += number[0].length;
    return JSON.parse(number[0]);
  }
  const parsed = value(0);
  space();
  if (pos !== text.length) fail('SOURCE_MAP_DATA_TRAILING_TOKEN');
  return { value: parsed, comments, trailingCommas, nodes, eof: true, coveredThrough: pos };
}
module.exports = { parseData };
