import { useEffect, useRef } from "react";
import { useSessionStore } from "@/stores/session-store";
import { createApprovalAnnouncer, type PendingApprovalLine } from "./approval-announcer";
import { useReplySpeechOptional, type ReplySpeechValue } from "./context";

const NONE: readonly PendingApprovalLine[] = [];

/**
 * Renders nothing. Inside a ReplySpeechProvider with Read answers aloud on, it speaks one short
 * line for each approval the bot raises in this conversation. It never answers the request.
 */
export function ApprovalSpeech({
  serverId,
  agentId,
  botName,
}: {
  serverId: string;
  agentId: string | null;
  botName: string;
}) {
  const speech = useReplySpeechOptional();
  const speechRef = useRef<ReplySpeechValue | null>(speech);
  speechRef.current = speech;
  const pending = useSessionStore((state) =>
    agentId ? state.sessions[serverId]?.agents?.get(agentId)?.pendingPermissions : undefined,
  );
  const lines = pending ?? NONE;
  const enabled = speech?.autoRead === true;
  // One announcer per conversation: its memory of announced ids must outlive speech state changes.
  const announcerRef = useRef<ReturnType<typeof createApprovalAnnouncer> | null>(null);
  if (!announcerRef.current) {
    announcerRef.current = createApprovalAnnouncer({
      speak: (id, text) => speechRef.current?.speakLine(id, text),
      stopIfSpeaking: (id) => speechRef.current?.stopIfSpeaking(id),
    });
    // Approvals already pending when the conversation opens stay silent.
    announcerRef.current.prime(lines);
  }
  useEffect(() => {
    const announcer = announcerRef.current;
    if (!announcer) return;
    if (enabled) announcer.observe(botName, lines);
    else announcer.prime(lines);
  }, [enabled, botName, lines]);
  return null;
}
