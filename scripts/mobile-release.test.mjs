import assert from 'node:assert/strict';
import test from 'node:test';
import {
  highestPlayCode,
  IOS_RESERVED_THROUGH,
  nextIosBuildNumber,
  plan,
  playClient,
  promoteAndroid,
  storeNotes,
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
