import type { AgentManagerEvent } from "../../../../server/agent/agent-manager.js";
import type { AgentStreamEvent } from "../../../../server/agent/agent-sdk-types.js";

const TRACKED_MAX = 500;
const PROGRESS_MAX = 1000;

export interface HandoffTargetResult {
  agentId: string;
  outcome: "completed" | "failed";
  /** The target's own last assistant text, or the failure it ended with. */
  progress: string;
}

interface TurnText {
  text: string;
  lastAssistant: boolean;
}

const bounded = (text: string) =>
  text.length <= PROGRESS_MAX ? text : text.slice(0, PROGRESS_MAX);

/**
 * Reads each finished target turn from the host's agent events. Only a turn the host saw start
 * (with a live run) is reported, and each run once, so a replayed history never marks a handoff
 * as answered. The text is bounded; nothing is stored beyond the turn in progress.
 */
export function watchHandoffTargets(
  subscribe: (
    callback: (event: AgentManagerEvent) => void,
    options: { replayState: false },
  ) => () => void,
  onFinished: (result: HandoffTargetResult) => void,
): () => void {
  const runs = new Map<string, string>();
  const turns = new Map<string, TurnText>();
  const bound = <T>(map: Map<string, T>) => {
    if (map.size > TRACKED_MAX) map.delete(map.keys().next().value as string);
  };
  const observeState = (event: Extract<AgentManagerEvent, { type: "agent_state" }>) => {
    const run = event.agent.activeForegroundTurnId;
    if (!run || runs.get(event.agent.id) === run) return;
    runs.set(event.agent.id, run);
    bound(runs);
  };
  const appendText = (agentId: string, stream: Extract<AgentStreamEvent, { type: "timeline" }>) => {
    const turn = turns.get(agentId);
    if (!turn) return;
    if (stream.item.type !== "assistant_message") {
      turn.lastAssistant = false;
      return;
    }
    const separator = turn.text && !turn.lastAssistant ? "\n\n" : "";
    turn.text = bounded(turn.text + bounded(`${separator}${stream.item.text}`));
    turn.lastAssistant = true;
  };
  const finish = (agentId: string) => {
    const result = { turn: turns.get(agentId), run: runs.get(agentId) };
    turns.delete(agentId);
    runs.delete(agentId);
    return result;
  };
  const observeStream = (agentId: string, stream: AgentStreamEvent) => {
    if (stream.type === "turn_started") {
      turns.set(agentId, { text: "", lastAssistant: false });
      bound(turns);
      return;
    }
    if (stream.type === "timeline") return appendText(agentId, stream);
    if (stream.type === "turn_completed") {
      const { turn, run } = finish(agentId);
      if (run && turn)
        onFinished({
          agentId,
          outcome: "completed",
          progress: turn.text.trim() || "Finished without a reply.",
        });
      return;
    }
    if (stream.type !== "turn_failed" && stream.type !== "turn_canceled") return;
    const { run } = finish(agentId);
    if (!run) return;
    const progress =
      stream.type === "turn_failed"
        ? stream.error || "The run failed."
        : stream.reason || "The run was stopped.";
    onFinished({ agentId, outcome: "failed", progress });
  };
  return subscribe(
    (event) => {
      if (event.type === "agent_state") observeState(event);
      else if (event.type === "agent_stream") observeStream(event.agentId, event.event);
    },
    { replayState: false },
  );
}
