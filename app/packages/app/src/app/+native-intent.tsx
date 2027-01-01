import { redirectSystemPath as redirectInvitationPath } from "@/features/pairing/invitation-link/native-intent";
import { isShareInEntryUrl } from "@/features/mobile-viewer/share-in";
import { remoteDesktopLinkRoute } from "@/features/remote-desktop/whole-desktop/session-experience/deep-link";
import { usePanelStore } from "@/stores/panel-store";

export function redirectSystemPath(input: { path: string; initial: boolean }): string {
  // A link opened while the app runs changes the page underneath the phone sidebar, which would
  // stay over it. A fresh start already shows the page.
  if (!input.initial) usePanelStore.getState().showMobileAgent();
  // The iOS share extension reopens Amble with a data URL that is not a route. Land on the
  // start route; the share-in host reads the shared files, or a new chat link's text.
  if (isShareInEntryUrl(input.path)) return "/";
  // A saved computer's remote desktop link: the chooser, with the named screen offered.
  const remoteDesktop = remoteDesktopLinkRoute(input.path);
  if (remoteDesktop) return remoteDesktop;
  return redirectInvitationPath(input);
}
