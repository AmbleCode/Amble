#!/usr/bin/env node
// Refuses an official plugin listing that cannot ship. Amble's Plugins list installs these from
// their own public repositories at a pinned commit, so this reads that commit and requires what
// the app relies on: the same listing in both catalogues, a real commit, the listed id, version and
// licence, and for Amble Design the preview script the desktop admits by hash.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { OWN_REPOSITORY } from './plugin-release.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const APP_LIST = 'app/packages/app/src/features/plugin-inventory/plugin-directory/catalog.json';
export const SERVER_LIST = 'app/packages/server/src/features/plugin-inventory/curated-plugins/catalog.json';
export const OVERLAY_DIGEST =
  'app/packages/desktop/src/features/safety/renderer-security/design-overlay-digest.gen.ts';
const OVERLAY_FILE = 'client/comments/overlay-runtime.ts';
// A listing pins a release commit, which holds the built interface a person's computer cannot make.
const BUILT_FILE = {
  'amble-design': 'client/codesign/generated/ui.cjs',
  'video-editor': 'editor-web/manifest.json',
};

/** The hash of the script Amble Design injects, computed as build-design-overlay.mjs does. */
export function overlayHash(source) {
  const match = source.match(/export const OVERLAY_RUNTIME_SOURCE = String\.raw`([\s\S]*?)`;/u);
  assert.ok(match, 'The preview script literal is missing.');
  return `sha256-${createHash('sha256').update(match[1].replace(/\r\n?/gu, '\n')).digest('base64')}`;
}

async function readPublic(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  assert.ok(response.ok, `${url} returned ${response.status}.`);
  return response.text();
}

export async function checkPins(root = ROOT, load = readPublic) {
  const read = (file) => readFileSync(path.join(root, file), 'utf8');
  const [app, server] = [APP_LIST, SERVER_LIST].map((file) => JSON.parse(read(file)).entries);
  for (const id of OWN_REPOSITORY) {
    const listingId = `amble/${id}`;
    const entry = app.find((candidate) => candidate.id === listingId);
    assert.ok(entry, `${listingId} is not in the Plugins list.`);
    assert.ok(
      isDeepStrictEqual(entry, server.find((candidate) => candidate.id === listingId)),
      `${listingId} differs between the app and server lists.`,
    );
    const { commit, remote, kind } = entry.artifact;
    assert.equal(kind, 'git', `${listingId} must be a Git listing.`);
    assert.match(remote, /^https:\/\/github\.com\/AmbleCode\/[\w.-]+\.git$/u);
    assert.ok(
      /^[0-9a-f]{40}$/u.test(commit) && !/^0+$/u.test(commit),
      `${listingId} still has the placeholder commit. Pin the plugin repository's merged commit.`,
    );
    assert.equal(entry.installInput.ref, commit, `${listingId} installs a different commit.`);
    const base = `https://raw.githubusercontent.com/${remote.slice('https://github.com/'.length, -4)}/${commit}/`;
    const manifest = JSON.parse(await load(`${base}amble-plugin.json`));
    const pkg = JSON.parse(await load(`${base}package.json`));
    assert.equal(manifest.id, entry.runtimeId, `${listingId}: the commit holds ${manifest.id}.`);
    assert.equal(pkg.version, entry.version, `${listingId}: the commit is ${pkg.version}, listed ${entry.version}.`);
    assert.equal(pkg.license, 'Apache-2.0', `${listingId}: the commit declares ${pkg.license}.`);
    await load(`${base}${BUILT_FILE[id]}`);
    if (id === 'amble-design') {
      const hash = overlayHash(await load(`${base}${OVERLAY_FILE}`));
      assert.ok(
        read(OVERLAY_DIGEST).includes(JSON.stringify(hash)),
        `${listingId}: the desktop would block this commit's preview script (${hash}).`,
      );
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await checkPins();
  console.log('Official plugin pins are ready to ship.');
}
