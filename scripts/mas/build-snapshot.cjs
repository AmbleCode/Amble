'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { assert } = require('./policy.cjs');
const { nativeStorage, external } = require('./native-paths.cjs');
const { verifySnapshot } = require('./prepared-inputs.cjs');
const { assertCleanEnvironment, installWorkspaceSelection } = require('./selection.cjs');
const { installModuleBoundary } = require('./module-boundary.cjs');

async function main(args) {
  nativeStorage();
  assertCleanEnvironment(process.env);
  const [target, snapshot, hash] = args;
  assert(
    args.length === 3 && ['mas-dev', 'mas'].includes(target),
    'MAS_BUILD_SNAPSHOT_ARGUMENTS_INVALID',
  );
  external(snapshot);
  const state = verifySnapshot(snapshot, hash);
  assert(
    path.resolve(__dirname, '../..') === state.workspace,
    'MAS_RUN_TOOL_FROM_SNAPSHOT_REQUIRED',
  );
  const projectDir = path.join(state.workspace, 'app/packages/desktop');
  const provider = createRequire(path.join(projectDir, 'package.json'));
  const runDirectory = fs.mkdtempSync(path.join(snapshot, 'work', `${target}-`));
  process.env.AMBLE_MAS_SNAPSHOT_SHA256 = hash;
  process.env.AMBLE_MAS_RUN_DIRECTORY = runDirectory;
  process.env.AMBLE_BUILD_OUTPUT = path.join(runDirectory, 'output');
  process.env.USE_HARD_LINKS = 'false';
  const boundary = installModuleBoundary(state);
  let hooks, workspacePolicy;
  try {
    workspacePolicy = installWorkspaceSelection(provider, state);
    hooks = require('./hooks.cjs');
    const { build, Platform, Arch } = provider('electron-builder');
    await build({
      projectDir,
      config: path.join(projectDir, 'electron-builder.mas.cjs'),
      targets: Platform.MAC.createTarget(
        [target],
        state.manifest.arch === 'arm64' ? Arch.arm64 : Arch.x64,
      ),
      publish: 'never',
    });
  } finally {
    hooks?.dispose();
    workspacePolicy?.restore();
    boundary.deregister();
    const final = verifySnapshot(snapshot, hash);
    assert(
      final.identitiesSha256 === state.identitiesSha256,
      'MAS_PREPARED_INPUT_IDENTITY_CHANGED',
    );
  }
}

module.exports = { main };
if (require.main === module)
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
