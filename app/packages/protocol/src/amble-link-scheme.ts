// COMPAT(amble-link-scheme): `amble://` is accepted wherever `amble://` links are parsed, but
// links are still emitted as `amble://` because releases before this one cannot open `amble://`.
// Emit `amble://` only once every supported peer accepts it; remove `amble://` by a dated schedule.

/** Map an incoming `amble://` link onto the `amble://` form the parsers compare against. */
export function canonicalAmbleLinkScheme(value: string): string {
  return /^amble:\/\//i.test(value) ? `amble://${value.slice("amble://".length)}` : value;
}
