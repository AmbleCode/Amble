import { useCallback } from "react";
import { DropdownMenuItem, DropdownMenuLabel } from "@/components/ui/dropdown-menu";

export const APP_RESOLUTIONS = {
  native: null,
  "720p": [1280, 720],
  "1080p": [1920, 1080],
  "1440p": [2560, 1440],
  "4K": [3840, 2160],
} as const;
export type AppResolution = keyof typeof APP_RESOLUTIONS;

/** Caller-supplied limits remain authoritative over the optional viewer choices. */
export function appCaptureLimits(
  resolution: AppResolution,
  bitrate: number | null,
  limits: { maxWidth?: number; maxHeight?: number; maxBitrateKbps?: number },
) {
  const dimensions = APP_RESOLUTIONS[resolution];
  return {
    maxWidth: limits.maxWidth ?? dimensions?.[0],
    maxHeight: limits.maxHeight ?? dimensions?.[1],
    maxBitrateKbps: limits.maxBitrateKbps ?? bitrate ?? undefined,
  };
}

function ResolutionChoice({
  value,
  selected,
  onChoose,
}: {
  value: AppResolution;
  selected: boolean;
  onChoose: (value: AppResolution) => void;
}) {
  const choose = useCallback(() => onChoose(value), [onChoose, value]);
  return (
    <DropdownMenuItem selected={selected} onSelect={selected ? undefined : choose}>
      {value === "native" ? "Native app resolution" : `Up to ${value}`}
    </DropdownMenuItem>
  );
}

function BitrateChoice({
  value,
  selected,
  onChoose,
}: {
  value: number | null;
  selected: boolean;
  onChoose: (value: number | null) => void;
}) {
  const choose = useCallback(() => onChoose(value), [onChoose, value]);
  return (
    <DropdownMenuItem selected={selected} onSelect={selected ? undefined : choose}>
      {value === null ? "Automatic bitrate" : `Up to ${value / 1000} Mbps`}
    </DropdownMenuItem>
  );
}

export function AppQualityOptions({
  resolution,
  onResolution,
  bitrate,
  onBitrate,
}: {
  resolution: AppResolution;
  onResolution: (value: AppResolution) => void;
  bitrate: number | null;
  onBitrate: (value: number | null) => void;
}) {
  return (
    <>
      <DropdownMenuLabel>Capture resolution · Reconnects this view</DropdownMenuLabel>
      {(Object.keys(APP_RESOLUTIONS) as AppResolution[]).map((value) => (
        <ResolutionChoice
          key={value}
          value={value}
          selected={resolution === value}
          onChoose={onResolution}
        />
      ))}
      <DropdownMenuLabel>Bitrate ceiling</DropdownMenuLabel>
      {([null, 8000, 15000, 30000, 50000] as const).map((value) => (
        <BitrateChoice
          key={value ?? "auto"}
          value={value}
          selected={bitrate === value}
          onChoose={onBitrate}
        />
      ))}
      <DropdownMenuLabel>
        Native keeps the app pixels. Use App size in Display to make its window larger.
      </DropdownMenuLabel>
    </>
  );
}
