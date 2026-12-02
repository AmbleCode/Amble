/* eslint-disable @typescript-eslint/no-require-imports -- Isolated build-only parser and bounded language header. */
'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
const acorn = require('./tooling/node_modules/acorn');
let babel, parseBabel;
const { inspectAst } = require('./ast-policy.cjs');
const { loadHermesBackend } = require('./hermes-backend.cjs');
const pins = require('./babel-runtime-pins.json');
const HEADER_LIMIT = 65536;
function deny(code) {
  throw new Error(code);
}
function verifyBabel(modules = path.join(__dirname, 'tooling/node_modules')) {
  for (const [name, selected] of Object.entries(pins.packages)) {
    const root = path.join(modules, name);
    if (fs.realpathSync(root) !== root || fs.lstatSync(root).isSymbolicLink())
      deny('SOURCE_MAP_PROVIDER_IDENTITY');
    const m = JSON.parse(fs.readFileSync(path.join(root, 'package.json')));
    if (m.name !== name || m.version !== selected.version) deny('SOURCE_MAP_PROVIDER_VERSION');
    for (const [relative, hash] of Object.entries(selected.files)) {
      const file = path.join(root, relative),
        before = fs.lstatSync(file, { bigint: true });
      if (!before.isFile() || before.isSymbolicLink() || fs.realpathSync(file) !== file)
        deny('SOURCE_MAP_PROVIDER_FILE');
      if (crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== hash)
        deny('SOURCE_MAP_PROVIDER_ASSET');
      const after = fs.lstatSync(file, { bigint: true });
      for (const key of ['dev', 'ino', 'size', 'mtimeNs', 'nlink', 'mode'])
        if (after[key] !== before[key]) deny('SOURCE_MAP_PROVIDER_DRIFT');
    }
  }
  if (
    require.resolve('./tooling/node_modules/@babel/parser') !==
      path.join(modules, '@babel/parser/lib/index.js') ||
    (babel && babel.parse !== parseBabel)
  )
    deny('SOURCE_MAP_PROVIDER_IDENTITY');
}
function selectHeader(text) {
  if (acorn.version !== '8.16.0') deny('SOURCE_MAP_PARSER_PEER_IDENTITY');
  const offset = text.charCodeAt(0) === 0xfeff ? 1 : 0,
    comments = [];
  const bounded = text.slice(offset, offset + HEADER_LIMIT + 1);
  const token = acorn
    .tokenizer(bounded, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      allowHashBang: true,
      onComment: (block, value, start, end) =>
        comments.push({ block, value, start: start + offset, end: end + offset }),
    })
    .getToken();
  if (
    token.end >= HEADER_LIMIT ||
    (token.type.label === 'eof' && text.length - offset > HEADER_LIMIT)
  )
    deny('SOURCE_MAP_HEADER_LIMIT');
  let selected = null,
    seen = false,
    language = 'standard';
  for (const comment of comments) {
    if (comment.end > token.start + offset) deny('SOURCE_MAP_HEADER_RANGE');
    for (const raw of comment.value.split(/\r\n|[\r\n\u2028\u2029]/)) {
      const line = raw.trim().replace(/^\*\s?/, '');
      if (!/^@(?:no)?flow\b/.test(line)) continue;
      if (seen || !/^(?:@noflow|@flow(?: (?:strict|strict-local|weak))?)$/.test(line))
        deny('SOURCE_MAP_HEADER_DIRECTIVE');
      seen = true;
      selected = comment;
      language = line === '@noflow' ? 'standard' : 'flow';
    }
  }
  return {
    language,
    docblock: selected,
    firstToken: { start: token.start + offset, end: token.end + offset },
  };
}
function loadRoutedBackend() {
  verifyBabel();
  if (!babel) {
    babel = require('./tooling/node_modules/@babel/parser');
    parseBabel = babel.parse;
  }
  const hermes = loadHermesBackend();
  return {
    analyze(text) {
      const header = selectHeader(text);
      let result;
      if (header.language === 'flow') result = hermes.analyze(text);
      else {
        if (babel.parse !== parseBabel) deny('SOURCE_MAP_PROVIDER_IDENTITY');
        const ast = parseBabel(text, {
          sourceType: 'module',
          allowReturnOutsideFunction: true,
          tokens: false,
          errorRecovery: false,
          ranges: true,
          attachComment: false,
          plugins: [['flow', { all: true }], 'jsx'],
        });
        result = inspectAst(ast, text, 'babel');
      }
      if (
        header.docblock &&
        !result.comments.some(
          (c) =>
            c.block === header.docblock.block &&
            c.start === header.docblock.start &&
            c.end === header.docblock.end &&
            c.value === header.docblock.value,
        )
      )
        deny('SOURCE_MAP_HEADER_FULL_PARSE_MISMATCH');
      return { ...result, language: header.language };
    },
  };
}
module.exports = { loadRoutedBackend, selectHeader, verifyBabel, HEADER_LIMIT };
