// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createContext, useCallback, useContext, useState, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import { AddHostMethodModal } from "./internal/add-host-method-modal";
import { AddHostModal } from "./internal/add-host-modal";
import { AddRemoteSshHostModal } from "./internal/add-remote-ssh-host-modal";
import { PairLinkModal } from "./internal/pair-link-modal";
import { NearbySearchModal } from "./internal/nearby-search-modal";
import { PairCodeModal } from "./internal/pair-code-modal";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { PairScanContent } from "./internal/scan";
import { BrowserAccountComputers } from "@/features/pairing/pair-device";
import { createAddHostFlow, type AddHostOptions, type AddHostSession } from "./internal/model";
import { useOpenJoinedChat } from "@/features/conversations/workspace-share/links/index";
import { JoinSharedChatModal } from "@/features/conversations/workspace-share/add-computer/index";
import type { SavedSharedChat } from "@/features/conversations/workspace-share/links/index";
import { useSavedSharedChats } from "@/features/conversations/workspace-share/use-saved-chats";
import { useHosts } from "@/runtime/host-runtime";

const Context = createContext<ReturnType<typeof createAddHostFlow> | null>(null);

export { canScanQr, canSearchLocalNetwork } from "./internal/capabilities";

/** Owns the flow outside screen and appearance lifetimes. Callers own success navigation. */
export function AddHostProvider({ children }: { children: ReactNode }) {
  const [flow] = useState(createAddHostFlow);
  return <Context.Provider value={flow}>{children}</Context.Provider>;
}

export function AddHostFlowHost() {
  const flow = useContext(Context);
  if (!flow) throw new Error("AddHostFlowHost requires AddHostProvider");
  const session = useStore(flow.store, (state) => state.session);
  return session ? <AddHostSessionView key={session.id} session={session} /> : null;
}

export function useAddHost({ method, onAdded, onDismiss }: AddHostOptions = {}) {
  const flow = useContext(Context);
  if (!flow) throw new Error("useAddHost requires AddHostProvider");
  return useCallback(
    () => flow.open({ method, onAdded, onDismiss }),
    [flow, method, onAdded, onDismiss],
  );
}

export function useOpenAddHost() {
  const flow = useContext(Context);
  if (!flow) throw new Error("useOpenAddHost requires AddHostProvider");
  return useCallback((options: AddHostOptions = {}) => flow.open(options), [flow]);
}

function AddHostSessionView({ session }: { session: AddHostSession }) {
  const { t } = useTranslation();
  const method = useStore(session.step, (state) => state.method);
  const code = useStore(session.step, (state) => state.code);
  const back = useCallback(() => session.choose(null), [session]);
  const nearby = useCallback(() => session.choose("nearby"), [session]);
  const computers = useCallback(() => session.choose("computers"), [session]);
  // The six-digit access code box is hidden for now (ADR-0385). To bring it back, pass
  // `onPairCode={(value) => session.choose("code", value)}` below; the code step is unchanged.
  // Join a shared chat is a dialog of its own. The step's `code` carries a link pasted elsewhere.
  const openJoinedChat = useOpenJoinedChat();
  const joinSharedChat = useCallback(() => session.choose("sharedChat"), [session]);
  // A new person has no computers and no shared chats, so the choice is not offered yet. A pasted
  // link still reaches the join dialog through "Paste pairing link" (rule SC-U1 in the Shared chat spec).
  const hasComputers = useHosts().length > 0;
  const hasSavedChats = useSavedSharedChats().chats.length > 0;
  const offerJoinSharedChat = hasComputers || hasSavedChats;
  const pastedSharedChatLink = useCallback(
    (link: string) => session.choose("sharedChat", link),
    [session],
  );
  // Cancel gives a pasted link back to the pairing box rather than dropping it.
  const cancelJoin = useCallback(() => session.choose(code ? "link" : null, code), [session, code]);
  const joinedSharedChat = useCallback(
    (chat: SavedSharedChat) => {
      session.close();
      openJoinedChat(chat);
    },
    [openJoinedChat, session],
  );
  const direct = useCallback(() => session.choose("direct"), [session]);
  const ssh = useCallback(() => session.choose("ssh"), [session]);
  const link = useCallback(() => session.choose("link"), [session]);
  const scan = useCallback(() => session.choose("scan"), [session]);
  const scanned = useCallback((serverId: string) => session.complete({ serverId }), [session]);
  const header = useMemo(
    () => ({ title: t("pairing.scan.title"), back: { onPress: back } }),
    [t, back],
  );
  const computersHeader = useMemo(
    () => ({ title: "Your computers", back: { onPress: back } }),
    [back],
  );
  return (
    <>
      <AddHostMethodModal
        visible={method === null}
        onClose={session.close}
        onDirectConnection={direct}
        onRemoteSsh={ssh}
        onPasteLink={link}
        onScanQr={scan}
        onNearby={nearby}
        onYourComputers={computers}
        onJoinSharedChat={offerJoinSharedChat ? joinSharedChat : undefined}
      />
      <NearbySearchModal
        visible={method === "nearby"}
        onClose={session.close}
        onCancel={back}
        onSaved={session.complete}
      />
      <AdaptiveModalSheet
        header={computersHeader}
        visible={method === "computers"}
        onClose={session.close}
        testID="add-host-computers-modal"
      >
        <BrowserAccountComputers
          onSaved={session.complete}
          onContinue={back}
          active={method === "computers"}
        />
      </AdaptiveModalSheet>
      <PairCodeModal
        visible={method === "code"}
        initialCode={code}
        onClose={session.close}
        onCancel={back}
        onSaved={session.complete}
      />
      <AddHostModal
        visible={method === "direct"}
        onClose={session.close}
        onCancel={back}
        onSaved={session.complete}
      />
      <AddRemoteSshHostModal
        visible={method === "ssh"}
        onClose={session.close}
        onCancel={back}
        onSaved={session.complete}
      />
      <PairLinkModal
        visible={method === "link"}
        initialUrl={method === "link" && code ? code : undefined}
        onClose={session.close}
        onCancel={back}
        onSaved={session.complete}
        onSharedChatLink={pastedSharedChatLink}
      />
      <JoinSharedChatModal
        visible={method === "sharedChat"}
        initialLink={code}
        onClose={session.close}
        onCancel={cancelJoin}
        onJoined={joinedSharedChat}
      />
      {method === "scan" ? (
        <AdaptiveModalSheet
          header={header}
          visible
          onClose={session.close}
          scrollable={false}
          snapPoints={SCAN_SNAP_POINTS}
          desktopHeight="85%"
        >
          <PairScanContent onConnected={scanned} onClose={back} />
        </AdaptiveModalSheet>
      ) : null}
    </>
  );
}
const SCAN_SNAP_POINTS = ["90%"];
