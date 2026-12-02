import type { PluginListItem } from "@getpaseo/protocol/messages";

/**
 * What the selected computer reports about its installed plugins. Browsing the
 * catalogue never depends on it: every state other than "ready" simply omits the
 * per-extension install status.
 */
export type HostPluginsState =
  | { kind: "no-host" }
  | { kind: "loading" }
  | { kind: "offline" }
  | { kind: "unsupported" }
  | { kind: "unavailable" }
  | { kind: "ready"; plugins: ReadonlyMap<string, PluginListItem> };

export type InstalledStatus =
  | { kind: "enabled"; plugin: PluginListItem }
  | { kind: "failed"; plugin: PluginListItem }
  | { kind: "disabled"; plugin: PluginListItem }
  | { kind: "not-installed" }
  | { kind: "unknown" };

/** Catalogue ids equal the packages' manifest ids (checked by check-built-extension-catalog). */
export function resolveInstalledStatus(host: HostPluginsState, id: string): InstalledStatus {
  if (host.kind !== "ready") return { kind: "unknown" };
  const plugin = host.plugins.get(id);
  if (!plugin) return { kind: "not-installed" };
  // A failed worker is reported as failed even when its enabled switch is on.
  if (plugin.status === "failed") return { kind: "failed", plugin };
  if (!plugin.enabled || plugin.status === "disabled") return { kind: "disabled", plugin };
  return { kind: "enabled", plugin };
}

export function isInstalledStatus(status: InstalledStatus): boolean {
  return status.kind === "enabled" || status.kind === "disabled" || status.kind === "failed";
}

export const INSTALLED_BADGES: Record<
  InstalledStatus["kind"],
  { label: string; variant: "success" | "warning" | "error" | "muted" } | null
> = {
  enabled: { label: "Installed · Enabled", variant: "success" },
  disabled: { label: "Installed · Disabled", variant: "warning" },
  failed: { label: "Installed · Failed to start", variant: "error" },
  "not-installed": { label: "Not installed", variant: "muted" },
  unknown: null,
};

/** One notice for the whole list when the selected computer's state cannot be read. */
export function hostPluginsNotice(host: HostPluginsState): string | null {
  switch (host.kind) {
    case "offline":
      return "This computer is offline, so installed extensions cannot be shown.";
    case "unsupported":
      return "This computer cannot report installed extensions.";
    case "unavailable":
      return "Could not read installed extensions from this computer. Choose Refresh to try again.";
    default:
      return null;
  }
}
