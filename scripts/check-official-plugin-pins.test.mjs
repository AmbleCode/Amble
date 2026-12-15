import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { APP_LIST, checkPins, OVERLAY_DIGEST, overlayHash, SERVER_LIST } from './check-official-plugin-pins.mjs';

const COMMIT = 'a'.repeat(40);
const OVERLAY = 'export const OVERLAY_RUNTIME_SOURCE = String.raw`run();`;';

function listing(id, repository, commit) {
  return {
    id: `amble/${id}`,
    runtimeId: id,
    version: '0.2.0',
    installInput: { source: `github:AmbleCode/${repository}`, ref: commit },
    artifact: { kind: 'git', remote: `https://github.com/AmbleCode/${repository}.git`, commit },
  };
}

function fixture(t, { commit = COMMIT, server, digest = overlayHash(OVERLAY) } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'plugin-pins-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const entries = [listing('amble-design', 'amble-design', commit), listing('video-editor', 'amble-video-editor', commit)];
  const put = (file, text) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  put(APP_LIST, JSON.stringify({ entries }));
  put(SERVER_LIST, JSON.stringify({ entries: server ?? entries }));
  put(OVERLAY_DIGEST, `export const designOverlayHash = ${JSON.stringify(digest)};\n`);
  return root;
}

const published = ({ version = '0.2.0', license = 'Apache-2.0', built = true } = {}) =>
  async (url) => {
    if (!built && url.endsWith('editor-web/manifest.json')) throw new Error(`${url} returned 404.`);
    if (url.endsWith('amble-plugin.json'))
      return JSON.stringify({ id: url.includes('video') ? 'video-editor' : 'amble-design' });
    if (url.endsWith('package.json')) return JSON.stringify({ version, license });
    return OVERLAY;
  };

test('accepts a pinned listing that matches its repository', async (t) => {
  await checkPins(fixture(t), published());
});

test('refuses a placeholder, drifted lists and a commit that does not match the listing', async (t) => {
  await assert.rejects(checkPins(fixture(t, { commit: '0'.repeat(40) }), published()), /placeholder/);
  await assert.rejects(checkPins(fixture(t, { server: [] }), published()), /differs/);
  await assert.rejects(checkPins(fixture(t), published({ version: '0.1.0' })), /listed 0\.2\.0/);
  await assert.rejects(checkPins(fixture(t), published({ license: 'MIT' })), /declares MIT/);
  await assert.rejects(checkPins(fixture(t), published({ built: false })), /returned 404/);
  await assert.rejects(checkPins(fixture(t, { digest: 'sha256-other' }), published()), /block this commit/);
});
