import { useActionHandler, type ActionDeclined } from "@/actions";
import { getFocusedEditor } from "@/keyboard/focus-scope";
import { hasFocusManagingOverlay } from "@/keyboard/internal/overlay-dispatch";

interface BotPanelPlace {
  size: "compact" | "medium" | "wide";
  /** False while another route is in front of Bots. */
  focused?: boolean;
  /** Set while Home covers the chat. */
  home: object | null;
  dot: { id: string } | null | undefined;
  /** The Bot whose panel was asked for. */
  panel: { dotId: string } | null;
  /** Other places, such as Routines or Chats, that take the chat's side when open. */
  covering: readonly boolean[];
  chatPushed: boolean;
}

/** Whether the panel is what is on screen; a wide window keeps it beside any place. */
export function isBotPanelOnScreen(place: BotPanelPlace): boolean {
  const { size, focused, home, dot, panel, covering, chatPushed } = place;
  if (focused === false || home || !dot || panel?.dotId !== dot.id) return false;
  if (size === "wide") return true;
  return !covering.includes(true) && (size !== "compact" || chatPushed);
}

const DECLINED: ActionDeclined = { handled: false };

function focusedEditorText(): string {
  const editor = getFocusedEditor();
  if (!editor) return "";
  return "value" in editor ? String(editor.value) : (editor.textContent ?? "");
}

/** Closes the Bot sidebar for one Escape, unless a sheet or typed text has a use for it. */
export function closeBotPanelOnEscape(close: () => void): void | ActionDeclined {
  if (hasFocusManagingOverlay() || focusedEditorText()) return DECLINED;
  close();
}

/**
 * Escape closes the Bot sidebar. It shares the interrupt action, whose key already skips terminals,
 * other text fields and text composition. A composer's handler is scoped, so it runs first and a
 * running turn or dictation keeps the key.
 */
export function useBotPanelEscape(place: BotPanelPlace, close: () => void): void {
  useActionHandler("paseo/agent.interrupt", () => closeBotPanelOnEscape(close), {
    enabled: isBotPanelOnScreen(place),
  });
}
