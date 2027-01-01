// Says which channels do not carry a release. A release is only complete when every line passes.
//
//   node scripts/verify-release-channels.mjs            the latest desktop release
//   node scripts/verify-release-channels.mjs 0.2.7      one version
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const GITHUB = 'https://api.github.com';
const SOURCE = 'AmbleCode/Amble';
const EXTENSIONS = ['lyrestudio.amble-studio', 'lyrestudio.amble-agents'];
const APK = ['Amble-Foundation-android-arm64.apk', 'SHA256SUMS-android.txt'];
const WEAR_APK = ['Amble-Foundation-wear-os.apk', 'SHA256SUMS-wear-os.txt'];
// The first release that ships the Wear OS app.
const hasWear = (version) => version.localeCompare('0.2.9', 'en', { numeric: true }) >= 0;

export const desktopAssets = (version) => [
  `Amble-Setup-${version}-x64.exe`,
  `Amble-${version}-arm64.dmg`,
  `Amble-${version}-x64.dmg`,
  `Amble-${version}-amd64.deb`,
  `Amble-${version}-x86_64.rpm`,
  'Amble-x86_64.AppImage',
  'latest.yml',
  'latest-mac.yml',
  'latest-linux.yml',
];

function client({ fetcher, token }) {
  const request = async (url, init = {}) => {
    // The token goes to GitHub's API host only, never to a look-alike name.
    const github = new URL(url).origin === new URL(GITHUB).origin;
    const response = await fetcher(url, {
      ...init,
      headers: {
        'User-Agent': 'amble-release-check',
        ...(github && token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
    assert.ok(response.ok, `${new URL(url).host} answered ${response.status}`);
    return response;
  };
  const json = async (url, init) => (await request(url, init)).json();
  const text = async (url) => (await request(url)).text();
  return { request, json, text };
}

const raw = (repository, ref, file) => `https://raw.githubusercontent.com/${repository}/${ref}/${file}`;

export async function channelChecks(version, { fetcher = fetch, token = '' } = {}) {
  const { request, json, text } = client({ fetcher, token });
  let assets;
  const releaseAssets = async () => {
    assets ??= (await json(`${GITHUB}/repos/${SOURCE}/releases/tags/v${version}`)).assets.map((a) => a.name);
    return assets;
  };
  const requireAssets = async (names) => {
    const present = await releaseAssets();
    const missing = names.filter((name) => !present.includes(name));
    assert.equal(missing.length, 0, `missing ${missing.join(', ')}`);
  };
  const image = async (tag) => {
    // GHCR refuses the anonymous token itself with 401 while the package is private.
    const { token: pull } = await json('https://ghcr.io/token?scope=repository:amblecode/amble:pull').catch(
      (error) => {
        if (!error.message.endsWith('answered 401')) throw error;
        throw new Error(`${error.message}: the amblecode/amble package is not public`);
      },
    );
    await request(`https://ghcr.io/v2/amblecode/amble/manifests/${tag}`, {
      headers: {
        Authorization: `Bearer ${pull}`,
        Accept: 'application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json',
      },
    });
  };
  // The mobile lane leaves no public artifact, so its own run for this version is the record.
  const storeStep = async (step) => {
    const { workflow_runs: runs } = await json(
      `${GITHUB}/repos/${SOURCE}/actions/workflows/mobile-release.yml/runs?branch=main&per_page=20`,
    );
    for (const run of runs) {
      const built = JSON.parse(await text(raw(SOURCE, run.head_sha, 'app/packages/app/amble-version.json')));
      if (built.version !== version) continue;
      const { jobs } = await json(`${GITHUB}/repos/${SOURCE}/actions/runs/${run.id}/jobs?per_page=100`);
      if (jobs.some((job) => job.steps?.some((s) => s.name === step && s.conclusion === 'success'))) return;
    }
    assert.fail(`no mobile release of ${version} completed "${step}"`);
  };

  const checks = {
    'Desktop downloads': () => requireAssets(desktopAssets(version)),
    'Android APK': () => requireAssets(APK),
    'Add-on bundle and catalog': async () => {
      const repo = 'AmbleCode/amble-plugins';
      const release = await json(GITHUB + '/repos/' + repo + '/releases/tags/v' + version);
      assert.equal(release.draft, false);
      assert.equal(release.prerelease, false);
      for (const name of ['amble-extensions.json', 'SHA256SUMS-extensions.txt']) {
        assert.ok(release.assets.some((asset) => asset.name === name), 'missing ' + name);
      }
      const catalog = await json(raw(repo, 'main', 'public-addons.json'));
      assert.equal(catalog.schemaVersion, 1);
      assert.ok(Array.isArray(catalog.addons), 'invalid public add-on catalog');
    },
    'iOS App Review': () => storeStep('Submit the TestFlight build for App Review'),
    'Google Play production': () => storeStep('Release the internal build to the Play production track'),
    npm: async () => {
      const tags = await json('https://registry.npmjs.org/-/package/@amblecode%2fcli/dist-tags');
      assert.equal(tags.latest, version, `npm latest is ${tags.latest}`);
    },
    'VS Code extensions': async () => {
      const body = await json('https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json;api-version=7.2-preview.1' },
        body: JSON.stringify({ filters: [{ criteria: EXTENSIONS.map((value) => ({ filterType: 7, value })) }], flags: 1 }),
      });
      const listed = body.results[0].extensions;
      assert.equal(listed.length, EXTENSIONS.length, 'an extension is not listed');
      for (const extension of listed)
        assert.equal(extension.versions[0].version, version, `${extension.extensionName} is ${extension.versions[0].version}`);
    },
    Homebrew: async () => {
      const cask = await text(raw('AmbleCode/homebrew-amble', 'HEAD', 'Casks/amble.rb'));
      assert.equal(/^\s*version "([^"]+)"/m.exec(cask)?.[1], version, 'the cask is on another version');
    },
    'Container images': async () => {
      await image(version);
      await image(`${version}-agents`);
    },
    'Web app': async () => {
      const served = await json('https://app.amblecode.com/version.json');
      assert.equal(served.version, version, `app.amblecode.com serves ${served.version}`);
    },
    Nix: async () => {
      const { workflow_runs: runs } = await json(
        `${GITHUB}/repos/${SOURCE}/actions/workflows/nix.yml/runs?branch=main&status=completed&per_page=1`,
      );
      assert.equal(runs[0]?.conclusion, 'success', 'the latest Nix run on main did not pass');
    },
  };

  if (hasWear(version)) {
    checks['Wear OS APK'] = () => requireAssets(WEAR_APK);
    checks['Google Play Wear OS'] = () => storeStep('Wear OS reached Play production');
  }

  const results = [];
  for (const [channel, check] of Object.entries(checks)) {
    try {
      await check();
      results.push({ channel, ok: true });
    } catch (error) {
      results.push({ channel, ok: false, reason: error.message.split('\n')[0] });
    }
  }
  return results;
}

export async function latestVersion({ fetcher = fetch, token = '' } = {}) {
  const { json } = client({ fetcher, token });
  const release = await json(`${GITHUB}/repos/${SOURCE}/releases/latest`);
  return release.tag_name.replace(/^v/, '');
}

async function main() {
  const token = process.env.GH_TOKEN ?? '';
  const version = process.argv[2] || (await latestVersion({ token }));
  assert.match(version, /^\d+\.\d+\.\d+$/, 'Pass a version such as 0.2.7.');
  const results = await channelChecks(version, { token });
  const lines = results.map((r) => `${r.ok ? 'PASS' : 'MISSING'}  ${r.channel}${r.ok ? '' : `: ${r.reason}`}`);
  console.log([`Amble ${version}`, ...lines].join('\n'));
  if (results.some((r) => !r.ok)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
