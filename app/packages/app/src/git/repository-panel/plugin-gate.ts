import {
  resolveInstalledStatus,
  type HostPluginsState,
} from "@/features/plugin-inventory/extensions";

export const GITHUB_PANEL_PLUGIN_ID = "github-panel";

export type GithubPanelAvailability =
  | { kind: "available" }
  | { kind: "not-installed" }
  | { kind: "disabled" }
  | { kind: "failed" }
  | { kind: "unknown" };

/**
 * The GitHub panel is shown only while its plugin is installed and enabled. An
 * unreadable plugin list never counts as installed: unknown stays hidden.
 */
export function resolveGithubPanelAvailability(host: HostPluginsState): GithubPanelAvailability {
  const status = resolveInstalledStatus(host, GITHUB_PANEL_PLUGIN_ID);
  switch (status.kind) {
    case "enabled":
      return { kind: "available" };
    case "not-installed":
      return { kind: "not-installed" };
    case "disabled":
      return { kind: "disabled" };
    case "failed":
      return { kind: "failed" };
    default:
      return { kind: "unknown" };
  }
}
