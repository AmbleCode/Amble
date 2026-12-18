import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { findMissingImports } = require('./packaged-import-check.cjs');
const ts = require('../../app/node_modules/typescript');

function archiveOf(files) {
  return {
    listPackage: () => Object.keys(files).map((name) => `/${name}`),
    extractFile: (_archive, name) => Buffer.from(files[name.split(path.sep).join('/')]),
  };
}

const dist = 'node_modules/@getpaseo/server/dist/server';
const missingImport = "import './data.mjs';";

test('reports app code whose import was left out of the package', () => {
  const name = `${dist}/features/thing.js`;
  assert.deepEqual(findMissingImports('app.asar', archiveOf({ [name]: missingImport }), ts), [
    { from: name, specifier: './data.mjs' },
  ]);
});

test('skips library skill scripts, which import files the person creates', () => {
  const name = `${dist}/skill-library/system-atlas/assets/build.mjs`;
  assert.deepEqual(findMissingImports('app.asar', archiveOf({ [name]: missingImport }), ts), []);
});
