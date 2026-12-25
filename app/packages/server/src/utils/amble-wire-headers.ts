/**
 * COMPAT(ambleWireNames): added 2026-11-21, remove after 2027-05-16.
 *
 * The rename turned `x-amble-*` and `X-Amble-*` request and response headers into `x-amble-*`
 * without a fallback. A peer from before the rename (v0.1.11) still sends and reads the old
 * spelling, so every reader accepts either spelling (the current one wins) and every sender
 * writes both. Header names are case-insensitive on the wire; Node lower-cases incoming names.
 */
export function legacyHeaderName(name: string): string {
  return name.replace(/^x-amble-/i, (prefix) =>
    prefix === prefix.toLowerCase() ? "x-amble-" : "X-Amble-",
  );
}

type HeaderBag = Record<string, string | string[] | undefined>;

/** Read `x-amble-<name>` from a Node header bag, falling back to the pre-rename spelling. */
export function readEitherHeader(headers: HeaderBag, name: string): string | string[] | undefined {
  const lower = name.toLowerCase();
  return headers[lower] ?? headers[legacyHeaderName(lower)];
}

/** Read from a `Headers` object (case-insensitive), falling back to the pre-rename spelling. */
export function getEitherHeader(
  headers: { get(name: string): string | null },
  name: string,
): string | null {
  return headers.get(name) ?? headers.get(legacyHeaderName(name));
}
