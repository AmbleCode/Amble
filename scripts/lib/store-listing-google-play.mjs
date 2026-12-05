// Google Play listing text through the Android Publisher "edits" API. Reading opens an edit and
// deletes it; publishing compares, patches, validates and commits inside one edit.
// Credentials: GOOGLE_PLAY_SERVICE_ACCOUNT_JSON (CI secret) or SUPPLY_JSON_KEY (path, as fastlane).
import { readFileSync } from 'node:fs';

import { assertUnchanged, normalizeText } from './store-listing-core.mjs';
import { readBack, requestJson, signJwt } from './store-listing-http.mjs';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications';
const PACKAGE_NAME = 'net.lyrestudio.lyre';
// Repository folder name -> Play listing language, where they differ.
const LANGUAGES = { ja: 'ja-JP' };
const languageOf = (locale) => LANGUAGES[locale] ?? locale;

export function googlePlayCredentials(env, readFile = readFileSync) {
  let raw = env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
  if (!raw && env.SUPPLY_JSON_KEY) {
    try {
      raw = readFile(env.SUPPLY_JSON_KEY, 'utf8');
    } catch {
      throw new Error('SUPPLY_JSON_KEY does not name a readable file');
    }
  }
  if (!raw) throw new Error('set GOOGLE_PLAY_SERVICE_ACCOUNT_JSON or SUPPLY_JSON_KEY');
  let account;
  try {
    // The parser's own message quotes its input, which here is the key.
    account = JSON.parse(raw);
  } catch {
    throw new Error('the Google Play service account is not valid JSON');
  }
  if (!account?.client_email || !account?.private_key) {
    throw new Error('the Google Play service account needs client_email and private_key');
  }
  return { clientEmail: account.client_email, privateKey: account.private_key };
}

export function createGooglePlayStore({ env, fetcher = fetch, now = Date.now, readFile }) {
  const app = `${API}/${PACKAGE_NAME}`;
  let authorization;

  async function authorize() {
    if (authorization) return authorization;
    const { clientEmail, privateKey } = googlePlayCredentials(env, readFile);
    const issued = Math.floor(now() / 1000);
    const assertion = signJwt({
      header: { alg: 'RS256', typ: 'JWT' },
      claims: {
        iss: clientEmail,
        scope: 'https://www.googleapis.com/auth/androidpublisher',
        aud: TOKEN_URL,
        iat: issued,
        exp: issued + 600,
      },
      privateKey,
      credentialName: 'the Google Play service account',
    });
    const body = await requestJson(fetcher, 'Google Play', TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });
    if (typeof body.access_token !== 'string') throw new Error('Google Play returned no token');
    authorization = `Bearer ${body.access_token}`;
    return authorization;
  }

  async function api(method, path, body) {
    return requestJson(fetcher, 'Google Play', `${app}${path}`, {
      method,
      headers: {
        Authorization: await authorize(),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async function openEdit() {
    const { id } = await api('POST', '/edits', {});
    if (typeof id !== 'string' || !id) throw new Error('Google Play did not open an edit');
    return `/edits/${encodeURIComponent(id)}`;
  }

  async function snapshotOf(edit, entries) {
    const { listings = [] } = await api('GET', `${edit}/listings`);
    const byLanguage = new Map(listings.map((listing) => [listing.language, listing]));
    const states = {};
    for (const entry of entries) {
      const listing = byLanguage.get(languageOf(entry.locale));
      states[entry.id] = {
        surfaces: listing ? { onSale: normalizeText(listing[entry.field]) } : {},
        target: 'onSale',
      };
    }
    const managed = new Set(entries.map((entry) => languageOf(entry.locale)));
    return {
      states,
      unmanaged: [...byLanguage.keys()].filter((language) => !managed.has(language)).sort(),
    };
  }

  // An abandoned edit expires by itself, so failing to delete one must not hide the real result.
  const discard = (edit) => api('DELETE', edit).catch(() => {});

  async function read(entries) {
    const edit = await openEdit();
    try {
      return await snapshotOf(edit, entries);
    } finally {
      await discard(edit);
    }
  }

  async function publish({ entries, changes, expected }) {
    const edit = await openEdit();
    let committing = false;
    try {
      assertUnchanged(entries, expected, await snapshotOf(edit, entries));
      const byLanguage = new Map();
      for (const { locale, field, value } of changes) {
        const language = languageOf(locale);
        byLanguage.set(language, { ...byLanguage.get(language), [field]: value });
      }
      for (const [language, fields] of byLanguage) {
        // PATCH leaves every field that is not named here as it is.
        await api('PATCH', `${edit}/listings/${encodeURIComponent(language)}`, {
          language,
          ...fields,
        });
      }
      await api('POST', `${edit}:validate`);
      committing = true;
      await api('POST', `${edit}:commit`);
    } catch (error) {
      await discard(edit);
      if (!committing) throw error;
      throw new Error(
        `${error.message}\nThe commit result is unknown. Run a dry run before sending again.`,
      );
    }
    return readBack(() => read(entries));
  }

  return { read, publish };
}
