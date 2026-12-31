#!/usr/bin/env node
// Releases one of Amble's own plugins. The plugin release lane
// (.github/workflows/plugin-release.yml) runs `check`, `feed` and `catalogue`; people run `bump`.
//
//   node scripts/plugin-release.mjs bump <id> <version>
//       Sets every version pin (package.json, the delivery inventory, the app and server catalogues)
//       and refreshes the reviewed file list: files deleted from the plugin leave it, new tracked
//       files join it unless they are tests, development configuration or working notes. Prints the
//       list changes so the pull request shows what the release will ship.
//   node scripts/plugin-release.mjs check <id> <version>
//       Every pin agrees with <version>, the release tag matches, and the plugin may be listed.
//   node scripts/plugin-release.mjs adopt <id> <version> --zip <zip> --commit <sha> --report <report.json>
//       For an add-on released from its own repository (release/addon-repositories.json: Amble
//       Design, Video Editor) instead of `bump`: pins the exact published bytes and sets the
//       catalogue versions. Merging that pull request is the review of what will ship.
//       The report is the plugin suite's (AmbleCode/amble-plugins, suite/) and must be a pass for
//       exactly these bytes.
//   node scripts/plugin-release.mjs published <id>
//       Prints where such a release comes from (nothing for add-ons released from here).
//   node scripts/plugin-release.mjs newer <id> <version>
//       Fails unless <version> is newer than every version of <id> already offered to apps.
//   node scripts/plugin-release.mjs feed --file <addons.json> --id <id> --version <v> --zip <zip>
//       Writes the next revision of the public add-on feed (AmbleCode/amble-plugins) with this release.
//   node scripts/plugin-release.mjs catalogue --file <addons.json> --id <id>
//       Copies the reviewed catalogue entry into the plugin list (AmbleCode/amble-plugins).
//   node scripts/plugin-release.mjs standalone --id <id> [--dir <checkout>]
//       Add-ons mirrored to their own repository (release/addon-repositories.json): prints the
//       repository, or with --dir makes that checkout mirror the add-on. Never an add-on that is
//       released from that repository: it is the only source.
//
// Tags: the source tag in AmbleCode/Amble is `plugins/<id>-v<version>`; the published release on
// AmbleCode/amble-plugins is `<id>-v<version>` with `<id>-<version>.zip` and `SHA256SUMS-<id>.txt`,
// the names the host verifies before installing (curated-plugins/releases.ts).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const INVENTORY = 'scripts/built-extension-delivery/inventory.json';
export const APP_CATALOG = 'app/packages/app/src/features/plugin-inventory/extensions/built-catalog.json';
export const SERVER_CATALOG =
  'app/packages/server/src/features/plugin-inventory/curated-plugins/built-addons.json';
export const RELEASES = 'AmbleCode/amble-plugins';
const DOWNLOAD = `https://github.com/${RELEASES}/releases/download/`;
const ID = /^[a-z][a-z0-9-]{0,79}$/u;
const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/u;
export const LARGEST_ADDON_ARCHIVE_BYTES = 150 * 1024 * 1024;
/** The feed and installer accept larger archives only for the Video editor, which carries its models. */
export const addonArchiveLimit = (id) => (id === 'video-editor' ? LARGEST_ADDON_ARCHIVE_BYTES : 50 * 1024 * 1024);
// Files a plugin keeps in its folder but never ships.
const NOT_SHIPPED =
  /(^|\/)(tests?|__tests__|screenshots|e2e)\/|^scripts\/|^tools\/|^upstream\/|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)(vitest|vite)(\.[\w-]+)?\.config\.[cm]?[jt]s$|(^|\/)(tsconfig(\.[\w-]+)?\.json|package-lock\.json)$|(^|\/)\.(oxfmtignore|gitignore)$|(^|\/)(VERIFICATION|PARALLEL-WORK)\.md$/u;
const NOTICE = /^(LICENSE[\w.-]*|NOTICE(\.md)?|THIRD_PARTY_NOTICES\.md|licenses\/.+|assets\/ICONS-LICENSE\.txt)$/u;

export const releaseTag = (id, version) => `${id}-v${version}`;
export const sourceTag = (id, version) => `plugins/${id}-v${version}`;
export const archiveName = (id, version) => `${id}-${version}.zip`;
export const checksumName = (id) => `SHA256SUMS-${id}.txt`;

/** Parses `refs/tags/plugins/<id>-v<version>`. */
export function parseSourceRef(ref) {
  const match = /^refs\/tags\/plugins\/([a-z][a-z0-9-]{0,79})-v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/u.exec(
    ref ?? '',
  );
  assert.ok(match, 'Dispatch the plugin release from a plugins/<id>-v<version> tag.');
  return { id: match[1], version: match[2] };
}

/** Semantic version precedence: -1, 0 or 1. */
export function compareVersions(a, b) {
  const left = VERSION.exec(a);
  const right = VERSION.exec(b);
  assert.ok(left && right, `Not a version: ${left ? b : a}`);
  for (let i = 1; i <= 3; i += 1) {
    const difference = Number(left[i]) - Number(right[i]);
    if (difference) return Math.sign(difference);
  }
  if (!left[4] || !right[4]) return left[4] ? -1 : right[4] ? 1 : 0;
  const a4 = left[4].split('.');
  const b4 = right[4].split('.');
  for (let i = 0; i < Math.max(a4.length, b4.length); i += 1) {
    if (a4[i] === undefined) return -1;
    if (b4[i] === undefined) return 1;
    const numeric = [/^\d+$/u.test(a4[i]), /^\d+$/u.test(b4[i])];
    if (numeric[0] && numeric[1]) {
      const difference = Number(a4[i]) - Number(b4[i]);
      if (difference) return Math.sign(difference);
    } else if (numeric[0] !== numeric[1]) return numeric[0] ? -1 : 1;
    else if (a4[i] !== b4[i]) return a4[i] < b4[i] ? -1 : 1;
  }
  return 0;
}

/** MIT, Apache-2.0, or an OR choice of only those: what the gallery lists and the feed accepts. */
export function isPermissive(license) {
  if (typeof license !== 'string' || !license.trim() || /[()]/u.test(license)) return false;
  return license
    .trim()
    .split(/\s+OR\s+/iu)
    .every((part) => ['mit', 'apache-2.0'].includes(part.trim().toLowerCase()));
}

const read = (root, file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const write = (root, file, value) =>
  writeFileSync(path.join(root, file), `${JSON.stringify(value, null, 2)}\n`, 'utf8');
const entries = (value) => (Array.isArray(value) ? value : value.addons);

function locate(root, id) {
  assert.match(id, ID, 'Invalid plugin ID.');
  const inventory = read(root, INVENTORY);
  const product = inventory.products.find((entry) => entry.id === id);
  assert.ok(product, `${id} is not a reviewed product in ${INVENTORY}.`);
  // Released from its own repository: there is no source here, only the pinned published bytes.
  const external = standaloneOf(root, id)?.releasesItself === true;
  const packageFile = `${product.directory}/package.json`;
  const app = entries(read(root, APP_CATALOG)).find((entry) => entry.id === id);
  const server = entries(read(root, SERVER_CATALOG)).find((entry) => entry.id === id);
  assert.ok(app, `${id} is missing from ${APP_CATALOG}.`);
  assert.ok(server, `${id} is missing from ${SERVER_CATALOG}.`);
  return { inventory, product, external, packageFile, pkg: external ? null : read(root, packageFile), app, server };
}

/** Every pin agrees with the release, and the plugin may be listed. Returns the reviewed entry. */
export function check(root, id, version) {
  assert.match(version, VERSION, 'Invalid version.');
  const { product, external, packageFile, pkg, app, server } = locate(root, id);
  const tag = releaseTag(id, version);
  const pins = {
    ...(external ? {} : { [packageFile]: pkg.version }),
    [`${INVENTORY} (${id})`]: product.version,
    [`${APP_CATALOG} (${id})`]: app.version,
    [`${SERVER_CATALOG} (${id})`]: server.version,
  };
  for (const [where, value] of Object.entries(pins))
    assert.equal(value, version, `${where} is ${value}, not ${version}. Run: node scripts/plugin-release.mjs ${external ? 'adopt' : 'bump'} ${id} ${version}`);
  for (const [where, entry] of [[APP_CATALOG, app], [SERVER_CATALOG, server]]) {
    assert.equal(entry.releaseTag, tag, `${where} (${id}) must pin release tag ${tag}.`);
    assert.notEqual(entry.status, 'held', `${id} is held in ${where}.`);
    assert.ok(isPermissive(entry.license), `${id} is ${entry.license}; only MIT or Apache-2.0 plugins are released here.`);
  }
  if (external) {
    assert.ok(isPermissive(product.expectedLicense), `${INVENTORY} expects ${product.expectedLicense} for ${id}.`);
    assert.match(product.publishedFrom?.sha256 ?? '', /^[a-f0-9]{64}$/u, `${id} has no pinned package.`);
  } else {
    assert.ok(isPermissive(pkg.license), `${packageFile} declares ${pkg.license}.`);
    assert.equal(product.expectedLicense, pkg.license, `${INVENTORY} expects ${product.expectedLicense} for ${id}.`);
  }
  assert.deepEqual(product.blockers ?? [], [], `${id} has reviewed blockers in ${INVENTORY}.`);
  return { product, app, server };
}

function tracked(root, directory) {
  return execFileSync('git', ['-C', root, 'ls-files', '-z', '--', directory], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
    .map((name) => name.slice(directory.length + 1));
}

/** Sets one string field of the catalogue entry with this id, leaving the rest of the text as it is. */
export function setEntryField(text, id, field, value, where = 'the catalogue') {
  const marker = `"id": ${JSON.stringify(id)}`;
  const at = text.indexOf(marker);
  assert.ok(at >= 0 && text.indexOf(marker, at + 1) === -1, `Expected one ${id} entry in ${where}.`);
  const [start, end] = enclosingObject(text, at);
  // Only the entry's own top-level fields: nested objects are blanked out before matching.
  const entry = text.slice(start, end);
  const own = topLevelOnly(entry);
  const pattern = new RegExp(`("${field}":\\s*)"(?:[^"\\\\]|\\\\.)*"`, 'g');
  const matches = [...own.matchAll(pattern)];
  assert.equal(matches.length, 1, `The ${id} entry in ${where} has no single ${field}.`);
  const [match] = matches;
  const replaced = `${match[1]}${JSON.stringify(value)}`;
  return text.slice(0, start + match.index) + replaced + text.slice(start + match.index + match[0].length);
}

/** Start and end (exclusive) of the JSON object that contains `index`, skipping strings. */
function enclosingObject(text, index) {
  const spans = [];
  const stack = [];
  for (let i = 0, inString = false; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (char === '\\') i += 1;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === '{') stack.push(i);
    else if (char === '}') {
      const open = stack.pop();
      if (open <= index && index < i) spans.push([open, i + 1]);
    }
  }
  assert.ok(spans.length > 0, 'No enclosing object.');
  return spans[0]; // the innermost object that contains the marker
}

/** The object text with every nested object and array replaced by spaces of the same length. */
function topLevelOnly(entry) {
  let depth = 0;
  let out = '';
  for (let i = 0, inString = false; i < entry.length; i += 1) {
    const char = entry[i];
    const nested = depth > 1;
    if (inString) {
      if (char === '\\') {
        out += nested ? '  ' : entry.slice(i, i + 2);
        i += 1;
        continue;
      }
      if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === '{' || char === '[') depth += 1;
    else if (char === '}' || char === ']') depth -= 1;
    out += nested || depth > 1 ? (char === '\n' ? '\n' : ' ') : char;
  }
  return out;
}

/** Sets every pin to `version` and refreshes the reviewed file list. */
export function bump(root, id, version) {
  assert.match(version, VERSION, 'Invalid version.');
  const { inventory, product, external, packageFile, pkg } = locate(root, id);
  assert.ok(!external, `${id} is released from its own repository: bump it there, then use adopt here.`);
  assert.ok(
    compareVersions(version, pkg.version) > 0,
    `${version} must be newer than the current ${pkg.version}.`,
  );
  const files = tracked(root, product.directory);
  const present = new Set(files);
  const kept = product.members.filter((name) => present.has(name));
  const removed = product.members.filter((name) => !present.has(name));
  const added = files.filter((name) => !product.members.includes(name) && !NOT_SHIPPED.test(name));
  product.members = [...kept, ...added].sort();
  product.requiredNotices = [
    ...new Set([
      ...product.requiredNotices.filter((name) => present.has(name)),
      ...added.filter((name) => NOTICE.test(name)),
    ]),
  ];
  product.version = version;
  pkg.version = version;
  write(root, INVENTORY, inventory);
  write(root, packageFile, pkg);
  setCatalogueVersion(root, id, version);
  return { added, removed };
}

// The catalogues are formatter-styled: change the two values in place, not the whole file.
function setCatalogueVersion(root, id, version) {
  for (const file of [APP_CATALOG, SERVER_CATALOG]) {
    let text = readFileSync(path.join(root, file), 'utf8');
    text = setEntryField(text, id, 'version', version, file);
    text = setEntryField(text, id, 'releaseTag', releaseTag(id, version), file);
    const entry = entries(JSON.parse(text)).find((candidate) => candidate.id === id);
    assert.ok(entry.version === version && entry.releaseTag === releaseTag(id, version), `Could not update ${file}.`);
    writeFileSync(path.join(root, file), text, 'utf8');
  }
}

/** A missing, failed or unrelated plugin suite report is not a pass: the current pin stays. */
function assertSuitePassed(file, { id, version, sha256 }) {
  assert.ok(file, 'Pass --report: the plugin suite report for this package.');
  const report = JSON.parse(readFileSync(file, 'utf8'));
  assert.ok(
    report.plugin === id && report.version === version && report.sha256 === sha256,
    'The suite report is for a different package.',
  );
  assert.equal(report.verdict, 'pass', `The plugin suite did not pass ${id} ${version}.`);
}

/** Pins the package an add-on repository published and points the catalogues at it. */
export function adopt(root, id, version, { zip, commit, report }) {
  assert.match(version, VERSION, 'Invalid version.');
  const { inventory, product, external } = locate(root, id);
  assert.ok(external, `${id} is released from here: use bump.`);
  assert.ok(
    compareVersions(version, product.version) > 0,
    `${version} must be newer than the current ${product.version}.`,
  );
  assert.match(commit, /^[a-f0-9]{40}$/u, 'Pass the full commit the add-on repository released.');
  const bytes = readFileSync(zip);
  assert.ok(bytes.length > 0 && bytes.length <= addonArchiveLimit(id), 'Invalid archive size.');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  assertSuitePassed(report, { id, version, sha256 });
  product.version = version;
  product.publishedFrom = {
    tag: releaseTag(id, version),
    sha256,
    bytes: bytes.length,
    commit,
  };
  write(root, INVENTORY, inventory);
  setCatalogueVersion(root, id, version);
  return product.publishedFrom;
}

/** Where an add-on released from its own repository comes from, or null. */
export function publishedSource(root, id) {
  const { product, external } = locate(root, id);
  if (!external) return null;
  const { repository } = standaloneOf(root, id);
  const { sha256, commit } = product.publishedFrom;
  return { repository, tag: `v${product.version}`, sha256, commit: commit ?? '' };
}

const RELEASE_API = `https://api.github.com/repos/${RELEASES}/releases`;

/** Every version of this add-on that apps are already offered: hosts never replace an equal one. */
export async function offeredVersions(root, id, fetcher = fetch) {
  const json = async (url) => {
    const token = process.env.GH_TOKEN;
    const headers = url.startsWith('https://api.github.com/') && token ? { authorization: `Bearer ${token}` } : {};
    const response = await fetcher(url, { headers });
    // Unknown is not "nothing published": refuse.
    assert.ok(response.ok, `Could not read ${url}: ${response.status}`);
    return response.json();
  };
  const versions = [locate(root, id).product.version];
  const latest = await json(`${RELEASE_API}/latest`);
  const manifest = latest.assets.find((asset) => asset.name === 'amble-extensions.json');
  assert.ok(manifest, 'The latest Amble release lists no extensions.');
  for (const entry of (await json(manifest.browser_download_url)).extensions)
    if (entry.id === id) versions.push(entry.version);
  for (let page = 1; ; page += 1) {
    const releases = await json(`${RELEASE_API}?per_page=100&page=${page}`);
    for (const { tag_name: tag } of releases)
      if (tag.startsWith(`${id}-v`) && VERSION.test(tag.slice(id.length + 2))) versions.push(tag.slice(id.length + 2));
    if (releases.length < 100) return versions;
  }
}

export async function assertNewer(root, id, version, fetcher) {
  assert.match(version, VERSION, 'Invalid version.');
  for (const offered of await offeredVersions(root, id, fetcher))
    assert.ok(
      compareVersions(version, offered) > 0,
      `${id} ${offered} is already offered; ${version} would not replace an installed copy.`,
    );
}

/**
 * The rules the app applies to the whole feed (app/.../extensions/public-addons.ts). The app parses
 * the feed as one document, so a single bad entry hides every entry: never publish one.
 */
export function feedProblems(feed) {
  const problems = [];
  if (feed?.schemaVersion !== 1) problems.push('schemaVersion must be 1');
  if (!Number.isSafeInteger(feed?.revision) || feed.revision <= 0) problems.push('invalid revision');
  if (!Array.isArray(feed?.addons) || feed.addons.length > 50) return [...problems, 'addons must be a list of at most 50'];
  const seen = new Set();
  for (const entry of feed.addons) {
    const where = `entry ${entry?.id ?? '(no id)'}`;
    if (!/^[a-z][a-z0-9-]*$/u.test(entry?.id ?? '') || entry.id.length > 80) problems.push(`${where}: invalid id`);
    if (seen.has(entry?.id)) problems.push(`${where}: duplicate id`);
    seen.add(entry?.id);
    if (!/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/u.test(entry?.version ?? '')) problems.push(`${where}: invalid version`);
    if (!['plugin', 'addon'].includes(entry?.category)) problems.push(`${where}: invalid category`);
    for (const key of ['url', 'checksums'])
      if (typeof entry?.artifact?.[key] !== 'string' || !entry.artifact[key].startsWith(DOWNLOAD) || /\s/u.test(entry.artifact[key]))
        problems.push(`${where}: artifact ${key} is not on ${RELEASES}`);
    if (!/^[a-f0-9]{64}$/u.test(entry?.artifact?.sha256 ?? '')) problems.push(`${where}: invalid sha256`);
    const size = entry?.artifact?.size;
    if (!Number.isSafeInteger(size) || size <= 0 || size > addonArchiveLimit(entry?.id)) problems.push(`${where}: invalid size`);
    for (const key of ['requirements', 'setup'])
      if (!Array.isArray(entry?.[key]) || entry[key].length < 1 || entry[key].length > 10) problems.push(`${where}: ${key} must list 1 to 10 items`);
  }
  return problems;
}

/** The next public feed document with this release replacing any earlier entry for the plugin. */
export function nextFeed(feed, reviewed, { version, sha256, size }) {
  assert.equal(feed.schemaVersion, 1, 'Unknown feed schema.');
  assert.ok(Number.isSafeInteger(feed.revision) && feed.revision > 0, 'Invalid feed revision.');
  const id = reviewed.id;
  const previous = feed.addons.find((entry) => entry.id === id);
  if (previous)
    assert.ok(compareVersions(version, previous.version) > 0, `The feed already offers ${id} ${previous.version}.`);
  assert.ok(['plugin', 'addon'].includes(reviewed.category), `Unknown category for ${id}.`);
  assert.match(sha256, /^[a-f0-9]{64}$/u);
  assert.ok(Number.isSafeInteger(size) && size > 0 && size <= addonArchiveLimit(id), 'Invalid archive size.');
  const base = `${DOWNLOAD}${releaseTag(id, version)}/`;
  const entry = {
    id,
    category: reviewed.category,
    name: reviewed.name,
    version,
    license: reviewed.license,
    summary: reviewed.summary,
    reason: reviewed.reason,
    requirements: reviewed.requirements,
    setup: reviewed.setup,
    ...(reviewed.agentOperations ? { agentOperations: reviewed.agentOperations } : {}),
    ...(reviewed.demo ? { demo: reviewed.demo } : {}),
    artifact: { url: base + archiveName(id, version), checksums: base + checksumName(id), sha256, size },
  };
  const addons = previous
    ? feed.addons.map((candidate) => (candidate.id === id ? entry : candidate))
    : [...feed.addons, entry];
  const next = { schemaVersion: 1, revision: feed.revision + 1, addons };
  const problems = feedProblems(next);
  assert.ok(problems.length === 0, `The feed would be rejected by the app: ${problems.join('; ')}`);
  return next;
}

/** The plugin list with this plugin's reviewed entry. */
export function nextCatalogue(list, reviewed) {
  const all = entries(list);
  const index = all.findIndex((entry) => entry.id === reviewed.id);
  const next = index === -1 ? [...all, reviewed] : all.map((entry, i) => (i === index ? reviewed : entry));
  return Array.isArray(list) ? next : { ...list, addons: next };
}

export const ADDON_REPOSITORIES = 'release/addon-repositories.json';

/** The standalone repository an add-on is split into, or null. */
export function standaloneOf(root, id) {
  const map = read(root, ADDON_REPOSITORIES);
  assert.equal(map.schemaVersion, 1, `Unknown ${ADDON_REPOSITORIES} schema.`);
  const entry = map.addons[id];
  if (!entry) return null;
  assert.match(entry.repository, /^AmbleCode\/[A-Za-z0-9._-]+$/u, `Invalid repository for ${id}.`);
  return entry;
}

const keeps = (patterns) => (name) =>
  patterns.some((pattern) =>
    pattern.endsWith('/**') ? name.startsWith(pattern.slice(0, -2)) : name === pattern,
  );

/**
 * Makes a standalone add-on checkout mirror the add-on's folder here: every tracked file is copied,
 * files that no longer exist here are removed, and the repository's own files (`keep`) stay.
 */
export function syncStandalone({ sourceRoot, directory, targetRoot, keep, sourceFiles, targetFiles }) {
  const kept = keeps(keep);
  const source = new Set(sourceFiles.filter((name) => !kept(name)));
  const removed = targetFiles.filter((name) => !kept(name) && !source.has(name)).sort();
  for (const name of removed) rmSync(path.join(targetRoot, name));
  for (const name of source) {
    const target = path.join(targetRoot, name);
    mkdirSync(path.dirname(target), { recursive: true });
    copyFileSync(path.join(sourceRoot, directory, name), target);
  }
  return { copied: [...source].sort(), removed };
}

function option(args, name) {
  const index = args.indexOf(`--${name}`);
  assert.ok(index >= 0 && args[index + 1], `Pass --${name}.`);
  return args[index + 1];
}

export function main(args = process.argv.slice(2), root = ROOT) {
  const [command, id, version] = args;
  if (command === 'bump') {
    const { added, removed } = bump(root, id, version);
    console.log(`${id} ${version}: every pin set; release tag ${releaseTag(id, version)}.`);
    for (const name of added) console.log(`  + ${name}`);
    for (const name of removed) console.log(`  - ${name}`);
    console.log(`After review and merge, tag the exported public commit ${sourceTag(id, version)}.`);
  } else if (command === 'adopt') {
    const pin = adopt(root, id, version, {
      zip: option(args, 'zip'),
      commit: option(args, 'commit'),
      report: option(args, 'report'),
    });
    console.log(`${id} ${version} pinned to ${pin.sha256} (${pin.bytes} bytes); release tag ${releaseTag(id, version)}.`);
    console.log(`After review and merge, tag that commit on main ${sourceTag(id, version)}.`);
  } else if (command === 'published') {
    const source = publishedSource(root, id);
    if (source) for (const [key, value] of Object.entries(source)) console.log(`${key}=${value}`);
    else console.log('repository=');
  } else if (command === 'newer') {
    return assertNewer(root, id, version).then(() => console.log(`${id} ${version} is newer than anything offered.`));
  } else if (command === 'check') {
    check(root, id, version);
    console.log(`${id} ${version} is ready to release as ${releaseTag(id, version)}.`);
  } else if (command === 'feed') {
    const pluginId = option(args, 'id');
    const pluginVersion = option(args, 'version');
    const zip = option(args, 'zip');
    const file = option(args, 'file');
    const { app } = check(root, pluginId, pluginVersion);
    const bytes = readFileSync(zip);
    const feed = nextFeed(JSON.parse(readFileSync(file, 'utf8')), app, {
      version: pluginVersion,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      size: statSync(zip).size,
    });
    writeFileSync(file, `${JSON.stringify(feed, null, 2)}\n`, 'utf8');
    console.log(`revision=${feed.revision}`);
  } else if (command === 'catalogue') {
    const pluginId = option(args, 'id');
    const file = option(args, 'file');
    const { server } = locate(root, pluginId);
    writeFileSync(file, `${JSON.stringify(nextCatalogue(JSON.parse(readFileSync(file, 'utf8')), server), null, 2)}\n`, 'utf8');
  } else if (command === 'standalone') {
    const pluginId = option(args, 'id');
    const standalone = standaloneOf(root, pluginId);
    // An add-on that releases itself is the only source: it is never written from here.
    if (!standalone || (standalone.releasesItself && !args.includes('--dir'))) {
      console.log('repository=');
      return;
    }
    assert.ok(!standalone.releasesItself, `${pluginId} is released from ${standalone.repository}; nothing is mirrored into it.`);
    if (!args.includes('--dir')) {
      console.log(`repository=${standalone.repository}`);
      return;
    }
    const target = path.resolve(option(args, 'dir'));
    const { product } = locate(root, pluginId);
    const result = syncStandalone({
      sourceRoot: root,
      directory: product.directory,
      targetRoot: target,
      keep: standalone.keep,
      sourceFiles: tracked(root, product.directory),
      targetFiles: execFileSync('git', ['-C', target, 'ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean),
    });
    console.log(`copied=${result.copied.length}\nremoved=${result.removed.length}`);
    for (const name of result.removed) console.log(`  - ${name}`);
  } else {
    throw new Error('Use bump, adopt, check, published, newer, feed, catalogue or standalone. See the header of scripts/plugin-release.mjs.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    await main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
