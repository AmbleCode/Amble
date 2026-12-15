// The keyboard side of switching Bots. The keys are in the shared shortcut table
// (`keyboard/keyboard-shortcuts.ts`), which keeps them out of text fields and terminals; this only
// answers them while the Bots layout is in front.
import { useCallback } from "react";
import { useKeyboardActionHandler } from "@/hooks/use-keyboard-action-handler";
import { hasActiveOverlay } from "@/keyboard";
import type {
  KeyboardActionDefinition,
  KeyboardActionId,
} from "@/keyboard/keyboard-action-dispatcher";
import { useHasKeyboardActionDispatcher } from "@/keyboard/keyboard-action-dispatcher-context";
import { boardEntries } from "../board-list-model";
import type { DotsData } from "../model";
import { botAtStep, botSwitchOrder, type BotSwitchStep } from "./bot-switch";
import { useDeviceRoster } from "./device-roster";

const ACTIONS: readonly KeyboardActionId[] = ["bots.navigate-relative", "bots.navigate-index"];
const noOverlay = () => !hasActiveOverlay();

function stepOf(action: KeyboardActionDefinition): BotSwitchStep | null {
  if (action.id === "bots.navigate-relative") return { delta: action.delta };
  if (action.id === "bots.navigate-index") return { position: action.index };
  return null;
}

interface BotSwitchKeysProps {
  data: DotsData;
  hostId: string | null;
  /** The Bot whose chat is shown. */
  currentId: string | null;
  /** Off while the Bots screen is behind another one or a dialog of its own is open. */
  enabled: boolean;
  /** Shows a Bot, as pressing its row does. */
  show(botId: string): void;
}

function Keys({ data, hostId, currentId, enabled, show }: BotSwitchKeysProps) {
  const { pinned, hidden } = useDeviceRoster(Boolean(hostId));
  const handle = useCallback(
    (action: KeyboardActionDefinition) => {
      const step = stepOf(action);
      if (!step) return false;
      const order = botSwitchOrder(boardEntries(data, { team: true, pinned, hidden }));
      const target = botAtStep(order, currentId, step);
      if (!target) return false;
      show(target);
      return true;
    },
    [currentId, data, hidden, pinned, show],
  );
  useKeyboardActionHandler({
    handlerId: "bots-switch",
    actions: ACTIONS,
    enabled,
    priority: 0,
    isActive: noOverlay,
    handle,
  });
  return null;
}

/** Nothing is registered where the app's shortcuts are not mounted. */
export function BotSwitchKeys(props: BotSwitchKeysProps) {
  return useHasKeyboardActionDispatcher() ? <Keys {...props} /> : null;
}
