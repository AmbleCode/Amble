/** Numeric bundle locations only: never log the message, symbol, URL or source path. */
export function nativeFatalLocations(error: unknown): string | null {
  try {
    if (!error || typeof error !== "object" || !("stack" in error)) return null;
    const stack = error.stack;
    if (typeof stack !== "string") return null;
    const locations: string[] = [];
    // Skip the first line, which is the error message and can contain private values.
    for (const line of stack.slice(0, 16_384).split("\n").slice(1)) {
      const match = line.match(
        /(?:address at (?:[^\n()]*\/)?(?:main\.jsbundle|index\.(?:ios|android)\.(?:jsbundle|bundle)):|@)(\d{1,9}):(\d{1,9})\)?$/,
      );
      if (match) locations.push(`${match[1]}:${match[2]}`);
      if (locations.length === 12) break;
    }
    return locations.length ? locations.join(",") : null;
  } catch {
    // A custom stack getter must never interfere with the existing error handler.
    return null;
  }
}
