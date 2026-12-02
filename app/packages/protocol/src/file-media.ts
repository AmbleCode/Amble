/** One HTTP byte range, bounded against the pinned media size. */
export function fileMediaResponse(size: number, range: string | null) {
  if (!Number.isSafeInteger(size) || size < 0) throw new Error("DOWNLOAD_DENIED");
  if (range === null) return { status: 200, start: 0, length: size, contentRange: null };
  const invalid = { status: 416, start: 0, length: 0, contentRange: `bytes */${size}` };
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2]) || size === 0) return invalid;
  const first = match[1] ? Number(match[1]) : null;
  const last = match[2] ? Number(match[2]) : null;
  if (
    (first !== null && !Number.isSafeInteger(first)) ||
    (last !== null && !Number.isSafeInteger(last))
  )
    return invalid;
  const start = first ?? Math.max(0, size - last!);
  const end = first === null ? size - 1 : Math.min(last ?? size - 1, size - 1);
  if (start >= size || start > end) return invalid;
  return {
    status: 206,
    start,
    length: end - start + 1,
    contentRange: `bytes ${start}-${end}/${size}`,
  };
}
