import type { AgentManagerEvent } from "../../../../server/agent/agent-manager.js";
import { REPLY_SCAN_MAX } from "./mentions.js";

/** Agents tracked at once. A long-running host forgets the oldest rather than growing. */
const TRACKED_MAX = 500;

export interface WatchedReply {
  agentId: string;
  /** The run (foreground turn) that wrote the reply, as the host's own state reported it. */
  runId: string;
  text: string;
}

/**
 * Reads each finished turn's assistant text from the host's own agent events, so a reply is the
 * text of THAT turn only (never an earlier reply left in the history) and only for a turn the host
 * saw start. A replayed or resumed history carries no live run and is never read. Each run is
 * handed on once. The text is bounded; nothing is stored beyond the turn in progress.
 */
export function watchReplies(
  subscribe: (
    callback: (event: AgentManagerEvent) => void,
    options: { replayState: false },
  ) => () => void,
  onReply: (reply: WatchedReply) => void,
): () => void {
  const runs = new Map<string, string>();
  const turns = new Map<string, { text: string; lastAssistant: boolean }>();
  const bound = <T>(map: Map<string, T>) => {
    if (map.size > TRACKED_MAX) map.delete(map.keys().next().value as string);
  };
  return subscribe(
    (event) => {
      if (event.type === "agent_state") {
        const run = event.agent.activeForegroundTurnId;
        if (run && runs.get(event.agent.id) !== run) {
          runs.set(event.agent.id, run);
          bound(runs);
        }
        return;
      }
      if (event.type !== "agent_stream") return;
      const stream = event.event;
      if (stream.type === "turn_started") {
        turns.set(event.agentId, { text: "", lastAssistant: false });
        bound(turns);
      } else if (stream.type === "timeline") {
        const turn = turns.get(event.agentId);
        if (!turn) return;
        if (stream.item.type === "assistant_message") {
          const chunk = `${turn.text && !turn.lastAssistant ? "\n\n" : ""}${stream.item.text}`;
          turn.text += chunk.slice(0, Math.max(0, REPLY_SCAN_MAX - turn.text.length));
          turn.lastAssistant = true;
        } else turn.lastAssistant = false;
      } else if (stream.type === "turn_completed") {
        const turn = turns.get(event.agentId);
        const runId = runs.get(event.agentId);
        turns.delete(event.agentId);
        // A turn read once: its run is spent, so a repeated or replayed event finds nothing.
        runs.delete(event.agentId);
        if (turn?.text.trim() && runId) onReply({ agentId: event.agentId, runId, text: turn.text });
      }
    },
    { replayState: false },
  );
}
