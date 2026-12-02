import type { CaptureTarget, ConfiguredStreamApp } from "./source-registry.js";

/**
 * Maps a configured `remoteDesktop.streamApps` entry to a live capture source,
 * keeping the Electron source id host-side. The comparison is pure so the
 * matching rules are testable without Electron; the caller supplies the source
 * list (in production `desktopCapturer.getSources`).
 *
 * A target resolves by exact source id first, then by a unique exact title,
 * then by a unique basename contained in a title. An ambiguous title fails
 * closed instead of selecting whichever window Electron listed first.
 */

export interface CaptureSourceDescriptor {
  id: string;
  name: string;
  iconPngDataUrl?: string;
}

export type ResolveCaptureTarget = (app: ConfiguredStreamApp) => Promise<CaptureTarget | null>;
export type ResolveCaptureTargets = (
  apps: readonly ConfiguredStreamApp[],
) => Promise<readonly (CaptureTarget | null)[]>;

export function matchCaptureTarget(
  app: ConfiguredStreamApp,
  sources: readonly CaptureSourceDescriptor[],
): CaptureTarget | null {
  const exactId = sources.find((source) => source.id === app.targetRef.trim());
  if (exactId) return captureTarget(exactId);

  const candidates = captureLabelCandidates(app);
  for (const candidate of candidates) {
    const exactNames = sources.filter((source) => normalize(source.name) === candidate);
    if (exactNames.length > 1) return null;
    if (exactNames[0]) return captureTarget(exactNames[0]);
  }
  for (const candidate of candidates) {
    const partial = sources.filter((source) => normalize(source.name).includes(candidate));
    if (partial.length > 1) return null;
    if (partial[0]) return captureTarget(partial[0]);
  }
  return null;
}

function captureTarget(source: CaptureSourceDescriptor): CaptureTarget {
  return {
    rawSourceId: source.id,
    label: source.name,
    ...(source.iconPngDataUrl ? { iconPngDataUrl: source.iconPngDataUrl } : {}),
  };
}

/** Order matters: an explicit display label wins over the target's basename. */
function captureLabelCandidates(app: ConfiguredStreamApp): string[] {
  const candidates: string[] = [];
  const label = normalize(app.displayLabel ?? "");
  if (label) candidates.push(label);
  const basename = basenameOf(app.targetRef);
  if (basename && !candidates.includes(basename)) candidates.push(basename);
  return candidates;
}

function basenameOf(targetRef: string): string | null {
  const parts = targetRef
    .trim()
    .split(/[\\/]+/)
    .filter((part) => part.length > 0);
  const last = parts.at(-1);
  return last ? normalize(last) : null;
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

export function createCaptureTargetResolver(
  listSources: () => Promise<readonly CaptureSourceDescriptor[]>,
): ResolveCaptureTarget {
  return async (app) => matchCaptureTarget(app, await listSources());
}

/** Share one fresh enumeration across the saved apps in a registry refresh. */
export function createCaptureTargetsResolver(
  listSources: () => Promise<readonly CaptureSourceDescriptor[]>,
): ResolveCaptureTargets {
  return async (apps) => {
    if (apps.length === 0) return [];
    const sources = await listSources();
    return apps.map((app) => matchCaptureTarget(app, sources));
  };
}
