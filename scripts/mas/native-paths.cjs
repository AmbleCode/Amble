'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { assert } = require('./policy.cjs');
const { real } = require('./physical-inputs.cjs');
const externalRoot = '/Volumes/New Volume/AmbleBuilds';

function external(file) {
  assert(typeof file === 'string' && path.isAbsolute(file), 'MAS_EXTERNAL_PATH_REQUIRED');
  const local = path.relative(externalRoot, file);
  assert(
    local && local !== '..' && !local.startsWith(`..${path.sep}`) && !path.isAbsolute(local),
    'MAS_EXTERNAL_PATH_REQUIRED',
  );
  let existing = file;
  while (!fs.existsSync(existing)) {
    const parent = path.dirname(existing);
    assert(parent !== existing, 'MAS_EXTERNAL_PATH_REQUIRED');
    existing = parent;
  }
  real(existing);
}

function nativeStorage() {
  assert(
    process.platform === 'darwin' && !process.versions.electron,
    'MAS_NATIVE_NODE_HOST_REQUIRED',
  );
  assert(process.execArgv.length === 0, 'MAS_AMBIENT_NODE_FLAGS_DENIED');
  for (const key of [
    'AMBLE_BUILD_OUTPUT',
    'TMPDIR',
    'ELECTRON_CACHE',
    'ELECTRON_BUILDER_CACHE',
    'npm_config_cache',
  ])
    external(process.env[key]);
  execFileSync('/Users/robinson/.local/bin/amble-build', ['check'], { stdio: 'pipe' });
}

module.exports = { externalRoot, external, nativeStorage };
