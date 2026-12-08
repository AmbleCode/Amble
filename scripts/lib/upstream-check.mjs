import { createHash } from 'node:crypto';

const COMMIT_SHA = /^[a-f0-9]{40}$/;
const REMOTE_HEAD = /^([a-f0-9]{40})\s+HEAD$/m;

export function parseRemoteHead(stdout) {
  return (stdout ?? '').match(REMOTE_HEAD)?.[1] ?? null;
}

export function parseRemoteTags(stdout) {
  return (stdout ?? '')
    .split('\n')
    .map((line) => line.split('\t')[1])
    .filter(Boolean)
    .map((ref) => ref.replace(/^refs\/tags\//, ''));
}

function compareNumericVersions(left, right) {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

export function selectLatestTag(tags, pattern = '^v?\\d+\\.\\d+\\.\\d+$') {
  const matcher = new RegExp(pattern);
  return (
    tags
      .filter((tag) => matcher.test(tag))
      .map((tag) => ({ tag, numeric: tag.replace(/^v/, '') }))
      .filter((entry) => /^\d+(\.\d+)*$/.test(entry.numeric))
      .sort((left, right) => compareNumericVersions(right.numeric, left.numeric))[0]?.tag ?? null
  );
}

export function unavailableMessage(name, repository) {
  return `[${name}] CHECK UNAVAILABLE: Could not verify upstream updates. Check manually before updating Amble: ${repository}/commits/HEAD`;
}

export function evaluateCommit({ name, repository, pinned, head }) {
  if (!COMMIT_SHA.test(pinned ?? '') || !COMMIT_SHA.test(head ?? '')) {
    return { status: 'unavailable', message: unavailableMessage(name, repository) };
  }
  if (head === pinned) {
    return {
      status: 'current',
      head,
      message: `[${name}] Integrated revision matches upstream HEAD.`,
    };
  }
  return {
    status: 'review',
    head,
    message: `[${name}] REVIEW UPSTREAM: ${name} HEAD differs from Amble's integrated revision. Check changes before updating Amble.\n${repository}/compare/${pinned}...${head}`,
  };
}

async function evaluateVersion(project, { listRemote }) {
  const name = project.name ?? project.id;
  const repository = project.repository;
  try {
    if (project.check?.type === 'tag') {
      const tags = parseRemoteTags(await listRemote(repository, { tags: true }));
      const latest = selectLatestTag(tags, project.check.tagPattern);
      if (!latest) throw new Error('No matching upstream tag');
      if (!project.pinned) {
        return {
          id: project.id,
          status: 'tracked',
          ref: latest,
          message: `[${name}] TRACK: newest upstream release is ${latest}.`,
        };
      }
      if (project.pinned === latest) {
        return {
          id: project.id,
          status: 'current',
          ref: latest,
          message: `[${name}] Pinned release matches the newest upstream tag (${latest}).`,
        };
      }
      return {
        id: project.id,
        status: 'review',
        ref: latest,
        message: `[${name}] REVIEW UPSTREAM: pinned ${project.pinned}, newest upstream tag ${latest}. ${repository}/releases`,
      };
    }
    const head = parseRemoteHead(await listRemote(repository, { ref: 'HEAD' }));
    return {
      id: project.id,
      ...evaluateCommit({ name, repository, pinned: project.pinned, head }),
    };
  } catch {
    return { id: project.id, status: 'unavailable', message: unavailableMessage(name, repository) };
  }
}

/** Hash of a license text, ignoring line endings and trailing whitespace. */
export function licenseDigest(text) {
  const normal = text
    .replaceAll('\r\n', '\n')
    .replaceAll('\r', '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
  return createHash('sha256').update(normal).digest('hex');
}

export function rawFileUrl(repository, ref, path) {
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(repository ?? '');
  if (!match) return null;
  return `https://raw.githubusercontent.com/${match[1]}/${match[2]}/${encodeURIComponent(ref)}/${path
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
}

/**
 * Compares each pinned license file with the upstream copy at the revision Amble would move to.
 * A changed license is always a review, since redistribution terms may have changed.
 */
export async function checkLicenses(project, ref, { fetchFile }) {
  const name = project.name ?? project.id;
  const pins = Array.isArray(project.licenses) ? project.licenses : [];
  if (!pins.length) {
    return {
      status: 'unpinned',
      message: `[${name}] LICENSE UNPINNED: no license file is recorded for this upstream.`,
    };
  }
  if (typeof fetchFile !== 'function') return { status: 'unavailable', message: '' };
  const changed = [];
  for (const pin of pins) {
    try {
      const text = await fetchFile(project.repository, ref ?? 'HEAD', pin.path);
      if (licenseDigest(text) !== pin.sha256) changed.push(pin.path);
    } catch {
      return {
        status: 'unavailable',
        message: `[${name}] LICENSE CHECK UNAVAILABLE: could not read ${pin.path}. Check it manually: ${project.repository}`,
      };
    }
  }
  if (changed.length) {
    return {
      status: 'review',
      message: `[${name}] REVIEW LICENSE CHANGED: ${changed.join(', ')} differs from the reviewed text. Re-read the terms before updating or shipping. ${project.repository}`,
    };
  }
  return { status: 'current', message: '' };
}

const DECISIONS = new Set(['adopt', 'adapt', 'decline', 'pending-owner']);

function decisionLogProblem(log, project) {
  if (!log || typeof log !== 'object') return 'the decision log is not an object';
  if (log.schemaVersion !== 1) return 'schemaVersion must be 1';
  if (log.project !== project.id) return `project must be "${project.id}"`;
  if (!Array.isArray(log.entries)) return 'entries must be an array';
  if (log.routine !== undefined && !Array.isArray(log.routine)) return 'routine must be an array';

  const seen = new Set();
  const groups = [
    ...log.entries.map((entry) => ({ entry, kind: 'entry' })),
    ...(log.routine ?? []).map((entry) => ({ entry, kind: 'routine' })),
  ];
  for (const { entry, kind } of groups) {
    const label = entry?.id ?? entry?.system ?? kind;
    if (!Array.isArray(entry?.commits) || !entry.commits.length) {
      return `${label} has no commits`;
    }
    for (const sha of entry.commits) {
      if (!COMMIT_SHA.test(sha ?? '')) return `${label} has a malformed commit`;
      if (seen.has(sha)) return `${label} repeats commit ${sha.slice(0, 7)}`;
      seen.add(sha);
    }
    if (kind === 'entry') {
      if (!DECISIONS.has(entry.decision)) return `${label} has an unknown decision`;
      for (const field of ['system', 'reason', 'date', 'location']) {
        if (typeof entry[field] !== 'string' || !entry[field].trim()) {
          return `${label} is missing ${field}`;
        }
      }
    } else if (typeof entry.reason !== 'string' || !entry.reason.trim()) {
      return `${label} is missing reason`;
    }
  }
  return null;
}

function normaliseCommitList(list) {
  if (Array.isArray(list)) return { commits: list, total: list.length };
  if (Array.isArray(list?.commits)) {
    return {
      commits: list.commits,
      total: Number.isInteger(list.total) ? list.total : list.commits.length,
    };
  }
  throw new Error('commit list unavailable');
}

/**
 * Compares commits between the pin and upstream HEAD with a required decision log.
 * A covered range passes; a new commit without an entry fails so a new upstream system
 * cannot land silently. A pending-owner entry is recorded but still fails loudly.
 */
export async function evaluateDecisions({ project, pinned, head, listCommits, readDecisionLog }) {
  const name = project.name ?? project.id;
  const path = project.decisionLog ?? 'its decision log';
  let parsed;
  try {
    parsed = JSON.parse(await readDecisionLog(path));
  } catch {
    return {
      status: 'review',
      message: `[${name}] REVIEW DECISIONS: cannot read ${path}. Record each new upstream system before updating Amble.`,
    };
  }
  const problem = decisionLogProblem(parsed, project);
  if (problem) {
    return {
      status: 'review',
      message: `[${name}] REVIEW DECISIONS: ${path} is invalid (${problem}).`,
    };
  }
  if (typeof listCommits !== 'function') {
    return { status: 'unavailable', message: unavailableMessage(name, project.repository) };
  }
  let commits;
  let total;
  try {
    ({ commits, total } = normaliseCommitList(
      await listCommits(project.repository, { from: pinned, to: head }),
    ));
  } catch {
    return { status: 'unavailable', message: unavailableMessage(name, project.repository) };
  }
  if (total > commits.length) {
    return {
      status: 'unavailable',
      message: `[${name}] CHECK UNAVAILABLE: the upstream commit list is truncated (${commits.length} of ${total}). Compare manually: ${project.repository}/compare/${pinned}...${head}`,
    };
  }
  const covered = new Set([
    ...parsed.entries.flatMap((entry) => entry.commits),
    ...(parsed.routine ?? []).flatMap((entry) => entry.commits),
  ]);
  const missing = commits.filter((commit) => !covered.has(commit.sha));
  const pending = parsed.entries.filter((entry) => entry.decision === 'pending-owner');

  const lines = [];
  if (missing.length) {
    const listed = missing
      .slice(0, 20)
      .map((commit) => `  ${commit.sha.slice(0, 7)} ${commit.message ?? ''}`.trimEnd());
    const more =
      missing.length > listed.length ? `\n  ... ${missing.length - listed.length} more` : '';
    lines.push(
      `[${name}] REVIEW DECISIONS MISSING: ${missing.length} of ${commits.length} new commits have no recorded decision:\n${listed.join('\n')}${more}`,
      `Record adopt, adapt, decline or pending-owner for each new system in ${path}. ${project.repository}/compare/${pinned}...${head}`,
    );
  }
  for (const entry of pending) {
    lines.push(
      `[${name}] REVIEW DECISION PENDING (owner): ${entry.system} (${entry.id}). Recommendation: ${entry.reason}`,
    );
  }
  if (lines.length) return { status: 'review', message: lines.join('\n') };
  return {
    status: 'current',
    message: `[${name}] ${commits.length} upstream commits since ${pinned.slice(0, 7)} are recorded (${parsed.entries.length} decisions, ${parsed.routine?.length ?? 0} routine groups, 0 pending). Pin stays at ${pinned.slice(0, 7)} until integration.`,
  };
}

export async function evaluateProject(
  project,
  { listRemote, fetchFile, listCommits, readDecisionLog },
) {
  const version = await evaluateVersion(project, { listRemote });
  const license = await checkLicenses(project, version.ref ?? 'HEAD', { fetchFile });
  let result = version;
  if (project.decisions === 'required' && version.status === 'review' && version.head) {
    result = await evaluateDecisions({
      project,
      pinned: project.pinned,
      head: version.head,
      listCommits,
      readDecisionLog,
    });
  }
  if (license.status === 'review') {
    return {
      ...result,
      status: 'review',
      message: `${result.message}
${license.message}`,
    };
  }
  if (license.message) {
    return {
      ...result,
      status:
        result.status === 'current' && license.status === 'unavailable'
          ? 'unavailable'
          : result.status,
      message: `${result.message}
${license.message}`,
    };
  }
  return result;
}

export async function checkUpstreamUpdates({
  readManifest,
  listRemote,
  fetchFile,
  listCommits,
  readDecisionLog,
  log = console.log,
} = {}) {
  let manifest;
  try {
    manifest = JSON.parse(await readManifest());
  } catch {
    log('[upstream] CHECK UNAVAILABLE: Could not read the tracked-upstream manifest.');
    return { status: 'unavailable', results: [] };
  }
  const projects = Array.isArray(manifest?.projects) ? manifest.projects : [];
  const results = [];
  for (const project of projects) {
    const result = await evaluateProject(project, {
      listRemote,
      fetchFile,
      listCommits,
      readDecisionLog,
    });
    results.push(result);
    log(result.message);
  }
  const status = results.some((result) => result.status === 'review')
    ? 'review'
    : results.some((result) => result.status === 'unavailable')
      ? 'unavailable'
      : 'current';
  return { status, results };
}
