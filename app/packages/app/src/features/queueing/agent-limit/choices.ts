const CHOICES = [0, 1, 2, 3, 4, 6, 8, 12, 16];

/** The limits offered, plus the current one when it was set to something else. 0 is Off. */
export function agentLimitChoices(current: number | undefined): number[] {
  return [...new Set([...CHOICES, ...(current === undefined ? [] : [current])])].sort(
    (a, b) => a - b,
  );
}
