'use strict';

const path = require('node:path');
const { registerHooks } = require('node:module');
const { fileURLToPath } = require('node:url');
const { assert, sha256 } = require('./policy.cjs');
const { contained, readPhysical } = require('./physical-inputs.cjs');

function installModuleBoundary(state) {
  assert(typeof registerHooks === 'function', 'MAS_BUILD_NODE_MODULE_HOOKS_REQUIRED');
  const inventory = new Map(state.manifest.inventory.map((entry) => [entry.path, entry]));
  function inspect(url, loading = false) {
    if (url.startsWith('node:')) return;
    assert(url.startsWith('file:'), 'MAS_BUILD_MODULE_SCHEME_DENIED');
    const file = fileURLToPath(url);
    assert(contained(state.workspace, file), 'MAS_BUILD_MODULE_OUTSIDE_SNAPSHOT');
    const local = path.relative(state.workspace, file).split(path.sep).join('/');
    const expected = inventory.get(local);
    assert(expected?.kind === 'file', 'MAS_BUILD_MODULE_NOT_IN_INVENTORY');
    if (loading) {
      const actual = readPhysical(file);
      assert(
        actual.info.nlink === 1n &&
          expected.sha256 === sha256(actual.bytes) &&
          expected.mode === Number(actual.info.mode & 0o777n),
        'MAS_BUILD_MODULE_BYTES_CHANGED',
      );
    }
  }
  // Node's synchronous hooks cover require and ESM import in this process.
  // Register before importing any installed builder or transformation module.
  return registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      inspect(result.url);
      return result;
    },
    load(url, context, nextLoad) {
      inspect(url, true);
      return nextLoad(url, context);
    },
  });
}

module.exports = { installModuleBoundary };
