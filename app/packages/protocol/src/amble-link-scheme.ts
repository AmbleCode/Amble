// COMPAT(amble-link-scheme): `amble://` is accepted wherever `lyre://` links are parsed, but
// links are still emitted as `lyre://` because releases before this one cannot open `amble://`.
// Emit `amble://` only once every supported peer accepts it; remove `lyre://` by a dated schedule.

/** Map an incoming `amble://` link onto the `lyre://` form the parsers compare against. */
export function canonicalAmbleLinkScheme(value: string): string {
  return /^amble:\/\//i.test(value) ? `lyre://${value.slice("amble://".length)}` : value;
}
