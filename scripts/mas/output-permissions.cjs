'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { assert } = require('./policy.cjs');
const { contained, real } = require('./physical-inputs.cjs');

function prepareSigningCopies(app, outputRoot) {
  assert(
    typeof outputRoot === 'string' && app !== outputRoot && contained(outputRoot, app),
    'MAS_OUTPUT_SIGNING_SCOPE_INVALID',
  );
  real(outputRoot);
  real(app);
  function walk(directory) {
    for (const name of fs.readdirSync(directory)) {
      const file = path.join(directory, name),
        info = fs.lstatSync(file);
      if (info.isSymbolicLink()) {
        assert(contained(app, fs.realpathSync(file)), 'MAS_OUTPUT_SIGNING_LINK_ESCAPE');
      } else if (info.isDirectory()) walk(file);
      else {
        assert(info.isFile() && info.nlink === 1, 'MAS_OUTPUT_SIGNING_FILE_ALIAS');
        // Sealing input donors must not prevent codesign from writing its output
        // copies. Preserve execute bits and never chmod an input or a link target.
        fs.chmodSync(file, (info.mode & 0o777) | 0o200);
      }
    }
  }
  walk(app);
}

module.exports = { prepareSigningCopies };
