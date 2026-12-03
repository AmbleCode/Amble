'use strict';

const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { sourcePreflight, repository, desktop } = require('./preflight.cjs');
const { assert } = require('./policy.cjs');
const { nativeStorage, external } = require('./native-paths.cjs');
const { verifySnapshot } = require('./prepared-inputs.cjs');
const { assertCleanEnvironment } = require('./selection.cjs');

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell: false });
  if (result.error) throw result.error;
  assert(result.status === 0, 'MAS_CHILD_COMMAND_FAILED');
}

function main(args) {
  nativeStorage();
  assertCleanEnvironment(process.env);
  const [target, arch = process.arch, snapshot, hash] = args;
  assert(['arm64', 'x64'].includes(arch), 'MAS_ARCHITECTURE_UNQUALIFIED');
  if (target === 'prepare-source') {
    assert(args.length <= 2, 'MAS_USAGE: build.cjs prepare-source arm64|x64');
    sourcePreflight();
    external(repository);
    const app = path.join(repository, 'app');
    run('npm', ['run', 'build:app-deps:clean'], app);
    run(process.execPath, ['scripts/export-desktop.mjs', '--max-workers', '2'], app);
    run('npm', ['run', 'build:server:clean'], app);
    run('npm', ['run', 'build:main', '--workspace=@getpaseo/desktop'], app);
    run(process.execPath, ['scripts/build-mas-bookmarks.mjs', arch], desktop);
    return;
  }
  assert(
    args.length === 4 && ['mas-dev', 'mas'].includes(target),
    'MAS_USAGE: build.cjs mas-dev|mas arm64|x64 PREPARED_SNAPSHOT MANIFEST_SHA256',
  );
  external(snapshot);
  const state = verifySnapshot(snapshot, hash);
  assert(state.manifest.arch === arch, 'MAS_SNAPSHOT_ARCHITECTURE_MISMATCH');
  try {
    // No compilation/install/config CLI or cache lookup over a frozen candidate.
    run(
      process.execPath,
      [path.join(state.workspace, 'scripts/mas/build-snapshot.cjs'), target, snapshot, hash],
      path.join(state.workspace, 'app/packages/desktop'),
    );
  } finally {
    const final = verifySnapshot(snapshot, hash);
    assert(
      final.identitiesSha256 === state.identitiesSha256,
      'MAS_PREPARED_INPUT_IDENTITY_CHANGED',
    );
  }
}

module.exports = { main };
if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
