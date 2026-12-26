'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const edition = Object.freeze({
  schemaVersion: 1,
  edition: 'mac-app-store-host',
  localAgents: true,
});
const requiredChecks = Object.freeze([
  'sandboxEnforced',
  'localAgentReadEdit',
  'localAgentApprovalDenial',
  'projectAccessDenial',
  'bookmarkRestart',
  'childProjectAccess',
  'quitStopsChildren',
  'pairedPreview',
  'reconnection',
  'revocation',
  'signatures',
  'payloadAudit',
  'supportedProviderCatalog',
]);
const mainEntitlements = Object.freeze([
  'com.apple.security.app-sandbox',
  'com.apple.security.network.client',
  'com.apple.security.network.server',
  'com.apple.security.files.user-selected.read-write',
  'com.apple.security.files.bookmarks.app-scope',
  'com.apple.security.device.audio-input',
  'com.apple.security.cs.allow-jit',
]);
const childEntitlements = Object.freeze([
  'com.apple.security.app-sandbox',
  'com.apple.security.inherit',
  'com.apple.security.cs.allow-jit',
]);

// Preserve dependency SDKs, the in-process agent and daemon. Omit delivery data,
// unqualified CLI binaries and platform helpers, not whole agent implementations.
const filePatterns = Object.freeze([
  'dist/**/*',
  '!dist/development-tools-*/**',
  '!dist/native-*/**',
  '!dist/mas-host/**',
  '!dist/features/providers/provider-install/assets/**',
  '!dist/omniroute-runtime-source.json',
  '!node_modules/sherpa-onnx-*/**',
  '!node_modules/@anthropic-ai/claude-agent-sdk-*/**',
  '!node_modules/@getpaseo/**/features/providers/provider-install/assets/**',
  '!node_modules/node-pty/prebuilds/{linux-*,win32-*}/**',
  '!node_modules/onnxruntime-node/bin/napi-v*/{linux,win32}/**',
  '!node_modules/@anthropic-ai/claude-agent-sdk/vendor/{ripgrep,tree-sitter-bash}/*-{linux,win32}/**',
  '!node_modules/@getpaseo/**/server/web-ui/**',
  '!node_modules/@getpaseo/server/dist/server/builtin-plugins/**',
  '!**/*.map',
  '!**/*.d.ts',
  '!**/*.d.mts',
  '!**/*.d.cts',
  '!**/*.tsbuildinfo',
  '!**/.env*',
  '!**/{.lyre,.claude,.codex,.agents}/**',
  '!**/*.{test,spec}.*',
  '!dist/**/*.e2e.*',
  '!**/{bench,benchmark,benchmarks,test,tests,__tests__,__fixtures__,examples,coverage}/**/*',
  '!node_modules/**/{README*,CHANGELOG*,HISTORY*,CONTRIBUTING*}',
  '!**/{AGENTS.md,Design.md}',
  '!node_modules/@getpaseo/*/src/**',
  '!node_modules/@getpaseo/*/scripts/**',
  '!**/node_modules/@getpaseo/*/codegen/**',
  '!node_modules/@getpaseo/**/*.{ts,tsx,mts,cts}',
  '!node_modules/@img/sharp-*musl-*/**',
  '!node_modules/@getpaseo/**/{.wrangler,.dev,.vercel,.expo,.eas,.tasks,.debug,test-results,user-data}/**',
  // Runtime chat data at a package root only: `features/conversations` is source.
  '!node_modules/@getpaseo/*/conversations/**',
  '!node_modules/@getpaseo/**/{cf.json,wrangler.toml,cli-client-id,CLAUDE.md,USAGE.md}',
  '!node_modules/@getpaseo/**/*.node-test.*',
  '!node_modules/@getpaseo/**/tsconfig*.json',
  '!node_modules/@getpaseo/**/test-support/**',
  '!node_modules/@getpaseo/**/test-fixtures/**',
  '!**/node_modules/@getpaseo/**/native/**/*.{m,mm,c,cc,cpp,h,hpp}',
  '!node_modules/@getpaseo/**/{vitest,playwright}.config.*',
  '!node_modules/@getpaseo/server/dist/scripts/dev-runner.js',
  '!node_modules/@getpaseo/server/dist/server/features/pairing/client-identity/testing.js',
  '!node_modules/@getpaseo/server/dist/server/server/agent/providers/claude/test-rewind-claude-sdk.js',
  '!node_modules/@getpaseo/server/dist/server/server/agent/providers/opencode/test-server-manager.js',
  '!node_modules/@getpaseo/server/dist/server/server/agent/rewind/test-rewind-session.js',
  // Build-host binaries for other OSes must not ride along in workspace dist.
  '!**/*.{exe,dll,msi,msix,appx,deb,rpm,dmg,pkg}',
]);
const unpackPatterns = Object.freeze([
  'dist/daemon/node-entrypoint-runner.js',
  'node_modules/@esbuild/*/**',
  'node_modules/@img/sharp-*/**',
  'node_modules/@img/sharp-libvips-*/**',
  'node_modules/@getpaseo/server/dist/**/server/speech/providers/local/sherpa/native-runtime/**',
  'node_modules/onnxruntime-node/bin/**',
  'node_modules/node-pty/**',
  'node_modules/fsevents/**',
  'node_modules/iconv-corefoundation/**',
  'node_modules/@getpaseo/server/dist/server/features/file-previews/image-input/native/**/*',
  'node_modules/@getpaseo/server/dist/server/utils/native/**/*',
  'node_modules/@getpaseo/server/dist/server/terminal/shell-integration/**/*',
]);

function assert(value, code) {
  if (!value) throw new Error(code);
}
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const normalized = (name) => name.replaceAll('\\', '/').replace(/^\/+/, '');

function assertEdition(value) {
  assert(
    value &&
      JSON.stringify(Object.keys(value).sort()) === JSON.stringify(Object.keys(edition).sort()) &&
      Object.entries(edition).every(([key, expected]) => value[key] === expected),
    'MAS_EDITION_MARKER_INVALID',
  );
}

function assertEntitlements(xml, expected) {
  const content = xml.replace(/<!--[\s\S]*?-->/g, '');
  const pairs = [...content.matchAll(/<key>\s*([^<]+)\s*<\/key>\s*<true\s*\/>/g)].map(
    (entry) => entry[1],
  );
  const keys = [...content.matchAll(/<key>\s*([^<]+)\s*<\/key>/g)].map((entry) => entry[1]);
  assert(
    keys.length === expected.length &&
      pairs.length === expected.length &&
      new Set(keys).size === keys.length &&
      expected.every((key) => pairs.includes(key)),
    'MAS_ENTITLEMENTS_INVALID',
  );
}

function forbiddenPath(name) {
  const value = normalized(name);
  if (value === 'Contents/embedded.provisionprofile') return false;
  return (
    /(?:^|\/)(?:native-virtual-display|native-screen-guard|native-desktop-input|native-privacy-curtain|native-desktop-audio|native-vdd|development-tools(?:-[^/]+)?)(?:\/|$)/i.test(
      value,
    ) ||
    /^(?:Contents\/Resources\/)?(?:fastlane|vscodium|omniroute)(?:\/|$)/i.test(value) ||
    /(?:^|\/)(?:amble-virtual-display|amble-screen-guard|amble-input|amble-curtain|amble-audio|omniroute-runtime-source\.json|app-update\.yml|dev-app-update\.yml)(?:$|\/)/i.test(
      value,
    ) ||
    /(?:^|\/)features\/provider-install\/assets\//i.test(value) ||
    /(?:^|\/)@anthropic-ai\/claude-agent-sdk-[^/]+\//i.test(value) ||
    /\.(?:exe|dll|msi|msix|appx|deb|rpm|dmg|pkg|provisionprofile|mobileprovision)$/i.test(value) ||
    /(?:^|\/)(?:install|uninstall|setup)(?:[-.][^/]*)?\.(?:sh|command|ps1|cmd|bat)$/i.test(value)
  );
}

// These literal private display/input symbols are denied even in renamed payloads.
// This targeted scan is not a general proof of absence of private APIs or downloads.
function forbiddenCode(bytes) {
  const value = bytes.toString('latin1');
  return ['CGVirtualDisplay', 'CGSNewConnection', 'CGEventPost', 'IOHIDPostEvent'].filter(
    (symbol) => value.includes(symbol),
  );
}

function realDirectory(directory) {
  assert(
    path.isAbsolute(directory) &&
      fs.lstatSync(directory).isDirectory() &&
      !fs.lstatSync(directory).isSymbolicLink() &&
      fs.realpathSync(directory) === path.resolve(directory),
    'MAS_REAL_DIRECTORY_REQUIRED',
  );
  return directory;
}

function fileInventory(root, inputs) {
  const entries = [];
  const seen = new Set();
  function visit(name) {
    const local = normalized(name);
    assert(
      !path.isAbsolute(name) &&
        !local.includes(':') &&
        local &&
        !local.split('/').some((part) => part === '..' || part === '.' || !part),
      'MAS_INPUT_PATH_INVALID',
    );
    const full = path.join(root, local);
    const info = fs.lstatSync(full);
    assert(
      !info.isSymbolicLink() && fs.realpathSync(full) === path.resolve(full),
      'MAS_INPUT_LINK_DENIED',
    );
    if (info.isDirectory()) {
      for (const child of fs.readdirSync(full).sort()) visit(`${local}/${child}`);
    } else {
      assert(info.isFile(), 'MAS_INPUT_TYPE_DENIED');
      if (!seen.has(local)) {
        entries.push({ path: local, sha256: sha256(fs.readFileSync(full)) });
        seen.add(local);
      }
    }
  }
  for (const input of inputs) visit(input);
  return entries.sort((left, right) => left.path.localeCompare(right.path, 'en'));
}

// This is only a source inventory. It does not identify which installed
// dependency/native donor bytes or Electron MAS archive the builder consumes.
function sourceQualificationInputs(root) {
  const packages = [
    'desktop',
    'server',
    'cli',
    'client',
    'protocol',
    'relay',
    'highlight',
    'plugin',
    'app',
  ];
  return fileInventory(root, [
    ...packages.flatMap((name) => [
      `app/packages/${name}/dist`,
      `app/packages/${name}/package.json`,
    ]),
    'app/package.json',
    'app/package-lock.json',
    'package.json',
    'pnpm-lock.yaml',
    'app/packages/desktop/electron-builder.mas.cjs',
    'app/packages/desktop/build/entitlements.mas.plist',
    'app/packages/desktop/build/entitlements.mas.inherit.plist',
    'scripts/mas',
    'app/packages/desktop/scripts/source-protection',
    'app/packages/desktop/scripts/mac-permissions.cjs',
    'app/packages/desktop/scripts/check-server-dist-integrity.cjs',
    'scripts/lib',
    'scripts/audit-foundation-macos-payload.mjs',
    'scripts/audit-release-payload.mjs',
    'legal/native-speech-review.json',
    'app/packages/app/assets/legal',
  ]);
}

const distributionInputBinding = Object.freeze({
  status: 'unqualified',
  code: 'MAS_DONOR_SELECTION_UNQUALIFIED',
});

function qualificationInputs(root, binding) {
  assert(
    binding?.snapshotSha256 && binding?.selectionFile && binding?.selectionSha256,
    distributionInputBinding.code,
  );
  const { locateSnapshot, verifySnapshot } = require('./prepared-inputs.cjs');
  const state = verifySnapshot(locateSnapshot(root), binding.snapshotSha256);
  const selection = require('./selection.cjs').verifyRecordedSelection(
    state,
    binding.selectionFile,
    binding.selectionSha256,
  );
  return {
    schemaVersion: 2,
    inputsSha256: state.inputsSha256,
    snapshotSha256: state.manifestSha256,
    selectionSha256: sha256(JSON.stringify(selection)),
    inventory: state.manifest.inventory,
    runtime: state.manifest.runtimeInventory,
    materializations: state.manifest.materializations,
    node: state.manifest.node,
    builder: state.manifest.builder,
  };
}

function assertQualification(receipt, { arch, electronVersion, builderVersion, inputsSha256 }) {
  assert(
    receipt?.schemaVersion === 1 &&
      receipt.edition === edition.edition &&
      receipt.platform === 'darwin' &&
      receipt.arch === arch &&
      receipt.electronVersion === electronVersion &&
      receipt.builderVersion === builderVersion &&
      receipt.inputsSha256 === inputsSha256,
    'MAS_QUALIFICATION_INPUT_MISMATCH',
  );
  assert(
    requiredChecks.every((name) => receipt.checks?.[name] === true),
    'MAS_NATIVE_QUALIFICATION_REQUIRED',
  );
  assert(
    Array.isArray(receipt.localAgents) &&
      receipt.localAgents.some(
        (agent) =>
          agent &&
          typeof agent.provider === 'string' &&
          agent.provider.length > 0 &&
          ['in-process', 'bundled-signed'].includes(agent.execution) &&
          agent.toolsExecuteOn === 'this-mac',
      ),
    'MAS_LOCAL_AGENT_PROOF_REQUIRED',
  );
  assert(
    Array.isArray(receipt.evidence) &&
      receipt.evidence.length > 0 &&
      receipt.evidence.every(
        (entry) =>
          typeof entry.path === 'string' &&
          path.isAbsolute(entry.path) &&
          /^[a-f0-9]{64}$/.test(entry.sha256),
      ),
    'MAS_QUALIFICATION_EVIDENCE_REQUIRED',
  );
  return receipt;
}

module.exports = {
  edition,
  requiredChecks,
  mainEntitlements,
  childEntitlements,
  filePatterns,
  unpackPatterns,
  assert,
  sha256,
  normalized,
  assertEdition,
  assertEntitlements,
  forbiddenPath,
  forbiddenCode,
  realDirectory,
  fileInventory,
  sourceQualificationInputs,
  qualificationInputs,
  distributionInputBinding,
  assertQualification,
};
