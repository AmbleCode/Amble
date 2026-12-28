import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  readdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { preflight } from './prepare-foundation-android-test.mjs';
import accountConfigBuilder from '../app/packages/desktop/scripts/build-account-public-config.cjs';
import googleSignInConfig from '../app/packages/app/google-sign-in-config.cjs';
import {
  foundation,
  sha256,
  verifyFrozenSource,
  verifyPreparedDependencies,
} from './lib/foundation-desktop-candidate.mjs';
import {
  appPath,
  abiCodes,
  inside,
  regular,
  expectedAndroid,
  captureAndroidInputs,
  verifyAndroidSource,
  configureEngineeringBundler,
} from './lib/foundation-android-candidate.mjs';
import {
  auditAndroidPayload,
  auditManifestXml,
  auditWearManifestXml,
  auditWearPayload,
} from './audit-foundation-android-payload.mjs';
import ambleProduct from '../app/packages/app/amble-product.cjs';
import { verifyPreparedGrammars } from './lib/prepared-grammars.mjs';

const { wearVersionCode } = ambleProduct;

const repository = fileURLToPath(new URL('../', import.meta.url));
const tooling = [
  'scripts/package-foundation-android.mjs',
  'scripts/prepare-foundation-android-test.mjs',
  'scripts/lib/foundation-desktop-candidate.mjs',
  'scripts/lib/foundation-android-candidate.mjs',
  'app/packages/app/amble-product.cjs',
  'app/packages/app/google-sign-in-config.cjs',
  'app/packages/app/eas.json',
  'scripts/audit-foundation-android-payload.mjs',
  'scripts/check-desktop-package.mjs',
  'scripts/lib/packaged-personal-data.cjs',
  'scripts/lib/native-bundle-source-map-policy.cjs',
  'scripts/lib/source-map-policy/index.cjs',
  'scripts/lib/source-map-policy/package.json',
  'scripts/lib/source-map-policy/prepare-parser.mjs',
  'scripts/lib/source-map-policy/tooling/package.json',
  'scripts/lib/source-map-policy/tooling/package-lock.json',
  'app/packages/desktop/scripts/build-account-public-config.cjs',
];

export function parseArguments(args) {
  const flags = {
    '--stage': 'stage',
    '--manifest': 'manifest',
    '--manifest-sha256': 'manifestSha256',
    '--commit': 'commit',
    '--evidence': 'evidence',
    '--distribution': 'distribution',
    '--abi': 'abi',
    '--java-home': 'javaHome',
    '--sdk': 'sdk',
    '--gradle-home': 'gradleHome',
    '--bundletool': 'bundletool',
    '--bundletool-sha256': 'bundletoolSha256',
  };
  const optionalFlags = { '--diagnostic-profile': 'diagnosticProfile' };
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    const key = flags[args[i]] ?? optionalFlags[args[i]];
    const value = args[i + 1];
    assert.ok(
      key && value && !value.startsWith('--') && !options[key],
      'Invalid engineering producer arguments.',
    );
    options[key] = value;
  }
  assert.ok(
    Object.values(flags).every((key) => options[key]),
    'Explicit source, toolchain, evidence, distribution and ABI required.',
  );
  assert.ok(
    ['play', 'fdroid'].includes(options.distribution) && Object.hasOwn(abiCodes, options.abi),
  );
  assert.match(options.bundletoolSha256, /^[a-f0-9]{64}$/);
  assert.ok(
    options.diagnosticProfile === undefined || options.diagnosticProfile === 'true',
    'Diagnostic profile requires explicit true.',
  );
  return { ...options, diagnosticProfile: options.diagnosticProfile === 'true' };
}

// The Wear OS link needs Google Play services, so only a Play build may carry it.
export const wearEnabled = (options, ambient = process.env) =>
  options.distribution === 'play' && ambient.LYRE_WEAR_COMPANION === '1';

export function engineeringEnvironment(options, ambient = process.env) {
  assert.ok(
    options.diagnosticProfile === undefined || typeof options.diagnosticProfile === 'boolean',
    'Invalid diagnostic profile option.',
  );
  // No inherited signing/provider/Gradle project variables, dotenv or user npm configuration.
  const env = {};
  for (const key of [
    'SystemRoot',
    'SYSTEMROOT',
    'WINDIR',
    'COMSPEC',
    'PATHEXT',
    'PATH',
    'Path',
    'TEMP',
    'TMP',
    'LANG',
    'LC_ALL',
    'NUMBER_OF_PROCESSORS',
    'OS',
  ]) {
    if (ambient[key] !== undefined) env[key] = ambient[key];
  }
  const home = join(options.evidence, 'home');
  const nativePublic = {
    SUPABASE_URL: ambient.SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY: ambient.SUPABASE_PUBLISHABLE_KEY,
  };
  const expoPublic = {
    SUPABASE_URL: ambient.EXPO_PUBLIC_SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY: ambient.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
  const nativeProvided = Object.values(nativePublic).some((value) => value !== undefined);
  const expoProvided = Object.values(expoPublic).some((value) => value !== undefined);
  const publicConfig = accountConfigBuilder.publicAccountConfig(
    nativeProvided ? nativePublic : expoPublic,
  );
  if (nativeProvided && expoProvided) {
    const expoConfig = accountConfigBuilder.publicAccountConfig(expoPublic);
    assert.ok(
      publicConfig?.url === expoConfig?.url &&
        publicConfig?.publishableKey === expoConfig?.publishableKey,
      'ANDROID_PUBLIC_ACCOUNT_CONFIG_MISMATCH',
    );
  }
  if (options.distribution === 'play')
    assert.ok(publicConfig, 'ANDROID_PUBLIC_ACCOUNT_CONFIG_REQUIRED');
  const googleSignIn =
    options.distribution === 'play'
      ? googleSignInConfig.googleSignInConfiguration({
          // Not committed. The release job supplies it from an environment secret.
          EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: ambient.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
        })
      : null;
  return {
    ...env,
    HOME: home,
    USERPROFILE: home,
    APPDATA: join(home, 'AppData/Roaming'),
    LOCALAPPDATA: join(home, 'AppData/Local'),
    JAVA_HOME: options.javaHome,
    ANDROID_HOME: options.sdk,
    ANDROID_SDK_ROOT: options.sdk,
    GRADLE_USER_HOME: options.gradleHome,
    APP_VARIANT: 'production',
    // This producer invokes Gradle directly, so EAS production-profile env is not
    // applied. Pin the advertised phone preview in the sanitized release bundle.
    EXPO_PUBLIC_AMBLE_QA_PHONE_PREVIEW: '1',
    ...(options.distribution === 'play' && ambient.LYRE_SHARE_IN === '1'
      ? { LYRE_SHARE_IN: '1' }
      : {}),
    ...(wearEnabled(options, ambient) ? { LYRE_WEAR_COMPANION: '1' } : {}),
    PASEO_FDROID_BUILD: options.distribution === 'fdroid' ? '1' : '0',
    PASEO_PROFILE_BUILD: options.diagnosticProfile === true ? '1' : '0',
    // The hosted producer audits and ships an unsigned Gradle artifact; the separate
    // signing job applies the upload key. Never set this for a distribution build.
    PASEO_ANDROID_UNSIGNED_RELEASE: '1',
    EXPO_NO_DOTENV: '1',
    ...(publicConfig
      ? {
          SUPABASE_URL: publicConfig.url,
          SUPABASE_PUBLISHABLE_KEY: publicConfig.publishableKey,
          EXPO_PUBLIC_SUPABASE_URL: publicConfig.url,
          EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publicConfig.publishableKey,
        }
      : {}),
    EXPO_NO_TELEMETRY: '1',
    EXPO_OFFLINE: '1',
    ...(googleSignIn ? { EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: googleSignIn.webClientId } : {}),
    CI: '1',
    npm_config_userconfig: join(home, '.npmrc'),
    npm_config_cache: join(home, 'npm-cache'),
    // Fixed reviewed Metro heap; never inherit arbitrary Node flags.
    NODE_OPTIONS: '--max-old-space-size=8192',
  };
}

export function commandPlan(
  options,
  platform = process.platform,
  { downloadDependencies = false, wear = false } = {},
) {
  assert.ok(['win32', 'linux', 'darwin'].includes(platform), 'Unsupported engineering build host.');
  const java = join(options.javaHome, 'bin', platform === 'win32' ? 'java.exe' : 'java');
  const android = join(options.stage, appPath, 'android');
  const apk = join(android, 'app/build/outputs/apk/release/app-release-unsigned.apk');
  const aab = join(android, 'app/build/outputs/bundle/release/app-release.aab');
  const wearApk = join(android, 'wear/build/outputs/apk/release/wear-release-unsigned.apk');
  const wearAab = join(android, 'wear/build/outputs/bundle/release/wear-release.aab');
  const bundletool = ['-Xmx512m', '-jar', options.bundletool];
  const analyzerArguments = (file) => [
    '-Xmx512m',
    `-Dcom.android.sdklib.toolsdir=${join(options.sdk, 'cmdline-tools/21.0')}`,
    '-classpath',
    join(options.sdk, 'cmdline-tools/21.0/lib/apkanalyzer-classpath.jar'),
    'com.android.tools.apk.analyzer.ApkAnalyzerCli',
    'manifest',
    'print',
    file,
  ];
  return {
    java,
    apk,
    aab,
    npmCli: join(
      dirname(process.execPath),
      platform === 'win32'
        ? 'node_modules/npm/bin/npm-cli.js'
        : '../lib/node_modules/npm/bin/npm-cli.js',
    ),
    expo: join(options.stage, foundation, 'node_modules/expo/bin/cli'),
    template: join(options.stage, foundation, 'node_modules/expo/template.tgz'),
    analyzer: join(options.sdk, 'cmdline-tools/21.0/lib/apkanalyzer-classpath.jar'),
    analyzerArguments: analyzerArguments(apk),
    ...(wear
      ? {
          wearApk,
          wearAab,
          wearAnalyzerArguments: analyzerArguments(wearApk),
          wearBundleValidate: [...bundletool, 'validate', `--bundle=${wearAab}`],
          wearBundleManifest: [...bundletool, 'dump', 'manifest', `--bundle=${wearAab}`, '--module=base'],
        }
      : {}),
    zipalign: join(
      options.sdk,
      'build-tools/36.0.0',
      platform === 'win32' ? 'zipalign.exe' : 'zipalign',
    ),
    bundleVersion: [...bundletool, 'version'],
    bundleValidate: [...bundletool, 'validate', `--bundle=${aab}`],
    bundleManifest: [...bundletool, 'dump', 'manifest', `--bundle=${aab}`, '--module=base'],
    bundleConfig: [...bundletool, 'dump', 'config', `--bundle=${aab}`],
    gradle: [
      '-Xmx128m',
      '-classpath',
      join(android, 'gradle/wrapper/gradle-wrapper.jar'),
      'org.gradle.wrapper.GradleWrapperMain',
      ...(downloadDependencies ? [] : ['--offline']),
      '--no-daemon',
      '--max-workers=1',
      '-Dorg.gradle.parallel=false',
      '-Dorg.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m',
      '-Pandroid.builder.sdkDownload=false',
      '-Pkotlin.compiler.execution.strategy=in-process',
      `-PreactNativeArchitectures=${options.abi}`,
      ':app:assembleRelease',
      ':app:bundleRelease',
      ...(wear ? [':wear:assembleRelease', ':wear:bundleRelease'] : []),
    ],
  };
}

export function executeAndroidEngineering(
  options,
  { run = spawnSync, downloadDependencies = false, onPhase = () => {}, ambient = process.env } = {},
) {
  // Fail before source inspection, evidence creation or a native command when a
  // Play build would otherwise ship with account services disabled.
  engineeringEnvironment(options, ambient);
  const diagnosticProfile = options.diagnosticProfile === true;
  const purpose = diagnosticProfile
    ? 'unsigned-android-profile-diagnostic'
    : 'unsigned-engineering-diagnostic';
  onPhase('android-source-verification');
  const source = verifyFrozenSource(options);
  // Code highlighting stays on: the restored grammars must be present and equal the committed inventory.
  verifyPreparedGrammars(source.stage, { required: true });
  const evidence = resolve(options.evidence);
  options = {
    ...options,
    stage: source.stage,
    evidence: join(realpathSync(dirname(evidence)), basename(evidence)),
    javaHome: realpathSync(options.javaHome),
    sdk: realpathSync(options.sdk),
    gradleHome: realpathSync(options.gradleHome),
    bundletool: realpathSync(options.bundletool),
  };
  assert.ok(
    !existsSync(join(options.stage, appPath, 'android')),
    'Use fresh staging without a native Android tree.',
  );
  assert.ok(
    !existsSync(options.evidence) && !inside(options.stage, options.evidence),
    'Use a new external evidence directory.',
  );
  assert.ok(
    !inside(options.stage, options.gradleHome),
    'Gradle cache must be isolated outside source.',
  );
  const personalGradle = join(homedir(), '.gradle');
  assert.ok(
    !existsSync(personalGradle) || options.gradleHome !== realpathSync(personalGradle),
    'Use an isolated prepared Gradle cache, not the personal Gradle home.',
  );
  for (const file of ['gradle.properties', 'init.gradle', 'init.gradle.kts', 'init.d']) {
    assert.ok(
      !existsSync(join(options.gradleHome, file)),
      'Personal Gradle configuration is forbidden.',
    );
  }
  for (const name of tooling)
    assert.ok(
      readFileSync(join(options.stage, name)).equals(readFileSync(join(repository, name))),
      'Staged producer tooling differs.',
    );
  onPhase('android-prepared-inputs');
  const dependencies = verifyPreparedDependencies(options.stage);
  const config = preflight({ source: options.stage, distribution: options.distribution });
  const expected = expectedAndroid(config, options.abi);
  const wear = wearEnabled(options, ambient);
  const commands = commandPlan(options, process.platform, { downloadDependencies, wear });
  onPhase('android-toolchain-prerequisites');
  for (const path of [
    commands.java,
    commands.npmCli,
    commands.expo,
    commands.template,
    commands.analyzer,
    commands.zipalign,
    options.bundletool,
  ])
    regular(path);
  const distributionRoot = join(options.gradleHome, 'wrapper/dists/gradle-9.3.1-bin');
  if (!downloadDependencies) {
    assert.ok(
      existsSync(distributionRoot),
      'Prepare the pinned Gradle 9.3.1 distribution in the isolated cache.',
    );
    assert.ok(
      readdirSync(distributionRoot).some(
        (name) =>
          existsSync(join(distributionRoot, name, 'gradle-9.3.1-bin.zip.ok')) &&
          existsSync(join(distributionRoot, name, 'gradle-9.3.1/lib/gradle-launcher-9.3.1.jar')),
      ),
      'Prepared Gradle wrapper distribution is incomplete.',
    );
  }
  assert.equal(
    sha256(readFileSync(options.bundletool)),
    options.bundletoolSha256,
    'Bundletool digest differs.',
  );
  const gitResult = run('git', ['-C', source.stage, 'rev-parse', '--absolute-git-dir'], {
    encoding: 'utf8',
    windowsHide: true,
  });
  assert.ok(!gitResult.error && gitResult.status === 0);
  const lockPath = join(realpathSync(gitResult.stdout.trim()), 'amble-desktop-candidate.lock');
  const lock = openSync(lockPath, 'wx');
  try {
    mkdirSync(options.evidence);
    mkdirSync(join(options.evidence, 'home'));
    writeFileSync(
      join(options.evidence, 'preparation.json'),
      JSON.stringify(
        {
          schemaVersion: 1,
          purpose,
          diagnosticProfile,
          source,
          dependencies,
          expected,
          readyForDistribution: false,
          finalV1Candidate: false,
          publication: 'never',
          installation: 'not performed',
        },
        null,
        2,
      ),
    );
    const env = engineeringEnvironment(options, ambient);
    function execute(label, command, args, cwd = join(source.stage, appPath)) {
      onPhase('android-command');
      const result = run(command, args, {
        cwd,
        env,
        windowsHide: true,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 ** 2,
      });
      writeFileSync(
        join(options.evidence, `${label}.log`),
        (result.stdout ?? '') + (result.stderr ?? ''),
      );
      assert.ok(
        !result.error && result.status === 0,
        `ANDROID_ENGINEERING_STEP_FAILED: ${label}; inspect local evidence.`,
      );
      return result.stdout ?? '';
    }
    const bundletoolVersion = execute(
      'bundletool-version',
      commands.java,
      commands.bundleVersion,
    ).trim();
    assert.match(
      bundletoolVersion,
      /^\d+\.\d+\.\d+(?:[\w.-]*)?$/,
      'Runnable bundletool CLI required.',
    );
    execute(
      'app-dependencies',
      process.execPath,
      [commands.npmCli, 'run', 'build:app-deps:clean'],
      join(source.stage, foundation),
    );
    const sourceOptions = { ...options, allowProtocolValidator: true };
    verifyFrozenSource(sourceOptions);
    execute('android-prebuild', process.execPath, [
      commands.expo,
      'prebuild',
      '--platform',
      'android',
      '--no-install',
      '--template',
      commands.template,
    ]);
    // Expo's template key is public, unused release scaffolding. Remove it without
    // reading key bytes; any other signing input makes native inventory fail.
    const templateKey = join(source.stage, appPath, 'android/app/debug.keystore');
    if (existsSync(templateKey)) {
      regular(templateKey);
      unlinkSync(templateKey);
    }
    configureEngineeringBundler(source.stage);
    const derived = captureAndroidInputs(source.stage, source, expected);
    const wrapperProperties = readFileSync(
      join(source.stage, appPath, 'android/gradle/wrapper/gradle-wrapper.properties'),
      'utf8',
    );
    assert.match(
      wrapperProperties,
      /^distributionUrl=https\\:\/\/services\.gradle\.org\/distributions\/gradle-9\.3\.1-bin\.zip\s*$/m,
      'Unexpected generated Gradle wrapper version.',
    );
    const derivedBytes = Buffer.from(JSON.stringify(derived));
    const derivedSha256 = sha256(derivedBytes);
    writeFileSync(join(options.evidence, 'android-inputs.json'), derivedBytes);
    writeFileSync(join(options.evidence, 'android-inputs.sha256'), derivedSha256 + '\n');
    onPhase('android-derived-inputs');
    verifyAndroidSource(sourceOptions, derived, derivedSha256);
    execute(
      'android-gradle',
      commands.java,
      commands.gradle,
      join(source.stage, appPath, 'android'),
    );
    onPhase('android-postbuild-source');
    verifyAndroidSource(sourceOptions, derived, derivedSha256, { allowBuildOutputs: true });
    const legal = join(source.stage, appPath, 'assets/legal');
    const minified = /^android\.enableMinifyInReleaseBuilds=true\s*$/m.test(
      readFileSync(join(source.stage, appPath, 'android/gradle.properties'), 'utf8'),
    );
    const mappingPath = join(
      source.stage,
      appPath,
      'android/app/build/outputs/mapping/release/mapping.txt',
    );
    if (minified) regular(mappingPath);
    const r8Metadata = minified ? { r8MappingSha256: sha256(readFileSync(mappingPath)) } : {};
    onPhase('android-payload-audit');
    const apk = auditAndroidPayload(commands.apk, 'apk', legal, expected, {
      diagnosticProfile,
    });
    const aab = auditAndroidPayload(commands.aab, 'aab', legal, expected, {
      ...r8Metadata,
      diagnosticProfile,
    });
    const apkManifest = auditManifestXml(
      execute('apk-manifest', commands.java, commands.analyzerArguments),
      expected,
      { diagnosticProfile },
    );
    execute('apk-zipalign', commands.zipalign, ['-v', '-c', '-P', '16', '4', commands.apk]);
    execute('aab-validate', commands.java, commands.bundleValidate);
    const aabManifest = auditManifestXml(
      execute('aab-manifest', commands.java, commands.bundleManifest),
      expected,
      { diagnosticProfile },
    );
    const bundleConfig = JSON.parse(execute('aab-config', commands.java, commands.bundleConfig));
    if (['arm64-v8a', 'x86_64'].includes(expected.abi))
      assert.equal(
        bundleConfig.optimizations?.uncompressNativeLibraries?.alignment,
        'PAGE_ALIGNMENT_16K',
        'Bundle does not request 16 KB alignment.',
      );
    let wearArtifacts;
    if (wear) {
      onPhase('android-payload-audit');
      const watch = {
        applicationId: expected.applicationId,
        versionName: expected.versionName,
        versionCode: wearVersionCode(expected.versionCode),
      };
      const audit = (kind, file, label, args) => ({
        ...auditWearPayload(file, kind),
        manifest: auditWearManifestXml(execute(label, commands.java, args), watch),
      });
      execute('wear-aab-validate', commands.java, commands.wearBundleValidate);
      wearArtifacts = [
        audit('apk', commands.wearApk, 'wear-apk-manifest', commands.wearAnalyzerArguments),
        audit('aab', commands.wearAab, 'wear-aab-manifest', commands.wearBundleManifest),
      ];
    }
    onPhase('android-postbuild-source');
    verifyAndroidSource(sourceOptions, derived, derivedSha256, { allowBuildOutputs: true });
    const report = {
      schemaVersion: 1,
      purpose,
      diagnosticProfile,
      source,
      dependencies,
      derivedInputsSha256: derivedSha256,
      removedUnusedTemplateDebugKey: true,
      toolchain: {
        bundletoolVersion,
        bundletoolSha256: options.bundletoolSha256,
        sdkBuildTools: '36.0.0',
        sdkCommandLineTools: '21.0',
        javaBinarySha256: sha256(readFileSync(commands.java)),
      },
      artifacts: [
        { ...apk, manifest: apkManifest },
        { ...aab, manifest: aabManifest },
      ],
      ...(wearArtifacts ? { wear: wearArtifacts } : {}),
      finalV1Candidate: false,
      readyForDistribution: false,
      publication: 'never',
      installation: 'not performed',
      remaining: [
        'Final integrated source/release review and final candidate',
        'Intended signing and signer verification',
        'Physical install/upgrade and 16 KB runtime acceptance',
        'Native IAP/service and permission-policy acceptance',
      ],
    };
    writeFileSync(
      join(options.evidence, 'engineering-result.json'),
      JSON.stringify(report, null, 2),
    );
    return report;
  } finally {
    closeSync(lock);
    unlinkSync(lockPath);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    executeAndroidEngineering(parseArguments(process.argv.slice(2)));
    console.log('Unsigned Android engineering audit completed; distribution readiness is false.');
  } catch {
    console.error(
      'ANDROID_ENGINEERING_FAILED: inspect prerequisites or local diagnostic evidence; no release acceptance recorded.',
    );
    process.exitCode = 1;
  }
}
