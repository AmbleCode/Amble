export interface FontSizeOption {
  /** Committed value as a string id, so the picker can match the current size. */
  id: string;
  /** Display label, e.g. "14 px". */
  label: string;
  value: number;
}

/**
 * Every integer in the allowed range as a picker option. The range bounds are the
 * settings schema's own MIN/MAX constants, so a dropdown offers exactly the sizes
 * the numeric field accepted and no value becomes unreachable.
 */
export function buildFontSizeOptions(min: number, max: number): FontSizeOption[] {
  const lower = Math.min(min, max);
  const upper = Math.max(min, max);
  const options: FontSizeOption[] = [];
  for (let size = lower; size <= upper; size += 1) {
    options.push({ id: String(size), label: `${size} px`, value: size });
  }
  return options;
}
