import * as Linking from "expo-linking";
import { router } from "expo-router";
import { ShareIntentProvider, useShareIntentContext } from "expo-share-intent";
import { useCallback, useEffect, useMemo, useState } from "react";
import { isNative } from "@/constants/platform";
import { useSidebarWorkspacesList } from "@/hooks/use-sidebar-workspaces-list";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { buildNewWorkspaceRoute } from "@/utils/host-routes";
import { listShareDestinations, type ShareDestination } from "./destinations";
import { extractSharedContent, type SharedSelection } from "./model";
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

const EMPTY_SELECTION: SharedSelection = {
  images: [],
  documents: [],
  text: null,
  skippedCount: 0,
};

function ShareInReceiver() {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const [link, clearLink] = useNewChatLink();
  const shared = useMemo(
    () => (hasShareIntent ? extractSharedContent(shareIntent) : null),
    [hasShareIntent, shareIntent],
  );
  // A link waits behind shared content and opens once that content is handled.
  const fromLink =
    !shared ||
    (shared.images.length === 0 && shared.documents.length === 0 && shared.text === null);
  const linkSelection = link ? EMPTY_SELECTION : null;
  const selection = fromLink ? linkSelection : shared;
  const text = fromLink ? (link?.kind === "text" ? link.text : "") : (shared?.text ?? "");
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
        const client = getHostRuntimeStore().getClient(destination.serverId);
        const { draftId } = await seedShareDraft(selection, text, client);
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
    [busy, reset, selection, text],
  );

  if (!selection) return null;
  return (
    <ShareInSheet
      images={selection.images}
      documents={selection.documents}
      text={text || null}
      fromLink={fromLink}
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
 * Receives text, links, images and files from the system share sheet, and a new chat link's text,
 * and offers where to continue them.
 */
export function ShareInHost() {
  if (!isNative) return null;
  return (
    <ShareIntentProvider options={SHARE_INTENT_OPTIONS}>
      <ShareInReceiver />
    </ShareIntentProvider>
  );
}
