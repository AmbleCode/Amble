/* eslint-disable @typescript-eslint/no-require-imports -- Isolated build-only parser provider. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');
const pins = require('./hermes-runtime-pins.json');
const OPTIONS = Object.freeze({
  babel: false,
  flow: 'all',
  tokens: false,
  sourceType: 'unambiguous',
  allowReturnOutsideFunction: true,
  enableExperimentalComponentSyntax: true,
  enableExperimentalFlowMatchSyntax: true,
});
function deny(code) {
  throw new Error(code);
}
function verifyRuntimeFiles(modules, expected = pins) {
  if (fs.realpathSync(modules) !== path.resolve(modules) || fs.lstatSync(modules).isSymbolicLink())
    deny('SOURCE_MAP_PROVIDER_ROOT');
  for (const [name, selected] of Object.entries(expected.packages)) {
    const root = path.join(modules, name);
    if (fs.realpathSync(root) !== root || fs.lstatSync(root).isSymbolicLink())
      deny('SOURCE_MAP_PROVIDER_IDENTITY');
    const metadata = JSON.parse(fs.readFileSync(path.join(root, 'package.json')));
    if (metadata.name !== name || metadata.version !== '0.29.1')
      deny('SOURCE_MAP_PROVIDER_VERSION');
    for (const [relative, hash] of Object.entries(selected.files)) {
      const file = path.join(root, relative),
        before = fs.lstatSync(file, { bigint: true });
      if (!before.isFile() || before.isSymbolicLink() || fs.realpathSync(file) !== file)
        deny('SOURCE_MAP_PROVIDER_FILE');
      const bytes = fs.readFileSync(file);
      if (crypto.createHash('sha256').update(bytes).digest('hex') !== hash)
        deny('SOURCE_MAP_PROVIDER_ASSET');
      const after = fs.lstatSync(file, { bigint: true });
      for (const key of ['dev', 'ino', 'size', 'mtimeNs', 'nlink', 'mode'])
        if (after[key] !== before[key]) deny('SOURCE_MAP_PROVIDER_DRIFT');
    }
  }
}
function requireProviderIdentity(provider, selected) {
  if (provider !== selected || typeof selected?.parse !== 'function')
    deny('SOURCE_MAP_PROVIDER_IDENTITY');
}
let selectedProvider, selectedParse;
function analyzeProgram(provider, text) {
  requireProviderIdentity(provider, selectedProvider);
  if (provider.parse !== selectedParse) deny('SOURCE_MAP_PROVIDER_IDENTITY');
  return require('./ast-policy.cjs').inspectAst(
    selectedParse(text, { ...OPTIONS }),
    text,
    'hermes',
  );
}
function loadHermesBackend() {
  const modules = path.join(__dirname, 'tooling/node_modules');
  verifyRuntimeFiles(modules);
  const lookup = createRequire(path.join(__dirname, 'tooling/package.json'));
  const expected = path.join(modules, 'hermes-parser/dist/index.js');
  if (lookup.resolve('hermes-parser') !== expected) deny('SOURCE_MAP_PROVIDER_IDENTITY');
  const provider = lookup('hermes-parser');
  requireProviderIdentity(provider, require(expected));
  if (!selectedProvider) {
    selectedProvider = provider;
    selectedParse = provider.parse;
  } else requireProviderIdentity(provider, selectedProvider);
  const dependency = createRequire(path.join(modules, 'hermes-parser/package.json'));
  if (
    dependency.resolve('hermes-estree/package.json') !==
    path.join(modules, 'hermes-estree/package.json')
  )
    deny('SOURCE_MAP_PROVIDER_DEPENDENCY');
  return { analyze: (text) => analyzeProgram(provider, text) };
}
module.exports = {
  loadHermesBackend,
  analyzeProgram,
  verifyRuntimeFiles,
  requireProviderIdentity,
  OPTIONS,
};
