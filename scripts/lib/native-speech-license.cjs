// This gate covers Sherpa/eSpeak payloads only. It is not a complete license audit.
// Packaging uses the repository's Node >=22.12 runtime. Built-in lookup keeps
// this CommonJS hook compatible with the root import-style lint policy.
const fs = process.getBuiltinModule('node:fs');
const path = process.getBuiltinModule('node:path');
const crypto = process.getBuiltinModule('node:crypto');

const policyPath = path.join(__dirname, '../../legal/native-speech-review.json');
const nativeExtension = /\.(?:node|dll|dylib|exe|so(?:\.\d+)*)$/i;
const speechPath =
  /(?:^|\/)(?:(?:lib)?sherpa-onnx[^/]*|[^/]*(?:espeak|piper[-_]phonemize)[^/]*)(?:\/|$)/i;
const espeakMarkers = [
  'Failed to initialize espeak-ng with data dir:',
  'The espeak-ng library has not been initialized',
  'Wrong version of espeak-ng-data',
  'espeak_Initialize',
  'espeak_ng_Initialize',
  'espeak_TextToPhonemes',
];

function readPolicy() {
  const policy = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
  if (
    policy.schemaVersion !== 1 ||
    policy.scope !== 'native-sherpa-espeak' ||
    !Array.isArray(policy.reviewedFiles) ||
    policy.reviewedFiles.some(
      (entry) =>
        typeof entry.file !== 'string' ||
        entry.file !== path.basename(entry.file) ||
        !/^[a-f0-9]{64}$/.test(entry.sha256 ?? '') ||
        !/^https:\/\//.test(entry.source ?? '') ||
        typeof entry.evidence !== 'string' ||
        !entry.evidence.startsWith('docs/'),
    )
  )
    throw new Error('NATIVE_SPEECH_LICENSE_POLICY_INVALID');
  return policy;
}

function inspectNativeSpeech(name, read, policy = readPolicy()) {
  const normalized = name.replaceAll('\\', '/');
  if (!speechPath.test(normalized) || !nativeExtension.test(normalized)) return null;
  const bytes = read();
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  const marker = espeakMarkers.find((value) => bytes.includes(Buffer.from(value)));
  if (marker)
    return { path: normalized, code: 'ESPEAK_NATIVE_COMPONENT_REVIEW_REQUIRED', sha256, marker };
  if (
    !policy.reviewedFiles.some(
      (entry) => entry.file === path.posix.basename(normalized) && entry.sha256 === sha256,
    )
  )
    return { path: normalized, code: 'NATIVE_SPEECH_LICENSE_UNREVIEWED', sha256 };
  return null;
}

// ASAR members and unpacked/extra-resource files are both covered. The reader is
// supplied by the packaging owner so this helper needs no application dependency.
function auditNativeSpeechPayload(root, asar) {
  const policy = readPolicy();
  const findings = [];
  let nativeFiles = 0;
  let files = 0;
  function inspect(name, read) {
    if (!speechPath.test(name) || !nativeExtension.test(name)) return;
    nativeFiles++;
    try {
      const finding = inspectNativeSpeech(name, read, policy);
      if (finding) findings.push(finding);
    } catch {
      findings.push({ path: name, code: 'NATIVE_SPEECH_PAYLOAD_UNREADABLE' });
    }
  }
  function walk(directory, prefix = '') {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      const name = prefix + entry.name;
      if (entry.isSymbolicLink()) {
        findings.push({ path: name, code: 'NATIVE_SPEECH_PAYLOAD_LINK' });
      } else if (entry.isDirectory()) {
        walk(full, name + '/');
      } else if (entry.isFile() && entry.name.endsWith('.asar')) {
        files++;
        try {
          for (const item of asar.listPackage(full)) {
            const member = item.replaceAll('\\', '/').replace(/^\/+/, '');
            const archivePath = item.replace(/^[\\/]+/, '');
            const info = asar.statFile(full, archivePath, false);
            if ('link' in info) {
              findings.push({ path: name + '/' + member, code: 'NATIVE_SPEECH_PAYLOAD_LINK' });
              continue;
            }
            if ('files' in info) continue;
            inspect(name + '/' + member, () => asar.extractFile(full, archivePath));
          }
        } catch {
          findings.push({ path: name, code: 'NATIVE_SPEECH_ARCHIVE_UNREADABLE' });
        }
      } else if (entry.isFile()) {
        files++;
        inspect(name, () => fs.readFileSync(full));
      } else {
        findings.push({ path: name, code: 'NATIVE_SPEECH_PAYLOAD_UNSUPPORTED_ENTRY' });
      }
    }
  }
  if (!fs.lstatSync(root).isDirectory()) throw new Error('Expected an unpacked payload directory');
  walk(root);
  if (files === 0) findings.push({ path: '.', code: 'NATIVE_SPEECH_PAYLOAD_EMPTY' });
  return {
    schemaVersion: 1,
    scope: 'native-sherpa-espeak',
    nativeFiles,
    status: findings.length > 0 ? 'blocked' : nativeFiles > 0 ? 'reviewed' : 'not-applicable',
    passed: findings.length === 0,
    findings,
  };
}

function assertNativeSpeechPayload(root, asar) {
  const result = auditNativeSpeechPayload(root, asar);
  if (result.nativeFiles === 0) {
    result.findings.push({ path: '.', code: 'NATIVE_SPEECH_PAYLOAD_MISSING' });
    result.passed = false;
    result.status = 'blocked';
  }
  if (!result.passed)
    throw new Error(
      'NATIVE_SPEECH_LICENSE_BLOCKED: ' +
        result.findings.map((entry) => `${entry.path}: ${entry.code}`).join('\n') +
        '\nSee docs/architecture/espeak-license-resolution-2026-10-02.md.',
    );
  return result;
}

module.exports = { inspectNativeSpeech, auditNativeSpeechPayload, assertNativeSpeechPayload };
