import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ageAssurancePolicyPath = fileURLToPath(
  new URL('../../app/packages/app/age-assurance-policy.json', import.meta.url),
);

export function validateAgeAssurancePolicy(policy, version) {
  assert.equal(policy?.schemaVersion, 1, 'AGE_ASSURANCE_RELEASE_POLICY_INVALID');
  assert.equal(policy.enforcement, 'apple-regulated-regions');
  assert.equal(policy.releaseVersion, version, 'Age policy needs review for this release.');
  assert.ok(Array.isArray(policy.updates));
  const ids = new Set();
  for (const update of policy.updates) {
    assert.match(update.id, /^[a-z0-9-]{1,100}$/);
    assert.match(update.introducedBuild, /^[1-9][0-9]{0,14}$/);
    assert.ok(typeof update.description === 'string' && update.description.trim().length >= 20);
    assert.ok(update.description.length <= 1000);
    assert.ok(!ids.has(update.id), 'Duplicate significant update ID.');
    ids.add(update.id);
  }
  return policy;
}

function readSignedEntitlements(app) {
  const xml = execFileSync('codesign', ['--display', '--entitlements', ':-', app], {
    maxBuffer: 1024 * 1024,
    timeout: 10_000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return JSON.parse(
    execFileSync(
      'python3',
      [
        '-c',
        'import json,plistlib,sys; print(json.dumps(plistlib.loads(sys.stdin.buffer.read())))',
      ],
      {
        input: xml,
        encoding: 'utf8',
        maxBuffer: 1024 * 1024,
        timeout: 10_000,
      },
    ),
  );
}

export function inspectIosAgeAssurance(app, executable) {
  assert.equal(basename(executable), executable, 'Invalid app executable name.');
  const binaryPath = join(app, executable);
  const binary = readFileSync(binaryPath);
  const linked = execFileSync('otool', ['-l', binaryPath], {
    encoding: 'utf8',
    timeout: 10_000,
    maxBuffer: 1024 * 1024,
  });
  const weak = (framework) =>
    (linked.match(/Load command \d+\n[\s\S]*?(?=Load command \d+|$)/g) ?? []).some(
      (command) =>
        command.includes('cmd LC_LOAD_WEAK_DYLIB') &&
        command.includes(`/${framework}.framework/${framework}`),
    );
  return {
    declaredAgeRangeEntitlement:
      readSignedEntitlements(app)['com.apple.developer.declared-age-range'] === true,
    declaredAgeRangeFramework: linked.includes('/DeclaredAgeRange.framework/DeclaredAgeRange'),
    permissionKitFramework: linked.includes('/PermissionKit.framework/PermissionKit'),
    declaredAgeRangeWeakLink: weak('DeclaredAgeRange'),
    permissionKitWeakLink: weak('PermissionKit'),
    nativeModule: binary.includes(Buffer.from('AmbleAgeAssuranceModule')),
    rendererBridge: readFileSync(join(app, 'main.jsbundle')).includes(
      Buffer.from('AmbleAgeAssurance'),
    ),
  };
}

/** Mandatory in the ordinary iOS payload audit; no public/review bypass flag. */
export function auditIosAgeAssurance(app, info, inspect = inspectIosAgeAssurance) {
  const findings = [];
  try {
    const policy = validateAgeAssurancePolicy(
      JSON.parse(info.AmbleAgeAssurancePolicy),
      info.CFBundleShortVersionString,
    );
    const expected = JSON.parse(readFileSync(ageAssurancePolicyPath, 'utf8'));
    assert.deepEqual(policy, expected, 'Signed age policy differs from release inputs.');
    const sdk = /^iphoneos(\d+)\.(\d+)(?:\.\d+)?$/.exec(info.DTSDKName ?? '');
    assert.ok(
      sdk && (Number(sdk[1]) > 26 || (Number(sdk[1]) === 26 && Number(sdk[2]) >= 5)),
      'The compiled SDK must include the confirmed age declaration.',
    );
    assert.match(info.CFBundleVersion, /^[1-9][0-9]{0,14}$/);
    for (const update of policy.updates) {
      assert.ok(
        BigInt(info.CFBundleVersion) >= BigInt(update.introducedBuild),
        'Age policy starts after this build.',
      );
    }
  } catch {
    findings.push({
      path: 'Info.plist',
      category: 'missing or mismatched Apple age assurance release policy',
    });
  }
  try {
    const evidence = inspect(app, info.CFBundleExecutable);
    for (const [key, description] of Object.entries({
      declaredAgeRangeEntitlement: 'signed Declared Age Range entitlement',
      declaredAgeRangeFramework: 'linked DeclaredAgeRange framework',
      permissionKitFramework: 'linked PermissionKit framework',
      declaredAgeRangeWeakLink: 'weak DeclaredAgeRange load command',
      permissionKitWeakLink: 'weak PermissionKit load command',
      nativeModule: 'compiled Amble age assurance module',
      rendererBridge: 'bundled Amble age assurance bridge',
    })) {
      if (evidence[key] !== true)
        findings.push({ path: 'native-age-assurance', category: `missing ${description}` });
    }
  } catch {
    findings.push({
      path: 'native-age-assurance',
      category: 'Apple age assurance artifact verification unavailable',
    });
  }
  return findings;
}
