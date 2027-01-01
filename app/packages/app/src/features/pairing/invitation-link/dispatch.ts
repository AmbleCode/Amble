import type { ClientPreviewBridge } from "@/features/mobile-viewer/client-preview/contracts";
import { isLocalPairingLink } from "./local-link";
import { RELAY_LINK_PATH, relayWebFragment } from "./relay-link";
import { handleBackgroundPreviewInvitation } from "./screen";

/** True when a URL points at a public route that resolves an invitation. */
export function isRelayLandingUrl(url: string): boolean {
  try {
    const path = new URL(url, "https://lyre.invalid").pathname.replace(/\/+$/, "");
    return path === RELAY_LINK_PATH;
  } catch {
    return false;
  }
}

export interface DispatchInvitationUrlInput {
  url: string | null;
  native: boolean;
  bridge: ClientPreviewBridge | undefined;
  upsertDaemonFromOfferUrl: (offerUrlOrFragment: string) => Promise<unknown>;
  isActive(): boolean;
  onPreviewSaved(): void;
  onOfferSaved(): void;
  onRelayLanding(fragment: string): void;
}

export type InvitationUrlOutcome = "ignored" | "landing" | "preview" | "offer";

/**
 * Route one incoming URL (native `Linking`, or a desktop-forwarded `amble://`
 * link) to the existing enrollment work. This is the single dispatcher the app
 * uses, so a relay-link click and a pasted link cannot diverge.
 *
 * The accept routes are the one exception: they own the choice between browser
 * and desktop, so enrollment must not
 * start before it. Every other `https` invitation link is routed there too,
 * because a link a person can click or scan is a shared link, not a hand-off
 * from the operating system. Only a `amble://` deep link — the person already
 * chose this app by opening the link — enrolls immediately.
 */
export function dispatchInvitationUrl(input: DispatchInvitationUrlInput): InvitationUrlOutcome {
  const { url } = input;
  if (!url || isRelayLandingUrl(url)) return "ignored";

  const webFragment = relayWebFragment(url);
  if (webFragment) {
    input.onRelayLanding(webFragment);
    return "landing";
  }

  const local = isLocalPairingLink(url);
  if (!local && url.includes("#invite=")) {
    void handleBackgroundPreviewInvitation({ url, native: input.native, bridge: input.bridge })
      .then((saved) => {
        if (saved && input.isActive()) input.onPreviewSaved();
        return undefined;
      })
      .catch(() => {
        if (input.isActive()) console.warn("[Linking] Failed to import app invitation");
      });
    return "preview";
  }

  if (!local && !url.includes("#offer=")) return "ignored";

  void input
    .upsertDaemonFromOfferUrl(url)
    .then((profile) => {
      if (!input.isActive()) return undefined;
      const serverId = (profile as { serverId?: unknown } | null)?.serverId;
      if (typeof serverId !== "string" || !serverId) return undefined;
      input.onOfferSaved();
      return undefined;
    })
    .catch((error) => {
      if (input.isActive()) console.warn("[Linking] Failed to import pairing offer", error);
    });
  return "offer";
}
