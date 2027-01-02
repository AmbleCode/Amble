// COMPAT(amble-link-scheme): Amble writes `amble://` links. `lyre://` links from earlier releases,
// saved QR codes and shortcuts are still accepted; remove them on the date in
// `app/scripts/old-names.json`.

/** Map an incoming `lyre://` link onto the `amble://` form the parsers compare against. */
export function canonicalAmbleLinkScheme(value: string): string {
  return /^lyre:\/\//i.test(value) ? `amble://${value.slice("lyre://".length)}` : value;
}
