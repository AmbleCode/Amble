import { useSyncExternalStore } from "react";
import { isDetachedPanelWindow } from "@/workspace-tabs/window-mode";
import { canPopOutPet, PinnedPetWindow, usePetPrefsStore } from "./pets";
import { dotsRepository } from "./device-store";
import type { DotsSnapshot } from "./repository";

interface DotsSource {
  subscribe(listener: () => void): () => void;
  getSnapshot(): DotsSnapshot;
}

/**
 * Keeps every pinned bot's desktop pet open for as long as this app window is, from start-up,
 * whichever page is showing. Portions Copyright (c) 2025 Nous Research (MIT; see
 * legal/third-party-notices.txt). A detached panel window never opens one: the pet belongs
 * to the main window, and a second owner would be refused as already in use.
 */
export function PinnedPetWindows({ dots = dotsRepository }: { dots?: DotsSource }) {
  const snapshot = useSyncExternalStore(dots.subscribe, dots.getSnapshot);
  const pinned = usePetPrefsStore((s) => s.pinned);
  if (!canPopOutPet() || isDetachedPanelWindow() || !snapshot.ready) return null;
  return (
    <>
      {snapshot.data.dots
        .filter((dot) => dot.id in pinned)
        .map((dot) => (
          <PinnedPetWindow key={dot.id} botId={dot.id} mascot={dot.mascot} />
        ))}
    </>
  );
}
