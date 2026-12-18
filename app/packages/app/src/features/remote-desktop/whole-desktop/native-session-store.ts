import { create } from "zustand";
import type { DesktopSource } from "./source-chooser";
import type { DesktopAgentReturnTarget } from "./agent-return-target";

export interface NativeDesktopSession {
  serverId: string;
  title: string;
  source: DesktopSource | null;
  sessionId: string | null;
  generation: number;
  visible: boolean;
  returnTarget: DesktopAgentReturnTarget | null;
  /** Set when opened from a chat: a watching session is never reused as an ordinary one. */
  watchAgentId?: string;
}

interface NativeDesktopSessionState {
  byHost: Record<string, NativeDesktopSession>;
  nextGeneration: number;
  start(
    serverId: string,
    title: string,
    source: DesktopSource | null,
    returnTarget?: DesktopAgentReturnTarget | null,
    watchAgentId?: string,
  ): void;
  attach(serverId: string, generation: number, sessionId: string): void;
  show(serverId: string): void;
  hide(serverId: string): void;
  stop(serverId: string, expectedGeneration?: number): boolean;
}

/** Lives above the native route. A hidden viewer stays mounted with its host session. */
export const useNativeDesktopSessions = create<NativeDesktopSessionState>((set, get) => ({
  byHost: {},
  nextGeneration: 0,
  start: (serverId, title, source, returnTarget = null, watchAgentId = undefined) =>
    set((state) => {
      const byHost = Object.fromEntries(
        Object.entries(state.byHost).map(([id, session]) => [
          id,
          id === serverId ? session : { ...session, visible: false },
        ]),
      );
      const current = state.byHost[serverId];
      if (
        current &&
        current.watchAgentId === watchAgentId &&
        current.source?.kind === source?.kind &&
        current.source?.id === source?.id
      ) {
        return { byHost: { ...byHost, [serverId]: { ...current, title, visible: true } } };
      }
      return {
        nextGeneration: state.nextGeneration + 1,
        byHost: {
          ...byHost,
          [serverId]: {
            serverId,
            title,
            source,
            sessionId: null,
            generation: state.nextGeneration + 1,
            visible: true,
            returnTarget: returnTarget?.serverId === serverId ? { ...returnTarget } : null,
            ...(watchAgentId ? { watchAgentId } : {}),
          },
        },
      };
    }),
  attach: (serverId, generation, sessionId) =>
    set((state) => {
      const current = state.byHost[serverId];
      if (!current || current.generation !== generation) return state;
      return { byHost: { ...state.byHost, [serverId]: { ...current, sessionId } } };
    }),
  show: (serverId) =>
    set((state) => {
      const current = state.byHost[serverId];
      if (!current || current.visible) return state;
      const byHost = Object.fromEntries(
        Object.entries(state.byHost).map(([id, session]) => [
          id,
          { ...session, visible: id === serverId },
        ]),
      );
      return { byHost };
    }),
  hide: (serverId) =>
    set((state) => {
      const current = state.byHost[serverId];
      if (!current || !current.visible) return state;
      return { byHost: { ...state.byHost, [serverId]: { ...current, visible: false } } };
    }),
  stop: (serverId, expectedGeneration) => {
    const state = get();
    const session = state.byHost[serverId];
    if (!session || (expectedGeneration !== undefined && session.generation !== expectedGeneration))
      return false;
    const byHost = { ...state.byHost };
    delete byHost[serverId];
    set({ byHost });
    return true;
  },
}));
