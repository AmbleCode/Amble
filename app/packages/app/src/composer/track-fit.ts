/** Layout lands on fractional pixels, so a sub-pixel difference is not a full row. */
const FIT_EPSILON = 0.5;

/**
 * Whether a collapsible pill shows counts instead of labels.
 *
 * The decision always compares the labelled row against the rail, never the row as it currently
 * renders, so collapsing cannot itself make the row fit and flip back — the width the labels gave
 * up is added back before the comparison. While collapsed the labels are not on screen, so their
 * width is measured off-screen once and carried in `fullWidth`.
 */
export function resolveComposerPillCompact(input: {
  viewportWidth: number | null;
  contentWidth: number | null;
  /** Width the visible pill last reported, tagged with the form it rendered. */
  ownWidth: { compact: boolean; width: number } | null;
  fullWidth: number | null;
  compactWidth: number | null;
  compact: boolean;
}): boolean {
  const { viewportWidth, contentWidth, ownWidth, fullWidth, compactWidth, compact } = input;
  if (viewportWidth === null || contentWidth === null || fullWidth === null) {
    return compact;
  }
  if (compact) {
    if (compactWidth === null) {
      return true;
    }
    // Add back the width the labels would take, so the comparison does not move when they go away.
    return contentWidth + fullWidth - compactWidth > viewportWidth + FIT_EPSILON;
  }
  const overflows = contentWidth > viewportWidth + FIT_EPSILON;
  // A row whose children shrink never reports overflow — the label is squeezed instead. A pill
  // narrower than its own label is the same signal, caught before the words are ellipsized.
  const squeezed = ownWidth?.compact === false && ownWidth.width + FIT_EPSILON < fullWidth;
  return overflows || squeezed;
}

/** Unknown measurements never admit an optional trailing control. */
export function optionalTrailingFits(
  rail: number | null,
  leading: number | null,
  pill: number | null,
  gap: number,
): boolean {
  return (
    rail !== null &&
    leading !== null &&
    pill !== null &&
    Number.isFinite(rail) &&
    Number.isFinite(leading) &&
    Number.isFinite(pill) &&
    rail > 0 &&
    leading >= 0 &&
    pill > 0 &&
    leading + (leading ? gap : 0) + pill <= rail
  );
}
