export { BotDock, BotPanelToggle, BOT_DOCK_MIN_WIDTH, useBotDock } from "./dock";
export type { BotDockProps } from "./dock";
export { ConnectedBotPanel } from "./connected";
export {
  BotPanelContainer,
  resetBotPanelDisclosureForTests,
  type BotPanelActions,
  type BotPanelContainerProps,
} from "./connected-bot-panel";
export {
  BOT_PANEL_PREFERENCE_KEY,
  createBotPanelPreference,
  getDeviceBotPanelPreference,
  resetDeviceBotPanelPreferenceForTests,
  type BotPanelPreference,
} from "./panel-preference";
export { chatToOpen, currentChat, taskListChat, taskListOpener } from "./data";
export { conversationBotPanel, type ConversationBotPanel } from "./conversation-slot";
export type {
  BotPanelSources,
  PanelAgent,
  PanelClient,
  PanelRouting,
} from "./use-bot-panel-sources";
export { ConnectedBotPaneSections, type BotPaneSectionsProps } from "./pane-sections";
