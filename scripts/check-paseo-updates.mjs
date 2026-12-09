import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  parseRemoteHead,
  parseRemoteTags,
  selectLatestTag,
  unavailableMessage,
} from './lib/upstream-check.mjs';

// Advisory: compares the vendor snapshot recorded in docs/architecture/paseo-divergence-baseline.json
// with upstream Paseo and prints the intake commands from docs/architecture/paseo-inheritance.md.
// Pass --upstream <clone> (or set PASEO_UPSTREAM) to count commits from a local clone; otherwise
// the GitHub compare API is asked.

const repository = 'https://github.com/getpaseo/paseo';
const SHA = /^[a-f0-9]{40}$/;
const repoRoot = fileURLToPath(new URL('../', import.meta.url));

const git = (args, options = {}) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    timeout: 10000,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    ...options,
  });

function localArg() {
  const index = process.argv.indexOf('--upstream');
  return (index >= 0 ? process.argv[index + 1] : process.env.PASEO_UPSTREAM) || null;
}

// The snapshot commit message names the upstream commit: "vendor(paseo): upstream <sha> (<version>) ...".
export function parseSnapshotMessage(message) {
  const match = /upstream ([a-f0-9]{40}) \(([^)]+)\)/.exec(message ?? '');
  return match ? { sha: match[1], version: match[2] } : null;
}

async function githubAhead(base, head) {
  const response = await fetch(
    `https://api.github.com/repos/getpaseo/paseo/compare/${base}...${head}`,
    {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'amble-check-paseo-updates' },
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) throw new Error(`compare ${response.status}`);
  return (await response.json()).ahead_by;
}

// A stable tag the snapshot already contains ("v0.15.3+" is main after v0.15.3) is not news.
export function nextCommands({ tag, newestStable, head, snapshotVersion = '' }) {
  const isNew =
    newestStable && newestStable.replace(/^v/, '') !== snapshotVersion.replace(/^v|\+$/g, '');
  const ref = isNew ? newestStable : head;
  const version = isNew ? newestStable.replace(/^v/, '') : head.slice(0, 10);
  return [
    'Next (docs/architecture/paseo-inheritance.md):',
    `  git clone ${repository} <scratch>/paseo   # or: git -C <scratch>/paseo fetch --tags origin`,
    `  node scripts/paseo-vendor.mjs snapshot --upstream <scratch>/paseo --ref ${ref} --version ${version}`,
    '  node scripts/paseo-vendor.mjs plan',
    '  git merge vendor/paseo',
    `  node scripts/paseo-vendor.mjs check --write-baseline   # after the merge; records the new tag (now ${tag})`,
  ];
}

export async function checkPaseoUpdates({
  readBaseline = () =>
    readFile(
      new URL('../docs/architecture/paseo-divergence-baseline.json', import.meta.url),
      'utf8',
    ),
  readSnapshot = (tag) => git(['log', '-1', '--format=%B', `refs/tags/${tag}`], { cwd: repoRoot }),
  readHead = () => git(['ls-remote', `${repository}.git`, 'HEAD']),
  readTags = () => git(['ls-remote', '--tags', '--refs', `${repository}.git`]),
  countAhead = async (base, head) => {
    const clone = localArg();
    if (clone) return Number(git(['-C', clone, 'rev-list', '--count', `${base}..${head}`]).trim());
    return githubAhead(base, head);
  },
  log = console.log,
} = {}) {
  try {
    const { vendorTag } = JSON.parse(await readBaseline());
    const snapshot = parseSnapshotMessage(await readSnapshot(vendorTag));
    const head = parseRemoteHead(await readHead());
    if (!vendorTag || !snapshot || !SHA.test(head ?? '')) throw new Error('incomplete');
    if (head === snapshot.sha) {
      log(`[Paseo] Vendor snapshot ${vendorTag} matches upstream HEAD.`);
      return 'current';
    }
    const newestStable = selectLatestTag(
      parseRemoteTags(
        await Promise.resolve()
          .then(readTags)
          .catch(() => ''),
      ),
    );
    const ahead = await Promise.resolve()
      .then(() => countAhead(snapshot.sha, head))
      .catch(() => null);
    const count = Number.isInteger(ahead) ? `${ahead} commits` : 'an unknown number of commits';
    log(
      [
        `[Paseo] REVIEW UPSTREAM: ${vendorTag} (upstream ${snapshot.sha.slice(0, 10)}) is ${count} behind upstream HEAD ${head.slice(0, 10)}.`,
        `Newest stable tag: ${newestStable ?? 'unknown'}. ${repository}/compare/${snapshot.sha}...${head}`,
        ...nextCommands({ tag: vendorTag, newestStable, head, snapshotVersion: snapshot.version }),
      ].join('\n'),
    );
    return 'review';
  } catch {
    log(unavailableMessage('Paseo', repository));
    return 'unavailable';
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await checkPaseoUpdates();
}
