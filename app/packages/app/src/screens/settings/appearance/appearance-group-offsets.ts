/**
 * Absolute offset of an Appearance group within the Appearance section, from the
 * per-group layout measurements. Nested groups add the Advanced disclosure
 * wrapper; any missing measurement returns null so the caller waits for real
 * layout instead of scrolling to a stale zero.
 */
export function resolveAppearanceGroupOffset(
  testID: string,
  rootY: number | null,
  advancedWrapperY: number | null,
  groupOffsets: Readonly<Record<string, number>>,
): number | null {
  const local = groupOffsets[testID];
  if (local === undefined || rootY === null) return null;
  if (testID === "settings-appearance-visual" || testID === "settings-appearance-indicator") {
    return rootY + local;
  }
  if (advancedWrapperY === null) return null;
  return rootY + advancedWrapperY + local;
}

/**
 * Offset for either a group anchor or an individual control row. A row offset is
 * relative to its group's card, so it adds the group's own offset. Returns null
 * until every needed measurement exists, so the caller can wait for layout.
 */
export function resolveAppearanceRevealOffset(
  testID: string,
  rootY: number | null,
  advancedWrapperY: number | null,
  groupOffsets: Readonly<Record<string, number>>,
  rowOffsets: Readonly<Record<string, number>>,
  groupTestID: string,
): number | null {
  const group = resolveAppearanceGroupOffset(testID, rootY, advancedWrapperY, groupOffsets);
  if (group !== null) return group;
  const row = rowOffsets[testID];
  if (row === undefined) return null;
  const groupOffset = resolveAppearanceGroupOffset(
    groupTestID,
    rootY,
    advancedWrapperY,
    groupOffsets,
  );
  if (groupOffset === null) return null;
  return groupOffset + row;
}
