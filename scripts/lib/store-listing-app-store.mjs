// App Store listing text through the App Store Connect API. Name and subtitle belong to the app
// info; description, keywords and promotional text belong to an App Store version. Writes are
// PATCH requests to existing localizations only: nothing is created, deleted or submitted.
// Credentials: ASC_API_KEY_ID, ASC_API_ISSUER_ID, ASC_API_KEY_BASE64 (CI secrets), or the
// review lane's ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 (path).
import { readFileSync } from 'node:fs';

import { assertUnchanged, normalizeText } from './store-listing-core.mjs';
import { readBack, requestJson, signJwt } from './store-listing-http.mjs';

const ORIGIN = 'https://api.appstoreconnect.apple.com';
const BUNDLE_ID = 'net.lyrestudio.lyre';
const INFO_FIELDS = new Set(['name', 'subtitle']);
const ON_SALE = new Set(['READY_FOR_SALE', 'READY_FOR_DISTRIBUTION', 'PREORDER_READY_FOR_SALE']);
const EDITABLE = new Set([
  'PREPARE_FOR_SUBMISSION',
  'DEVELOPER_REJECTED',
  'REJECTED',
  'METADATA_REJECTED',
  'INVALID_BINARY',
]);
const RETIRED = new Set([
  'REPLACED_WITH_NEW_VERSION',
  'REPLACED_WITH_NEW_INFO',
  'REMOVED_FROM_SALE',
  'DEVELOPER_REMOVED_FROM_SALE',
  'NOT_APPLICABLE',
]);

export function appStoreCredentials(env, readFile = readFileSync) {
  const keyId = env.ASC_API_KEY_ID || env.ASC_KEY_ID;
  const issuerId = env.ASC_API_ISSUER_ID || env.ASC_ISSUER_ID;
  let privateKey = '';
  if (env.ASC_API_KEY_BASE64) {
    privateKey = Buffer.from(env.ASC_API_KEY_BASE64, 'base64').toString('utf8');
  } else if (env.ASC_KEY_P8) {
    try {
      privateKey = readFile(env.ASC_KEY_P8, 'utf8');
    } catch {
      throw new Error('ASC_KEY_P8 does not name a readable file');
    }
  }
  if (!keyId || !issuerId || !privateKey) {
    throw new Error(
      'set ASC_API_KEY_ID, ASC_API_ISSUER_ID and ASC_API_KEY_BASE64, ' +
        'or ASC_KEY_ID, ASC_ISSUER_ID and ASC_KEY_P8',
    );
  }
  return { keyId, issuerId, privateKey };
}

/** Splits versions or app infos into the public one and the one not yet released. */
function currentRecords(records, kind) {
  const stateOf = ({ attributes: a }) => a.appVersionState ?? a.state ?? a.appStoreState;
  const active = records
    .map((record) => ({ ...record, listingState: stateOf(record) }))
    .filter((record) => !RETIRED.has(record.listingState));
  const onSale = active.filter((record) => ON_SALE.has(record.listingState));
  const next = active.filter((record) => !ON_SALE.has(record.listingState));
  if (onSale.length > 1 || next.length > 1) {
    throw new Error(`App Store Connect returned more than one current ${kind}; check the console`);
  }
  return { onSale: onSale[0], next: next[0] };
}

export function createAppStoreStore({ env, fetcher = fetch, now = Date.now, readFile }) {
  let credentials;

  function authorization() {
    credentials ??= appStoreCredentials(env, readFile);
    const issued = Math.floor(now() / 1000);
    const token = signJwt({
      header: { alg: 'ES256', kid: credentials.keyId, typ: 'JWT' },
      claims: {
        iss: credentials.issuerId,
        iat: issued,
        exp: issued + 600,
        aud: 'appstoreconnect-v1',
      },
      privateKey: credentials.privateKey,
      credentialName: 'the App Store Connect key',
    });
    return `Bearer ${token}`;
  }

  async function api(method, url, body) {
    // Pagination links come from the response; the token only ever goes to Apple's API origin.
    if (new URL(url, ORIGIN).origin !== ORIGIN) {
      throw new Error('App Store Connect returned a link to another origin');
    }
    return requestJson(fetcher, 'App Store Connect', new URL(url, ORIGIN).href, {
      method,
      headers: {
        Authorization: authorization(),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async function list(path) {
    const records = [];
    let url = path;
    for (let page = 0; url; page += 1) {
      if (page === 20) throw new Error('App Store Connect returned too many pages');
      const body = await api('GET', url);
      records.push(...(body.data ?? []));
      url = body.links?.next;
    }
    return records;
  }

  async function localizations(record, parent, type) {
    if (!record) return new Map();
    const found = await list(`/v1/${parent}/${encodeURIComponent(record.id)}/${type}?limit=50`);
    return new Map(found.map((item) => [item.attributes.locale, item]));
  }

  async function read(entries) {
    const apps = await list(`/v1/apps?filter%5BbundleId%5D=${BUNDLE_ID}&limit=10`);
    const app = apps.find((candidate) => candidate.attributes.bundleId === BUNDLE_ID);
    if (!app) throw new Error(`App Store Connect has no app ${BUNDLE_ID}`);
    const base = `/v1/apps/${encodeURIComponent(app.id)}`;
    const versions = currentRecords(
      await list(`${base}/appStoreVersions?filter%5Bplatform%5D=IOS&limit=50`),
      'App Store version',
    );
    const infos = currentRecords(await list(`${base}/appInfos?limit=10`), 'app info');

    const groups = {};
    for (const [key, records, parent, type] of [
      ['version', versions, 'appStoreVersions', 'appStoreVersionLocalizations'],
      ['info', infos, 'appInfos', 'appInfoLocalizations'],
    ]) {
      groups[key] = {
        records,
        type,
        onSale: await localizations(records.onSale, parent, type),
        next: await localizations(records.next, parent, type),
      };
    }

    const states = {};
    for (const entry of entries) {
      const group = groups[INFO_FIELDS.has(entry.field) ? 'info' : 'version'];
      const surfaces = {};
      for (const surface of ['onSale', 'next']) {
        const localization = group[surface].get(entry.locale);
        if (localization) {
          surfaces[surface] = normalizeText(localization.attributes[entry.field]);
        }
      }
      states[entry.id] = { surfaces, ...writeTarget(entry, group, versions) };
    }

    const managed = new Set(entries.map((entry) => entry.locale));
    const live = new Set([...groups.version.onSale.keys(), ...groups.version.next.keys()]);
    return { states, unmanaged: [...live].filter((locale) => !managed.has(locale)).sort() };
  }

  function writeTarget(entry, group, versions) {
    const { records } = group;
    const version = (versions.next ?? versions.onSale)?.attributes.versionString;
    const blocked = (reason) => ({ target: null, version, blocked: reason });
    // Apple lets promotional text change on the public version while no newer version exists.
    const surface =
      entry.field === 'promotionalText' && !versions.next && versions.onSale ? 'onSale' : 'next';
    const record = records[surface];
    if (!record) {
      return { target: null, blocked: 'create the next App Store version first' };
    }
    if (surface === 'next' && !EDITABLE.has(record.listingState)) {
      return blocked(`version ${version} is ${record.listingState} and cannot be edited`);
    }
    const localization = group[surface].get(entry.locale);
    if (!localization) return blocked(`locale ${entry.locale} is missing in App Store Connect`);
    return { target: surface, version, resource: { type: group.type, id: localization.id } };
  }

  async function publish({ entries, changes, expected }) {
    const current = await read(entries);
    assertUnchanged(entries, expected, current);
    const resources = new Map();
    for (const { id, field, value } of changes) {
      const { resource } = current.states[id];
      if (!resource) throw new Error(`${id} can no longer be written; nothing was sent`);
      const key = `${resource.type}/${resource.id}`;
      const pending = resources.get(key) ?? { ...resource, attributes: {} };
      pending.attributes[field] = value;
      resources.set(key, pending);
    }
    const sent = [];
    for (const [key, { type, id, attributes }] of resources) {
      try {
        await api('PATCH', `/v1/${type}/${encodeURIComponent(id)}`, {
          data: { type, id, attributes },
        });
      } catch (error) {
        throw new Error(
          `${error.message}\nSent before this failure: ${sent.join(', ') || 'nothing'}. ` +
            'Run a dry run before sending again.',
        );
      }
      sent.push(key);
    }
    return readBack(() => read(entries));
  }

  return { read, publish };
}
