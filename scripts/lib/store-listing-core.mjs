// Store listing text: repository files, the last-published baseline and the guard that decides
// what may be sent. No network access here. Guide: docs/releases/store-listing-sync.md.
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const STORES = {
  googlePlay: {
    label: 'Google Play',
    directory: 'app/fastlane/metadata/android',
    fields: {
      title: { file: 'title.txt', limit: 30 },
      shortDescription: { file: 'short_description.txt', limit: 80 },
      fullDescription: { file: 'full_description.txt', limit: 4000 },
    },
  },
  appStoreConnect: {
    label: 'App Store Connect',
    directory: 'app/fastlane/metadata/ios',
    // release_notes.txt is deliberately absent: the release upload owns "What's New".
    fields: {
      name: { file: 'name.txt', limit: 30 },
      subtitle: { file: 'subtitle.txt', limit: 30 },
      keywords: { file: 'keywords.txt', limit: 100 },
      promotionalText: { file: 'promotional_text.txt', limit: 170 },
      description: { file: 'description.txt', limit: 4000 },
    },
  },
};

export const BASELINE_PATH = 'app/fastlane/metadata/store-listing-baseline.json';

const REFUSALS = new Set(['drift', 'no-baseline', 'blocked']);

export const normalizeText = (value) =>
  String(value ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\s+$/, '');

export function readRepoListings(root, stores = Object.keys(STORES)) {
  const entries = [];
  for (const store of stores) {
    const { directory, fields } = STORES[store];
    const locales = readdirSync(join(root, directory), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    for (const locale of locales) {
      for (const [field, { file, limit }] of Object.entries(fields)) {
        const path = `${directory}/${locale}/${file}`;
        if (!existsSync(join(root, path))) continue;
        const value = normalizeText(readFileSync(join(root, path), 'utf8'));
        entries.push({
          id: `${store}/${locale}/${field}`,
          store,
          locale,
          field,
          path,
          limit,
          value,
        });
      }
    }
  }
  return entries;
}

export function validateRepoListings(entries) {
  const problems = [];
  for (const { path, value, limit } of entries) {
    const length = [...value].length;
    if (!length) problems.push(`${path} is empty`);
    if (length > limit) problems.push(`${path} is ${length} characters; the limit is ${limit}`);
    // A shell with the wrong code page turns Japanese and Chinese text into question marks.
    if (/\uFFFD|\?{3,}/.test(value)) problems.push(`${path} looks like damaged text encoding`);
  }
  if (problems.length) throw new Error(`invalid listing text:\n  ${problems.join('\n  ')}`);
}

export function loadBaseline(path) {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  if (data.schemaVersion !== 1 || typeof data.fields !== 'object' || !Array.isArray(data.holds)) {
    throw new Error('the baseline file must have schemaVersion 1, holds[] and fields{}');
  }
  for (const hold of data.holds) {
    if (typeof hold.field !== 'string' || typeof hold.reason !== 'string') {
      throw new Error('every hold needs a field and a reason');
    }
    if (hold.afterVersion !== undefined && !parseVersion(hold.afterVersion)) {
      throw new Error(`hold ${hold.field}: afterVersion must be x.y.z`);
    }
  }
  return data;
}

export function saveBaseline(path, baseline) {
  const fields = Object.fromEntries(
    Object.entries(baseline.fields).sort(([a], [b]) => (a < b ? -1 : 1)),
  );
  const temporary = `${path}.tmp`;
  writeFileSync(temporary, `${JSON.stringify({ ...baseline, fields }, null, 2)}\n`, 'utf8');
  renameSync(temporary, path);
}

// A baseline value is the text last published from this repository. While that text waits in an
// unreleased App Store version, `onSale` records what the public still sees.
function baselineValue(raw) {
  if (raw === undefined) return undefined;
  if (typeof raw === 'string') return { published: normalizeText(raw) };
  return {
    published: normalizeText(raw.published),
    ...(raw.onSale === undefined ? {} : { onSale: normalizeText(raw.onSale) }),
  };
}

const parseVersion = (value) =>
  /^(\d+)\.(\d+)\.(\d+)$/
    .exec(value ?? '')
    ?.slice(1)
    .map(Number);

export function versionIsAfter(version, floor) {
  const a = parseVersion(version);
  const b = parseVersion(floor);
  if (!a || !b) return false;
  for (let at = 0; at < 3; at += 1) if (a[at] !== b[at]) return a[at] > b[at];
  return false;
}

/** The text that becomes public next: the unreleased version when there is one. */
export const upcomingText = (state) => state?.surfaces.next ?? state?.surfaces.onSale;

function outsideChanges(entry, state, base) {
  const found = [];
  for (const [surface, live] of Object.entries(state.surfaces)) {
    if (live === undefined) continue;
    const known = [entry.value, base.published];
    // The public text may lag behind only while an unreleased version holds the published text.
    if (surface === 'onSale' && state.surfaces.next !== undefined) known.push(base.onSale);
    if (!known.includes(live)) found.push({ surface, recorded: base.published, live });
  }
  return found;
}

export function planListings({ entries, snapshot, baseline, publish = false, appVersion }) {
  return entries.map((entry) => {
    const state = snapshot.states[entry.id];
    if (!state) throw new Error(`the store reader returned nothing for ${entry.id}`);
    const base = baselineValue(baseline.fields[entry.id]);
    const live = upcomingText(state);
    const row = { entry, state, base, live };

    const drift = base ? outsideChanges(entry, state, base) : [];
    if (drift.length) return { ...row, status: 'drift', drift };
    if (live === undefined) {
      return { ...row, status: 'blocked', reason: 'this locale is not on the store listing' };
    }
    if (live === entry.value) return { ...row, status: 'in-sync' };

    const hold = baseline.holds.find((candidate) => candidate.field === entry.id);
    if (hold && !(hold.afterVersion && versionIsAfter(state.version, hold.afterVersion))) {
      return { ...row, status: 'held', reason: hold.reason };
    }
    if (!base) {
      return { ...row, status: 'no-baseline', reason: 'no last-published text is recorded' };
    }
    if (state.blocked) return { ...row, status: 'blocked', reason: state.blocked };
    if (entry.store === 'appStoreConnect') {
      if (appVersion && appVersion !== state.version) {
        const reason = `the store would write version ${state.version}, not ${appVersion}`;
        return { ...row, status: 'blocked', reason };
      }
      if (publish && !appVersion) {
        const reason = `pass --app-version ${state.version} to confirm the version being written`;
        return { ...row, status: 'blocked', reason };
      }
    }
    return { ...row, status: 'change' };
  });
}

export const refusedRows = (rows) => rows.filter((row) => REFUSALS.has(row.status));

/** Fails unless the store now holds exactly what was sent and nothing else moved. */
export function verifyReadback(rows, after) {
  const mismatches = [];
  for (const { entry, state, status } of rows) {
    const readback = after.states[entry.id];
    if (status === 'change') {
      const got = readback?.surfaces[state.target];
      if (got !== entry.value) {
        mismatches.push(`${entry.id}\n${indent(lineDiff(entry.value, got ?? ''))}`);
      }
    } else if (!sameSurfaces(state.surfaces, readback?.surfaces)) {
      mismatches.push(`${entry.id} changed although it was not sent`);
    }
  }
  if (mismatches.length) {
    throw new Error(`readback does not match the repository:\n${mismatches.join('\n')}`);
  }
}

export const sameSurfaces = (a, b) => Boolean(a && b) && a.onSale === b.onSale && a.next === b.next;

export function assertUnchanged(entries, expected, current) {
  const moved = entries.filter(
    ({ id }) => !sameSurfaces(expected.states[id]?.surfaces, current.states[id]?.surfaces),
  );
  if (moved.length) {
    const ids = moved.map(({ id }) => id).join(', ');
    throw new Error(`the live listing changed during this run; nothing was sent: ${ids}`);
  }
}

function record(baseline, id, published, onSale) {
  baseline.fields[id] =
    onSale === undefined || onSale === published ? published : { published, onSale };
}

/** Records fields where the store already holds the repository text. */
export function recordMatching(baseline, rows, snapshot) {
  for (const { entry } of rows) {
    const state = snapshot.states[entry.id];
    if (upcomingText(state) === entry.value) {
      record(baseline, entry.id, entry.value, state.surfaces.onSale);
    }
  }
}

/** Records live text that differs from the repository, only for a field named by the operator. */
export function acceptLive(baseline, row) {
  if (row.live === undefined) throw new Error(`${row.entry.id} has no live text to accept`);
  record(baseline, row.entry.id, row.live, row.state.surfaces.onSale);
}

/** Minimal line diff (longest common subsequence). `-` is `from`, `+` is `to`. */
export function lineDiff(from, to) {
  const a = from.split('\n');
  const b = to.split('\n');
  const common = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      common[i][j] =
        a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    }
  }
  const out = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i += 1;
      j += 1;
    } else if (i < a.length && (j >= b.length || common[i + 1][j] >= common[i][j + 1])) {
      out.push(`- ${a[i++]}`);
    } else {
      out.push(`+ ${b[j++]}`);
    }
  }
  return out.join('\n');
}

export const indent = (text, by = '      ') =>
  text
    .split('\n')
    .map((line) => `${by}${line}`)
    .join('\n');
