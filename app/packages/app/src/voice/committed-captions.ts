interface VoiceCaptionTarget {
  phase: string;
  activeServerId: string | null;
  activeAgentId: string | null;
  callStartedAt: number | null;
}
interface CaptionItem {
  kind: string;
  text?: string;
  timelineCursor?: { epoch: string; seq: number };
}

/** Captions consume the existing canonical reducer's commits, never its raw event feed. */
export function observeCommittedVoiceCaptions(options: {
  serverId: string;
  voice: {
    getSnapshot(): VoiceCaptionTarget;
    subscribe(listener: () => void): () => void;
    onAssistantMessage(serverId: string, agentId: string, text: string): void;
  };
  read(agentId: string): { epoch: string; endSeq: number; items: readonly CaptionItem[] } | null;
}) {
  let disposed = false;
  let key: string | null = null;
  let epoch: string | null = null;
  let baseline = 0;
  let delivered = 0;
  const target = () => {
    const voice = options.voice.getSnapshot();
    return voice.phase !== "disabled" &&
      voice.activeServerId === options.serverId &&
      voice.activeAgentId &&
      voice.callStartedAt !== null
      ? voice
      : null;
  };
  const synchronize = () => {
    if (disposed) return;
    const voice = target();
    const next = voice ? JSON.stringify([voice.activeAgentId, voice.callStartedAt]) : null;
    if (next === key) return;
    key = next;
    const state = voice ? options.read(voice.activeAgentId!) : null;
    epoch = state?.epoch ?? null;
    baseline = state?.endSeq ?? 0;
    delivered = baseline;
  };
  const stop = options.voice.subscribe(synchronize);
  synchronize();
  return {
    committed(agentId: string) {
      synchronize();
      const voice = target();
      if (disposed || !voice || voice.activeAgentId !== agentId) return;
      const state = options.read(agentId);
      if (!state) return;
      // A history replacement is a new baseline, not a response from this call.
      if (state.epoch !== epoch) {
        epoch = state.epoch;
        baseline = state.endSeq;
        delivered = baseline;
        return;
      }
      const latest = state.items
        .filter(
          (item) =>
            item.kind === "assistant_message" &&
            typeof item.text === "string" &&
            item.timelineCursor?.epoch === epoch &&
            item.timelineCursor.seq > baseline &&
            item.timelineCursor.seq > delivered,
        )
        .sort((left, right) => right.timelineCursor!.seq - left.timelineCursor!.seq)[0];
      if (!latest) return;
      delivered = latest.timelineCursor!.seq;
      options.voice.onAssistantMessage(options.serverId, agentId, latest.text!);
    },
    dispose() {
      disposed = true;
      stop();
    },
  };
}
