import type { Page } from "@playwright/test";
import { createWsTextFrameDecoder, parseWsJsonFrame } from "./ws-frames";

interface Envelope {
  message?: { type?: string; payload?: { agentId?: string } };
}

/** Resolves once the host has sent the app this chat's history. Call before opening the chat. */
export function watchTimelineResponse(page: Page, agentId: string): Promise<void> {
  return new Promise((resolve) => {
    page.on("websocket", (socket) => {
      const decode = createWsTextFrameDecoder();
      socket.on("framereceived", ({ payload }) => {
        const text = decode(payload);
        if (text === null) return;
        const message = parseWsJsonFrame<Envelope>(text)?.message;
        if (
          message?.type === "fetch_agent_timeline_response" &&
          message.payload?.agentId === agentId
        ) {
          resolve();
        }
      });
    });
  });
}
