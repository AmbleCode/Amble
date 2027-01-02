import { useEffect } from "react";
import { useRouter } from "expo-router";
import { isNative } from "@/constants/platform";
import { listenToDesktopEvent } from "@/desktop/electron/events";
import { getDesktopHost } from "@/desktop/host";
import { getClientPreviewBridge } from "@/features/mobile-viewer/client-preview";
import { useStableEvent } from "@/hooks/use-stable-event";
import { i18n } from "@/i18n/i18next";
import { isHostLinkCancelled } from "@/runtime/host-confirmation";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { buildOpenProjectRoute } from "@/utils/host-routes";
import { pairingErrorMessage } from "@/utils/pairing-error";
import { showMessage } from "@/utils/show-message";
import { dispatchInvitationUrl } from "./dispatch";
import { relayLandingHref } from "./relay-link";

/** Invitations the person checks on the invitation page before anything happens. */
const REVIEWED_FRAGMENTS = ["#teaminvite=", "#member="];

function previewBridge() {
  try {
    return getClientPreviewBridge();
  } catch {
    return undefined;
  }
}

/**
 * The desktop main process receives invitation links from the operating system and hands them to
 * the window. A cold start delivers the link before this mounts, so it is also pulled once.
 */
export function DesktopInvitationLinkListener() {
  const router = useRouter();
  const open = useStableEvent((url: string, isActive: () => boolean) => {
    // A team invitation is accepted on the invitation page, where the person can check it first.
    const reviewed = REVIEWED_FRAGMENTS.find((candidate) => url.includes(candidate));
    if (reviewed) {
      router.replace(relayLandingHref(url.slice(url.indexOf(reviewed) + 1)));
      return;
    }
    dispatchInvitationUrl({
      url,
      native: isNative,
      bridge: previewBridge(),
      upsertDaemonFromOfferUrl: async (offer) => {
        try {
          return await getHostRuntimeStore().importConnectionLink(offer, "openProject");
        } catch (error) {
          // Declining the computer confirmation is an answer, not a failure.
          if (isHostLinkCancelled(error)) return null;
          // Opening a link must say why nothing happened.
          showMessage(
            i18n.t("pairing.link.alert.failedTitle"),
            pairingErrorMessage(error, i18n.t("pairing.link.errors.unableToPair")),
          );
          return null;
        }
      },
      isActive,
      onPreviewSaved: () => router.replace("/viewer"),
      onOfferSaved: () => router.replace(buildOpenProjectRoute()),
      onRelayLanding: (fragment) => router.replace(relayLandingHref(fragment)),
    });
  });

  useEffect(() => {
    const ready = getDesktopHost()?.invitationLink?.ready;
    if (!ready) return;
    let active = true;
    let dispose: (() => void) | null = null;
    const receive = (url: unknown) => {
      if (active && typeof url === "string" && url) open(url, () => active);
    };
    void (async () => {
      const off = await listenToDesktopEvent<{ url?: unknown }>("invitation-link", (payload) =>
        receive(payload?.url),
      );
      if (!active) {
        off();
        return;
      }
      dispose = off;
      receive(await ready());
    })().catch((error) => console.warn("[Linking] Desktop invitation links unavailable", error));
    return () => {
      active = false;
      dispose?.();
    };
  }, [open]);

  return null;
}
