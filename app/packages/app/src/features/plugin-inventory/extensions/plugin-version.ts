/**
 * Plugin versions as the catalogue and the feed write them: `MAJOR.MINOR.PATCH` with an optional
 * `-prerelease`, no build metadata. Ordering follows SemVer 2.0 precedence, so
 * `0.1.0-preview.2 < 0.1.0-preview.10 < 0.1.0`.
 */
const VERSION =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/u;

interface ParsedVersion {
  core: [number, number, number];
  prerelease: string[];
}

export function parsePluginVersion(value: string): ParsedVersion | null {
  const match = VERSION.exec(value);
  if (!match) return null;
  const core = [Number(match[1]), Number(match[2]), Number(match[3])] as [number, number, number];
  if (!core.every(Number.isSafeInteger)) return null;
  return { core, prerelease: match[4] ? match[4].split(".") : [] };
}

function compareIdentifier(a: string, b: string): number {
  const numericA = /^\d+$/u.test(a);
  const numericB = /^\d+$/u.test(b);
  if (numericA && numericB) return Math.sign(Number(a) - Number(b));
  // Numeric identifiers have lower precedence than alphanumeric ones.
  if (numericA) return -1;
  if (numericB) return 1;
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Negative when `a` is older, positive when newer, 0 when equal; null when either is invalid. */
export function comparePluginVersions(a: string, b: string): number | null {
  const left = parsePluginVersion(a);
  const right = parsePluginVersion(b);
  if (!left || !right) return null;
  for (let index = 0; index < 3; index += 1) {
    const difference = left.core[index] - right.core[index];
    if (difference !== 0) return Math.sign(difference);
  }
  // A release outranks any prerelease of the same core version.
  if (left.prerelease.length === 0 || right.prerelease.length === 0)
    return Math.sign(right.prerelease.length - left.prerelease.length);
  const length = Math.max(left.prerelease.length, right.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const leftPart = left.prerelease[index];
    const rightPart = right.prerelease[index];
    if (leftPart === undefined) return -1;
    if (rightPart === undefined) return 1;
    const order = compareIdentifier(leftPart, rightPart);
    if (order !== 0) return order;
  }
  return 0;
}

/** True only when `candidate` is a valid version strictly newer than `current`. */
export function isNewerPluginVersion(candidate: string, current: string): boolean {
  const order = comparePluginVersions(candidate, current);
  return order !== null && order > 0;
}
