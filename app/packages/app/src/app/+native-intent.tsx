import { redirectSystemPath as redirectInvitationPath } from "@/features/pairing/invitation-link/native-intent";
import { isShareInEntryUrl } from "@/features/mobile-viewer/share-in";
import { remoteDesktopLinkRoute } from "@/features/remote-desktop/whole-desktop/session-experience/deep-link";

export function redirectSystemPath(input: { path: string; initial: boolean }): string {
  // The iOS share extension reopens Amble with a data URL that is not a route. Land on the
  // start route; the share-in host reads the shared files, or a new chat link's text.
  if (isShareInEntryUrl(input.path)) return "/";
  // A saved computer's remote desktop link: the chooser, with the named screen offered.
  const remoteDesktop = remoteDesktopLinkRoute(input.path);
  if (remoteDesktop) return remoteDesktop;
  return redirectInvitationPath(input);
}
