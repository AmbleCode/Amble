/**
 * The one Amble Craft Anything panel release this add-on installs. Each platform archive is
 * built in GitHub Actions from the pinned upstream source in ./upstream with the reviewed Amble
 * patch series, and every artifact is checked against this pinned SHA-256 before use.
 *
 * Version 0.2.7 is prepared for the 0.2.7 host release and does not touch 0.2.6 releases.
 * The checksums are filled from the immutable release assets when the owner publishes.
 */
export const CRAFT_ANYTHING_VERSION = "0.2.7";
export const CRAFT_ANYTHING_REPOSITORY = "AmbleCode/amble-releases";
export const CRAFT_ANYTHING_TAG = `craft-anything-v${CRAFT_ANYTHING_VERSION}`;

export type ArtifactKind = "zip" | "tar.gz";
export interface ReleaseArtifact {
  file: string;
  sha256: string;
  kind: ArtifactKind;
}

const base = `https://github.com/${CRAFT_ANYTHING_REPOSITORY}/releases/download/${CRAFT_ANYTHING_TAG}/`;
const PENDING = "0000000000000000000000000000000000000000000000000000000000000000";

const ARTIFACTS: Record<string, ReleaseArtifact> = {
  "win32-x64": {
    file: `craft-anything-panel-${CRAFT_ANYTHING_VERSION}-windows-x64.zip`,
    sha256: PENDING,
    kind: "zip",
  },
  "win32-arm64": {
    file: `craft-anything-panel-${CRAFT_ANYTHING_VERSION}-windows-arm64.zip`,
    sha256: PENDING,
    kind: "zip",
  },
  "linux-x64": {
    file: `craft-anything-panel-${CRAFT_ANYTHING_VERSION}-linux-x64.tar.gz`,
    sha256: PENDING,
    kind: "tar.gz",
  },
  "linux-arm64": {
    file: `craft-anything-panel-${CRAFT_ANYTHING_VERSION}-linux-arm64.tar.gz`,
    sha256: PENDING,
    kind: "tar.gz",
  },
  "darwin-x64": {
    file: `craft-anything-panel-${CRAFT_ANYTHING_VERSION}-macos-universal.zip`,
    sha256: PENDING,
    kind: "zip",
  },
  "darwin-arm64": {
    file: `craft-anything-panel-${CRAFT_ANYTHING_VERSION}-macos-universal.zip`,
    sha256: PENDING,
    kind: "zip",
  },
};

export function artifactFor(
  platform: string,
  arch: string,
): (ReleaseArtifact & { url: string }) | null {
  const artifact = ARTIFACTS[`${platform}-${arch}`];
  return artifact ? { ...artifact, url: base + artifact.file } : null;
}

export const cliFileName = (platform: string) =>
  platform === "win32" ? "craft-anything-panel.exe" : "craft-anything-panel";
