import type { AgentSubscriber } from "../../../../server/agent/agent-manager.js";
import { LOOK_PREFIX } from "./looks.js";

/**
 * What the host counts as "something happened", for skipping quiet looks: a message from anyone
 * other than a look, or a turn finishing, failing or asking permission, or a notice, in any chat.
 * A look's own turn does not count, or looks would keep waking each other. It also notes what a
 * look said, so the person can mute it.
 */
export function createLookActivity(
  agents: { subscribe(callback: AgentSubscriber, options?: { replayState?: boolean }): () => void },
  options: { now(): number; said(agentId: string, text: string, sourceId: string): void },
) {
  // Unknown until seen: a restart counts as activity, so every Bot looks once afterwards.
  let lastAt = options.now();
  const looking = new Map<string, { sourceId: string; text: string; person: boolean }>();

  const dispose = agents.subscribe(
    (event) => {
      if (event.type !== "agent_stream") return;
      const look = looking.get(event.agentId);
      const stream = event.event;
      if (stream.type === "timeline") {
        const { item } = stream;
        if (item.type === "user_message") {
          if (item.text.startsWith(LOOK_PREFIX)) return;
          if (look) look.person = true;
          lastAt = options.now();
        } else if (look) {
          if (item.type === "assistant_message") look.text += item.text;
        } else if (item.type === "notification" || item.type === "error") {
          lastAt = options.now();
        }
        return;
      }
      const ended =
        stream.type === "turn_completed" ||
        stream.type === "turn_failed" ||
        stream.type === "turn_canceled";
      if (look) {
        if (!ended) return;
        looking.delete(event.agentId);
        // A reply to the person who joined the turn is not something the Bot raised itself.
        if (stream.type === "turn_completed" && !look.person && look.text.trim())
          options.said(event.agentId, look.text, look.sourceId);
        return;
      }
      if (ended || stream.type === "permission_requested") lastAt = options.now();
    },
    { replayState: false },
  );

  return {
    lastAt: () => lastAt,
    begin(agentId: string, sourceId: string) {
      looking.set(agentId, { sourceId, text: "", person: false });
    },
    abandon(agentId: string) {
      looking.delete(agentId);
    },
    dispose,
  };
}
