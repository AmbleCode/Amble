import { buildInternalLinkRoute, parseInternalLink } from "@getpaseo/protocol/internal-link";

/**
 * Mobile entry for `amble://h/<computer>/remote-desktop[/<screen>]` (also `lyre://`).
 * Returns the in-app route for a strictly valid link, or null for anything else so the other
 * link handlers run unchanged. The route is the existing remote desktop route with `serverId`
 * and, if named, `screenId`; it has no `open` parameter, so the link shows the computer's
 * chooser and offers the screen for one tap. It never starts a session, takes control or grants
 * anything. Keep this module free of React and native bridge imports.
 */
export function remoteDesktopLinkRoute(path: string): string | null {
  if (path.length > 2048) return null;
  const target = parseInternalLink(path);
  return target?.kind === "remote-desktop" ? buildInternalLinkRoute(target) : null;
}
