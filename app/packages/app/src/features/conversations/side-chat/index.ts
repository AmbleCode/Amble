export { SideChatAnchorBanner } from "./anchor-banner";
export { useSideChatDraftStore } from "./draft-store";
export {
  SIDE_CHAT_ANCHOR_TEXT_LABEL,
  SIDE_CHAT_SOURCE_AGENT_LABEL,
  buildSideChatLabels,
  buildSideChatQuoteAttachment,
  isSideChatAgent,
  isSidebarHiddenAgent,
  normalizeSideChatAnchorText,
  readSideChatAnchorText,
  readSideChatSourceAgentId,
  sideChatOpenKey,
  type SideChatDraftMetadata,
} from "./model";
export { SideChatSelectionSurface, type SideChatSelectionTarget } from "./selection-bar";
export {
  useOpenSideChat,
  useSendToMainChat,
  type OpenSideChatRequest,
  type UseOpenSideChatInput,
} from "./use-open-side-chat";
