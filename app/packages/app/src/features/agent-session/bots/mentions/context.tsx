import { createContext, useContext, useMemo, useRef, type ReactNode } from "react";
import type { DotsWorkspaceActions } from "../dot-home";
import type { DotsData } from "../model";
import { stageMentionDraft, type MentionBot } from "./parse";

export interface BotMentionRouter {
  bots: readonly MentionBot[];
  /**
   * Opens `dotId` on its start composer with `text` staged after any draft it already has.
   * Nothing is sent: the person reviews it in the target bot's own composer.
   */
  route(dotId: string, text: string): void;
}

const BotMentionContext = createContext<BotMentionRouter | null>(null);

export function BotMentionProvider({
  router,
  children,
}: {
  router: BotMentionRouter;
  children: ReactNode;
}) {
  return <BotMentionContext.Provider value={router}>{children}</BotMentionContext.Provider>;
}

/** Null outside a Bots workspace, where `@` stays ordinary text. */
export function useBotMentions(): BotMentionRouter | null {
  return useContext(BotMentionContext);
}

/** Built from the workspace's existing owners; adds no state of its own. */
export function useBotMentionRouter({
  data,
  actions,
  selectDot,
}: {
  data: DotsData;
  actions: Pick<DotsWorkspaceActions, "insertComposerText"> & { newTask?(dotId: string): void };
  selectDot(id: string): void;
}): BotMentionRouter {
  const latest = useRef({ data, actions, selectDot });
  latest.current = { data, actions, selectDot };
  const bots = useMemo(() => data.dots.map((dot) => ({ id: dot.id, name: dot.name })), [data.dots]);
  return useMemo(
    () => ({
      bots,
      route: (dotId, text) => {
        const { data: current, actions: owners, selectDot: select } = latest.current;
        const staged = stageMentionDraft(current.tasks[dotId], text);
        select(dotId);
        owners.newTask?.(dotId);
        owners.insertComposerText?.(dotId, staged);
      },
    }),
    [bots],
  );
}
