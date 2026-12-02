import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useSessionStore } from "@/stores/session-store";
import type { Dot, DotChat } from "./model";
import { petStateForBot, type PetState } from "@/features/agent-session/bots/pets";

const WAVE_MS = 1600;
const MascotStatusContext = createContext<ReadonlyMap<string, PetState>>(new Map());

/** The newest chat of each bot that is attached to an agent. */
function newestAgentChats(chats: readonly DotChat[]) {
  const newest = new Map<string, DotChat>();
  for (const chat of chats) {
    if (!chat.agentId || !chat.serverId) continue;
    const current = newest.get(chat.dotId);
    if (!current || chat.createdAt >= current.createdAt) newest.set(chat.dotId, chat);
  }
  return newest;
}

/**
 * Supplies what each bot is doing (working, waiting for you, failed, or idle) to every mascot
 * beneath it. The state comes from the agent's own status, so an animation is never a claim the
 * agent has not made. Selecting a joined string keeps the store subscription stable.
 */
export function MascotStatusProvider({
  dots,
  chats,
  children,
}: {
  dots: readonly Pick<Dot, "id">[];
  chats: readonly DotChat[];
  children: ReactNode;
}) {
  const newest = useMemo(() => newestAgentChats(chats), [chats]);
  const snapshot = useSessionStore((state) => {
    const parts: string[] = [];
    for (const dot of dots) {
      const chat = newest.get(dot.id);
      if (!chat?.serverId || !chat.agentId) continue;
      const session = state.sessions[chat.serverId];
      const agent = session?.agents.get(chat.agentId) ?? session?.agentDetails.get(chat.agentId);
      if (!agent) continue;
      parts.push(
        `${dot.id}\u0000${petStateForBot({ status: agent.status, pendingPermissions: agent.pendingPermissions.length })}`,
      );
    }
    return parts.join("\u0001");
  });
  const steady = useMemo(() => {
    const map = new Map<string, PetState>();
    for (const part of snapshot ? snapshot.split("\u0001") : []) {
      const [id, value] = part.split("\u0000");
      map.set(id, value as PetState);
    }
    return map;
  }, [snapshot]);
  // A bot that finishes work waves for a moment before settling to idle. Only a clean finish
  // does: a failure keeps its own pose, and a bot that was never running has nothing to finish.
  const [beats, setBeats] = useState<ReadonlyMap<string, PetState>>(new Map());
  const previous = useRef<ReadonlyMap<string, PetState>>(new Map());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    for (const [id, state] of steady) {
      if (previous.current.get(id) !== "run" || state !== "idle") continue;
      clearTimeout(timers.current.get(id));
      setBeats((current) => new Map(current).set(id, "wave"));
      timers.current.set(
        id,
        setTimeout(() => {
          timers.current.delete(id);
          setBeats((current) => {
            const next = new Map(current);
            next.delete(id);
            return next;
          });
        }, WAVE_MS),
      );
    }
    previous.current = steady;
  }, [steady]);
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) clearTimeout(timer);
    };
  }, []);
  const states = useMemo(() => {
    const merged = new Map(steady);
    for (const [id, beat] of beats) if (merged.get(id) === "idle") merged.set(id, beat);
    return merged;
  }, [steady, beats]);
  return <MascotStatusContext value={states}>{children}</MascotStatusContext>;
}

/** Every bot's current state at once, for a view that groups bots by what they need. */
export function useMascotStates(): ReadonlyMap<string, PetState> {
  return useContext(MascotStatusContext);
}

export function useMascotState(identity: string): PetState {
  return useContext(MascotStatusContext).get(identity) ?? "idle";
}
