import * as Linking from "expo-linking";
import { router } from "expo-router";
import { ShareIntentProvider, useShareIntentContext } from "expo-share-intent";
import { useCallback, useEffect, useMemo, useState } from "react";
import { isNative } from "@/constants/platform";
import { useAskScreenRequest, type ScreenRequest } from "@/features/phone-data/ask-screen";
import { useSidebarWorkspacesList } from "@/hooks/use-sidebar-workspaces-list";
import { buildNewWorkspaceRoute } from "@/utils/host-routes";
import { listShareDestinations, type ShareDestination } from "./destinations";
import { extractSharedImages, type SharedImageSelection } from "./model";
import { parseNewChatLink, type NewChatLinkRequest } from "./new-chat-link";
import { seedShareDraft } from "./seed";
import { ShareInSheet } from "./share-in-sheet";

// Keep a pending share while the sheet is open and the app is backgrounded to pick a project.
const SHARE_INTENT_OPTIONS = { resetOnBackground: false };

// The URL that opened Amble is reported for the whole run; a handled link must not come back.
let linkHandled = false;

/** The latest new chat link Amble was opened with, until the person picks a project or cancels. */
function useNewChatLink(): [NewChatLinkRequest | null, () => void] {
  const [request, setRequest] = useState<NewChatLinkRequest | null>(null);
  useEffect(() => {
    let active = true;
    const receive = (url: string | null) => {
      const parsed = url ? parseNewChatLink(url) : null;
      if (active && parsed) setRequest(parsed);
    };
    void Linking.getInitialURL()
      .then((url) => (linkHandled ? undefined : receive(url)))
      .catch(() => undefined);
    const subscription = Linking.addEventListener("url", (event) => receive(event.url));
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  const clear = useCallback(() => {
    linkHandled = true;
    setRequest(null);
  }, []);
  return [request, clear];
}

const NO_IMAGES: SharedImageSelection = { images: [], skippedCount: 0 };

function ShareInReceiver() {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const [chatLink, clearChatLink] = useNewChatLink();
  const [screen, clearScreen] = useAskScreenRequest();
  // A screenshot the person asked about goes ahead of a waiting text link.
  const link: NewChatLinkRequest | ScreenRequest | null = screen ?? chatLink;
  const clearLink = screen ? clearScreen : clearChatLink;
  const shared = useMemo(
    () => (hasShareIntent ? extractSharedImages(shareIntent) : null),
    [hasShareIntent, shareIntent],
  );
  // Shared images come first; a link waits behind them and opens once they are handled.
  const fromLink = !shared || shared.images.length === 0;
  const linkSelection = useMemo(() => {
    if (!link) return null;
    return link.kind === "screen" ? { images: [link.image], skippedCount: 0 } : NO_IMAGES;
  }, [link]);
  const selection = fromLink ? linkSelection : shared;
  const linkText = fromLink && link?.kind === "text" ? link.text : null;
  const reset = useCallback(() => {
    if (fromLink) clearLink();
    else resetShareIntent();
  }, [clearLink, fromLink, resetShareIntent]);
  const { projects } = useSidebarWorkspacesList();
  const destinations = useMemo(() => listShareDestinations(projects), [projects]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const close = useCallback(() => {
    setFailed(false);
    reset();
  }, [reset]);

  const choose = useCallback(
    async (destination: ShareDestination) => {
      if (!selection || busy) return;
      setBusy(true);
      setFailed(false);
      try {
        const { draftId } = await seedShareDraft(selection.images, linkText ?? "");
        reset();
        router.push(
          buildNewWorkspaceRoute({
            serverId: destination.serverId,
            sourceDirectory: destination.sourceDirectory,
            displayName: destination.label,
            projectId: destination.projectId,
            draftId,
          }),
        );
      } catch {
        // The shared files stay in the sheet so the person can try again or cancel.
        setFailed(true);
      } finally {
        setBusy(false);
      }
    },
    [busy, linkText, reset, selection],
  );

  if (!selection) {
    // Shared text, links and documents are not accepted yet; nothing is shown.
    return null;
  }
  return (
    <ShareInSheet
      images={selection.images}
      linkText={linkText}
      linkTooLong={fromLink && link?.kind === "tooLong"}
      skippedCount={selection.skippedCount}
      destinations={destinations}
      busy={busy}
      failed={failed}
      onChoose={choose}
      onClose={close}
    />
  );
}

/**
 * Receives images from the system share sheet, and a new chat link's text, and offers where to
 * continue them.
 */
export function ShareInHost() {
  if (!isNative) return null;
  return (
    <ShareIntentProvider options={SHARE_INTENT_OPTIONS}>
      <ShareInReceiver />
    </ShareIntentProvider>
  );
}
