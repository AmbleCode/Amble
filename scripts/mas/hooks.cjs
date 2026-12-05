'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const { execFileSync } = require('node:child_process');
const { assert } = require('./policy.cjs');
const { buildPreflight, desktop, selectionBinding, repository } = require('./preflight.cjs');
const { auditPayload } = require('./audit-payload.cjs');
const { prepareSigningCopies } = require('./output-permissions.cjs');
const { contained, real } = require('./physical-inputs.cjs');
const { verifySnapshot } = require('./prepared-inputs.cjs');
const {
  installCollectorObservation,
  observeExtraction,
  writeSelection,
  selectionRecord,
  verifyRecordedSelection,
  assertSameSelection,
  assertLoadedModules,
} = require('./selection.cjs');
const desktopRequire = createRequire(path.join(desktop, 'package.json'));
const prepared = new Map();

function applicationPath(context) {
  const name = context.packager?.appInfo?.productFilename;
  assert(
    typeof name === 'string' && name.length > 0 && path.basename(name) === name,
    'MAS_PRODUCT_NAME_INVALID',
  );
  return path.join(context.appOutDir, `${name}.app`);
}

async function beforePack(context) {
  const result = buildPreflight(context);
  const state = result.snapshot;
  const runDirectory = process.env.AMBLE_MAS_RUN_DIRECTORY ?? process.env.LYRE_MAS_RUN_DIRECTORY;
  assert(
    typeof runDirectory === 'string' &&
      contained(path.join(state.snapshot, 'work'), runDirectory) &&
      runDirectory !== path.join(state.snapshot, 'work'),
    'MAS_RUN_DIRECTORY_INVALID',
  );
  real(runDirectory);
  const selected = {
    target: result.target,
    arch: result.arch,
    app: applicationPath(context),
    state,
    runDirectory,
    record: { donorCalls: 0, donors: [] },
  };
  assert(!prepared.has(context.packager), 'MAS_MULTIPLE_PACKAGING_CONTEXTS_DENIED');
  selected.observation = installCollectorObservation(context, state, selected.record);
  prepared.set(context.packager, selected);
  try {
    const integrity = desktopRequire('./scripts/check-server-dist-integrity.cjs');
    integrity.verifyImageDecoderRuntime();
    desktopRequire(
      '../server/src/server/speech/providers/local/sherpa/native-runtime/check-package.cjs',
    ).verifyPreparedSpeechTarget(integrity.resolveDist([]), 'darwin', result.arch);
    // Frozen inputs remain physical and read-only. The existing protection owner
    // legitimately transforms copies in the separate writable output workspace.
    const protection = desktopRequire('./scripts/source-protection/index.cjs');
    const { createSourceInclusion } = desktopRequire(
      './scripts/source-protection/file-filters.cjs',
    );
    const staged = await protection.prepareProtectedSources({
      desktop,
      include: createSourceInclusion(context),
      stage: path.join(runDirectory, 'source-protection'),
    });
    protection.configureProtectedSources(context.packager.config, staged);
    await protection.configureSourceMapCleanup(context, staged, { provider: desktopRequire });
    unchanged(selected);
    console.log(
      `Amble Store ${result.target} inputs prepared; native execution qualification remains separate.`,
    );
  } catch (error) {
    selected.observation.restore();
    prepared.delete(context.packager);
    throw error;
  }
}

function unchanged(selected) {
  const actual = verifySnapshot(selected.state.snapshot, selected.state.manifestSha256);
  assert(
    actual.identitiesSha256 === selected.state.identitiesSha256,
    'MAS_PREPARED_INPUT_IDENTITY_CHANGED',
  );
  assertLoadedModules(selected.state);
}

async function afterExtract(context) {
  const selected = prepared.get(context.packager);
  assert(selected, 'MAS_PREFLIGHT_NOT_RUN');
  await observeExtraction(context, selected.state, selected.record);
}

async function afterPack(context) {
  const app = applicationPath(context);
  const selected = prepared.get(context.packager);
  assert(selected, 'MAS_PREFLIGHT_NOT_RUN');
  unchanged(selected);
  prepareSigningCopies(app, selected.runDirectory);
  desktopRequire('./scripts/mac-permissions.cjs').applyMacPermissionDescriptions(app);
  await auditPayload(app);
  unchanged(selected);
}

async function afterSign(context) {
  const app = applicationPath(context);
  const selected = prepared.get(context.packager);
  assert(selected, 'MAS_PREFLIGHT_NOT_RUN');
  await auditPayload(app, {
    signed: true,
    development: selected.target === 'mas-dev',
    teamId: process.env.AMBLE_MAS_TEAM_ID ?? process.env.LYRE_MAS_TEAM_ID,
  });
  unchanged(selected);
}

async function afterAllArtifactBuild(result) {
  assert(prepared.size > 0, 'MAS_PREFLIGHT_NOT_RUN');
  try {
    for (const selected of prepared.values()) {
      const app = selected.app;
      unchanged(selected);
      await auditPayload(app, {
        signed: true,
        development: selected.target === 'mas-dev',
        teamId: process.env.AMBLE_MAS_TEAM_ID ?? process.env.LYRE_MAS_TEAM_ID,
      });
      if (selected.target === 'mas') {
        const binding = selectionBinding(repository);
        const prior = verifyRecordedSelection(
          selected.state,
          binding.selectionFile,
          binding.selectionSha256,
        );
        assertSameSelection(
          prior,
          selectionRecord(selected.state, selected.record, 'distribution-observed'),
        );
        const artifacts = result.artifactPaths.filter((file) => file.endsWith('.pkg'));
        assert(
          artifacts.length > 0 && artifacts.every((file) => fs.lstatSync(file).isFile()),
          'MAS_SIGNED_PACKAGE_MISSING',
        );
        for (const artifact of artifacts) {
          const output = execFileSync('/usr/sbin/pkgutil', ['--check-signature', artifact], {
            encoding: 'utf8',
          });
          assert(
            output.includes(`(${process.env.AMBLE_MAS_TEAM_ID ?? process.env.LYRE_MAS_TEAM_ID})`) &&
              /signed by a certificate trusted/i.test(output),
            'MAS_INSTALLER_SIGNATURE_INVALID',
          );
        }
      }
      unchanged(selected);
      const proof = writeSelection(
        selected.state,
        selected.record,
        selected.target === 'mas-dev' ? 'packaged-mas-dev' : 'packaged-mas',
        selected.runDirectory,
      );
      console.log(
        JSON.stringify({
          status: 'packaged-input-selection-observed',
          selection: proof.file,
          sha256: proof.sha256,
          inputsSha256: proof.inputsSha256,
        }),
      );
    }
  } finally {
    dispose();
  }
  // No additional artifacts, publication or upload is requested by this hook.
  return [];
}

function dispose() {
  for (const selected of prepared.values()) selected.observation.restore();
  prepared.clear();
}

module.exports = {
  beforePack,
  afterExtract,
  afterPack,
  afterSign,
  afterAllArtifactBuild,
  applicationPath,
  dispose,
};
