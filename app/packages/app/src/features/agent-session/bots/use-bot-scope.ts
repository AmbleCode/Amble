import { useCallback } from "react";
import type { DotsData } from "./model";

export interface BotScope {
  dotId: string;
  projectId: string | null;
}

interface Handlers {
  selectDot(dotId: string, projectId?: string): void;
}

/** Opening a bot from a project room keeps the room's project selected. */
export function useBotScopeView({ data, handlers }: { data: DotsData; handlers: Handlers }) {
  return useCallback(
    (dotId: string) => handlers.selectDot(dotId, data.selectedProjectId ?? undefined),
    [handlers, data.selectedProjectId],
  );
}
