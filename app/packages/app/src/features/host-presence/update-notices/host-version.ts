interface Version {
  core: number[];
  prerelease: string[];
}

function parse(value: string | null | undefined): Version | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(value?.trim() ?? "");
  if (!match) return null;
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4]?.split(".") ?? [],
  };
}

function comparePrerelease(a: string[], b: string[]): number {
  // A release is newer than its own prereleases.
  if (!a.length || !b.length) return b.length - a.length;
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const left = a[index];
    const right = b[index];
    if (left === right) continue;
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    return left.localeCompare(right, "en", { numeric: true });
  }
  return 0;
}

/**
 * Whether updating the computer would bring it closer to this app. A newer computer, an equal
 * one, or a version that cannot be read is no reason to offer an update.
 */
export function isHostOlderThanApp(
  appVersion: string | null | undefined,
  hostVersion: string | null | undefined,
): boolean {
  const app = parse(appVersion);
  const host = parse(hostVersion);
  if (!app || !host) return false;
  for (let index = 0; index < 3; index += 1) {
    if (host.core[index] !== app.core[index]) return host.core[index] < app.core[index];
  }
  return comparePrerelease(host.prerelease, app.prerelease) < 0;
}
