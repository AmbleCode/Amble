import { z } from "zod";
import type { StreamDesktopAvailability } from "@getpaseo/protocol/whole-desktop";

export type DesktopQualityCapability = Omit<
  NonNullable<StreamDesktopAvailability["quality"]>,
  "maxBitrateKbps"
> & {
  maxBitrateKbps: number;
};

export const DesktopQualityPreferenceSchema = z.strictObject({
  videoPreference: z.enum(["detail", "motion"]),
  frameRate: z.number().int().min(15).max(120).nullable(),
  bitrateKbps: z.number().int().min(1_000).max(50_000).nullable(),
  resolution: z
    .strictObject({
      width: z.number().int().min(320).max(7680),
      height: z.number().int().min(200).max(4320),
    })
    .nullable(),
});
export type DesktopQualityPreference = z.infer<typeof DesktopQualityPreferenceSchema>;
export const DEFAULT_DESKTOP_QUALITY: DesktopQualityPreference = {
  videoPreference: "detail",
  frameRate: null,
  bitrateKbps: null,
  resolution: null,
};

export function automaticDesktopFrameRate(
  preference: DesktopQualityPreference,
  motionSupported: boolean,
) {
  return motionSupported && preference.videoPreference === "motion" ? 60 : 30;
}

/** Keep a measured monitor cadence or calibrated ceiling visible among presets. */
export function desktopFrameRateOptions(frameRate: number | null): Array<number | null> {
  return [
    null,
    ...Array.from(new Set([30, 60, 120, ...(frameRate === null ? [] : [frameRate])])).sort(
      (a, b) => a - b,
    ),
  ];
}

/** Older hosts receive precisely the previous request shape; saved choices remain intact. */
export function desktopQualityRequest(
  preference: DesktopQualityPreference,
  quality: DesktopQualityCapability | undefined,
) {
  return {
    ...(quality?.videoPreferences?.includes(preference.videoPreference)
      ? { videoPreference: preference.videoPreference }
      : {}),
    ...(quality?.maxFrameRate === 120 && preference.frameRate !== null
      ? { maxFrameRate: preference.frameRate }
      : {}),
    ...(quality && preference.bitrateKbps !== null
      ? { maxBitrateKbps: Math.min(preference.bitrateKbps, quality.maxBitrateKbps) }
      : {}),
    ...(quality && preference.resolution
      ? { maxWidth: preference.resolution.width, maxHeight: preference.resolution.height }
      : {}),
  };
}
