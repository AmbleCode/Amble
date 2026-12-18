/**
 * One plugin Amble can install from a pinned source. The GitHub panel is the only one in use; no
 * third-party catalogue is bundled.
 */
export interface PluginDirectoryEntry {
  id: string;
  name: string;
  description: string;
  author: { name: string; github: string };
  license: "MIT" | "Apache-2.0";
  sourceUrl: string;
  licenseUrl: string;
  version: string;
  runtimeId: string;
  categories: string[];
  requirements: { paseo?: string };
  installInput: { source: string; ref?: string };
  verification: {
    status: "not-tested" | "static-check-passed" | "static-check-failed" | "runtime-smoke-passed";
    foundationVersion: string;
    checkedAt?: string;
    detail?: string;
    failureKind?: "missing-dependency" | "requirements" | "archive-materialization";
  };
}
