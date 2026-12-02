import type { ComponentType } from "react";
import { DeferredContent } from "@/components/deferred-content";
import { definePanel } from "@/panels/panel-registry";
import { useChatHistoryDescriptor } from "./panel-descriptor";
import { loadChatHistoryPanel } from "./panel-loader";

function ChatHistoryPanelLazy() {
  return <DeferredContent load={loadChatHistoryPanel} testID="chat-history-panel" />;
}

export const chatHistoryPanelRegistration = definePanel("chat_history", {
  component: ChatHistoryPanelLazy as ComponentType,
  useDescriptor: useChatHistoryDescriptor,
});
