import { useCallback, useState } from "react";
import { create } from "zustand";
import { useHostRuntimeClient } from "@/runtime/host-runtime";

/** Remote Desktop opened from a chat: whose work is being watched, and the way back. */
export interface DesktopWatch {
  agentId: string;
  onBack(): void;
}

/** How many watching viewers are open, so the chat behind them stops asking for pictures. */
export const useDesktopWatching = create<{ open: number; begin(): () => void }>((set) => ({
  open: 0,
  begin: () => {
    set((state) => ({ open: state.open + 1 }));
    return () => set((state) => ({ open: state.open - 1 }));
  },
}));

/**
 * Taking control from a watched agent stops its computer control first, so two hands are never on
 * the computer. Answers false, and the viewer stays view only, when the Stop did not arrive.
 */
export function useTakeControlFromAgent(serverId: string, agentId: string | undefined) {
  const client = useHostRuntimeClient(serverId);
  const [failed, setFailed] = useState(false);
  const takeControl = useCallback(async () => {
    if (!agentId) return true;
    setFailed(false);
    try {
      const response = await client?.stopComputerControl(agentId);
      if (response && !response.error) return true;
    } catch {
      // Reported below.
    }
    setFailed(true);
    return false;
  }, [agentId, client]);
  return { takeControl, failed };
}
