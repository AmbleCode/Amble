import { createContext, useContext } from "react";

/**
 * The conversation's browser side pane. A timeline card that needs the person to act in the
 * Bot's browser opens that pane in place; it never takes the person to the Bot's settings page.
 */
export interface BotsBrowserPanel {
  show(): void;
}

export const BotsBrowserPanelContext = createContext<BotsBrowserPanel | null>(null);

export function useBotsBrowserPanel(): BotsBrowserPanel | null {
  return useContext(BotsBrowserPanelContext);
}
