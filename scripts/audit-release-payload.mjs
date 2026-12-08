import sourceMapPolicy from './lib/source-map-policy/index.cjs';
import nativeBundlePolicy from './lib/native-bundle-source-map-policy.cjs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { forbiddenPackagePath, sensitiveTextKinds } from './check-desktop-package.mjs';
import nativeSpeech from './lib/native-speech-license.cjs';

const textFile = /\.(?:[cm]?js|json|html|css|txt|md|ya?ml|xml|tsx?|cmd|sh|ps1|bundle)$/i;

// The vendored Ruby + fastlane toolchain is upstream permissive tooling, not Amble source.
// Its subtree skips the source-ownership and package-path heuristics; secret scanning and
// the inline-map check still run over it. Keep this scoped to the fastlane directory.
const VENDORED_TOOLCHAIN = /(?:^|\/)(?:Contents\/Resources\/)?fastlane\//;
const isVendoredToolchain = (name) => VENDORED_TOOLCHAIN.test(name);

// The built-in plugin compiler validates declaration imports from physical
// resources (app/docs/plugins.md). These two reviewed inputs must remain beside
// their compiled JavaScript. This admission affects only the TypeScript finding;
// secret, source-map, link, path and native-payload checks still apply.
const builtinCompilerDeclarations = new Map([
  [
    'claude-code-mods/server/integrations/claude/cross-spawn.d.ts',
    { bytes: 218, sha256: '5f8575c40fa9e451316073a6c61759976248f934b0fb140372bed92e78713726' },
  ],
  [
    'muse-provider/server/msp.d.ts',
    { bytes: 142766, sha256: '7e2b36ddec7b1ac5862fb0068b8524266f838e1f658b60db66b0b9e4346b7625' },
  ],
]);
function isBuiltinCompilerDeclaration(name, size, read) {
  const match = /^(?:resources|Contents\/Resources)\/builtin-plugins\/(.+)$/.exec(name);
  const expected = match && builtinCompilerDeclarations.get(match[1]);
  if (!expected || expected.bytes !== size) return false;
  try {
    return createHash('sha256').update(read()).digest('hex') === expected.sha256;
  } catch {
    return false;
  }
}

// Inspect a complete unpacked payload, including extraResources and unpacked ASAR files.
// Never print content or follow filesystem links; findings require human review.
export function auditReleasePayload(
  root,
  { asarModule = createRequire(import.meta.url)('@electron/asar'), architecture } = {},
) {
  const asar = asarModule;
  const findings = [];
  let files = 0;
  let textFiles = 0;
  let nativeBundleFiles = 0;
  const add = (path, category) => findings.push({ path, category });
  function inspect(name, size, read) {
    files++;
    const vendored = isVendoredToolchain(name);
    if (!vendored && forbiddenPackagePath(name)) add(name, 'excluded artifact type');
    const own =
      !vendored && (!name.includes('node_modules/') || /node_modules\/@getpaseo\//.test(name));
    if (own && /\.(?:tsx?|mts|cts)$/.test(name) && !isBuiltinCompilerDeclaration(name, size, read))
      add(name, 'original application TypeScript');
    if (own && /(?:^|\/)(?:AGENTS\.md|Design\.md|docs\/|plans\/)/.test(name))
      add(name, 'internal documentation');
    if (!textFile.test(name)) return;
    // Production web bundles passed 32MiB (34.4MB at v0.1.11). The bound is an
    // inspection cost cap; the source-map and sensitive-text checks still run.
    if (size > 64 * 1024 ** 2) return add(name, 'text exceeds audit limit');
    try {
      const bytes = read();
      const text = bytes.toString('utf8');
      const native = nativeBundlePolicy.inspectNativeBundle(bytes, name, architecture);
      if (native) nativeBundleFiles++;
      else textFiles++;
      for (const kind of sensitiveTextKinds(text)) add(name, `possible ${kind}`);
      for (const category of native?.findings ?? sourceMapPolicy.findings(bytes, name))
        add(name, category);
    } catch {
      add(name, 'unreadable content');
    }
  }
  function walk(dir, prefix = '') {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const name = prefix + entry;
      const stat = lstatSync(full);
      if (stat.isSymbolicLink()) {
        add(name, 'filesystem link requires review');
        continue;
      }
      if (stat.isDirectory()) {
        walk(full, name + '/');
        continue;
      }
      if (!stat.isFile()) {
        add(name, 'unsupported filesystem entry');
        continue;
      }
      if (!name.endsWith('.asar')) {
        inspect(name, stat.size, () => readFileSync(full));
        continue;
      }
      try {
        for (const item of asar.listPackage(full)) {
          const archivePath = item.replace(/^[\\/]+/, '');
          const path = item.replaceAll('\\', '/').replace(/^\/+/, '');
          let info;
          try {
            info = asar.statFile(full, archivePath, false);
          } catch {
            add(name + '/' + path, 'unreadable archive entry');
            continue;
          }
          if ('files' in info) continue;
          if ('link' in info) {
            add(name + '/' + path, 'archive link requires review');
            continue;
          }
          inspect(name + '/' + path, info.size, () => asar.extractFile(full, archivePath));
        }
      } catch {
        add(name, 'unreadable archive');
      }
    }
  }
  if (!lstatSync(root).isDirectory()) throw new Error('Expected an unpacked payload directory');
  walk(root);
  if (!files) add('.', 'empty payload');
  for (const finding of nativeSpeech.auditNativeSpeechPayload(root, asar).findings)
    add(finding.path, finding.code);
  return {
    schemaVersion: 1,
    files,
    textFiles,
    nativeBundleFiles,
    passed: findings.length === 0,
    findings,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 3) throw new Error('Expected one payload directory');
    const result = auditReleasePayload(resolve(process.argv[2]));
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.passed ? 0 : 1;
  } catch {
    console.error(
      'Payload audit could not complete; no pass recorded. Supply an unpacked directory.',
    );
    process.exitCode = 1;
  }
}
