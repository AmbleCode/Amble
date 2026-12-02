import { create } from "zustand";
import type { createHostSyncController } from "./controller";

export type HostSyncController = ReturnType<typeof createHostSyncController>;

/** Why a connected computer is or is not linked to this device's Bots. */
export type HostLink =
  | { kind: "offline" }
  | { kind: "checking" }
  | { kind: "viewer" }
  | { kind: "unsupported" }
  | { kind: "linked"; controller: HostSyncController };

interface HostLinksState {
  links: Readonly<Record<string, HostLink>>;
  set(serverId: string, link: HostLink): void;
  clear(serverId: string): void;
}

/**
 * What the runner decided for each computer, so the panel can show it. The runner owns the
 * controllers' lifetime; the panel only reads them.
 */
export const useHostLinks = create<HostLinksState>()((set) => ({
  links: {},
  set(serverId, link) {
    set((state) => ({ links: { ...state.links, [serverId]: link } }));
  },
  clear(serverId) {
    set((state) => {
      const links = { ...state.links };
      delete links[serverId];
      return { links };
    });
  },
}));
