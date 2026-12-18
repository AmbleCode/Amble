import { useCallback, useEffect, useRef, useState } from "react";
import { uploadFileAttachments, type ComposerSendClient } from "@/composer/actions";
import { selectedBlob } from "@/attachments/selected-file";
import type { ComposerAttachment } from "@/attachments/types";
import { useAudioRecorder } from "@/hooks/use-audio-recorder";
import {
  MAX_VOICE_MESSAGE_SECONDS,
  audioExtensionForMime,
  voiceFileName,
  voicePromptText,
} from "./model";

export type VoiceMessagePhase = "idle" | "recording" | "recorded" | "sending";

export interface VoiceRecording {
  blob: Blob;
  mime: string;
  duration: number;
  fileName: string;
}

/** Recordings stopped but not yet sent or thrown away, kept per chat while the app stays open. */
const keptRecordings = new Map<string, VoiceRecording>();

export function useVoiceMessage(input: {
  serverId: string;
  agentId: string;
  client: Pick<ComposerSendClient, "uploadFile"> | null;
  enabled: boolean;
  onSend: (text: string, attachments: ComposerAttachment[]) => Promise<void> | void;
}) {
  const { serverId, agentId, client, enabled, onSend } = input;
  const key = `${serverId}:${agentId}`;
  const audio = useAudioRecorder();
  const [phase, setPhase] = useState<VoiceMessagePhase>(() =>
    keptRecordings.has(key) ? "recorded" : "idle",
  );
  const [recording, setRecording] = useState<VoiceRecording | null>(
    () => keptRecordings.get(key) ?? null,
  );
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const startedAt = useRef(0);
  const currentKey = useRef(key);
  currentKey.current = key;

  useEffect(() => {
    setError(null);
    const kept = keptRecordings.get(key) ?? null;
    setRecording(kept);
    setPhase(kept ? "recorded" : "idle");
    setElapsed(0);
  }, [key]);

  const start = useCallback(async () => {
    if (!enabled || phase !== "idle") return;
    setError(null);
    try {
      await audio.start();
      startedAt.current = Date.now();
      setElapsed(0);
      setPhase("recording");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setPhase("idle");
    }
  }, [audio, enabled, phase]);

  const stop = useCallback(async () => {
    if (phase !== "recording") return;
    const duration = Math.max(0, (Date.now() - startedAt.current) / 1000);
    try {
      const blob = await audio.stop();
      if (!blob || blob.size === 0 || duration < 0.5) {
        setPhase("idle");
        setElapsed(0);
        setError(duration < 0.5 ? "too-short" : "empty");
        return;
      }
      const mime = blob.type || audio.getSupportedMimeType() || "audio/webm";
      const kept: VoiceRecording = {
        blob,
        mime,
        duration,
        fileName: voiceFileName(audioExtensionForMime(mime)),
      };
      keptRecordings.set(currentKey.current, kept);
      setRecording(kept);
      setElapsed(duration);
      setPhase("recorded");
      setError(null);
    } catch (cause) {
      setPhase("idle");
      setElapsed(0);
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [audio, phase]);

  useEffect(() => {
    if (phase !== "recording") return;
    const timer = setInterval(() => {
      const next = (Date.now() - startedAt.current) / 1000;
      setElapsed(next);
      if (next >= MAX_VOICE_MESSAGE_SECONDS) {
        void stop();
      }
    }, 200);
    return () => clearInterval(timer);
  }, [phase, stop]);

  const discard = useCallback(() => {
    keptRecordings.delete(currentKey.current);
    setRecording(null);
    setPhase("idle");
    setElapsed(0);
    setError(null);
  }, []);

  const cancel = useCallback(async () => {
    if (phase === "recording") {
      try {
        await audio.stop();
      } catch {
        // The recording is being thrown away; a microphone error changes nothing.
      }
    }
    discard();
  }, [audio, discard, phase]);

  const send = useCallback(async () => {
    if (!recording || !client || phase !== "recorded") return;
    setPhase("sending");
    setError(null);
    try {
      const uploaded = await uploadFileAttachments({
        client,
        files: [selectedBlob(recording.blob, recording.fileName, recording.mime)],
      });
      await onSend(voicePromptText(recording.duration, ""), uploaded);
      keptRecordings.delete(currentKey.current);
      setRecording(null);
      setPhase("idle");
      setElapsed(0);
    } catch (cause) {
      // Keep the recording, ready to send again when the connection is back.
      setPhase("recorded");
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [client, onSend, phase, recording]);

  return {
    phase,
    recording,
    elapsed,
    error,
    busy: phase === "recording" || phase === "recorded" || phase === "sending",
    start,
    stop,
    cancel,
    discard,
    send,
  };
}

export type VoiceMessageController = ReturnType<typeof useVoiceMessage>;
