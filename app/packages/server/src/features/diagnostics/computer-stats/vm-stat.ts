/** Bytes macOS can hand to a new program: free, inactive and speculative pages. */
export function availableFromVmStat(output: string): number | null {
  const pageSize = Number(/page size of (\d+) bytes/.exec(output)?.[1]);
  if (!pageSize) return null;
  let pages = 0;
  for (const kind of ["free", "inactive", "speculative"]) {
    const match = new RegExp(`^Pages ${kind}:\\s+(\\d+)\\.`, "m").exec(output);
    if (!match) return null;
    pages += Number(match[1]);
  }
  return pages * pageSize;
}
