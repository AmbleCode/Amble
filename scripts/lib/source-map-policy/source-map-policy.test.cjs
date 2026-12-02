/* eslint-disable @typescript-eslint/no-require-imports -- Owning CommonJS module tests. */
const assert = require('node:assert/strict');
const test = require('node:test');
const policy = require('./index.cjs');
const map = {
  version: 3,
  sources: ['fixture.js'],
  names: [],
  mappings: 'AAAA',
  sourcesContent: ['private fixture'],
};
const uri = 'data:application/json;base64,' + Buffer.from(JSON.stringify(map)).toString('base64');
test('actual line/block annotations are denied and copy cleanup preserves tokens, lines and legal comments', () => {
  for (const comment of [
    '//# sourceMappingURL=' + uri,
    '/*# sourceMappingURL=' + uri + ' */',
    '//@ sourceMappingURL=data:application/json,' + encodeURIComponent(JSON.stringify(map)),
  ]) {
    for (const newline of ['\n', '\r\n']) {
      const source =
        '/*! keep license */' + newline + 'const a = 1;' + comment + newline + 'a + 2;';
      assert.deepEqual(policy.findings(source, 'fixture.js'), ['inline source map']);
      const result = policy.strip(source, 'fixture.js');
      assert.equal(result.removed.length, 1);
      assert.deepEqual(policy.findings(result.code, 'fixture.js'), []);
      assert.equal(
        result.code.slice(0, result.removed[0].start),
        source.slice(0, result.removed[0].start),
      );
      assert.equal(result.code.slice(result.removed[0].end), source.slice(result.removed[0].end));
      assert.equal(result.code.length, source.length);
      assert.deepEqual(result.code.match(/\r\n|[\r\n]/g), source.match(/\r\n|[\r\n]/g));
      assert.equal(policy.strip(result.code, 'fixture.js').code, result.code);
    }
  }
});
test('generator strings, regexp and multiline templates retain exact values and bytes', () => {
  const source =
    'const a = "//# sourceMappingURL=data:"; const b = /sourceMappingURL=data:/; const c = `\n//# sourceMappingURL=data:\n`; const d="//# sourceMappingURL=data:application/json;charset=utf-8;base64,"; const e="data:application/json";';
  assert.deepEqual(policy.findings(source, 'generator.js'), []);
  assert.equal(policy.strip(source, 'generator.js').code, source);
  assert.deepEqual(policy.findings(source + '\n//# sourceMappingURL=' + uri, 'generator.js'), [
    'inline source map',
  ]);
});
test('embedded payloads, malformed annotations, unsupported syntax and unavailable parsers fail closed', () => {
  for (const source of [
    '//# sourceMappingURL=data:broken',
    '//# sourceMappingURL=data:application/json;base64,e30=',
    '"unterminated\n//# sourceMappingURL=' + uri,
  ]) {
    assert.ok(policy.findings(source, 'bad.js').length);
    assert.throws(() => policy.strip(source, 'bad.js'));
  }
  assert.ok(policy.findings(JSON.stringify(map), 'map.json').length);
  assert.ok(policy.findings('{"uri":"data:application/json,"}', 'uncertain.json').length);
  assert.ok(
    policy.findings('const bad="data:application/json;base64,not-a-map!";', 'bad.js').length,
  );
  assert.ok(policy.findings('const embedded = ' + JSON.stringify(uri), 'map.js').length);
  assert.throws(() => policy.strip('const embedded = ' + JSON.stringify(uri), 'map.js'));
  assert.ok(policy.findings('/*# sourceMappingURL=' + uri + ' */', 'map.css').length);
  assert.ok(policy.findings(Buffer.from([255]), 'bad.js').length);
  const absent = policy.createPolicy({
    getParser: () => {
      throw new Error('absent');
    },
  });
  assert.deepEqual(absent.findings('const x=1;', 'clean.js'), ['unverifiable source-map policy']);
  assert.throws(() => absent.strip('const x=1;', 'clean.js'));
});
test('block annotation between tokens retains the separating whitespace', () => {
  const source = 'let a/*# sourceMappingURL=' + uri + ' */=1;';
  const output = policy.strip(source, 'fixture.js').code;
  assert.match(output, /^let a\s+=1;$/);
});

test('decoded JSON classification denies indexed maps and escaped standard or indexed keys', () => {
  const cases = [
    JSON.stringify({ version: 3, sections: [{ offset: { line: 0, column: 0 }, map }] }),
    '{"\\u0076ersion":3,"\\u0073ources":[],"\\u006dappings":""}',
    '{"\\u0076ersion":3,"\\u0073ections":[]}',
  ];
  for (const text of cases) {
    assert.deepEqual(policy.findings(text, 'fixture.json'), ['inline source map']);
    const encoded = 'data:application/json,' + encodeURIComponent(text);
    assert.ok(policy.findings('a{background:url(' + encoded + ')}', 'fixture.css').length);
    assert.ok(policy.findings('const x=' + JSON.stringify(encoded), 'fixture.js').length);
    assert.throws(() => policy.strip('const x=' + JSON.stringify(encoded), 'fixture.js'));
  }
  assert.deepEqual(policy.findings('{"version":3,"ordinary":true}', 'config.json'), []);
});

test('ordinary admitted asset data URIs stay clean while maps and uncertain JSON payloads deny', () => {
  const image = 'data:image/png;base64,iVBORw0KGgo=';
  const font = 'data:font/woff2;base64,AQIDBA==';
  const ordinaryJson = 'data:application/json,' + encodeURIComponent('{"ordinary":true}');
  for (const [name, text] of [
    ['fixture.css', 'a{background:url(' + image + ')}@font-face{src:url(' + font + ')}'],
    ['fixture.html', '<img src="' + image + '"><link href="' + font + '">'],
    ['fixture.xml', '<asset value="' + image + '" metadata="' + ordinaryJson + '"/>'],
    ['fixture.css', 'a{background:url(data:image/png,)}@font-face{src:url(data:font/woff2)}'],
  ]) {
    assert.deepEqual(policy.findings(text, name), []);
    assert.equal(policy.strip(text, name).code, text);
    for (const dirty of [
      text + '\n/*# sourceMappingURL=' + uri + ' */',
      '<asset value="' + uri + '"/>',
      '<asset value="data:application/json;base64,not-a-map!"/>',
      '<asset value="data:application/json,"/>',
      '<asset value="data:application/json"/>',
      '<asset value="data:application/source-map+json;base64"/>',
    ]) {
      assert.ok(policy.findings(dirty, name).length);
      assert.throws(() => policy.strip(dirty, name));
    }
  }
});

test('complete lexical inspection covers typed syntax and data properties through EOF', () => {
  const backend = require('./hermes-backend.cjs').loadHermesBackend();
  const typed =
    '/*! keep legal */\nimport type {Item} from "./types";\ntype State = {data: Array<Item>};\nconst state: State = {data: []};\nconst value = `typed ${state.data.length}`;';
  const labels = [];
  const complete = policy.createPolicy({
    getParser: () => ({
      analyze(source) {
        const actual = backend.analyze(source);
        if (actual.eof) labels.push('eof');
        return actual;
      },
    }),
  });
  assert.deepEqual(complete.findings(typed, 'typed.js'), []);
  assert.equal(labels.at(-1), 'eof');
  assert.equal(complete.strip(typed, 'typed.js').code, typed);
  assert.deepEqual(policy.findings('const data: string = "ordinary";', 'typed.js'), []);
  for (const annotation of ['//# sourceMappingURL=' + uri, '/*# sourceMappingURL=' + uri + ' */']) {
    const dirty = typed + '\n' + annotation;
    assert.deepEqual(policy.findings(dirty, 'typed.js'), ['inline source map']);
    assert.equal(policy.strip(dirty, 'typed.js').removed.length, 1);
    assert.equal(policy.strip(dirty, 'typed.js').code.slice(0, typed.length), typed);
  }
  for (const bad of [
    typed + '\nconst hidden: string = ' + JSON.stringify(uri),
    typed + '\n//# sourceMappingURL=data:application/json,',
    typed + '\nconst hidden: string = "data:application/json;base64,not-a-map!";',
    typed + '\nconst invalid = "unterminated',
    typed + '\n/* unterminated',
    typed + '\nconst invalid = `unterminated',
  ]) {
    assert.ok(policy.findings(bad, 'typed.js').length);
    assert.throws(() => policy.strip(bad, 'typed.js'));
  }
  // A lexical failure without a raw URI marker must also stay denied.
  assert.ok(policy.findings('const invalid = "unterminated', 'bad.js').length);
});

test('actual491 Flow subject remains a readonly hash-bound clean byte sequence', () => {
  const fs = require('node:fs');
  const crypto = require('node:crypto');
  const file = require('node:path').join(__dirname, 'fixtures/ListMetricsAggregator.js.fixture');
  const bytes = fs.readFileSync(file);
  const hash = (input) => crypto.createHash('sha256').update(input).digest('hex');
  const expected = '2beec1985f5f18039278a0e4890051d8d23e79cff852d2902e268b596ebe8e06';
  assert.equal(hash(bytes), expected);
  assert.deepEqual(policy.findings(bytes, 'ListMetricsAggregator.js'), []);
  assert.equal(policy.strip(bytes, 'ListMetricsAggregator.js').code, bytes.toString('utf8'));
  assert.equal(hash(fs.readFileSync(file)), expected);
});

test('complete JSX text, attribute and expression literals retain map and uncertainty denials', () => {
  const indexed = '{"\\u0076ersion":3,"\\u0073ections":[]}';
  const encoded = 'data:application/json,' + encodeURIComponent(indexed);
  for (const source of [
    'const a: Node = <A image="data:image/png;base64,AQID" font="data:font/woff2;base64,AQID">ordinary text</A>;',
    'const a = <><A />{`generator data:application/json,`}</>;',
  ]) {
    assert.deepEqual(policy.findings(source, 'typed-jsx.js'), []);
    assert.equal(policy.strip(source, 'typed-jsx.js').code, source);
  }
  for (const source of [
    'const a: Node = <A>' + uri + '</A>;',
    'const a = <A value="' + encoded + '" />;',
    'const a = <A value="' + encoded.replace('data:', 'data&#58;') + '" />;',
    'const a = <A>{' + JSON.stringify(uri) + '}</A>;',
    'const a = <A>data:application/json,</A>;',
    'const a = <A value="data:application/json" />;',
    'const a = <A>//# sourceMappingURL=data:broken</A>;',
    'const a = <A value="//# sourceMappingURL=data:broken" />;',
    'const a = <A value="unterminated />;',
    'const a = <A>unterminated',
  ]) {
    assert.ok(policy.findings(source, 'typed-jsx.js').length);
    assert.throws(() => policy.strip(source, 'typed-jsx.js'));
  }
});

test('JSX contract denies unavailable or wrong plugin and equal-version different peer identity', () => {
  const acorn = require('./tooling/node_modules/acorn');
  const jsx = require('./tooling/node_modules/acorn-jsx');
  const metadata = require('./tooling/node_modules/acorn-jsx/package.json');
  for (const [factory, peer, manifest] of [
    [null, acorn, metadata],
    [jsx, acorn, { ...metadata, version: '5.3.1' }],
    [jsx, { ...acorn }, metadata],
    [jsx, { ...acorn, Parser: class {} }, metadata],
  ]) {
    assert.throws(() => policy.createLexicalParser(acorn, factory, peer, manifest));
    const denied = policy.createPolicy({
      getParser: () => policy.createLexicalParser(acorn, factory, peer, manifest),
    });
    assert.ok(denied.findings('const clean = 1;', 'clean.js').length);
    assert.throws(() => denied.strip('const clean = 1;', 'clean.js'));
  }
});

test('actual reached JSX fixtures are readonly and clean through the selected complete lexer', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const crypto = require('node:crypto');
  for (const [name, expected] of [
    [
      'VirtualizedListCellRenderer.js.fixture',
      '6e3d8ee84c8a5ef07133661193c685f59bb63bbc2b186d98dfbf751b90c69932',
    ],
    [
      'VirtualizedSectionList.js.fixture',
      '1ff37966838e5805f59c193adc97160a21e522893aa913d31eb035d80abe4328',
    ],
  ]) {
    const file = path.join(__dirname, 'fixtures', name);
    const before = fs.readFileSync(file);
    const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
    assert.equal(hash(before), expected);
    assert.deepEqual(policy.findings(before, 'typed-jsx.js'), []);
    assert.equal(policy.strip(before, 'typed-jsx.js').code, before.toString('utf8'));
    assert.equal(hash(fs.readFileSync(file)), expected);
  }
});

test('strict Hermes distinguishes exact ten Flow generics from real JSX in the same contexts', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const crypto = require('node:crypto');
  const fixtures = require('./fixtures/hermes/exact10.json');
  const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
  for (const [name, expected] of Object.entries(fixtures)) {
    const file = path.join(__dirname, 'fixtures/hermes', name);
    const bytes = fs.readFileSync(file);
    assert.equal(hash(bytes), expected);
    assert.deepEqual(policy.findings(bytes, 'flow.js'), []);
    assert.equal(policy.strip(bytes, 'flow.js').code, bytes.toString('utf8'));
    assert.equal(hash(fs.readFileSync(file)), expected);
  }
  for (const source of [
    'const x = <T/>;',
    'const x = {value: <T/>};',
    'const x = (<T/>);',
    'type F = (<T>(x:T)=>T); const f: F = <T>(x:T):T=>x;',
  ]) {
    assert.deepEqual(policy.findings(source, 'flow-jsx.js'), []);
    assert.equal(policy.strip(source, 'flow-jsx.js').code, source);
  }
  for (const source of [
    'const x = <A>data&#58;application/json,' + encodeURIComponent(JSON.stringify(map)) + '</A>;',
    'type Hidden = ' + JSON.stringify(uri) + ';',
    'type Uncertain = "data:application/json,";',
  ]) {
    assert.ok(policy.findings(source, 'flow-jsx.js').length);
    assert.throws(() => policy.strip(source, 'flow-jsx.js'));
  }
});

test('strict backend rejects partial ASTs, invalid ranges, coverage gaps and wrong provider identity', () => {
  const backend = require('./hermes-backend.cjs');
  const actual = require('./tooling/node_modules/hermes-parser');
  assert.throws(() => backend.requireProviderIdentity({ ...actual }, actual));
  assert.throws(() => backend.requireProviderIdentity(null, actual));
  for (const ast of [
    { type: 'Program', comments: [], body: [] },
    { type: 'Program', tokens: [], comments: [], body: [] },
    { type: 'Program', tokens: [{ range: [0, 1000] }], comments: [], body: [] },
    { type: 'Program', tokens: [{ range: [0, 10] }], comments: [], errors: ['invalid'], body: [] },
  ])
    assert.throws(() => require('./ast-policy.cjs').inspectAst(ast, 'const x=1;', 'hermes'));
});

test('strict provider refuses wrong versions, missing or changed embedded-WASM/runtime assets', async (t) => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const backend = require('./hermes-backend.cjs');
  const pins = require('./hermes-runtime-pins.json');
  const parent = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, 'amble-hermes-denial-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(root)), parent);
    fs.rmSync(root, { recursive: true });
  });
  for (const [name, selected] of Object.entries(pins.packages))
    for (const relative of Object.keys(selected.files)) {
      const file = path.join(root, name, relative);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.copyFileSync(path.join(__dirname, 'tooling/node_modules', name, relative), file);
    }
  backend.verifyRuntimeFiles(root);
  const metadata = path.join(root, 'hermes-parser/package.json');
  const saved = fs.readFileSync(metadata),
    wrong = JSON.parse(saved);
  wrong.version = '0.29.0';
  fs.writeFileSync(metadata, JSON.stringify(wrong));
  assert.throws(() => backend.verifyRuntimeFiles(root), /SOURCE_MAP_PROVIDER_VERSION/);
  fs.writeFileSync(metadata, saved);
  for (const relative of ['dist/HermesParserWASM.js', 'dist/HermesParserDeserializer.js']) {
    const file = path.join(root, 'hermes-parser', relative),
      before = fs.readFileSync(file);
    fs.appendFileSync(file, '\n');
    assert.throws(() => backend.verifyRuntimeFiles(root), /SOURCE_MAP_PROVIDER_ASSET/);
    fs.writeFileSync(file, before);
    fs.unlinkSync(file);
    assert.throws(() => backend.verifyRuntimeFiles(root));
    fs.writeFileSync(file, before);
  }
  backend.verifyRuntimeFiles(root);
});

test('bounded leading header selects exactly one language and rejects spoofed/conflicting authority', () => {
  const { selectHeader, HEADER_LIMIT } = require('./routed-backend.cjs');
  for (const source of [
    '/* @flow */\ncomponent A(){return null;}',
    '\ufeff/* @flow strict */\nconst a=1;',
    '#!/usr/bin/env node\n/*! license */\n/* @flow strict-local */\nconst a=1;',
  ])
    assert.equal(selectHeader(source).language, 'flow');
  for (const source of [
    'const s="@flow";',
    'const x=<A>@flow</A>;',
    '/@flow/;',
    'const x=1;/* @flow */',
    '/* license with @flow inside a sentence */const x=1;',
    '/* @fl\\u006fw */ const x=1;',
  ])
    assert.equal(selectHeader(source).language, 'standard');
  for (const source of [
    '/* @flow */ /* @flow */ const x=1;',
    '/* @flow strict other */ const x=1;',
    '/* @flow',
    ' '.repeat(HEADER_LIMIT + 1) + 'const x=1;',
    '"' + 'a'.repeat(HEADER_LIMIT + 1) + '"',
  ])
    assert.throws(() => selectHeader(source));
});
test('each routed strict grammar consumes the original invalid tail and decodes all policy roles', () => {
  const backend = require('./routed-backend.cjs').loadRoutedBackend();
  for (const header of ['', '/* @flow */\n']) {
    const source =
      header +
      'const a="\\u0064ata:application/json,"; const b=<A v="data&#58;application/json,">text{`value`}</A>;';
    const a = backend.analyze(source);
    assert.equal(a.eof, true);
    assert.equal(a.coveredThrough, source.length);
    assert.ok(a.literals.some((x) => x.value === 'data:application/json,'));
    assert.ok(a.literals.some((x) => x.value === 'text' && !x.javascriptLiteral));
    for (const tail of [
      ' @',
      ' "unterminated',
      ' /*unterminated',
      ' const x=<A>unterminated',
      ' const x=`unterminated',
    ]) {
      assert.throws(() => backend.analyze(source + tail));
      assert.throws(() => policy.strip(source + tail, 'fixture.js'));
    }
    assert.ok(policy.findings(source + 'const hidden=' + JSON.stringify(uri), 'fixture.js').length);
  }
  assert.deepEqual(policy.findings('import {a} from "x"; const x=await a();', 'entry.js'), []);
  assert.deepEqual(
    policy.findings('#!/usr/bin/env node\nconst x=require("x");return x;', 'entry.js'),
    [],
  );
});
test('strict AST shape and proportional finite traversal bounds deny partial/range/comment/value corruption', () => {
  const { inspectAst, nodeLimit } = require('./ast-policy.cjs');
  const source = 'const x=1;',
    program = { type: 'Program', range: [0, source.length], comments: [], body: [] };
  assert.throws(() => inspectAst(program, source, 'hermes'), /SOURCE_MAP_PARSER_COVERAGE/);
  assert.throws(
    () =>
      inspectAst({ ...program, body: [{ type: 'Identifier', range: [0, 999] }] }, source, 'hermes'),
    /SOURCE_MAP_PARSER_RANGE/,
  );
  assert.throws(
    () =>
      inspectAst(
        { ...program, body: [{ type: 'StringLiteral', value: 42, range: [0, 1] }] },
        source,
        'hermes',
      ),
    /SOURCE_MAP_PARSER_VALUE/,
  );
  assert.throws(
    () =>
      inspectAst(
        { ...program, comments: [{ type: 'Block', value: 'wrong', range: [0, 1] }] },
        source,
        'hermes',
      ),
    /SOURCE_MAP_PARSER_COMMENT/,
  );
  const over = {
    type: 'Program',
    range: [0, 1],
    comments: [],
    body: Array.from({ length: nodeLimit(1) + 1 }, () => ({ type: 'Identifier', range: [0, 1] })),
  };
  assert.throws(() => inspectAst(over, 'x', 'hermes'), /SOURCE_MAP_STRUCTURE_LIMIT/);
  assert.ok(nodeLimit(6672240) > 1648831);
  assert.equal(nodeLimit(32 * 1024 ** 2), 16 * 1024 ** 2);
  // The input cap admits current production bundles (34.4MB at v0.1.11) and still
  // refuses anything above the stated bound before any parse or traversal.
  const policy = require('./index.cjs');
  assert.throws(
    () => policy.inspect(Buffer.alloc(64 * 1024 ** 2 + 1), 'bundle.js'),
    /SOURCE_MAP_INPUT_LIMIT/,
  );
});
test('Babel provider identity, unavailable and changed runtime assets fail closed', async (t) => {
  const fs = require('node:fs'),
    os = require('node:os'),
    path = require('node:path');
  const { verifyBabel } = require('./routed-backend.cjs'),
    pins = require('./babel-runtime-pins.json');
  const parent = fs.realpathSync(os.tmpdir()),
    temp = fs.mkdtempSync(path.join(parent, 'amble-babel-denial-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(temp)), parent);
    fs.rmSync(temp, { recursive: true });
  });
  assert.throws(() => verifyBabel(temp));
  for (const relative of Object.keys(pins.packages['@babel/parser'].files)) {
    const file = path.join(temp, '@babel/parser', relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'tooling/node_modules/@babel/parser', relative), file);
  }
  const file = path.join(temp, '@babel/parser/package.json'),
    saved = fs.readFileSync(file),
    wrong = JSON.parse(saved);
  wrong.version = '7.29.7';
  fs.writeFileSync(file, JSON.stringify(wrong));
  assert.throws(() => verifyBabel(temp), /SOURCE_MAP_PROVIDER_VERSION/);
  fs.writeFileSync(file, saved);
  fs.appendFileSync(path.join(temp, '@babel/parser/lib/index.js'), '\n');
  assert.throws(() => verifyBabel(temp), /SOURCE_MAP_PROVIDER_ASSET/);
});

test('directive-only AST roles remain fully covered without a blanket empty-program allowance', () => {
  for (const source of [
    '"use strict";',
    '\ufeff"use strict";',
    '/*! license */\r\n"use strict";\r\n',
    '#!/usr/bin/env node\n"use strict";',
    '/* comment */',
    '// comment\n',
    '',
    ' \n\t',
  ]) {
    assert.deepEqual(policy.findings(source, 'directive.js'), []);
    assert.equal(policy.strip(source, 'directive.js').code, source);
    for (const tail of [' @', ' "unterminated', ' /*unterminated', ' const x=']) {
      assert.ok(policy.findings(source + tail, 'directive.js').length);
      assert.throws(() => policy.strip(source + tail, 'directive.js'));
    }
  }
  const uncertain = 'data:application/json;base64,not-a-map!';
  for (const source of [
    JSON.stringify(uri) + ';',
    JSON.stringify(uncertain) + ';',
    JSON.stringify(uri).replace('data:', '\\u0064ata:') + ';',
    JSON.stringify(uncertain).replace('data:', '\\u0064ata:') + ';',
  ]) {
    assert.ok(policy.findings(source, 'directive.js').length);
    assert.throws(() => policy.strip(source, 'directive.js'));
  }
  const bad = policy.inspect('const x=', 'invalid.js');
  assert.equal(bad.unknown, true);
  assert.equal(bad.analysisFailure.category, 'STRICT_PARSER_REJECTED');
  assert.equal(typeof bad.analysisFailure.reasonCode, 'string');
  assert.ok(Number.isSafeInteger(bad.analysisFailure.pos));
});

test('actual twenty noflow and seventeen leading-line Flow witnesses use their predetermined strict backend', () => {
  const fs = require('node:fs'),
    path = require('node:path'),
    crypto = require('node:crypto');
  const { loadRoutedBackend, selectHeader } = require('./routed-backend.cjs'),
    backend = loadRoutedBackend();
  const manifest = require('./fixtures/headers/manifest.json');
  assert.equal(manifest.length, 37);
  for (const row of manifest) {
    const file = path.join(__dirname, 'fixtures/headers', row.file),
      b = fs.readFileSync(file);
    assert.equal(crypto.createHash('sha256').update(b).digest('hex'), row.sha256);
    assert.equal(selectHeader(b.toString('utf8')).language, row.expectedLanguage);
    const a = backend.analyze(b.toString('utf8'));
    assert.equal(a.language, row.expectedLanguage);
    assert.equal(a.eof, true);
    assert.deepEqual(policy.findings(b, 'header.js'), []);
    assert.equal(policy.strip(b, 'header.js').code, b.toString('utf8'));
  }
  for (const header of [
    '/* @noflow */\n',
    '// @noflow\n',
    '// @flow\n',
    '// @flow strict-local\n',
  ]) {
    const source = header + 'const x=1;';
    assert.deepEqual(policy.findings(source, 'header.js'), []);
    for (const dirty of [
      source + 'const hidden=' + JSON.stringify(uri),
      source + '\n//# sourceMappingURL=data:application/json,',
      header + JSON.stringify(uri) + ';',
    ]) {
      assert.ok(policy.findings(dirty, 'header.js').length);
      assert.throws(() => policy.strip(dirty, 'header.js'));
    }
  }
  for (const source of [
    '// @flow\n/* @noflow */const x=1;',
    '/* @noflow */\n// @flow\nconst x=1;',
    '// @flow unsupported\nconst x=1;',
    '// @flow\n// @flow\nconst x=1;',
  ])
    assert.throws(() => selectHeader(source));
});

test('bounded JSONC accepts only complete data and preserves benign compiler configuration bytes', () => {
  const { parseData } = require('./jsonc-data.cjs');
  for (const source of [
    '\ufeff/* config */ {"compilerOptions":{"sourceMap":true,"inlineSourceMap":true,},"include":["src",],}',
    '{"url":"https://example.test/a//b", "literal":"/* not a comment */"}// trailing comment',
    '[null,true,false,-1.25e+2, {"safe":"\\u0061",},]',
    '{"__proto__":{"safe":true}}',
  ]) {
    const parsed = parseData(source);
    assert.equal(parsed.eof, true);
    assert.equal(parsed.coveredThrough, source.length);
    assert.deepEqual(policy.findings(source, 'config.json'), []);
    assert.equal(policy.strip(source, 'config.json').code, source);
  }
  for (const source of [
    '',
    '// comment only',
    '/* unterminated',
    '{"x":1',
    '{"x":1} true',
    '{x:1}',
    "{'x':1}",
    '{"x":undefined}',
    '{"x":NaN}',
    '{"x":()=>1}',
    '{"x":new Date()}',
    '{"x":/regex/}',
    '[1,,2]',
    'true,',
    '+1',
    '01',
    '1.',
    '1e',
    '.1',
    '"bad\tstring"',
    '"\\u00zz"',
    '{"x":1,"\\u0078":2}',
    '/* nested /* */ */ {}',
  ]) {
    assert.throws(() => parseData(source), /SOURCE_MAP_DATA_/);
    assert.ok(policy.findings(source, 'config.json').length);
    assert.throws(() => policy.strip(source, 'config.json'));
  }
  assert.throws(() => parseData('['.repeat(66) + '0' + ']'.repeat(66)), /STRUCTURE_LIMIT/);
  assert.throws(() => parseData('[' + '0,'.repeat(100000) + '0]'), /STRUCTURE_LIMIT/);
  assert.throws(() => parseData(' '.repeat(32 * 1024 ** 2 + 1)), /DATA_LIMIT/);
});

test('JSONC retains decoded indexed, escaped, embedded and uncertain map denials including comments', () => {
  for (const source of [
    '/* map */ {"version":3,"sections":[],}',
    '{"\\u0076ersion":3,"\\u0073ources":[],"\\u006dappings":"",}',
    '{"\\u0076ersion":3,"\\u0073ections":[],}',
    '{"nested":' + JSON.stringify(uri) + ',}',
    '/* ' + uri + ' */ {"ordinary":true}',
    '// # sourceMappingURL=' + uri + '\n{"ordinary":true}',
    '{"nested":"data:application/json,",}',
    '{"nested":"data:application/source-map+json;base64",}',
    '/* {"version":3,"sections":[]} */ {"ordinary":true}',
    '/* {"version":3,"sections": */ {"ordinary":true}',
  ]) {
    assert.ok(policy.findings(source, 'config.json').length);
    assert.throws(() => policy.strip(source, 'config.json'));
  }
});

test('all nineteen hash-bound actual495 JSONC originals remain byte-exact and clean', () => {
  const fs = require('node:fs'),
    path = require('node:path'),
    crypto = require('node:crypto');
  const manifest = require('./fixtures/jsonc/manifest.json');
  assert.equal(manifest.rows.length, 19);
  for (const row of manifest.rows) {
    const file = path.join(__dirname, 'fixtures/jsonc', row.file),
      bytes = fs.readFileSync(file);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), row.sha256);
    assert.deepEqual(policy.findings(bytes, row.name), []);
    assert.equal(policy.strip(bytes, row.name).code, bytes.toString('utf8'));
    assert.ok(fs.readFileSync(file).equals(bytes));
  }
});
