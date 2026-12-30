import { useEffect } from "react";
import { router, type Href } from "expo-router";
import { getDesktopHost } from "@/desktop/host";
import { loadDesktopSettings } from "@/desktop/settings/desktop-settings";
import { generateDraftId } from "@/stores/draft-keys";
import { sendPetQuestion } from "@/features/agent-session/bots/pets/ask/pet-ask";
import { buildNewWorkspaceRoute } from "@/utils/host-routes";
import { getQuickAskBridge } from "./bridge";
import { usePendingQuestion } from "./pending-question";

/** The main window opens a new chat for each question asked in the Quick Ask window. */
export function QuickAskListener() {
  useEffect(() => {
    const bridge = getQuickAskBridge();
    if (!bridge) return;
    let cancelled = false;
    const disposers: Array<() => void> = [];
    const receive = async () => {
      const botAsk = await bridge.takeBotAsk?.();
      if (botAsk) {
        // A pet's question goes into that Bot's existing chat; its reply returns to the pet.
        if (!cancelled) await sendPetQuestion({ botId: botAsk.botId, text: botAsk.text });
        return;
      }
      const text = await bridge.take();
      if (!text || cancelled) return;
      // Unreadable settings must not lose the question: the chat starts with its usual model.
      const model = await loadDesktopSettings()
        .then((settings) => settings.background.quickAskModel)
        .catch(() => null);
      const draftId = generateDraftId();
      usePendingQuestion.getState().offer({ draftId, text, model });
      router.push(buildNewWorkspaceRoute({ draftId }) as Href);
    };
    const run = () => void receive().catch(() => console.warn("AMBLE_QUICK_ASK_NOT_OPENED"));
    const listen = (event: string, handler: () => void) => {
      void Promise.resolve(getDesktopHost()?.events?.on?.(event, handler)).then((dispose) => {
        if (cancelled) dispose?.();
        else if (dispose) disposers.push(dispose);
        return null;
      });
    };
    listen("quick-ask", run);
    listen("tray-new-chat", () => router.push(buildNewWorkspaceRoute() as Href));
    run();
    return () => {
      cancelled = true;
      for (const dispose of disposers) dispose();
    };
  }, []);
  return null;
}
