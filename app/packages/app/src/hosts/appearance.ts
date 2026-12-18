// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { IDENTITY_COLOR_NAMES, type IdentityColorName } from "@/styles/identity-colors";
import { hostDisplayName } from "@/hosts/host-display-name";
import type { HostProfile } from "@/types/host-connection";
import { z } from "zod";
import {
  ambleHostPlatformIcon,
  migrateAmbleStoredAppearance,
  resolveAmbleHostIcon,
} from "@/features/host-presence/hosts/icons/index";

export type HostColor = "none" | IdentityColorName;

export const HOST_COLORS: readonly HostColor[] = ["none", ...IDENTITY_COLOR_NAMES];

export const HOST_ICONS = [
  "server",
  "laptop",
  "desktop",
  "mini",
  "workstation",
  "cloud",
  "container",
  "board",
  "terminal",
] as const;

export type HostIcon = (typeof HOST_ICONS)[number];

export const DEFAULT_HOST_ICON: HostIcon = "server";

const HOST_ICON_SET = new Set<string>(HOST_ICONS);

export function normalizeDetectedHostIcon(value: string | null | undefined): HostIcon | null {
  const trimmed = value?.trim();
  if (trimmed && HOST_ICON_SET.has(trimmed)) {
    return trimmed as HostIcon;
  }
  return null;
}

export type HostBadgeDisplay = "name" | "icon" | "hidden";

export const HOST_BADGE_DISPLAYS: readonly HostBadgeDisplay[] = ["name", "icon", "hidden"];

/**
 * Per-device host presentation.
 * - `icon` is omitted while untouched ("Auto") so existing records stay byte-for-byte compatible
 *   with older builds whose stored appearance schema is strict. An unknown icon string written by
 *   a newer build is preserved on disk and falls back at render time via `resolveHostIcon`.
 * - `badgeDisplay` is null while untouched so runtime defaults apply (hidden for local / name for
 *   remote) without baking runtime facts at parse time.
 */
export interface HostAppearance {
  color: HostColor;
  icon?: string;
  badgeDisplay: HostBadgeDisplay | null;
}

const StoredHostAppearanceSchema = z.strictObject({
  color: z.enum(["none", ...IDENTITY_COLOR_NAMES]),
  // Optional loose string on disk so untouched hosts stay readable after a downgrade and an icon
  // added by a newer build survives read/write instead of being dropped or overwritten.
  icon: z.string().nullable().optional(),
  badgeDisplay: z.enum(["name", "icon", "hidden"]).nullable(),
});

export const HostAppearanceSchema = StoredHostAppearanceSchema.transform(
  (value): HostAppearance => {
    const icon = value.icon?.trim();
    return {
      color: value.color,
      ...(icon ? { icon } : {}),
      badgeDisplay: value.badgeDisplay,
    };
  },
);

export function defaultHostAppearance(): HostAppearance {
  return { color: "none", badgeDisplay: null };
}

export function normalizeStoredHostAppearance(value: unknown): HostAppearance {
  const result = HostAppearanceSchema.safeParse(migrateAmbleStoredAppearance(value));
  return result.success ? result.data : defaultHostAppearance();
}

export function resolveHostIcon(input: {
  appearance: HostAppearance;
  detectedMachineKind?: string | null;
  platform?: HostProfile["platform"];
}): HostIcon {
  return (
    // Amble: an OS mark or uploaded icon the owner chose (features/host-presence/hosts/icons).
    (resolveAmbleHostIcon(input.appearance.icon) as HostIcon | null) ??
    normalizeDetectedHostIcon(input.appearance.icon) ??
    // Amble: Auto draws the computer's system before the detected machine kind.
    (ambleHostPlatformIcon(input.platform) as HostIcon | null) ??
    normalizeDetectedHostIcon(input.detectedMachineKind) ??
    DEFAULT_HOST_ICON
  );
}

export function resolveHostBadgeDisplay(input: {
  appearance: HostAppearance;
  isLocalHost: boolean;
  localHostResolutionPending?: boolean;
}): HostBadgeDisplay | null {
  if (input.appearance.badgeDisplay) {
    return input.appearance.badgeDisplay;
  }
  if (input.localHostResolutionPending) {
    return null;
  }
  return input.isLocalHost ? "hidden" : "name";
}

export interface HostBadgeModel {
  serverId: string;
  label: string;
  color: HostColor;
  icon: HostIcon;
  showLabel: boolean;
}

export type HostAppearanceSource = Pick<HostProfile, "serverId" | "label" | "appearance"> &
  Partial<Pick<HostProfile, "platform" | "hostname">>;

/** The label a host badge shows: the shared display name, or the server id when no name is known. */
export function resolveHostBadgeLabel(host: HostAppearanceSource): string {
  return host.label.trim() || host.hostname
    ? hostDisplayName({ serverId: host.serverId, label: host.label, hostname: host.hostname })
    : host.serverId;
}

/**
 * The sidebar's whole host-badge decision, resolved once per host list. Rows look their
 * badge up by serverId and render whatever they find; a host that should show no badge is
 * simply absent from the map.
 */
export function selectHostBadges(input: {
  hosts: readonly HostAppearanceSource[];
  localServerId: string | null;
  localHostResolutionPending?: boolean;
  detectedMachineKindByServerId?: ReadonlyMap<string, string | null>;
  enabled: boolean;
  /** Only computers whose badge the person chose, where an automatic badge would say nothing. */
  chosenOnly?: boolean;
  /** Label this computer like the others, for a list that mixes chats from several computers. */
  labelThisComputer?: boolean;
}): ReadonlyMap<string, HostBadgeModel> {
  const badges = new Map<string, HostBadgeModel>();
  if (!input.enabled) {
    return badges;
  }
  for (const host of input.hosts) {
    if (input.chosenOnly && !host.appearance.badgeDisplay) continue;
    const display = resolveHostBadgeDisplay({
      appearance: host.appearance,
      isLocalHost: !input.labelThisComputer && host.serverId === input.localServerId,
      localHostResolutionPending: input.localHostResolutionPending,
    });
    if (display === null || display === "hidden") {
      continue;
    }
    badges.set(host.serverId, {
      serverId: host.serverId,
      label: resolveHostBadgeLabel(host),
      color: host.appearance.color,
      icon: resolveHostIcon({
        appearance: host.appearance,
        detectedMachineKind: input.detectedMachineKindByServerId?.get(host.serverId) ?? null,
        platform: host.platform,
      }),
      showLabel: display === "name",
    });
  }
  return badges;
}
