import { create } from "zustand";
import type { AgentBrowserView } from "./use-agent-browser-view";

export interface AgentTabControl {
  serverId: string;
  agentId: string;
  control: NonNullable<AgentBrowserView["control"]>;
}

interface ControlStoreState {
  byBrowserId: Record<string, AgentTabControl>;
  set(browserId: string, entry: AgentTabControl): void;
  clear(browserId: string, agentId: string): void;
}

/**
 * Which agent is using which tab and who controls it, written by the preview that polls the host and
 * read by the tab itself, so the tab can say who is in control. In memory, this device only.
 */
export const useAgentTabControlStore = create<ControlStoreState>((set) => ({
  byBrowserId: {},
  set: (browserId, entry) =>
    set((state) => ({ byBrowserId: { ...state.byBrowserId, [browserId]: entry } })),
  clear: (browserId, agentId) =>
    set((state) => {
      if (state.byBrowserId[browserId]?.agentId !== agentId) return state;
      const { [browserId]: _gone, ...rest } = state.byBrowserId;
      return { byBrowserId: rest };
    }),
}));
