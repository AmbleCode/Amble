/**
 * Recognize an invitation deep link among OS launch arguments. Amble
 * registers the `amble` / `amble` / `amble-foundation` / `amble-foundation` schemes, so a click on a relay link
 * arrives here and is forwarded to the renderer, which reuses the same
 * enrollment path as a pasted link.
 *
 * The payload stays a bounded base64url fragment. No credential, token or
 * identity key is representable.
 */
const MAX_LINK_LENGTH = 8192;

const INVITATION_DEEP_LINK =
  /^(amble|amble|amble-foundation|amble-foundation):\/\/(pair|preview)#(offer|invite|teaminvite)=([A-Za-z0-9_-]+)$/;

const ALLOWED_AUTHORITY: Record<string, readonly string[]> = {
  pair: ["offer"],
  preview: ["invite", "teaminvite"],
};

function normalizeInvitationLink(input: string): string | null {
  const value = input.trim();
  if (!value || value.length > MAX_LINK_LENGTH) return null;
  const match = INVITATION_DEEP_LINK.exec(value);
  if (!match) return null;
  const authority = match[2]!;
  const kind = match[3]!;
  if (!ALLOWED_AUTHORITY[authority]?.includes(kind)) return null;
  return value;
}

/** Return the invitation deep link contained in a single string, or `null`. */
export function parseInvitationDeepLink(input: string): string | null {
  return normalizeInvitationLink(input);
}

/** Return the first invitation deep link among Electron launch arguments. */
export function parseInvitationDeepLinkFromArgv(argv: readonly string[]): string | null {
  for (const arg of argv) {
    const link = normalizeInvitationLink(arg);
    if (link) return link;
  }
  return null;
}
