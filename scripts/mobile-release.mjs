#!/usr/bin/env node
// Store steps for the mobile release lane (.github/workflows/mobile-release.yml). Owner decisions,
// 2026-12-02: a stable version bump merged to main releases iOS and Android on its own, to TestFlight
// and the Play internal track automatically; App Review and the Play production track wait for one
// approval (the protected `store-submission` environment) and then happen automatically.
//
//   node scripts/mobile-release.mjs plan
//       release=true|false, version, android_version_code, notes (does release/notes/<v>.md exist).
//   node scripts/mobile-release.mjs ios-build-number        (App Store Connect key)
//       The next iOS build number: one above every build App Store Connect has, never at or below
//       the retained 18000047 reservation.
//   node scripts/mobile-release.mjs android-check-code      (Play service account)
//       The committed Play counter must be above every version code Play already has.
//   node scripts/mobile-release.mjs android-wear-internal --bundle <aab>   (Play service account)
//       Uploads the Wear OS bundle to the Wear OS internal testing track (wear:qa).
//   node scripts/mobile-release.mjs android-wear-promote                   (Play service account)
//       Releases that build to the Wear OS production track. Both Wear OS steps fail until the owner
//       adds Wear OS in Play Console; the workflow lets the phone release go on.
//   node scripts/mobile-release.mjs ios-submit --build <n>  (App Store Connect key)
//       Waits for the build, attaches it to the App Store version, sets What's New and submits it
//       for App Review.
//   node scripts/mobile-release.mjs android-promote         (Play service account)
//       Releases the internal-track build to the production track with its release notes.
//   node scripts/mobile-release.mjs android-promotion-check (Play service account)
//       Read only: the committed version code must be on the internal track as this version's release;
//       prints that release and the current production track.
//   node scripts/mobile-release.mjs android-promote-existing (Play service account)
//       The same check, then the same production release as android-promote. For a build already on
//       the internal track; uploads nothing.
//
// Credentials come from the environment only (ASC_API_KEY_ID, ASC_API_ISSUER_ID, ASC_API_KEY_BASE64;
// GOOGLE_PLAY_SERVICE_ACCOUNT_JSON). Errors never include them.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { appStoreCredentials } from './lib/store-listing-app-store.mjs';
import { googlePlayCredentials } from './lib/store-listing-google-play.mjs';
import { requestJson, signJwt } from './lib/store-listing-http.mjs';
import ambleProduct from '../app/packages/app/amble-product.cjs';

const { WEAR_VERSION_OFFSET, wearVersionCode } = ambleProduct;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const APP_VERSION_FILE = 'app/packages/app/amble-version.json';
export const BUNDLE_ID = 'net.lyrestudio.lyre';
export const PACKAGE_NAME = 'net.lyrestudio.lyre';
// Build numbers up to here were used or reserved before automation (apple-signing.py).
export const IOS_RESERVED_THROUGH = 18_000_047;
const ASC = 'https://api.appstoreconnect.apple.com';
const PLAY_TOKEN = 'https://oauth2.googleapis.com/token';
const PLAY = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE_NAME}`;
const PLAY_UPLOAD = `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PACKAGE_NAME}`;
export const WEAR_INTERNAL_TRACK = 'wear:qa';
export const WEAR_PRODUCTION_TRACK = 'wear:production';
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Whether this run releases: a manual run always does; a push only when the app version changed. */
export function plan({ event, current, previous, notesExist }) {
  assert.match(current.version, /^\d+\.\d+\.\d+$/u, 'The app version must be a stable x.y.z.');
  assert.ok(Number.isSafeInteger(current.androidVersionCode), 'Invalid androidVersionCode.');
  const changed = !previous || previous.version !== current.version;
  if (changed && previous)
    assert.ok(
      current.androidVersionCode > previous.androidVersionCode,
      'A new app version needs a new Play counter; bump with scripts/bump-foundation-version.mjs.',
    );
  return {
    release: event === 'workflow_dispatch' || changed,
    version: current.version,
    android_version_code: current.androidVersionCode,
    notes: notesExist,
  };
}

// App Review refuses App Store text that names another mobile platform (guideline 2.3.10).
export const OTHER_MOBILE_PLATFORMS = /\b(?:Android|Wear OS|Google Play|F-Droid)\b/iu;

/** Plain store text from release/notes/<version>.md, cut at a line within the store's limit. */
export function storeNotes(markdown, limit, { omit } = {}) {
  const lines = markdown
    .replace(/\r\n/gu, '\n')
    .split('\n')
    .slice(1) // "# Version X.Y.Z"
    .filter((line) => !omit?.test(line))
    .map((line) =>
      line
        .replace(/^#{1,6}\s+/u, '')
        .replace(/^\s*[-*]\s+/u, '• ')
        .replace(/\*\*([^*]+)\*\*/gu, '$1')
        .replace(/`([^`]+)`/gu, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/gu, '$1')
        .trimEnd(),
    );
  const text = lines.join('\n').replace(/\n{3,}/gu, '\n\n').trim();
  assert.ok(text, 'The release notes are empty.');
  if (text.length <= limit) return text;
  const cut = text.lastIndexOf('\n', limit - 2);
  return `${text.slice(0, cut > 0 ? cut : limit - 1).trimEnd()}\n…`;
}

export function nextIosBuildNumber(versions) {
  const numbers = versions.filter((value) => /^\d+$/u.test(value)).map(Number);
  return Math.max(IOS_RESERVED_THROUGH, ...numbers) + 1;
}

/** The highest phone code. Wear OS codes live in their own range and must not count against it. */
export function highestPlayCode({ bundles = [], apks = [], tracks = [] }) {
  const codes = [
    ...bundles.map((bundle) => Number(bundle.versionCode)),
    ...apks.map((apk) => Number(apk.versionCode)),
    ...tracks.flatMap((track) => (track.releases ?? []).flatMap((release) => (release.versionCodes ?? []).map(Number))),
  ].filter((code) => Number.isSafeInteger(code) && code < WEAR_VERSION_OFFSET);
  return codes.length ? Math.max(...codes) : 0;
}

export function appStoreClient({ env, fetcher = fetch, now = Date.now }) {
  let credentials;
  const authorization = () => {
    credentials ??= appStoreCredentials(env);
    const issued = Math.floor(now() / 1000);
    return `Bearer ${signJwt({
      header: { alg: 'ES256', kid: credentials.keyId, typ: 'JWT' },
      claims: { iss: credentials.issuerId, iat: issued, exp: issued + 600, aud: 'appstoreconnect-v1' },
      privateKey: credentials.privateKey,
      credentialName: 'the App Store Connect key',
    })}`;
  };
  const api = (method, url, body) => {
    const target = new URL(url, ASC);
    if (target.origin !== ASC) throw new Error('App Store Connect returned a link to another origin');
    return requestJson(fetcher, 'App Store Connect', target.href, {
      method,
      headers: { Authorization: authorization(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  };
  const list = async (url, pages = 20) => {
    const records = [];
    for (let page = 0, next = url; next; page += 1) {
      if (page === pages) throw new Error('App Store Connect returned too many pages');
      const body = await api('GET', next);
      records.push(...(body.data ?? []));
      next = body.links?.next;
    }
    return records;
  };
  const appId = async () => {
    const apps = await list(`/v1/apps?filter%5BbundleId%5D=${BUNDLE_ID}&limit=10`);
    const app = apps.find((candidate) => candidate.attributes?.bundleId === BUNDLE_ID);
    if (!app) throw new Error(`App Store Connect has no app ${BUNDLE_ID}`);
    return app.id;
  };
  return { api, list, appId };
}

export async function iosBuildNumber(client) {
  const app = await client.appId();
  const builds = await client.list(`/v1/builds?filter%5Bapp%5D=${app}&fields%5Bbuilds%5D=version&limit=200`, 50);
  return nextIosBuildNumber(builds.map((build) => String(build.attributes?.version ?? '')));
}

// App Store Connect keeps one unreleased version per platform. An older one that is in review or
// still editable has to be withdrawn and renamed before this version can be submitted.
const EDITABLE_STATES = ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'];
const UNRELEASED_STATES = [...EDITABLE_STATES, 'READY_FOR_REVIEW', 'WAITING_FOR_REVIEW', 'IN_REVIEW'];

async function takeOverStoreVersion(client, app, { version, wait, attempts }) {
  const submissions = await client.list(
    `/v1/reviewSubmissions?filter%5Bapp%5D=${app}&filter%5Bplatform%5D=IOS&filter%5Bstate%5D=WAITING_FOR_REVIEW,IN_REVIEW,UNRESOLVED_ISSUES&limit=10`,
  );
  for (const { id } of submissions) {
    await client.api('PATCH', `/v1/reviewSubmissions/${id}`, {
      data: { type: 'reviewSubmissions', id, attributes: { canceled: true } },
    });
  }
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const versions = await client.list(`/v1/apps/${app}/appStoreVersions?filter%5Bplatform%5D=IOS&limit=20`);
    const state = (item) => item.attributes?.appVersionState ?? item.attributes?.appStoreState;
    const pending = versions.find((item) => UNRELEASED_STATES.includes(state(item)));
    if (!pending) return;
    if (EDITABLE_STATES.includes(state(pending))) {
      if (pending.attributes.versionString !== version) {
        await client.api('PATCH', `/v1/appStoreVersions/${pending.id}`, {
          data: { type: 'appStoreVersions', id: pending.id, attributes: { versionString: version } },
        });
      }
      return;
    }
    await wait(30_000);
  }
  throw new Error('The App Store version that was in review did not become editable.');
}

export async function submitIos(client, { version, build, whatsNew, wait = sleep, attempts = 60 }) {
  const app = await client.appId();
  // Apple processes an upload before it can be attached; this is usually minutes.
  let found;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const builds = await client.list(
      `/v1/builds?filter%5Bapp%5D=${app}&filter%5Bversion%5D=${build}&filter%5BpreReleaseVersion.version%5D=${version}&limit=5`,
    );
    found = builds.find((item) => item.attributes?.version === String(build));
    if (found?.attributes?.processingState === 'VALID') break;
    if (['FAILED', 'INVALID'].includes(found?.attributes?.processingState))
      throw new Error(`App Store Connect marked build ${build} ${found.attributes.processingState}`);
    await wait(30_000);
  }
  assert.equal(found?.attributes?.processingState, 'VALID', `Build ${build} did not finish processing.`);
  const betaNotes = await client.list(`/v1/builds/${found.id}/betaBuildLocalizations?limit=50`);
  const englishBetaNotes = betaNotes.find((localization) => localization.attributes?.locale === 'en-US');
  if (englishBetaNotes) {
    await client.api('PATCH', `/v1/betaBuildLocalizations/${englishBetaNotes.id}`, {
      data: { type: 'betaBuildLocalizations', id: englishBetaNotes.id, attributes: { whatsNew } },
    });
  } else {
    await client.api('POST', '/v1/betaBuildLocalizations', {
      data: {
        type: 'betaBuildLocalizations',
        attributes: { locale: 'en-US', whatsNew },
        relationships: { build: { data: { type: 'builds', id: found.id } } },
      },
    });
  }

  await takeOverStoreVersion(client, app, { version, wait, attempts });

  const versions = await client.list(
    `/v1/apps/${app}/appStoreVersions?filter%5BversionString%5D=${version}&filter%5Bplatform%5D=IOS&limit=5`,
  );
  let storeVersion = versions[0];
  if (!storeVersion) {
    storeVersion = (
      await client.api('POST', '/v1/appStoreVersions', {
        data: {
          type: 'appStoreVersions',
          attributes: { platform: 'IOS', versionString: version },
          relationships: { app: { data: { type: 'apps', id: app } } },
        },
      })
    ).data;
  }
  await client.api('PATCH', `/v1/appStoreVersions/${storeVersion.id}/relationships/build`, {
    data: { type: 'builds', id: found.id },
  });
  const localizations = await client.list(`/v1/appStoreVersions/${storeVersion.id}/appStoreVersionLocalizations?limit=50`);
  const englishStoreNotes = localizations.find((localization) => localization.attributes?.locale === 'en-US');
  assert.ok(englishStoreNotes, 'The App Store version has no en-US localization for the English release notes.');
  await client.api('PATCH', `/v1/appStoreVersionLocalizations/${englishStoreNotes.id}`, {
    data: { type: 'appStoreVersionLocalizations', id: englishStoreNotes.id, attributes: { whatsNew } },
  });
  const submission = (
    await client.api('POST', '/v1/reviewSubmissions', {
      data: {
        type: 'reviewSubmissions',
        attributes: { platform: 'IOS' },
        relationships: { app: { data: { type: 'apps', id: app } } },
      },
    })
  ).data;
  await client.api('POST', '/v1/reviewSubmissionItems', {
    data: {
      type: 'reviewSubmissionItems',
      relationships: {
        reviewSubmission: { data: { type: 'reviewSubmissions', id: submission.id } },
        appStoreVersion: { data: { type: 'appStoreVersions', id: storeVersion.id } },
      },
    },
  });
  await client.api('PATCH', `/v1/reviewSubmissions/${submission.id}`, {
    data: { type: 'reviewSubmissions', id: submission.id, attributes: { submitted: true } },
  });
  return { storeVersion: storeVersion.id, build: found.id, submission: submission.id };
}

export function playClient({ env, fetcher = fetch, now = Date.now }) {
  let authorization;
  const authorize = async () => {
    if (authorization) return authorization;
    const { clientEmail, privateKey } = googlePlayCredentials(env);
    const issued = Math.floor(now() / 1000);
    const assertion = signJwt({
      header: { alg: 'RS256', typ: 'JWT' },
      claims: {
        iss: clientEmail,
        scope: 'https://www.googleapis.com/auth/androidpublisher',
        aud: PLAY_TOKEN,
        iat: issued,
        exp: issued + 600,
      },
      privateKey,
      credentialName: 'the Google Play service account',
    });
    const body = await requestJson(fetcher, 'Google Play', PLAY_TOKEN, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    });
    if (typeof body.access_token !== 'string') throw new Error('Google Play returned no token');
    authorization = `Bearer ${body.access_token}`;
    return authorization;
  };
  const api = async (method, route, body) =>
    requestJson(fetcher, 'Google Play', `${PLAY}${route}`, {
      method,
      headers: { Authorization: await authorize(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  /** Runs `work` inside one edit; commits only when `work` returns true, otherwise discards it. */
  const withEdit = async (work) => {
    const { id } = await api('POST', '/edits', {});
    assert.ok(typeof id === 'string' && id, 'Google Play did not open an edit');
    const edit = `/edits/${encodeURIComponent(id)}`;
    let commit = false;
    try {
      commit = await work(edit);
      if (commit) {
        await api('POST', `${edit}:validate`);
        await api('POST', `${edit}:commit`);
      }
    } finally {
      if (!commit) await api('DELETE', edit).catch(() => {});
    }
  };
  const uploadBundle = async (edit, bytes) =>
    requestJson(fetcher, 'Google Play', `${PLAY_UPLOAD}${edit}/bundles?uploadType=media`, {
      method: 'POST',
      headers: { Authorization: await authorize(), 'Content-Type': 'application/octet-stream' },
      body: bytes,
      timeoutMs: 600_000,
    });
  return { api, withEdit, uploadBundle };
}

export async function playHighestCode(client) {
  let highest = 0;
  await client.withEdit(async (edit) => {
    const [bundles, apks, tracks] = await Promise.all([
      client.api('GET', `${edit}/bundles`),
      client.api('GET', `${edit}/apks`),
      client.api('GET', `${edit}/tracks`),
    ]);
    highest = highestPlayCode({ bundles: bundles.bundles, apks: apks.apks, tracks: tracks.tracks });
    return false;
  });
  return highest;
}

function productionTrack({ versionCode, version, notes, track }) {
  return {
    track,
    releases: [
      {
        name: version,
        versionCodes: [String(versionCode)],
        status: 'completed',
        releaseNotes: [{ language: 'en-US', text: notes }],
      },
    ],
  };
}

export async function promoteAndroid(client, { versionCode, version, notes, track = 'production' }) {
  await client.withEdit(async (edit) => {
    const internal = await client.api('GET', `${edit}/tracks/internal`);
    const present = (internal.releases ?? []).some((release) => (release.versionCodes ?? []).map(String).includes(String(versionCode)));
    assert.ok(present, `Version code ${versionCode} is not on the internal track.`);
    await client.api('PUT', `${edit}/tracks/${track}`, productionTrack({ versionCode, version, notes, track }));
    return true;
  });
}

/** The internal-track release holding `versionCode`; it must be the release named `version`. */
export function internalReleaseFor(internal, { versionCode, version }) {
  const release = (internal.releases ?? []).find((candidate) =>
    (candidate.versionCodes ?? []).map(String).includes(String(versionCode)),
  );
  assert.ok(release, `Version code ${versionCode} is not on the internal track.`);
  assert.equal(
    release.name,
    version,
    `Version code ${versionCode} on the internal track is release "${release.name}", not ${version}.`,
  );
  return release;
}

const summarise = (release) => ({ name: release.name, status: release.status, versionCodes: release.versionCodes ?? [] });

/** Read only: checks the internal build and reports it with the current production track. */
export async function checkAndroidPromotion(client, { versionCode, version }) {
  let report;
  await client.withEdit(async (edit) => {
    const [internal, production] = await Promise.all([
      client.api('GET', `${edit}/tracks/internal`),
      client.api('GET', `${edit}/tracks/production`),
    ]);
    report = {
      internal: summarise(internalReleaseFor(internal, { versionCode, version })),
      production: (production.releases ?? []).map(summarise),
    };
    return false;
  });
  return report;
}

/** Releases a build already on the internal track to production; uploads nothing. */
export async function promoteExistingAndroid(client, { versionCode, version, notes, track = 'production' }) {
  await client.withEdit(async (edit) => {
    internalReleaseFor(await client.api('GET', `${edit}/tracks/internal`), { versionCode, version });
    await client.api('PUT', `${edit}/tracks/${track}`, productionTrack({ versionCode, version, notes, track }));
    return true;
  });
}

/** Puts the Wear OS bundle on its internal testing track, in an edit of its own. */
export async function uploadWearBundle(client, { bytes, versionCode, version }) {
  const code = wearVersionCode(versionCode);
  await client.withEdit(async (edit) => {
    const { bundles = [] } = await client.api('GET', `${edit}/bundles`);
    if (!bundles.some((bundle) => Number(bundle.versionCode) === code)) {
      const uploaded = await client.uploadBundle(edit, bytes);
      assert.equal(Number(uploaded.versionCode), code, 'The Wear OS bundle has another version code.');
    }
    await client.api('PUT', `${edit}/tracks/${encodeURIComponent(WEAR_INTERNAL_TRACK)}`, {
      track: WEAR_INTERNAL_TRACK,
      releases: [{ name: version, versionCodes: [String(code)], status: 'completed' }],
    });
    return true;
  });
  return code;
}

export async function promoteWear(client, { versionCode, version, notes }) {
  const code = wearVersionCode(versionCode);
  const track = WEAR_PRODUCTION_TRACK;
  await client.withEdit(async (edit) => {
    const internal = await client.api('GET', `${edit}/tracks/${encodeURIComponent(WEAR_INTERNAL_TRACK)}`);
    internalReleaseFor(internal, { versionCode: code, version });
    await client.api(
      'PUT',
      `${edit}/tracks/${encodeURIComponent(track)}`,
      productionTrack({ versionCode: code, version, notes, track }),
    );
    return true;
  });
  return code;
}

function readAppVersion(text) {
  const value = JSON.parse(text);
  return { version: value.version, androidVersionCode: value.androidVersionCode };
}

function output(values) {
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`);
  console.log(lines.join('\n'));
}

function option(args, name) {
  const index = args.indexOf(`--${name}`);
  assert.ok(index >= 0 && args[index + 1], `Pass --${name}.`);
  return args[index + 1];
}

export async function main(args = process.argv.slice(2), env = process.env, root = ROOT) {
  const current = readAppVersion(readFileSync(path.join(root, APP_VERSION_FILE), 'utf8'));
  const notesFile = path.join(root, `release/notes/${current.version}.md`);
  switch (args[0]) {
    case 'plan': {
      let previous = null;
      if (env.GITHUB_EVENT_NAME === 'push' && /^[a-f0-9]{40}$/u.test(env.BEFORE_SHA ?? '') && !/^0+$/u.test(env.BEFORE_SHA)) {
        previous = readAppVersion(
          execFileSync('git', ['-C', root, 'show', `${env.BEFORE_SHA}:${APP_VERSION_FILE}`], { encoding: 'utf8' }),
        );
      }
      output(plan({ event: env.GITHUB_EVENT_NAME, current, previous, notesExist: existsSync(notesFile) }));
      break;
    }
    case 'ios-build-number':
      output({ build_number: await iosBuildNumber(appStoreClient({ env })) });
      break;
    case 'android-check-code': {
      const highest = await playHighestCode(playClient({ env }));
      assert.ok(
        current.androidVersionCode > highest,
        `Play already has version code ${highest}; androidVersionCode ${current.androidVersionCode} must be higher.`,
      );
      output({ play_highest: highest });
      break;
    }
    case 'ios-submit': {
      const whatsNew = storeNotes(readFileSync(notesFile, 'utf8'), 4000, { omit: OTHER_MOBILE_PLATFORMS });
      output(await submitIos(appStoreClient({ env }), { version: current.version, build: Number(option(args, 'build')), whatsNew }));
      break;
    }
    case 'android-promote': {
      const notes = storeNotes(readFileSync(notesFile, 'utf8'), 500);
      await promoteAndroid(playClient({ env }), { versionCode: current.androidVersionCode, version: current.version, notes });
      output({ promoted: current.androidVersionCode });
      break;
    }
    case 'android-promotion-check': {
      storeNotes(readFileSync(notesFile, 'utf8'), 500);
      const report = await checkAndroidPromotion(playClient({ env }), {
        versionCode: current.androidVersionCode,
        version: current.version,
      });
      console.log(JSON.stringify(report, null, 2));
      break;
    }
    case 'android-promote-existing': {
      const notes = storeNotes(readFileSync(notesFile, 'utf8'), 500);
      await promoteExistingAndroid(playClient({ env }), { versionCode: current.androidVersionCode, version: current.version, notes });
      output({ promoted: current.androidVersionCode });
      const after = await checkAndroidPromotion(playClient({ env }), {
        versionCode: current.androidVersionCode,
        version: current.version,
      });
      console.log(JSON.stringify(after, null, 2));
      break;
    }
    case 'android-wear-internal': {
      const bytes = readFileSync(option(args, 'bundle'));
      const uploaded = await uploadWearBundle(playClient({ env }), {
        bytes,
        versionCode: current.androidVersionCode,
        version: current.version,
      });
      output({ wear_internal: uploaded });
      break;
    }
    case 'android-wear-promote': {
      const notes = storeNotes(readFileSync(notesFile, 'utf8'), 500);
      const promoted = await promoteWear(playClient({ env }), {
        versionCode: current.androidVersionCode,
        version: current.version,
        notes,
      });
      output({ wear_promoted: promoted });
      break;
    }
    default:
      throw new Error(
        'Use plan, ios-build-number, android-check-code, ios-submit, android-promote, android-promotion-check, android-promote-existing, android-wear-internal or android-wear-promote.',
      );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
