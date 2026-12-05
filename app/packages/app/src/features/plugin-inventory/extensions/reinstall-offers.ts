import type { BuiltExtension } from "./built-catalog";
import type { ExtensionDownloads, ReleasedExtension } from "./release-downloads";

export interface ReinstallTarget {
  entry: BuiltExtension;
  download: ReleasedExtension;
}

/**
 * The host's reinstall offers (Amble Design and Video Editor that were turned on when the
 * installer stopped carrying them, 2026-12-02) that Plugins can install with one click: listed,
 * not held, with a verified published download. An offer without one is left for later.
 */
export function reinstallTargets(
  offers: readonly string[],
  catalog: readonly BuiltExtension[],
  downloads: ExtensionDownloads,
): ReinstallTarget[] {
  return offers.flatMap((id) => {
    const entry = catalog.find((candidate) => candidate.id === id);
    const download = downloads[id];
    return entry && entry.status !== "held" && download ? [{ entry, download }] : [];
  });
}
