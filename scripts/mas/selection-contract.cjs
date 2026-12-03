'use strict';

const path = require('node:path');
const { assert, sha256 } = require('./policy.cjs');
const { readPhysical } = require('./physical-inputs.cjs');
const { external } = require('./native-paths.cjs');

function toolingDigest(state) {
  const files = state.manifest.inventory.filter(
    (entry) =>
      entry.kind === 'file' &&
      (entry.path === 'app/packages/desktop/electron-builder.mas.cjs' ||
        (entry.path.startsWith('scripts/mas/') &&
          /\.(?:cjs|json)$/.test(entry.path) &&
          !entry.path.endsWith('.node-test.cjs') &&
          !entry.path.endsWith('/native-selection-acceptance.json'))),
  );
  assert(files.length > 0, 'MAS_SELECTION_TOOLING_INVENTORY_REQUIRED');
  return sha256(JSON.stringify(files));
}

function assertNativeSelectionAccepted(state, selected, evidenceFile) {
  const policy = JSON.parse(
    readPhysical(path.join(state.workspace, 'scripts/mas/native-selection-acceptance.json')).bytes,
  );
  assert(
    policy.schemaVersion === 1 && Array.isArray(policy.acceptances),
    'MAS_NATIVE_SELECTION_ACCEPTANCE_INVALID',
  );
  const accepted = policy.acceptances.find(
    (entry) =>
      entry.platform === 'darwin' &&
      entry.arch === state.manifest.arch &&
      entry.toolingSha256 === toolingDigest(state) &&
      JSON.stringify(entry.builder) === JSON.stringify(state.manifest.builder) &&
      entry.runtimeArchiveSha256 === selected.runtimeArchiveSha256 &&
      entry.runtimeMembersSha256 === selected.runtimeMembersSha256 &&
      /^[a-f0-9]{64}$/.test(entry.evidenceSha256 ?? ''),
  );
  // Only a deliberate source review can enroll a real native observation.
  // Empty policy is intentional until the first actual builder probe is reviewed.
  assert(accepted, 'MAS_NATIVE_SELECTION_NOT_ACCEPTED');
  assert(
    typeof evidenceFile === 'string' && path.isAbsolute(evidenceFile),
    'MAS_NATIVE_SELECTION_ACCEPTED_EVIDENCE_REQUIRED',
  );
  external(evidenceFile);
  const bytes = readPhysical(evidenceFile).bytes;
  assert(
    sha256(bytes) === accepted.evidenceSha256,
    'MAS_NATIVE_SELECTION_ACCEPTED_EVIDENCE_MISMATCH',
  );
  const proof = JSON.parse(bytes);
  assert(
    proof.schemaVersion === 1 &&
      ['selection-probe', 'packaged-mas-dev'].includes(proof.kind) &&
      proof.platform === accepted.platform &&
      proof.arch === accepted.arch &&
      proof.toolingSha256 === accepted.toolingSha256 &&
      JSON.stringify(proof.builder) === JSON.stringify(accepted.builder) &&
      proof.runtimeArchiveSha256 === accepted.runtimeArchiveSha256 &&
      proof.runtimeMembersSha256 === accepted.runtimeMembersSha256 &&
      proof.donorCalls > 0 &&
      Array.isArray(proof.donors) &&
      proof.donors.length > 0,
    'MAS_NATIVE_SELECTION_ACCEPTED_EVIDENCE_INVALID',
  );
}

module.exports = { toolingDigest, assertNativeSelectionAccepted };
