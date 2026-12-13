// A Bot's workspace and browser are filled when its chat runs, with no panel open: the chat's own
// (hidden) workspace, then the Amble browser the computer offers. Saved choices stay. Both layouts
// run this.
import { useEffect } from "react";
import { setComputerBinding } from "../actions";
import { dotsRepository as repository } from "../device-store";
import type { DotsSnapshot } from "../repository";
import { autoBindOnChatStart } from "./auto-select";
import { botsDeviceBrowsers } from "./adapters";
import { resolveDotComputerServerId } from "./resolve-computer";

export function useBotComputerAutoBind(snapshot: DotsSnapshot): void {
  useEffect(() => {
    if (!snapshot.ready) return;
    const { dots, chats } = snapshot.data;
    for (const dot of dots) {
      const serverId = resolveDotComputerServerId(dot, chats);
      const chat = [...chats]
        .toReversed()
        .find((row) => row.dotId === dot.id && row.serverId === serverId && row.workspaceId);
      const next = autoBindOnChatStart({
        saved: dot.computerBinding ?? null,
        serverId,
        chatWorkspaceId: chat?.workspaceId ?? null,
        browsers: (binding) => botsDeviceBrowsers({ dotId: dot.id, binding }),
      });
      if (next) repository.change((current) => setComputerBinding(current, dot.id, next));
    }
  }, [snapshot.ready, snapshot.data]);
}
