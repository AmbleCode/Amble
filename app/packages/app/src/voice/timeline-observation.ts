interface VoiceTimelineTarget {
  phase: string;
  activeServerId: string | null;
  activeAgentId: string | null;
}

/** The existing timeline owner observes both open chats and the active voice chat. */
export function observeVoiceTimelineMembership(options: {
  serverId: string;
  observeOpenChats(listener: (agentIds: string[]) => void): () => void;
  voice?: {
    getSnapshot(): VoiceTimelineTarget;
    subscribe(listener: () => void): () => void;
  } | null;
  replace(agentIds: string[]): void;
  /** An active call is a current consumer even when no chat pane was ever opened. */
  replaceVoice?(agentIds: string[]): void;
}): () => void {
  let openChats: string[] = [];
  let previous: string[] | undefined;
  let previousVoice: string | null | undefined;
  let disposed = false;
  const publish = () => {
    if (disposed) return;
    const ids = new Set(openChats);
    const target = options.voice?.getSnapshot();
    const voiceId =
      target?.phase !== "disabled" && target?.activeServerId === options.serverId
        ? target.activeAgentId
        : null;
    if (voiceId !== previousVoice) {
      previousVoice = voiceId;
      options.replaceVoice?.(voiceId ? [voiceId] : []);
    }
    if (voiceId) ids.add(voiceId);
    const next = [...ids].sort();
    if (previous?.length === next.length && previous.every((id, index) => id === next[index]))
      return;
    previous = next;
    options.replace(next);
  };
  const stopOpen = options.observeOpenChats((ids) => {
    openChats = ids;
    publish();
  });
  const stopVoice = options.voice?.subscribe(publish);
  publish();
  return () => {
    disposed = true;
    stopOpen();
    stopVoice?.();
    options.replaceVoice?.([]);
  };
}
