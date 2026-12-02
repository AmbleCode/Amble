/* eslint-disable @typescript-eslint/no-require-imports -- Public build-only CommonJS entry. */
'use strict';
const { TextDecoder } = require('node:util');
const { parseData } = require('./jsonc-data.cjs');
// Production web bundles passed 32MiB (34.4MB at v0.1.11); the bound is a resource
// cap on inspection, not a map-detection threshold. The AST visitor keeps its own
// proportional node budget, so larger inputs still fail closed above the cap.
const MAX_BYTES = 64 * 1024 ** 2;
const DATA_URI = /data:[^,\s"'<>)]*(?:,[^\s"'<>)]*)?/gi;
let parser;
function createLexicalParser(acorn, jsx, peer, metadata) {
  if (
    acorn?.version !== '8.16.0' ||
    metadata?.name !== 'acorn-jsx' ||
    metadata?.version !== '5.3.2' ||
    metadata?.peerDependencies?.acorn !== '^6.0.0 || ^7.0.0 || ^8.0.0' ||
    typeof jsx !== 'function' ||
    peer !== acorn ||
    peer.Parser !== acorn.Parser
  )
    throw new Error('SOURCE_MAP_PARSER_UNAVAILABLE');
  const Lexer = acorn.Parser.extend(jsx());
  if (Lexer.acorn.Parser !== acorn.Parser) throw new Error('SOURCE_MAP_PARSER_PEER_IDENTITY');
  return {
    tokenizer: Lexer.tokenizer.bind(Lexer),
    jsxTokenContexts: Lexer.acornJsx.tokContexts,
  };
}
function loadParser() {
  if (!parser) {
    try {
      parser = require('./routed-backend.cjs').loadRoutedBackend();
    } catch {
      throw new Error('SOURCE_MAP_PARSER_UNAVAILABLE: prepare the isolated build-only parser');
    }
  }
  return parser;
}
function decode(bytes) {
  if (typeof bytes === 'string') {
    if (Buffer.byteLength(bytes) > MAX_BYTES) throw new Error('SOURCE_MAP_INPUT_LIMIT');
    return bytes;
  }
  if (!Buffer.isBuffer(bytes) || bytes.length > MAX_BYTES)
    throw new Error('SOURCE_MAP_INPUT_LIMIT');
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}
function dataPayload(uri) {
  const match = /^data:([^,]*),([^\s]*)$/i.exec(uri);
  const jsonMedia = /^data:(?:application\/(?:json|source-map\+json)|text\/json)(?:[;,]|$)/i.test(
    uri,
  );
  if (!match || !match[2]) return { map: false, unknown: jsonMedia };
  try {
    let bytes;
    if (/(?:^|;)base64$/i.test(match[1])) {
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(match[2]) || match[2].length % 4 === 1)
        return { map: false, unknown: jsonMedia };
      bytes = Buffer.from(match[2], 'base64');
      if (bytes.toString('base64').replace(/=+$/, '') !== match[2].replace(/=+$/, ''))
        return { map: false, unknown: jsonMedia };
    } else bytes = Buffer.from(decodeURIComponent(match[2]));
    if (bytes.length > MAX_BYTES) return { map: false, unknown: true };
    return { map: isMap(JSON.parse(decode(bytes))), unknown: false };
  } catch {
    return { map: false, unknown: jsonMedia };
  }
}
function mapPayload(uri) {
  return dataPayload(uri).map;
}
function isMap(value) {
  return (
    !!value &&
    value.version === 3 &&
    ((Array.isArray(value.sources) &&
      value.sources.every((s) => typeof s === 'string') &&
      typeof value.mappings === 'string') ||
      Array.isArray(value.sections))
  );
}
function embedded(value, depth = 0, budget = { count: 0 }, javascriptLiteral = false) {
  if (++budget.count > 100000 || depth > 64) throw new Error('SOURCE_MAP_STRUCTURE_LIMIT');
  if (isMap(value)) return true;
  if (typeof value === 'string')
    return [...value.matchAll(DATA_URI)].some((m) => {
      const payload = dataPayload(m[0]);
      // A parsed JS literal containing only a URI header is executable generator data,
      // not an attached or embedded payload. Asset/JSON uncertainty still denies.
      const prefixOnly = !m[0].includes(',') || m[0].endsWith(',');
      if (payload.unknown && !(javascriptLiteral && prefixOnly))
        throw new Error('SOURCE_MAP_PAYLOAD_UNVERIFIABLE');
      return payload.map;
    });
  return (
    value &&
    typeof value === 'object' &&
    Object.values(value).some((v) => embedded(v, depth + 1, budget, javascriptLiteral))
  );
}
function createPolicy({ getParser = loadParser } = {}) {
  function inspect(input, name = 'input.js') {
    const text = decode(input);
    const acorn = getParser(); // Missing/wrong parser must never create a clean verdict.
    const markers = [...text.matchAll(/sourceMappingURL\s*=\s*data:/gi)].map((m) => ({
      start: m.index,
      end: m.index + m[0].length,
    }));
    const hasData = /data:/i.test(text);
    const result = { directives: [], embedded: false, unknown: false };
    if (/\.json$/i.test(name)) {
      // Complete data grammar only: comments/trailing commas do not make JSON executable.
      try {
        const parsed = parseData(text);
        result.embedded = !!embedded(parsed.value);
        for (const comment of parsed.comments) {
          result.embedded ||= !!embedded(comment.value);
          // A standalone data-shaped comment can itself contain private map metadata.
          const value = comment.value.trim();
          if (value.startsWith('{') || value.startsWith('['))
            result.embedded ||= !!embedded(parseData(value).value);
        }
      } catch (error) {
        result.unknown = true;
        result.dataFailure = {
          category: /^SOURCE_MAP_[A-Z_]+$/.test(error.message || '')
            ? error.message
            : 'SOURCE_MAP_DATA_REJECTED',
          pos: Number.isSafeInteger(error.pos) ? error.pos : null,
        };
      }
      if (markers.length && !result.embedded) result.unknown = true;
      return result;
    }
    if (!/\.(?:[cm]?js|bundle)$/i.test(name)) {
      if (!markers.length && !hasData) return result;
      // Admitted asset syntax needs no JS parse; generic image/font data is not map evidence.
      // Actual directives remain denied even if malformed, and uncertain JSON payloads fail closed.
      result.unknown = markers.length > 0;
      for (const match of text.matchAll(DATA_URI)) {
        const payload = dataPayload(match[0]);
        result.embedded ||= payload.map;
        result.unknown ||= payload.unknown;
      }
      return result;
    }
    let comments, literals;
    try {
      const inspected = acorn.analyze(text);
      if (inspected.eof !== true || inspected.coveredThrough !== text.length)
        throw new Error('SOURCE_MAP_PARSER_COVERAGE');
      ({ comments, literals } = inspected);
    } catch (error) {
      result.unknown = true;
      result.analysisFailure = {
        category: /^SOURCE_MAP_[A-Z_]+$/.test(error.message || '')
          ? error.message
          : 'STRICT_PARSER_REJECTED',
        reasonCode: /^[A-Za-z0-9_]{1,128}$/.test(error.reasonCode || '') ? error.reasonCode : null,
        pos: Number.isSafeInteger(error.pos) ? error.pos : null,
        loc:
          Number.isSafeInteger(error.loc?.line) && Number.isSafeInteger(error.loc?.column)
            ? { line: error.loc.line, column: error.loc.column }
            : null,
      };
      return result;
    }
    for (const comment of comments) {
      if (!/sourceMappingURL\s*=\s*data:/i.test(comment.value)) continue;
      const annotation = /^\s*[@#]\s*sourceMappingURL\s*=\s*(data:[^\s*]+)\s*$/i.exec(
        comment.value,
      );
      if (!annotation) {
        result.unknown = true;
        continue;
      }
      result.directives.push({
        start: comment.start,
        end: comment.end,
        valid: mapPayload(annotation[1]),
      });
    }
    for (const marker of markers) {
      if (comments.some((c) => c.start <= marker.start && c.end >= marker.end)) continue;
      if (!literals.some((t) => t.start <= marker.start && t.end >= marker.end))
        result.unknown = true;
    }
    for (const token of literals) {
      if (typeof token.value === 'string') {
        if (!token.javascriptLiteral && /sourceMappingURL\s*=\s*data:/i.test(token.value))
          result.unknown = true;
        if (embedded(token.value, 0, { count: 0 }, token.javascriptLiteral)) result.embedded = true;
      }
    }
    return result;
  }
  function findings(input, name) {
    try {
      const result = inspect(input, name);
      return result.directives.length || result.embedded || result.unknown
        ? ['inline source map']
        : [];
    } catch {
      return ['unverifiable source-map policy'];
    }
  }
  function strip(input, name) {
    const text = decode(input),
      result = inspect(text, name);
    if (result.unknown || result.embedded || result.directives.some((d) => !d.valid))
      throw new Error('SOURCE_MAP_CLEANUP_DENIED');
    let code = '',
      offset = 0;
    for (const directive of result.directives) {
      code += text.slice(offset, directive.start);
      // Preserve ASI and exact line terminators, including newlines inside block annotations.
      code += text.slice(directive.start, directive.end).replace(/[^\r\n\u2028\u2029]/g, ' ');
      offset = directive.end;
    }
    return {
      code: code + text.slice(offset),
      removed: result.directives.map(({ start, end }) => ({ start, end })),
    };
  }
  return { inspect, findings, strip };
}
module.exports = { ...createPolicy(), createPolicy, createLexicalParser };
