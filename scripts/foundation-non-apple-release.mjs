import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { captureSource } from './foundation-apple-release.mjs';
import { checkFoundationVersions } from './bump-foundation-version.mjs';
import { sha256 } from './lib/foundation-desktop-candidate.mjs';
import {
  assertReleaseRepository,
  RELEASE_REPOSITORY,
  validateMobileRelease,
} from './lib/release-repository.mjs';

let phase = 'release-inputs';
const phases = new Set([
  'release-inputs',
  'android-producer-import',
  'android-source-verification',
  'android-prepared-inputs',
  'android-toolchain-prerequisites',
  'android-command',
  'android-stage-artifacts',
  'android-derived-inputs',
  'android-postbuild-source',
  'android-payload-audit',
]);
export function safeReleaseFailure(currentPhase, error) {
  return {
    code: 'NON_APPLE_RELEASE_FAILED',
    phase: phases.has(currentPhase) ? currentPhase : 'release-inputs',
    cause: [
      'MODULE_NOT_FOUND',
      'ERR_MODULE_NOT_FOUND',
      'ENOENT',
      'EACCES',
      'ERR_ASSERTION',
    ].includes(error?.code)
      ? error.code
      : 'UNCLASSIFIED',
  };
}

export function validateRelease(env, desktopVersion, androidVersion) {
  assert.equal(env.GITHUB_REPOSITORY, RELEASE_REPOSITORY);
  assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch', 'Signing requires a manual dispatch.');
  const match = /^refs\/tags\/(non-apple-v(\d+\.\d+\.\d+)-test\.([1-9]\d*))$/.exec(
    env.GITHUB_REF ?? '',
  );
  assert.ok(match, 'Use an owner-authorized non-apple-vX.Y.Z-test.N tag.');
  assert.equal(match[2], desktopVersion);
  assert.equal(match[2], androidVersion);
  assert.match(env.GITHUB_SHA ?? '', /^[a-f0-9]{40}$/);
  return { version: match[2], commit: env.GITHUB_SHA, tag: match[1] };
}

export function validateSigningEnvironment(environment) {
  assert.deepEqual(environment.deployment_branch_policy, {
    protected_branches: false,
    custom_branch_policies: true,
  });
}

export function checkSigningEnvironments(
  repository,
  platform = 'both',
  readApi = (path) => JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8' })),
) {
  assert.ok(['both', 'windows', 'android'].includes(platform), 'Select both, windows or android.');
  const selected = { windows: platform !== 'android', android: platform !== 'windows' };
  for (const name of ['windows', 'android'].filter((name) => selected[name])) {
    const base = `repos/${repository}/environments/${name}-signing`;
    validateSigningEnvironment(readApi(base));
    const rules = readApi(`${base}/deployment-branch-policies`);
    assert.equal(rules.total_count, 1);
    assert.equal(rules.branch_policies[0].type, 'tag');
    assert.equal(rules.branch_policies[0].name, 'non-apple-v*');
  }
  return selected;
}

export function stageWindows(stage, evidence, output, commit, manifestDigest) {
  const record = JSON.parse(readFileSync(join(evidence, 'candidate.json')));
  assert.equal(record.source.commit, commit);
  assert.equal(record.source.manifestSha256, manifestDigest);
  assert.equal(record.publication, 'never');
  assert.equal(record.candidate.payload.passed, true);
  assert.equal(record.candidate.signing, 'Valid; expected publisher; timestamp verified');
  const names = ['exe', 'zip'].map((ext) => `Amble-Setup-${record.candidate.version}-x64.${ext}`);
  const files = names.map((name) => {
    const file = record.candidate.artifacts.find((entry) => entry.name === name);
    assert.ok(file);
    const bytes = readFileSync(join(stage, 'app/packages/desktop/release', name));
    assert.equal(sha256(bytes), file.sha256);
    assert.equal(bytes.length, file.bytes);
    return { ...file, content: bytes };
  });
  mkdirSync(output);
  for (const file of files) writeFileSync(join(output, file.name), file.content, { flag: 'wx' });
  writeFileSync(
    join(output, 'SHA256SUMS.txt'),
    files.map((file) => `${file.sha256}  ${file.name}`).join('\n') + '\n',
  );
  writeFileSync(
    join(output, 'signing.json'),
    JSON.stringify(
      {
        commit,
        version: record.candidate.version,
        signing: record.candidate.signing,
        artifacts: files.map(({ content: _content, ...file }) => file),
        publication: 'never',
        installation: 'not performed',
        readyForDistribution: false,
      },
      null,
      2,
    ),
  );
}

export function stageAndroid(stage, evidence, output, commit, manifestDigest, version) {
  const record = JSON.parse(readFileSync(join(evidence, 'engineering-result.json')));
  assert.equal(record.source.commit, commit);
  assert.equal(record.source.manifestSha256, manifestDigest);
  assert.equal(record.publication, 'never');
  assert.equal(record.artifacts.length, 2);
  // Releases ship the Wear OS app, so a build without it is not staged.
  assert.equal(record.wear?.length, 2, 'The Wear OS app was not built.');
  const staged = (module, kind, file) => {
    assert.equal(file.signing, 'unsigned-structural-audit');
    assert.equal(file.manifest.applicationId, 'net.lyrestudio.lyre');
    assert.equal(file.manifest.versionName, version);
    const build = `${module}-release`;
    const name = kind === 'apk' ? `${build}-unsigned.apk` : `${build}.aab`;
    const path = join(
      stage,
      'app/packages/app/android',
      module,
      'build/outputs',
      kind === 'apk' ? 'apk/release' : 'bundle/release',
      name,
    );
    const bytes = readFileSync(path);
    assert.equal(sha256(bytes), file.sha256);
    assert.equal(bytes.length, file.bytes);
    return { name, path, bytes: file.bytes, sha256: file.sha256 };
  };
  const artifacts = ['apk', 'aab'].flatMap((kind) => {
    const phone = record.artifacts.find((entry) => entry.kind === kind);
    assert.equal(phone.manifest.distribution, 'play');
    assert.equal(phone.manifest.abi, 'arm64-v8a');
    const watch = record.wear.find((entry) => entry.kind === kind);
    return [staged('app', kind, phone), staged('wear', kind, watch)];
  });
  mkdirSync(output);
  for (const file of artifacts) copyFileSync(file.path, join(output, file.name));
  writeFileSync(
    join(output, 'unsigned.json'),
    JSON.stringify({
      commit,
      version,
      applicationId: 'net.lyrestudio.lyre',
      artifacts: artifacts.map(({ path: _path, ...file }) => file),
    }),
  );
}

async function main() {
  const env = process.env;
  // One version identity across the desktop package, the app release file and
  // the lock, so a partial bump cannot package an app that reports a release it
  // is not running.
  const identity = checkFoundationVersions('.');
  assert.ok(
    identity.aligned,
    `Version identity differs: desktop ${identity.desktopVersion}, app ${identity.appVersion}, lock ${identity.lockVersion}.`,
  );
  // The mobile lane builds Android from main; the manual lane from a reviewed tag.
  const mobile = env.AMBLE_RELEASE_LANE === 'mobile';
  const release = mobile
    ? validateMobileRelease(env, identity.appVersion, identity.desktopVersion)
    : validateRelease(env, identity.desktopVersion, identity.appVersion);
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH));
  assertReleaseRepository(env, event.repository?.private);
  const manifest = join(env.EVIDENCE_ROOT ?? env.RUNNER_TEMP, 'source.json');
  const digest = () => readFileSync(manifest + '.sha256', 'utf8').trim();
  switch (process.argv[2]) {
    case 'check': {
      const selected = checkSigningEnvironments(env.GITHUB_REPOSITORY, event.inputs?.platform);
      process.stdout.write(
        `version=${release.version}\nwindows=${selected.windows}\nandroid=${selected.android}\n`,
      );
      break;
    }
    case 'capture':
      process.chdir(env.STAGE);
      captureSource(release.commit, manifest);
      break;
    case 'stage-windows':
      stageWindows(
        env.STAGE,
        join(env.EVIDENCE_ROOT, 'candidate'),
        env.SIGNED_OUTPUT,
        release.commit,
        digest(),
      );
      break;
    case 'android-build': {
      phase = 'android-producer-import';
      const { executeAndroidEngineering } = await import('./package-foundation-android.mjs');
      executeAndroidEngineering(
        {
          stage: env.STAGE,
          manifest,
          manifestSha256: digest(),
          commit: release.commit,
          evidence: join(env.EVIDENCE_ROOT, 'candidate'),
          distribution: 'play',
          abi: 'arm64-v8a',
          javaHome: env.JAVA_HOME,
          sdk: env.ANDROID_HOME,
          gradleHome: env.GRADLE_USER_HOME,
          bundletool: env.BUNDLETOOL,
          bundletoolSha256: 'a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29',
        },
        {
          downloadDependencies: true,
          onPhase: (next) => {
            phase = next;
          },
        },
      );
      phase = 'android-stage-artifacts';
      stageAndroid(
        env.STAGE,
        join(env.EVIDENCE_ROOT, 'candidate'),
        env.ANDROID_UNSIGNED,
        release.commit,
        digest(),
        release.version,
      );
      break;
    }
    default:
      throw new Error('Unknown release operation.');
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    // Fixed categories only: no assertion operands, environment or raw error text.
    console.error(JSON.stringify(safeReleaseFailure(phase, error)));
    process.exitCode = 1;
  });
}
