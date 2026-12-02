import type { HostPlatform } from "@getpaseo/protocol/host-directory";
import { z } from "zod";
import type { HostIcon } from "@/hosts/appearance";
import {
  MAX_ICON_DATA_URL_LENGTH,
  isUploadedIconDataUrl,
  type UploadedHostIcon,
} from "@/hosts/icon-image";

/**
 * Amble's host icons ride on the loose stored `appearance.icon` string, so the host schema,
 * registry and badge model stay untouched: an OS mark is stored as its platform name and an
 * uploaded PNG as its data URL. The default icon names pass through unchanged.
 */
export const AMBLE_PLATFORM_ICONS = ["macos", "windows", "linux"] as const;

export type AmblePlatformIcon = (typeof AMBLE_PLATFORM_ICONS)[number];

const PLATFORM_SET = new Set<string>(AMBLE_PLATFORM_ICONS);

export const UploadedHostIconSchema: z.ZodType<UploadedHostIcon> = z.strictObject({
  type: z.literal("uploaded"),
  dataUrl: z.string().max(MAX_ICON_DATA_URL_LENGTH).refine(isUploadedIconDataUrl),
});

export function isAmblePlatformIcon(value: unknown): value is AmblePlatformIcon {
  return typeof value === "string" && PLATFORM_SET.has(value);
}

/** The stored string for an uploaded icon. */
export function storedUploadedIcon(icon: UploadedHostIcon): string {
  return UploadedHostIconSchema.parse(icon).dataUrl;
}

const uploadedIconVerdicts = new Map<string, boolean>();

/** A stored string that is a valid uploaded icon, or null (never throws, never trusts the disk). */
export function uploadedIconDataUrl(stored: string | null | undefined): string | null {
  if (typeof stored !== "string" || !stored.startsWith("data:")) return null;
  let valid = uploadedIconVerdicts.get(stored);
  if (valid === undefined) {
    valid = isUploadedIconDataUrl(stored);
    if (uploadedIconVerdicts.size > 32) uploadedIconVerdicts.clear();
    uploadedIconVerdicts.set(stored, valid);
  }
  return valid ? stored : null;
}

/** The Amble-drawn icon a stored string names, or null when the default icons apply. */
export function resolveAmbleHostIcon(
  stored: string | null | undefined,
): AmblePlatformIcon | string | null {
  if (isAmblePlatformIcon(stored)) return stored;
  return uploadedIconDataUrl(stored);
}

/** The OS mark for a reported platform: what Auto draws when the computer reports one. */
export function ambleHostPlatformIcon(platform: HostPlatform | null | undefined): string | null {
  return platform && isAmblePlatformIcon(platform) ? platform : null;
}

/**
 * `HostIcon` names a closed set, but a stored icon is a loose string precisely so a newer
 * build's icon survives. This is the one place that widens an Amble icon to it.
 */
export function asStoredHostIcon(value: string | null): HostIcon | null {
  return value as HostIcon | null;
}

/**
 * Hosts saved by an earlier Amble build stored `icon` as an object or as "automatic"/"monitor".
 * Rewrite those to the loose-string form before the strict schema reads them.
 */
export function migrateAmbleStoredAppearance(value: unknown): unknown {
  if (typeof value !== "object" || value === null || !("icon" in value)) return value;
  const { icon, ...rest } = value as { icon?: unknown } & Record<string, unknown>;
  if (typeof icon === "object" && icon !== null) {
    const parsed = UploadedHostIconSchema.safeParse(icon);
    return parsed.success ? { ...rest, icon: parsed.data.dataUrl } : rest;
  }
  if (icon === "automatic") return rest;
  if (icon === "monitor") return { ...rest, icon: "desktop" };
  return value;
}
