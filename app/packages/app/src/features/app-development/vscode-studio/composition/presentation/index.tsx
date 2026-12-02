import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { AppearanceColorSchemeContext } from "@/appearance/provider";
import { flushDraftStorePersistence } from "@/stores/draft-store";
import { flushFileDraftPersistence } from "@/file-pane/editor";
import { useStudioComposition, type StudioComposition } from "../index";
import { createStudioPresentationLifetime } from "./lifetime";

const lifetimes = new WeakMap<
  StudioComposition,
  ReturnType<typeof createStudioPresentationLifetime>
>();
const PresentationContext = createContext<ReturnType<
  typeof createStudioPresentationLifetime
> | null>(null);
export const useStudioPresentation = () => useContext(PresentationContext);
function getLifetime(studio: StudioComposition) {
  const existing = lifetimes.get(studio);
  if (existing) return existing;
  const lifetime = createStudioPresentationLifetime({
    ports: {
      sessionId: studio.boot.initial.sessionId,
      subscribeMessage: studio.boot.subscribe,
      postMessage: (message) => studio.boot.api.postMessage(message), // oxlint-disable-line unicorn/require-post-message-target-origin -- Injected VS Code webview API; not Window.postMessage.
      setVisible: (visible) => studio.store.setAppVisible(visible),
    },
    flushComposerDrafts: flushDraftStorePersistence,
    flushFileDrafts: flushFileDraftPersistence,
    disposeResources: () => studio.dispose(),
  });
  lifetimes.set(studio, lifetime);
  return lifetime;
}
/** Place inside StudioCompositionContext and ABOVE renderer recovery/router generation. */
export function StudioPresentationBoundary({ children }: { children: ReactNode }) {
  const studio = useStudioComposition();
  return studio ? (
    <ConnectedPresentation studio={studio}>{children}</ConnectedPresentation>
  ) : (
    children
  );
}
function ConnectedPresentation({
  studio,
  children,
}: {
  studio: StudioComposition;
  children: ReactNode;
}) {
  const lifetime = useMemo(() => getLifetime(studio), [studio]);
  const snapshot = useSyncExternalStore(
    lifetime.runtime.subscribe,
    lifetime.runtime.getSnapshot,
    lifetime.runtime.getSnapshot,
  );
  const scheme =
    snapshot.theme === "light" || snapshot.theme === "high-contrast-light" ? "light" : "dark";
  return (
    <PresentationContext.Provider value={lifetime}>
      <AppearanceColorSchemeContext.Provider value={scheme}>
        <RetainedPanelActivity active={snapshot.visible && !snapshot.disposed}>
          {children}
        </RetainedPanelActivity>
      </AppearanceColorSchemeContext.Provider>
    </PresentationContext.Provider>
  );
}
