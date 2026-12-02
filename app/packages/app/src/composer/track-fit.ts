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
