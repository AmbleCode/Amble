import { z } from "zod";

/**
 * Optional host add-ons that a slim host installs instead of bundling.
 *
 * This list is the client's mapping from a wire id to a built-in surface (the Bots
 * tab, the Remote Desktop entry). The wire list itself is a bounded string array so a
 * newer host can add an id without breaking an older client; unknown ids are ignored.
 */
export const HOST_ADDON_IDS = ["amble-bots", "remote-desktop"] as const;

export type HostAddonId = (typeof HOST_ADDON_IDS)[number];

/** Named ids so hosts and clients do not compare string literals at each call site. */
export const HOST_ADDONS = {
  bots: "amble-bots",
  remoteDesktop: "remote-desktop",
} as const satisfies Record<string, HostAddonId>;

/** Bounded wire shape for `server_info.features.hostAddons`. Absent means a bundled host. */
export const HostAddonsSchema = z.array(z.string().min(1).max(64)).max(32).optional();

export function isKnownHostAddonId(value: string): value is HostAddonId {
  return (HOST_ADDON_IDS as readonly string[]).includes(value);
}

/** Whether a host's advertised list includes a known add-on. Unknown ids are ignored. */
export function hostAdvertisesAddon(
  addons: readonly string[] | undefined,
  id: HostAddonId,
): boolean {
  return addons?.includes(id) === true;
}
