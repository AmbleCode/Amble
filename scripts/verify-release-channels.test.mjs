import assert from 'node:assert/strict';
import test from 'node:test';
import { channelChecks, desktopAssets } from './verify-release-channels.mjs';

const answer = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });

function world(version) {
  return async (url) => {
    if (url.includes('/releases/tags/'))
      return answer({ draft: false, prerelease: false, assets: [...desktopAssets('1.2.3'), 'amble-extensions.json', 'SHA256SUMS-extensions.txt', 'Amble-Foundation-android-arm64.apk', 'SHA256SUMS-android.txt', 'Amble-Foundation-wear-os.apk', 'SHA256SUMS-wear-os.txt'].map((name) => ({ name })) });
    if (url.endsWith('public-addons.json')) return answer({ schemaVersion: 1, addons: [] });
    if (url.includes('mobile-release.yml/runs')) return answer({ workflow_runs: [{ id: 1, head_sha: 'abc' }] });
    if (url.endsWith('amble-version.json')) return answer({ version });
    if (url.includes('/runs/1/jobs'))
      return answer({ jobs: [{ steps: ['Submit the TestFlight build for App Review', 'Release the internal build to the Play production track', 'Wear OS reached Play production'].map((name) => ({ name, conclusion: 'success' })) }] });
    if (url.includes('dist-tags')) return answer({ latest: version });
    if (url.includes('extensionquery'))
      return answer({ results: [{ extensions: ['a', 'b'].map((extensionName) => ({ extensionName, versions: [{ version }] })) }] });
    if (url.endsWith('amble.rb')) return answer(`cask "amble" do\n  version "${version}"\n`);
    if (url.includes('ghcr.io/token')) return answer({ token: 't' });
    if (url.includes('ghcr.io/v2')) return answer({});
    if (url.endsWith('/version.json')) return answer({ version });
    if (url.includes('nix.yml/runs')) return answer({ workflow_runs: [{ conclusion: 'success' }] });
    throw new Error(url);
  };
}

test('a complete release passes every channel', async () => {
  const results = await channelChecks('1.2.3', { fetcher: world('1.2.3') });
  assert.deepEqual(results.filter((r) => !r.ok), []);
  assert.equal(results.length, 13);
});

test('every channel left on an older version is named', async () => {
  const results = await channelChecks('1.2.3', { fetcher: world('1.2.2') });
  assert.deepEqual(
    results.filter((r) => !r.ok).map((r) => r.channel),
    ['iOS App Review', 'Google Play production', 'npm', 'VS Code extensions', 'Homebrew', 'Web app', 'Google Play Wear OS'],
  );
});

test('releases before the Wear OS app are not asked for it', async () => {
  const results = await channelChecks('0.2.8', { fetcher: world('0.2.8') });
  assert.equal(results.length, 11);
  assert.ok(results.every((r) => !r.channel.includes('Wear')));
});
