import { create } from "zustand";

/**
 * Which remote-app sessions are live in this client.
 *
 * The sidebar shows a non-dismissible "Remote viewing" note while any session
 * is live (App Review 2.5.14: a visible indication while a screen is being
 * viewed). Two roles register here:
 *
 * - `viewer` — this client is viewing a paired host's app (`viewer.*`).
 * - `host`   — this computer is being viewed (the desktop engine bridge counts
 *              active sessions), so the person at the host sees the note too.
 *
 * One entry per host; a viewer/host registers while active and removes itself on
 * teardown. In-memory only: the state dies with the client that owns it.
 */
export type RemoteViewingRole = "viewer" | "host";

export interface RemoteViewingSession {
  serverId: string;
  label: string;
  role: RemoteViewingRole;
}

interface RemoteViewingState {
  viewers: RemoteViewingSession[];
  start(session: RemoteViewingSession): void;
  stop(serverId: string): void;
  stopAll(): void;
}

export const useRemoteViewingStatus = create<RemoteViewingState>((set, get) => ({
  viewers: [],
  start: (session) =>
    set({
      viewers: [...get().viewers.filter((viewer) => viewer.serverId !== session.serverId), session],
    }),
  stop: (serverId) =>
    set({ viewers: get().viewers.filter((viewer) => viewer.serverId !== serverId) }),
  stopAll: () => set({ viewers: [] }),
}));

export function activeRemoteViewing(): RemoteViewingSession | null {
  return useRemoteViewingStatus.getState().viewers[0] ?? null;
}

/** Text for the sidebar note; a pure helper so it is testable without rendering. */
export function remoteViewingCalloutText(session: RemoteViewingSession): {
  title: string;
  description: string;
} {
  return {
    title: "Remote viewing",
    description:
      session.role === "host"
        ? `A paired device is viewing ${session.label}.`
        : `Sharing ${session.label} from your computer.`,
  };
}
