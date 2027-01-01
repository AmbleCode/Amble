// Amble's own local pipes and sockets have internal names that still carry earlier product names.
// The names stay as they are (saved routes and older apps dial them); people see a description.

/** The private per-user listener, or the host's regular local address. */
export type LocalAddressKind = "localOwner" | "localApp";

const OWNER = [
  /^\\\\[.?]\\pipe\\(?:paseo|amble|lyre)-owner-[0-9a-f]+$/i,
  /[\\/](?:paseo|amble|lyre)(?:-\d+)?[\\/]owner-[0-9a-f]+\.sock$/i,
];
const APP = [
  /^\\\\[.?]\\pipe\\(?:paseo|amble|lyre)-desktop-[0-9a-f]+$/i,
  /\/\.(?:paseo|amble|lyre)[^/]*\/daemon\.sock$/i,
];

/** Null for an address somebody chose themselves, which is shown as written. */
export function localAddressKind(path: string): LocalAddressKind | null {
  if (OWNER.some((pattern) => pattern.test(path))) return "localOwner";
  if (APP.some((pattern) => pattern.test(path))) return "localApp";
  return null;
}

// An address inside an error message, with or without its scheme.
const EMBEDDED =
  /(?:(?:pipe|unix):\/\/)?(?:\\\\[.?]\\pipe\\[^\s'"),]+|\/[^\s'"),:]+\.sock)|paseo[-+]owner:\/\/[^\s'"),:]+/gi;

export function replaceLocalAddresses(
  text: string,
  label: (kind: LocalAddressKind) => string,
): string {
  return text.replace(EMBEDDED, (match) => {
    if (/^paseo[-+]owner:/i.test(match)) return label("localOwner");
    const kind = localAddressKind(match.replace(/^(?:pipe|unix):\/\//i, ""));
    return kind ? label(kind) : match;
  });
}
