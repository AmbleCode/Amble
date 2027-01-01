import { currentPlatform } from "../../../server/speech/providers/local/kokoro/pronunciation-addon.js";

// What can be installed, apart from the installer itself: the speech worker lists voices from this
// and must not load the installer's host code.

// The add-on has its own repository, apart from Amble, because eSpeak NG is GPL-3.0-or-later (ADR-0177).
const RELEASE_BASE = "https://github.com/AmbleCode/amble-espeak-ng-addon/releases/download/";
const SHA256 = /^[a-f0-9]{64}$/u;
export const MAX_ARCHIVE_BYTES = 80 * 1024 * 1024;

export interface PronunciationAddonRelease {
  /** `<os>-<arch>`, as `process.platform` and `process.arch`. */
  platform: string;
  version: string;
  /** An asset of a release of the add-on repository, named `amble-espeak-ng-<platform>-<version>.zip`. */
  url: string;
  sha256: string;
  bytes: number;
}

/**
 * Published add-on packages, by platform. Only Windows x64 has one; on a computer with no entry,
 * installing reports the add-on as unavailable.
 */
export const PRONUNCIATION_ADDON_RELEASES: Readonly<Record<string, PronunciationAddonRelease>> = {
  "win32-x64": {
    platform: "win32-x64",
    version: "1.52.0-2",
    url: `${RELEASE_BASE}v1.52.0-2/amble-espeak-ng-win32-x64-1.52.0-2.zip`,
    sha256: "0a096fc61afe723f0b459f298bbc9581901b7673eca07f7c4d7357e9b1fda1eb",
    bytes: 12_466_193,
  },
};

export function validRelease(release: PronunciationAddonRelease): boolean {
  const asset = `amble-espeak-ng-${release.platform}-${release.version}.zip`;
  return (
    release.url.startsWith(RELEASE_BASE) &&
    release.url.endsWith(`/${asset}`) &&
    SHA256.test(release.sha256) &&
    Number.isSafeInteger(release.bytes) &&
    release.bytes > 0 &&
    release.bytes <= MAX_ARCHIVE_BYTES
  );
}

/** What Settings can offer: an install is possible only when a release exists for this platform. */
export function pronunciationAddonInstallable(
  platform: string = currentPlatform(),
  releases: Readonly<Record<string, PronunciationAddonRelease>> = PRONUNCIATION_ADDON_RELEASES,
): boolean {
  const release = releases[platform];
  return release !== undefined && validRelease(release);
}
