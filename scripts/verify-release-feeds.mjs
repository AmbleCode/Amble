#!/usr/bin/env node
// Verifies a published release's auto-update feeds against its real assets.
// Usage: node scripts/verify-release-feeds.mjs <tag> [--repo owner/name] [--hashes]
// Catches the two failures that stall installed updaters: a missing feed for a platform
// that ships an installer, and a feed whose size (or, with --hashes, SHA-512) no longer
// matches the uploaded file, as happens when notarization stapling changes the bytes.
// Every download goes through authenticated `gh`, so drafts and private repositories verify too
// (ADR-0407: the AmbleCode/Amble copy is verified as a draft before amble-releases goes public).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const tag = args.find((a) => !a.startsWith('--'));
const repoFlag = args.indexOf('--repo');
const repo = repoFlag >= 0 ? args[repoFlag + 1] : 'AmbleCode/amble-releases';
const checkHashes = args.includes('--hashes');
if (!tag) {
  console.error('Usage: verify-release-feeds.mjs <tag> [--repo owner/name] [--hashes]');
  process.exit(2);
}

// VERIFY_FEEDS_GH_SCRIPT runs a Node stand-in for gh; only the tests set it. A release run in
// GitHub Actions always uses the real, authenticated gh, whatever the environment says.
const ghScript = process.env.GITHUB_ACTIONS ? undefined : process.env.VERIFY_FEEDS_GH_SCRIPT;
const gh = (...a) =>
  ghScript
    ? execFileSync(process.execPath, [ghScript, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 })
    : execFileSync('gh', a, { encoding: 'utf8', maxBuffer: 1 << 28 });
const downloads = mkdtempSync(join(tmpdir(), 'verify-feeds-'));
process.on('exit', () => rmSync(downloads, { recursive: true, force: true }));

/** SHA-512 of one release asset, downloaded with gh's authentication (works for drafts). */
async function assetSha512(name) {
  // gh -p is a glob; release names here never contain glob characters, so refuse any that do.
  if (/[*?[\]\\/]/.test(name)) throw new Error(`unexpected asset name ${name}`);
  gh('release', 'download', tag, '-R', repo, '-p', name, '-D', downloads, '--clobber');
  const hash = createHash('sha512');
  for await (const chunk of createReadStream(join(downloads, name))) hash.update(chunk);
  rmSync(join(downloads, name), { force: true });
  return hash.digest('base64');
}
const release = JSON.parse(gh('release', 'view', tag, '-R', repo, '--json', 'assets'));
const assets = new Map(release.assets.map((a) => [a.name, a]));
const problems = [];

// Platform -> [feed, installer pattern that implies the platform ships].
const platforms = [
  ['latest.yml', /^Amble-Setup.*\.exe$/],
  ['latest-mac.yml', /\.dmg$/],
  ['latest-linux.yml', /\.AppImage$/],
];

/** electron-builder feeds here are JSON-compatible YAML or simple block YAML. */
function parseFeed(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) return JSON.parse(trimmed);
  const files = [];
  let current = null;
  for (const line of trimmed.split('\n')) {
    const item = /^\s+- url:\s*(.+)$/.exec(line);
    if (item) files.push((current = { url: item[1].trim() }));
    else if (current && /^\s+sha512:/.test(line))
      current.sha512 = line.split(':').slice(1).join(':').trim();
    else if (current && /^\s+size:/.test(line)) current.size = Number(line.split(':')[1]);
  }
  return { files };
}

for (const [feed, installer] of platforms) {
  const ships = [...assets.keys()].some((name) => installer.test(name));
  if (!assets.has(feed)) {
    if (ships)
      problems.push(
        `${feed} is missing but the release ships a ${feed.slice(7, -4) || 'windows'} installer`,
      );
    continue;
  }
  const text = gh('release', 'download', tag, '-R', repo, '-p', feed, '-O', '-');
  for (const file of parseFeed(text).files ?? []) {
    const asset = assets.get(file.url);
    if (!asset) {
      problems.push(`${feed}: ${file.url} is not a release asset`);
      continue;
    }
    if (file.size !== asset.size) {
      problems.push(`${feed}: ${file.url} size ${file.size} != uploaded ${asset.size}`);
      continue;
    }
    if (checkHashes) {
      if ((await assetSha512(file.url)) !== file.sha512) {
        problems.push(`${feed}: ${file.url} SHA-512 mismatch`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error(`Feed problems in ${repo}@${tag}:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(
  `${repo}@${tag}: all update feeds match their assets${checkHashes ? ' (hashes checked)' : ''}.`,
);
