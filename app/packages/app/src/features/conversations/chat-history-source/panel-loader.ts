import type { ComponentType } from "react";

/** Keeps the agent-stream panel out of the public feature entry. */
export function loadChatHistoryPanel(): Promise<ComponentType> {
  return import("./panel").then((module) => module.ChatHistoryPanel);
}
