import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  checkAndroidPromotion,
  highestPlayCode,
  internalReleaseFor,
  IOS_RESERVED_THROUGH,
  nextIosBuildNumber,
  plan,
  playClient,
  promoteAndroid,
  promoteWear,
  uploadWearBundle,
  promoteExistingAndroid,
  storeNotes,
  OTHER_MOBILE_PLATFORMS,
  submitIos,
} from './mobile-release.mjs';

test('a push releases only when the app version changed, with a new Play counter', () => {
  const current = { version: '0.2.4', androidVersionCode: 9035 };
  assert.equal(plan({ event: 'push', current, previous: { version: '0.2.3', androidVersionCode: 9034 }, notesExist: true }).release, true);
  assert.equal(plan({ event: 'push', current, previous: { version: '0.2.4', androidVersionCode: 9035 }, notesExist: true }).release, false);
  assert.equal(plan({ event: 'workflow_dispatch', current, previous: null, notesExist: false }).release, true);
  assert.throws(
    () => plan({ event: 'push', current: { version: '0.2.4', androidVersionCode: 9034 }, previous: { version: '0.2.3', androidVersionCode: 9034 }, notesExist: true }),
    /new Play counter/,
  );
  assert.throws(() => plan({ event: 'push', current: { version: '0.2.4-test', androidVersionCode: 1 }, previous: null }));
});

test('store notes drop the heading and markup and cut at a line inside the limit', () => {
  const markdown = '# Version 0.2.4\n\n## Improvements\n\n- **Plugins** update from the gallery.\n- See `Settings`.\n- [Docs](https://example.com) moved.\n';
  assert.equal(storeNotes(markdown, 500), 'Improvements\n\n• Plugins update from the gallery.\n• See Settings.\n• Docs moved.');
  const cut = storeNotes(markdown, 40);
  assert.ok(cut.length <= 40, cut);
  assert.ok(cut.endsWith('\n…'));
  assert.throws(() => storeNotes('# Version 1.0.0\n\n', 500), /empty/);
});

test('App Store notes leave out lines that name another mobile platform', () => {
  const markdown = '# Version 1.0.0\n\n- Works on Android.\n- Wear OS app.\n- From Google Play.\n- F-Droid builds.\n- Windows control works.\n';
  assert.equal(storeNotes(markdown, 500, { omit: OTHER_MOBILE_PLATFORMS }), '• Windows control works.');
});

test('iOS build numbers continue above every known build and the reservation', () => {
  assert.equal(nextIosBuildNumber([]), IOS_RESERVED_THROUGH + 1);
  assert.equal(nextIosBuildNumber(['8001234', '18000046', 'x']), IOS_RESERVED_THROUGH + 1);
  assert.equal(nextIosBuildNumber(['18000052', '18000049']), 18000053);
});

test('the highest Play code covers bundles, APKs and every track release', () => {
  assert.equal(highestPlayCode({}), 0);
  assert.equal(
    highestPlayCode({
      bundles: [{ versionCode: 9031 }],
      apks: [{ versionCode: 9020 }],
      tracks: [{ releases: [{ versionCodes: ['9034'] }, {}] }, {}],
    }),
    9034,
  );
});

function recordingClient(responses) {
  const calls = [];
  return {
    calls,
    appId: async () => 'app1',
    list: async (url) => {
      calls.push(['LIST', url]);
      return responses.list(url);
    },
    api: async (method, url, body) => {
      calls.push([method, url, body]);
      return responses.api?.(method, url, body) ?? {};
    },
  };
}

test('iOS submission waits for processing, attaches the build, sets What\'s New and submits', async () => {
  let polls = 0;
  const client = recordingClient({
    list: (url) => {
      if (url.startsWith('/v1/builds')) {
        polls += 1;
        return [{ id: 'b1', attributes: { version: '18000050', processingState: polls < 2 ? 'PROCESSING' : 'VALID' } }];
      }
      if (url.includes('/betaBuildLocalizations')) return [];
      if (url.startsWith('/v1/reviewSubmissions?')) return [];
      if (url.includes('/appStoreVersions?')) return [];
      if (url.includes('appStoreVersionLocalizations'))
        return [{ id: 'l1', attributes: { locale: 'en-US' } }, { id: 'l2', attributes: { locale: 'fr-FR' } }];
      throw new Error(url);
    },
    api: (method, url) => {
      if (method === 'POST' && url === '/v1/appStoreVersions') return { data: { id: 'v1' } };
      if (method === 'POST' && url === '/v1/reviewSubmissions') return { data: { id: 's1' } };
      return {};
    },
  });
  const result = await submitIos(client, { version: '0.2.4', build: 18000050, whatsNew: 'New', wait: async () => {} });
  assert.deepEqual(result, { storeVersion: 'v1', build: 'b1', submission: 's1' });
  const writes = client.calls.filter(([method]) => method !== 'LIST').map(([method, url]) => `${method} ${url}`);
  assert.deepEqual(writes, [
    'POST /v1/betaBuildLocalizations',
    'POST /v1/appStoreVersions',
    'PATCH /v1/appStoreVersions/v1/relationships/build',
    'PATCH /v1/appStoreVersionLocalizations/l1',
    'POST /v1/reviewSubmissions',
    'POST /v1/reviewSubmissionItems',
    'PATCH /v1/reviewSubmissions/s1',
  ]);
  const betaNotes = client.calls.find(([method, url]) => method === 'POST' && url === '/v1/betaBuildLocalizations');
  assert.deepEqual(betaNotes[2].data, {
    type: 'betaBuildLocalizations',
    attributes: { locale: 'en-US', whatsNew: 'New' },
    relationships: { build: { data: { type: 'builds', id: 'b1' } } },
  });
  const submitted = client.calls.find(([method, url]) => method === 'PATCH' && url === '/v1/reviewSubmissions/s1');
  assert.equal(submitted[2].data.attributes.submitted, true);
});

test('iOS submission withdraws an older version from review and renames it', async () => {
  let checks = 0;
  const older = (appVersionState) => [{ id: 'v0', attributes: { versionString: '0.2.3', appVersionState } }];
  const client = recordingClient({
    list: (url) => {
      if (url.startsWith('/v1/builds')) return [{ id: 'b1', attributes: { version: '18000050', processingState: 'VALID' } }];
      if (url.includes('/betaBuildLocalizations')) return [];
      if (url.startsWith('/v1/reviewSubmissions?')) return [{ id: 's0' }];
      if (url.includes('filter%5BversionString%5D')) return [{ id: 'v0' }];
      if (url.includes('/appStoreVersions?')) return older((checks += 1) < 2 ? 'WAITING_FOR_REVIEW' : 'DEVELOPER_REJECTED');
      if (url.includes('appStoreVersionLocalizations')) return [{ id: 'l1', attributes: { locale: 'en-US' } }];
      throw new Error(url);
    },
    api: (method, url) => (method === 'POST' && url === '/v1/reviewSubmissions' ? { data: { id: 's1' } } : {}),
  });
  await submitIos(client, { version: '0.2.4', build: 18000050, whatsNew: 'New', wait: async () => {} });
  const writes = client.calls.filter(([method]) => method !== 'LIST');
  assert.deepEqual(writes[1].slice(0, 2), ['PATCH', '/v1/reviewSubmissions/s0']);
  assert.equal(writes[1][2].data.attributes.canceled, true);
  assert.deepEqual(writes[2].slice(0, 2), ['PATCH', '/v1/appStoreVersions/v0']);
  assert.equal(writes[2][2].data.attributes.versionString, '0.2.4');
  assert.ok(!writes.some(([method, url]) => method === 'POST' && url === '/v1/appStoreVersions'));
});

test('iOS submission stops on a failed build and never submits', async () => {
  const client = recordingClient({
    list: () => [{ id: 'b1', attributes: { version: '18000050', processingState: 'INVALID' } }],
  });
  await assert.rejects(submitIos(client, { version: '0.2.4', build: 18000050, whatsNew: 'x', wait: async () => {} }), /INVALID/);
  assert.equal(client.calls.filter(([method]) => method !== 'LIST').length, 0);
});

test('Android promotion requires the internal build, then commits one production release', async () => {
  const calls = [];
  const client = {
    api: async (method, route, body) => {
      calls.push([method, route, body]);
      if (route.endsWith('/tracks/internal')) return { releases: [{ versionCodes: ['9035'] }] };
      return {};
    },
    withEdit: async (work) => {
      const commit = await work('/edits/e1');
      calls.push([commit ? 'COMMIT' : 'DISCARD']);
    },
  };
  await promoteAndroid(client, { versionCode: 9035, version: '0.2.4', notes: 'New' });
  assert.deepEqual(calls.map(([method, route]) => `${method}${route ? ` ${route}` : ''}`), [
    'GET /edits/e1/tracks/internal',
    'PUT /edits/e1/tracks/production',
    'COMMIT',
  ]);
  assert.deepEqual(calls[1][2].releases[0], {
    name: '0.2.4',
    versionCodes: ['9035'],
    status: 'completed',
    releaseNotes: [{ language: 'en-US', text: 'New' }],
  });
  calls.length = 0;
  await assert.rejects(promoteAndroid(client, { versionCode: 9036, version: '0.2.4', notes: 'New' }), /not on the internal track/);
  assert.ok(!calls.some(([method]) => method === 'PUT'));
});

test('a Play edit is discarded unless the work asks to commit', async () => {
  const { generateKeyPairSync } = await import('node:crypto');
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const env = {
    GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: JSON.stringify({
      client_email: 'release@example.iam.gserviceaccount.com',
      private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    }),
  };
  const seen = [];
  const fetcher = async (url, init) => {
    seen.push(`${init.method} ${new URL(url).pathname.replace(/.*\/applications\/[^/]+/u, '')}`);
    const body = url.includes('oauth2') ? { access_token: 't' } : url.endsWith('/edits') ? { id: 'e1' } : {};
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  };
  const client = playClient({ env, fetcher });
  await client.withEdit(async () => false);
  assert.deepEqual(seen, ['POST /token', 'POST /edits', 'DELETE /edits/e1']);
  seen.length = 0;
  await client.withEdit(async () => true);
  assert.deepEqual(seen, ['POST /edits', 'POST /edits/e1:validate', 'POST /edits/e1:commit']);
});

function fakePlay(tracks) {
  const calls = [];
  const client = {
    calls,
    api: async (method, route, body) => {
      calls.push([method, route, body]);
      const track = route.match(/\/tracks\/([a-z]+)$/u)?.[1];
      return method === 'GET' && track ? (tracks[track] ?? {}) : {};
    },
    withEdit: async (work) => {
      const commit = await work('/edits/e1');
      calls.push([commit ? 'COMMIT' : 'DISCARD']);
    },
  };
  return client;
}

test('the internal build to promote must hold the version code and be named for this version', () => {
  const internal = { releases: [{ name: '0.2.8', status: 'completed', versionCodes: ['9041'] }] };
  assert.equal(internalReleaseFor(internal, { versionCode: 9041, version: '0.2.8' }).name, '0.2.8');
  assert.throws(() => internalReleaseFor(internal, { versionCode: 9042, version: '0.2.8' }), /9042 is not on the internal track/);
  assert.throws(() => internalReleaseFor(internal, { versionCode: 9041, version: '0.2.9' }), /release "0.2.8", not 0.2.9/);
  assert.throws(() => internalReleaseFor({}, { versionCode: 9041, version: '0.2.8' }), /not on the internal track/);
});

test('the promotion check reads Play and discards its edit', async () => {
  const client = fakePlay({
    internal: { releases: [{ name: '0.2.8', status: 'completed', versionCodes: ['9041'] }] },
    production: { releases: [{ name: '0.2.4', status: 'completed', versionCodes: ['9035'] }] },
  });
  const report = await checkAndroidPromotion(client, { versionCode: 9041, version: '0.2.8' });
  assert.deepEqual(report, {
    internal: { name: '0.2.8', status: 'completed', versionCodes: ['9041'] },
    production: [{ name: '0.2.4', status: 'completed', versionCodes: ['9035'] }],
  });
  assert.ok(client.calls.every(([method]) => method === 'GET' || method === 'DISCARD'));
  assert.deepEqual(client.calls.at(-1), ['DISCARD']);
});

test('promoting an existing build commits one production release and uploads nothing', async () => {
  const client = fakePlay({ internal: { releases: [{ name: '0.2.8', status: 'completed', versionCodes: ['9041'] }] } });
  await promoteExistingAndroid(client, { versionCode: 9041, version: '0.2.8', notes: 'New' });
  assert.deepEqual(client.calls.map(([method, route]) => `${method}${route ? ` ${route}` : ''}`), [
    'GET /edits/e1/tracks/internal',
    'PUT /edits/e1/tracks/production',
    'COMMIT',
  ]);
  assert.deepEqual(client.calls[1][2].releases, [
    { name: '0.2.8', versionCodes: ['9041'], status: 'completed', releaseNotes: [{ language: 'en-US', text: 'New' }] },
  ]);
});

test('promoting an existing build stops before any change when the code is missing or another version', async () => {
  for (const internal of [{ releases: [] }, { releases: [{ name: '0.2.7', versionCodes: ['9041'] }] }]) {
    const client = fakePlay({ internal });
    await assert.rejects(promoteExistingAndroid(client, { versionCode: 9041, version: '0.2.8', notes: 'New' }));
    assert.ok(!client.calls.some(([method]) => method === 'PUT' || method === 'COMMIT'));
  }
});

test('the promote-only dispatch runs only the Android promotion, behind store-submission, with no iOS step', () => {
  const text = readFileSync(new URL('../.github/workflows/mobile-release.yml', import.meta.url), 'utf8').replace(/\r\n/gu, '\n');
  const jobs = new Map();
  const body = text.slice(text.indexOf('\njobs:\n') + 7);
  for (const part of body.split(/\n(?=  [a-z][a-z0-9-]*:\n)/u)) {
    const name = part.match(/^\n?  ([a-z][a-z0-9-]*):\n/u)?.[1];
    if (name) jobs.set(name, part);
  }
  const promoteOnly = ['android-promotion-check', 'android-promote-existing'];
  assert.match(jobs.get('plan'), /inputs\.android_promote_only != true/u);
  for (const [name, job] of jobs) {
    if (name === 'plan' || promoteOnly.includes(name)) continue;
    // Every other job waits for plan, so skipping plan skips it.
    assert.match(job, /needs: (?:plan|\[plan[,\]])/u, `${name} must need plan`);
  }
  for (const name of promoteOnly) {
    const job = jobs.get(name);
    assert.match(job, /inputs\.android_promote_only == true/u);
    assert.doesNotMatch(job, /ios|ASC_|app store connect|upload-google-play|android-promote\n/iu);
  }
  assert.match(jobs.get('android-promotion-check'), /run: node scripts\/mobile-release\.mjs android-promotion-check\n/u);
  assert.match(jobs.get('android-promote-existing'), /environment: store-submission\n/u);
  assert.match(jobs.get('android-promote-existing'), /needs: android-promotion-check\n/u);
  assert.match(jobs.get('android-promote-existing'), /run: node scripts\/mobile-release\.mjs android-promote-existing\n/u);
});

test('Wear OS version codes never count against the phone Play counter', () => {
  assert.equal(
    highestPlayCode({
      bundles: [{ versionCode: 9041 }, { versionCode: 1_000_009_041 }],
      tracks: [{ releases: [{ versionCodes: ['1000009041'] }] }],
    }),
    9041,
  );
});

function wearPlay({ bundles = [], uploadedCode = 1_000_009_042 } = {}) {
  const calls = [];
  const client = {
    uploadBundle: async () => {
      calls.push('upload');
      return { versionCode: uploadedCode };
    },
    api: async (method, route, body) => {
      calls.push([method, route, body]);
      if (route.endsWith('/bundles')) return { bundles };
      return { releases: [{ name: '0.2.9', versionCodes: ['1000009042'] }] };
    },
    withEdit: async (work) => assert.equal(await work('/edits/1'), true),
  };
  return { client, calls };
}

test('the Wear OS bundle goes to the Wear OS tracks, not the phone tracks', async () => {
  const release = { versionCode: 9042, version: '0.2.9' };
  const internal = wearPlay();
  await uploadWearBundle(internal.client, { ...release, bytes: Buffer.from('aab') });
  assert.ok(internal.calls.includes('upload'));
  assert.equal(internal.calls.at(-1)[1], '/edits/1/tracks/wear%3Aqa');
  assert.deepEqual(internal.calls.at(-1)[2].releases[0].versionCodes, ['1000009042']);

  const again = wearPlay({ bundles: [{ versionCode: 1_000_009_042 }] });
  await uploadWearBundle(again.client, { ...release, bytes: Buffer.from('aab') });
  assert.ok(!again.calls.includes('upload'), 'a rerun does not upload the same code twice');

  await assert.rejects(
    uploadWearBundle(wearPlay({ uploadedCode: 9042 }).client, { ...release, bytes: Buffer.from('a') }),
    /another version code/,
  );

  const production = wearPlay();
  await promoteWear(production.client, { ...release, notes: 'New' });
  assert.equal(production.calls.at(-1)[1], '/edits/1/tracks/wear%3Aproduction');
});

test('a Wear OS failure cannot fail the phone release', () => {
  const text = readFileSync(new URL('../.github/workflows/mobile-release.yml', import.meta.url), 'utf8').replace(/\r\n/gu, '\n');
  const steps = text.split(/^      - /mu).filter((step) => /android-wear-(?:internal|promote)/u.test(step));
  assert.equal(steps.length, 3);
  for (const step of steps) assert.match(step, /^        continue-on-error: true$/mu);
  // Each Wear OS step follows the phone's own, and the phone upload names only the phone bundle.
  assert.ok(text.indexOf('track: internal') < text.indexOf('android-wear-internal --bundle'));
  assert.match(text, /releaseFiles: .*-android-arm64\.aab$/mu);
  assert.ok(!text.includes('amble-android-signed/*.aab'));
});
