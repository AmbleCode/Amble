// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { StyleSheet } from "react-native-unistyles";
import { PILL_HEIGHT } from "@/components/ui/pill";
import { SPACING } from "@/styles/theme";

export const COMPOSER_PILL_CLEARANCE = {
  compact: SPACING[2],
  wide: 10,
} as const;

export function resolveComposerPillClearance(isCompact: boolean): number {
  return isCompact ? COMPOSER_PILL_CLEARANCE.compact : COMPOSER_PILL_CLEARANCE.wide;
}

/** A pill's visible height. A short label would otherwise clamp the corner radius. */
export const COMPOSER_PILL_MIN_HEIGHT = PILL_HEIGHT;

/**
 * The rail floats over the transcript on every platform, so the transcript reserves its height.
 * The one-line minimum holds that space while there are no pills, so pills that come and go every
 * turn do not move the transcript; a measured rail that is taller, as with larger text, wins.
 */
function resolveComposerTrackHeight(isCompact: boolean, measuredHeight: number): number {
  return Math.max(
    measuredHeight,
    COMPOSER_PILL_MIN_HEIGHT + resolveComposerPillClearance(isCompact),
  );
}

export function resolveComposerTrackTailClearance(isCompact: boolean, measuredHeight = 0): number {
  // Gap between the last transcript row and the pill rail. The rail already reads as part of the
  // composer, so this stays tight at every width.
  const transcriptClearance = SPACING[1.5];
  return transcriptClearance + resolveComposerTrackHeight(isCompact, measuredHeight);
}

export function resolveComposerTrackControlClearance(
  isCompact: boolean,
  measuredHeight = 0,
): number {
  return (
    resolveComposerPillClearance(isCompact) + resolveComposerTrackHeight(isCompact, measuredHeight)
  );
}

/** Shared visual contract for the compact pills immediately above the composer. */
export const composerPillStyles = StyleSheet.create((theme) => ({
  body: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: COMPOSER_PILL_MIN_HEIGHT,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
    // Match the composer's 16px tangent point. The 32px floor prevents short labels from
    // clamping the radius and pulling the point where the curve meets the straight edge inward.
    borderRadius: theme.borderRadius["2xl"],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface1,
    // The pill is one item on the composer's single-line track. A long segment — a subagent
    // label, a file path in the changes pill — must give way instead of growing the pill past the
    // track and pushing every pill after it out of view. Shrinking lets the label ellipsize; a
    // content-sized pill resolves the label's `maxWidth: 100%` against its own width, so the label
    // never truncates no matter how narrow the track is.
    flexShrink: 1,
    minWidth: 0,
  },
  bodyActive: {
    backgroundColor: theme.colors.surface2,
  },
  label: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    // Shrink but never grow. On native a growing label stretches the pill to the track width,
    // pushing every pill after it off the leading side and clipping the last one at the edge.
    // The `auto` basis keeps the label's intrinsic width so a long segment ellipsizes instead of
    // forcing the pill wider than the track.
    flexShrink: 1,
    flexBasis: "auto",
    minWidth: 0,
  },
  labelActive: {
    color: theme.colors.foreground,
  },
}));
