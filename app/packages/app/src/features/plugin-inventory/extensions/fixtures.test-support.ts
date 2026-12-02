import type { ExtensionListing, ExtensionRegistry } from "./registry";

/** Fictional unit/browser fixture, never supplied to the production registry client. */
export const listing: ExtensionListing = {
  id: "example.tools",
  name: "Example Tools",
  summary: "Test-only workspace tools",
  author: "Example author",
  repository: "https://github.com/example/tools",
  commit: "1".repeat(40),
  directory: "packages/tools",
  version: "1.2.3",
  license: { id: "MIT", path: "LICENSE" },
  compatibility: {
    testedAmbleVersions: ["0.1.1"],
    platforms: ["windows", "linux"],
    evidence: "docs/compatibility.md",
  },
  permissions: ["Reads files from the approved project."],
  installation: "INSTALL.md",
  security: "SECURITY.md",
  screenshots: ["images/preview.png"],
  status: "listed",
};

export function fixtureRegistry(revision = 1): ExtensionRegistry {
  return { schemaVersion: 1, revision, extensions: [structuredClone(listing)] };
}
