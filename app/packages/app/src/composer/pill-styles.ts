// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { StyleSheet } from "react-native-unistyles";
import { isWeb } from "@/constants/platform";
import { SPACING } from "@/styles/theme";

export const COMPOSER_PILL_CLEARANCE = {
  compact: SPACING[2],
  wide: 10,
} as const;
export const COMPOSER_PILL_MIN_HEIGHT = 32;

export function resolveComposerPillClearance(isCompact: boolean): number {
  return isCompact ? COMPOSER_PILL_CLEARANCE.compact : COMPOSER_PILL_CLEARANCE.wide;
}

export function resolveComposerTrackTailClearance(isCompact: boolean): number {
  // Native track bars occupy their own layout row, so the transcript already ends above them.
  if (!isWeb) return 0;
  const composerClearance = resolveComposerPillClearance(isCompact);
  // Gap between the last transcript row and the pill rail. The rail already reads as part of the
  // composer, so this stays tight at every width.
  const transcriptClearance = SPACING[1.5];
  return transcriptClearance + COMPOSER_PILL_MIN_HEIGHT + composerClearance;
}

export function resolveComposerTrackControlClearance(isCompact: boolean): number {
  if (!isWeb) return 0;
  const clearance = resolveComposerPillClearance(isCompact);
  return clearance + COMPOSER_PILL_MIN_HEIGHT + clearance;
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
