import type { PluginDirectoryEntry } from "@/features/plugin-inventory/plugin-directory";
import type { GithubPanelAvailability } from "./plugin-gate";

/**
 * First-party install descriptor for the existing directory installation flow. It is not
 * part of the audited community catalogue, so that catalogue's pins and tests stay separate.
 * No `ref`: the plugin folder is read from the repository's default branch until the add-on
 * release artifact is used.
 */
export const GITHUB_PANEL_INSTALL_ENTRY: PluginDirectoryEntry = {
  id: "github-panel",
  name: "GitHub panel",
  description: "Worktree changes, history, branches and Git tools in the Explorer.",
  author: { name: "Amble", github: "AmbleCode" },
  license: "Apache-2.0",
  sourceUrl: "https://github.com/AmbleCode/Amble/tree/main/app/extensions/github-panel",
  licenseUrl: "https://github.com/AmbleCode/Amble/blob/main/app/extensions/github-panel/LICENSE",
  version: "0.1.0-preview.1",
  runtimeId: "github-panel",
  categories: ["git"],
  requirements: { paseo: ">=0.11.2" },
  installInput: { source: "github:AmbleCode/Amble:app/extensions/github-panel" },
  verification: { status: "not-tested", foundationVersion: "0.11.2" },
};

export const GITHUB_PANEL_ENTRIES: readonly PluginDirectoryEntry[] = [GITHUB_PANEL_INSTALL_ENTRY];

export type GithubPluginAction =
  | { kind: "install"; label: string; disabledReason: string | null }
  | { kind: "enable"; label: string; disabledReason: string | null }
  | { kind: "none"; reason: string };

export interface GithubPluginActionInput {
  availability: GithubPanelAvailability;
  /** Why installing is blocked (platform, offline, host too old, plugins off); null when allowed. */
  installUnavailable: string | null;
  connected: boolean;
  busy: boolean;
}

/**
 * Chooses the single recovery action for the gated panel. Install and Enable go through the
 * Settings > Plugins operations, so trust, compatibility and platform gates still apply.
 */
export function resolveGithubPluginAction(input: GithubPluginActionInput): GithubPluginAction {
  const { availability, installUnavailable, connected, busy } = input;
  if (availability.kind === "unknown") {
    return {
      kind: "none",
      reason: connected
        ? "This computer's plugins could not be read. Try again in Settings > Plugins."
        : "Connect to this computer to check the GitHub plugin.",
    };
  }
  if (availability.kind === "failed") {
    return { kind: "none", reason: "Check the plugin's log in Settings > Plugins." };
  }
  if (availability.kind === "available") return { kind: "none", reason: "" };
  if (availability.kind === "disabled") {
    return {
      kind: "enable",
      label: busy ? "Enabling…" : "Enable GitHub plugin",
      disabledReason: connected ? null : "Connect to this computer to enable the plugin.",
    };
  }
  return {
    kind: "install",
    label: busy ? "Installing…" : "Install GitHub plugin",
    disabledReason: installUnavailable,
  };
}
