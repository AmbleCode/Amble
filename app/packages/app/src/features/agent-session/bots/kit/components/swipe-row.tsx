import type { ReactNode } from "react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { pressedByPerson } from "../../seams/person";
import type { KitIcon } from "./icon";
import { translateLabel, useBotsLocale } from "../strings";

/** What a row offers besides opening: `danger` for what deletes. */
export interface SwipeAction {
  /** What it is called, with the row's name in it ("Delete Weekly report"). */
  label: string;
  icon: KitIcon;
  tone?: "default" | "danger";
  onPress: () => void;
}

/**
 * A row with one more action. On phones the row swipes left to show it (`swipe-row.native.tsx`);
 * on web and desktop the same action is the row's right-click menu. A swipe or a right click
 * alone never does it: the action runs only from its own press.
 */
export function SwipeRow({
  action,
  disabled,
  children,
}: {
  action?: SwipeAction;
  disabled?: boolean;
  children: ReactNode;
}) {
  const locale = useBotsLocale();
  if (!action) return children;
  return (
    <ContextMenu>
      <ContextMenuTrigger contextOnly enabled={!disabled}>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem
          destructive={action.tone === "danger"}
          onSelect={pressedByPerson(action.onPress)}
        >
          {translateLabel(action.label, locale)}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
