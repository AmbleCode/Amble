import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

export function checkIosAgeAssuranceSdk(version) {
  const match = /^(\d+)\.(\d+)(?:\.\d+)?$/.exec(version);
  assert.ok(
    match && (Number(match[1]) > 26 || (Number(match[1]) === 26 && Number(match[2]) >= 5)),
    'AGE_ASSURANCE_SDK_UNSUPPORTED: iPhoneOS SDK 26.5 or later is required.',
  );
  return { verified: true, sdkVersion: version, minimumSdk: '26.5' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    console.log(JSON.stringify(checkIosAgeAssuranceSdk(process.argv[2] ?? '')));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
