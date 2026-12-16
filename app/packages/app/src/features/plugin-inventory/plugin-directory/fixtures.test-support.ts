import type { PluginDirectoryEntry } from "./model";

/** Neutral entries for the installation tests; no real catalogue entry is used. */
const base = {
  author: { name: "Example", github: "example" },
  license: "MIT" as const,
  version: "0.1.0",
  categories: [],
  requirements: { paseo: ">=0.11.2" },
  verification: { status: "static-check-passed" as const, foundationVersion: "0.11.2" },
};

export const npmFixtureEntry: PluginDirectoryEntry = {
  ...base,
  id: "example/bots",
  name: "Bots",
  description: "An npm plugin used in tests.",
  sourceUrl: "https://github.com/example/bots-plugin",
  licenseUrl: "https://github.com/example/bots-plugin/blob/main/LICENSE",
  runtimeId: "bots-plugin",
  installInput: { source: "npm:@example/bots-plugin@0.1.0" },
};

export const gitFixtureEntry: PluginDirectoryEntry = {
  ...base,
  id: "example/host-monitor",
  name: "Host monitor",
  description: "A Git plugin used in tests.",
  sourceUrl:
    "https://github.com/example/plugin-kit/tree/d3a502c33e8842ffc2650418427996bc4bdd5ca5/plugins/host-monitor",
  licenseUrl:
    "https://github.com/example/plugin-kit/blob/d3a502c33e8842ffc2650418427996bc4bdd5ca5/LICENSE",
  runtimeId: "host-monitor",
  installInput: {
    source: "github:example/plugin-kit:plugins/host-monitor",
    ref: "d3a502c33e8842ffc2650418427996bc4bdd5ca5",
  },
};
