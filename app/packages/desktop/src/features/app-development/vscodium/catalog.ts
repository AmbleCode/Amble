import type { FixedArtifact } from "../../agent-tools/tool-runtime/index.js";

// Retained baseline for targets awaiting qualification of a newer official archive.
export const VSCODIUM_VERSION = "1.135.06055";
// Public registry metadata cannot replace these reviewed per-target sources.
const releases: Record<string, { version?: string; bytes: number; sha256: string }> = {
  "win32-x64": {
    bytes: 129574089,
    sha256: "579121d3043b94fbd054aee3f1155b53b00dc2786995604a685fda9ba7e2b560",
  },
  "darwin-arm64": {
    bytes: 130799447,
    sha256: "87ffebc1df7bde31b9e863d38fa6121cdebe3e5f9794d65f95f062f986dcfa73",
  },
  "darwin-x64": {
    bytes: 132270729,
    sha256: "b0038f4ae482d6454bb293ae5b04d4af0834f8c7094f95dfeec3c6519d9fcb74",
  },
  "linux-arm64": {
    bytes: 134224094,
    sha256: "883596fdef9e8cb9aa27965b5a75ace1c7cd6de026dd7c8d96bdacd126fd4cec",
  },
  "linux-x64": {
    bytes: 136374833,
    sha256: "e36cf545d526e7f2e10679e9b35a269e9ba573f9527038bf39bc26aab64d27a6",
  },
};

export function ideReleaseVersion(platform: string, arch: string): string {
  return releases[`${platform}-${arch}`]?.version ?? VSCODIUM_VERSION;
}

export function ideArtifact(platform: string, arch: string): FixedArtifact | null {
  const key = `${platform}-${arch}`;
  const release = releases[key];
  if (!release) return null;
  const version = ideReleaseVersion(platform, arch);
  return {
    id: "vscodium",
    version: `${version}-${key}`,
    url: `https://github.com/VSCodium/vscodium/releases/download/${version}/vscodium-reh-web-${key}-${version}.tar.gz`,
    sha256: release.sha256,
    sizeBytes: release.bytes,
    format: "tar.gz",
    executableRelativePath: platform === "win32" ? "node.exe" : "node",
    maxEntries: 30000,
    maxExpandedBytes: 2 * 1024 ** 3,
    stripLeadingDot: true,
  };
}
