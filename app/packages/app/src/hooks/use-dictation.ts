// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useSessionStore } from "@/stores/session-store";
import {
  managedVoiceUsage,
  managedVoiceAllowed,
  managedVoiceMessage,
} from "@/features/voice/managed-voice";

import { AudioCaptureStartError, type AudioCaptureStartFailure } from "@/audio";
import { DictationStreamSender } from "@/dictation/dictation-stream-sender";
import { completeDictation } from "@/dictation/result";
import { i18n } from "@/i18n/i18next";
import {
  createRecording,
  openKeptRecording,
  type RecordingHandle,
} from "@/dictation/recording-store";
import { buildDictationRecordingWav, dictationRecordingFileName } from "@/dictation/recording-wav";
import { saveFileToDevice } from "@/features/file-previews/device-file-save/save";
import { createRecordingWake } from "@/dictation/recording-wake";
import { useDictationAudioSource } from "@/hooks/use-dictation-audio-source";
import { generateMessageId } from "@/types/stream";
import { AttemptGuard } from "@/utils/attempt-guard";
import {
  DURATION_TICK_MS,
  PCM_DICTATION_FORMAT,
  toError,
  type DictationStatus,
  type UseDictationOptions,
  type UseDictationResult,
} from "./use-dictation.shared";

const acquireRecordingWake = createRecordingWake({
  activate: async (tag) => activateKeepAwakeAsync(tag),
  deactivate: async (tag) => deactivateKeepAwake(tag),
});

/**
 * Why a press on a connected computer cannot record. Null while a dropped connection or a stopping
 * capture is the cause, because those clear themselves.
 */
function voiceAccessRefusal({ client, serverId }: UseDictationOptions): string | null {
  const info = serverId ? useSessionStore.getState().sessions[serverId]?.serverInfo : null;
  return client?.isConnected && !managedVoiceAllowed(info) ? managedVoiceMessage(info) : null;
}
export function awaitsDictationDecision(status: DictationStatus) {
  return status.kind === "failed" || status.kind === "empty";
}

function isActionPending(gate: { starting: boolean; confirming: boolean; cancelling: boolean }) {
  return gate.starting || gate.confirming || gate.cancelling;
}

/** A result or a kept recording that a new recording would replace. */
function blocksNewRecording(status: DictationStatus, keptAudio: boolean): boolean {
  return status.kind === "empty" || (status.kind === "failed" && keptAudio);
}

export function useDictation(options: UseDictationOptions): UseDictationResult {
  const { t } = useTranslation();
  const {
    client,
    serverId,
    onTranscript,
    onPartialTranscript,
    onError,
    onPermanentFailure,
    enableDuration = false,
    recordingKey,
  } = options;
  // A recording belongs to one chat on one computer, so it can never be sent to another.
  const keptKey = serverId && recordingKey ? `${serverId}\n${recordingKey}` : null;
  // The copy of the current recording on this device.
  const recordingRef = useRef<RecordingHandle | null>(null);
  // Audio still arriving from a microphone that is closing goes into the kept recording.
  const keptTailRef = useRef<RecordingHandle | null>(null);
  // Set while a recording is kept: what its closing microphone still holds belongs to it, on this
  // device only.
  const retainTailRef = useRef(false);
  const tailStopRef = useRef<Promise<void>>(Promise.resolve());
  const restoreRef = useRef<Promise<void>>(Promise.resolve());
  const drainRef = useRef<Promise<unknown>>(Promise.resolve());
  const [isRestoring, setIsRestoring] = useState(() => !!keptKey);
  const optionsRef = useRef(options);
  const disposedRef = useRef(false);
  const pendingAudioStopsRef = useRef(0);
  const reconnectPendingRef = useRef(false);
  const connectionRevisionRef = useRef(0);
  const deliveryListenersRef = useRef(new Set<() => void>());
  const audioOwnerRef = useRef<Pick<UseDictationOptions, "client" | "serverId"> | null>(null);
  optionsRef.current = options;
  const captureAllowed = useCallback(() => {
    const current = optionsRef.current;
    return (
      !disposedRef.current &&
      pendingAudioStopsRef.current === 0 &&
      !!current.serverId &&
      current.client?.isConnected === true &&
      !reconnectPendingRef.current &&
      // Re-read per segment: a computer that changes to account voice stops getting audio.
      managedVoiceAllowed(useSessionStore.getState().sessions[current.serverId]?.serverInfo) &&
      (current.canStart?.() ?? true)
    );
  }, []);
  const completionAllowed = useCallback(() => {
    const current = optionsRef.current;
    return (
      !disposedRef.current &&
      !!current.serverId &&
      current.client?.isConnected === true &&
      !reconnectPendingRef.current &&
      !!managedVoiceUsage(useSessionStore.getState().sessions[current.serverId]?.serverInfo) &&
      (current.canConfirm?.() ?? true)
    );
  }, []);
  // Recording may start while the computer is unreachable. The audio waits here and is sent only to
  // that computer, after it reconnects and says again that voice is allowed.
  const offlineStartAllowed = useCallback(() => {
    const current = optionsRef.current;
    return (
      !disposedRef.current &&
      pendingAudioStopsRef.current === 0 &&
      !!current.serverId &&
      !!current.recordingKey &&
      current.client?.isConnected === false &&
      managedVoiceAllowed(useSessionStore.getState().sessions[current.serverId!]?.serverInfo) &&
      (current.canStart?.() ?? true)
    );
  }, []);
  const wakeDelivery = useCallback(() => {
    for (const listener of deliveryListenersRef.current) listener();
  }, []);

  // An already authorized microphone may keep buffering locally during an outage.
  // Fresh host access is still required before any of that audio leaves the device.
  const bufferingAllowed = useCallback(() => {
    const current = optionsRef.current;
    const owner = audioOwnerRef.current;
    return (
      !disposedRef.current &&
      pendingAudioStopsRef.current === 0 &&
      !!owner &&
      owner.client === current.client &&
      owner.serverId === current.serverId &&
      (!current.client?.isConnected || reconnectPendingRef.current || captureAllowed())
    );
  }, [captureAllowed]);

  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [partialTranscript, setPartialTranscript] = useState("");
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [startError, setStartError] = useState<AudioCaptureStartFailure | null>(null);
  const clearStartError = useCallback(() => setStartError(null), []);
  const [status, setStatus] = useState<DictationStatus>({ kind: "idle" });
  const latestPartialTranscriptRef = useRef("");

  const onTranscriptRef = useRef(onTranscript);
  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  const onPartialTranscriptRef = useRef(onPartialTranscript);
  useEffect(() => {
    onPartialTranscriptRef.current = onPartialTranscript;
  }, [onPartialTranscript]);

  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const onPermanentFailureRef = useRef(onPermanentFailure);
  useEffect(() => {
    onPermanentFailureRef.current = onPermanentFailure;
  }, [onPermanentFailure]);

  const isRecordingRef = useRef(isRecording);
  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);
  const isRecordingActive = useCallback(() => isRecordingRef.current, []);

  // The screen stays on for as long as the microphone is recording.
  useEffect(() => {
    if (!isRecording) return;
    const release = acquireRecordingWake();
    return () => {
      void release();
    };
  }, [isRecording]);

  const isProcessingRef = useRef(isProcessing);
  useEffect(() => {
    isProcessingRef.current = isProcessing;
  }, [isProcessing]);

  // duration is used for UI only; no need to mirror into a ref.

  const durationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const attemptGuardRef = useRef(new AttemptGuard());
  const actionGateRef = useRef<{ starting: boolean; confirming: boolean; cancelling: boolean }>({
    starting: false,
    confirming: false,
    cancelling: false,
  });

  const senderRef = useRef<DictationStreamSender | null>(null);
  if (!senderRef.current) {
    senderRef.current = new DictationStreamSender({
      client,
      format: PCM_DICTATION_FORMAT,
      createDictationId: generateMessageId,
    });
  }
  useEffect(() => {
    senderRef.current?.setClient(client);
  }, [client]);

  const stopDurationTracking = useCallback(() => {
    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current);
      durationIntervalRef.current = null;
    }
  }, []);

  const startDurationTracking = useCallback(() => {
    if (!enableDuration) {
      return;
    }
    if (durationIntervalRef.current) {
      return;
    }
    durationIntervalRef.current = setInterval(() => {
      setDuration((prev) => prev + 1);
    }, DURATION_TICK_MS);
  }, [enableDuration]);

  useEffect(() => {
    if (!enableDuration) {
      stopDurationTracking();
      setDuration(0);
    }
  }, [enableDuration, stopDurationTracking]);

  const reportError = useCallback(
    (err: unknown, context?: string) => {
      const normalized = toError(err);
      if (normalized.name === "AttemptCancelledError") {
        return;
      }
      if (context) {
        console.error(`[useDictation] ${context}`, normalized);
      } else {
        console.error("[useDictation]", normalized);
      }
      setError(normalized.message);
      onErrorRef.current?.(normalized);
    },
    [setError],
  );

  const clearTranscriptState = useCallback(() => {
    latestPartialTranscriptRef.current = "";
    setPartialTranscript("");
  }, []);

  const reportStorageError = useCallback((failure: unknown) => {
    console.error("[useDictation] Failed to write the recording to this device", failure);
    onErrorRef.current?.(new Error(i18n.t("message.dictation.notSaved")));
  }, []);
  // Transcribed or discarded: the only two ways a recording leaves this device's storage.
  const removeRecording = useCallback(() => {
    recordingRef.current?.remove();
    recordingRef.current = null;
  }, []);

  const clearStreamingState = useCallback(() => {
    senderRef.current?.clearAll();
    clearTranscriptState();
  }, [clearTranscriptState]);

  const startNewStream = useCallback(
    async (reason: string) => {
      if (!captureAllowed()) throw new Error("VOICE_AUTH_REQUIRED");
      await senderRef.current?.restartStream(reason);
    },
    [captureAllowed],
  );

  const ensureFinalTranscript = useCallback(
    async (finalSeq: number, attemptId: number): Promise<string> => {
      while (true) {
        attemptGuardRef.current.assertCurrent(attemptId);
        let wake!: () => void;
        const changed = new Promise<{ kind: "changed" }>((resolve) => {
          wake = () => resolve({ kind: "changed" });
          deliveryListenersRef.current.add(wake);
        });
        try {
          if (!completionAllowed()) {
            setStatus({ kind: "waiting" });
            await changed;
            continue;
          }
          setStatus({ kind: "uploading" });
          const revision = connectionRevisionRef.current;
          const finished = senderRef.current!.finish(finalSeq).then(
            (result) => ({ kind: "finished" as const, text: result.text }),
            (failure: unknown) => ({ kind: "failed" as const, failure }),
          );
          const result = await Promise.race([finished, changed]);
          attemptGuardRef.current.assertCurrent(attemptId);
          // A disconnected stream belongs to the old session. Replay all retained
          // segments on the new session, even if its late completion arrives first.
          if (result.kind === "changed" || revision !== connectionRevisionRef.current) continue;
          if (!completionAllowed()) continue;
          if (result.kind === "failed") throw result.failure;
          return result.text;
        } finally {
          deliveryListenersRef.current.delete(wake);
        }
      }
    },
    [completionAllowed],
  );

  useEffect(() => {
    if (!client) {
      return;
    }
    return client.on("dictation_stream_partial", (message) => {
      if (!completionAllowed()) return;
      if (message.type !== "dictation_stream_partial") {
        return;
      }
      const activeDictationId = senderRef.current?.getDictationId();
      if (!activeDictationId) {
        return;
      }
      if (message.payload.dictationId !== activeDictationId) {
        return;
      }
      const next = message.payload.text ?? "";
      latestPartialTranscriptRef.current = next;
      setPartialTranscript(next);
      onPartialTranscriptRef.current?.(next, { requestId: generateMessageId() });
    });
  }, [client, completionAllowed]);

  const handleStreamingTranscriptionSuccess = useCallback(
    (text: string, requestId: string) => {
      setIsProcessing(false);
      isProcessingRef.current = false;
      const result = completeDictation({
        finalText: text,
        partialText: latestPartialTranscriptRef.current,
        recording: senderRef.current!,
      });
      if (result.kind === "empty") {
        if (!senderRef.current?.hasSegments()) removeRecording();
        setStatus(result);
        return;
      }
      setDuration(0);
      setStatus({ kind: "idle" });
      clearTranscriptState();
      onTranscriptRef.current?.(result.text, { requestId });
      removeRecording();
    },
    [clearTranscriptState, removeRecording],
  );

  const handleDictationFailure = useCallback(
    (failure: unknown) => {
      const normalized = toError(failure);
      const failureId = generateMessageId();
      stopDurationTracking();
      setIsProcessing(false);
      isProcessingRef.current = false;
      isRecordingRef.current = false;
      setIsRecording(false);

      if (senderRef.current?.hasSegments()) {
        setStatus({ kind: "failed" });
        onPermanentFailureRef.current?.(normalized, { requestId: failureId });
      } else {
        setStatus({ kind: "idle" });
      }

      reportError(normalized, "Failed to complete dictation");
    },
    [reportError, stopDurationTracking],
  );

  const audio = useDictationAudioSource({
    onPcmSegment: (audioData) => {
      if (keptTailRef.current) {
        keptTailRef.current.append(audioData);
        return;
      }
      if (retainTailRef.current) {
        senderRef.current?.retainSegment(audioData);
        recordingRef.current?.append(audioData);
        return;
      }
      const owner = audioOwnerRef.current;
      const current = optionsRef.current;
      if (
        owner?.client === current.client &&
        owner?.serverId === current.serverId &&
        bufferingAllowed() &&
        !actionGateRef.current.cancelling &&
        (isRecordingRef.current || actionGateRef.current.starting)
      ) {
        senderRef.current?.enqueueSegment(audioData);
        recordingRef.current?.append(audioData);
      }
    },
    onError: (err) => {
      onErrorRef.current?.(err);
    },
    onInterruption: () => {
      try {
        senderRef.current?.cancel();
      } catch {
        // no-op
      }
      handleDictationFailure(new Error("Dictation was interrupted by another audio source."));
    },
  });
  const audioStopRef = useRef(audio.stop);
  useEffect(() => {
    audioStopRef.current = audio.stop;
  }, [audio.stop]);

  /** Whether a press may record now. A computer's refusal is explained. */
  const mayStart = useCallback(() => {
    if (captureAllowed() || offlineStartAllowed()) return true;
    const refusal = voiceAccessRefusal(optionsRef.current);
    if (refusal) reportError(new Error(refusal), "Dictation blocked by voice access");
    return false;
  }, [captureAllowed, offlineStartAllowed, reportError]);
  const beginRecordingCopy = useCallback(() => {
    recordingRef.current?.release();
    recordingRef.current =
      serverId && recordingKey
        ? createRecording({ serverId, chatKey: recordingKey }, reportStorageError)
        : null;
  }, [recordingKey, reportStorageError, serverId]);

  const startDictation = useCallback(async () => {
    const keptAudio = () => !!keptKey && !!senderRef.current?.hasSegments();
    if (blocksNewRecording(status, keptAudio()) || isActionPending(actionGateRef.current)) {
      return;
    }
    if (isRecordingRef.current || isProcessingRef.current) {
      return;
    }
    if (!mayStart()) return;

    actionGateRef.current.starting = true;
    // A recording still being read back from this device must not be recorded over.
    await restoreRef.current;
    if (keptAudio()) {
      actionGateRef.current.starting = false;
      return;
    }
    setError(null);
    setStartError(null);
    setPartialTranscript("");
    setDuration(0);
    setIsProcessing(false);
    setStatus({ kind: "recording" });
    keptTailRef.current = null;
    retainTailRef.current = false;
    clearStreamingState();
    beginRecordingCopy();
    const attempt = attemptGuardRef.current.next();
    audioOwnerRef.current = { client, serverId: optionsRef.current.serverId };

    let captureStarted = false;
    try {
      await audio.start();
      captureStarted = true;
      attemptGuardRef.current.assertCurrent(attempt);
      if (!bufferingAllowed()) throw new Error("VOICE_AUTH_REQUIRED");
      isRecordingRef.current = true;
      setIsRecording(true);
      if (enableDuration) {
        startDurationTracking();
      }
      if (captureAllowed()) {
        await startNewStream("start");
      }
    } catch (err) {
      if (
        isRecordingRef.current &&
        attemptGuardRef.current.isCurrent(attempt) &&
        bufferingAllowed() &&
        !captureAllowed()
      ) {
        return;
      }
      await audio.stop().catch(() => undefined);
      stopDurationTracking();
      isRecordingRef.current = false;
      setIsRecording(false);
      setStatus({ kind: keptAudio() ? "failed" : "idle" });
      if (captureStarted) {
        reportError(err, "Failed to start dictation stream");
      } else {
        console.error("[useDictation] Failed to start dictation capture", err);
        setStartError(err instanceof AudioCaptureStartError ? err.reason : "startFailed");
      }
    } finally {
      actionGateRef.current.starting = false;
    }
  }, [
    status,
    audio,
    beginRecordingCopy,
    bufferingAllowed,
    captureAllowed,
    clearStreamingState,
    client,
    enableDuration,
    keptKey,
    mayStart,
    reportError,
    startDurationTracking,
    startNewStream,
    stopDurationTracking,
  ]);

  const cancelDictation = useCallback(async () => {
    attemptGuardRef.current.cancel();
    wakeDelivery();
    if (actionGateRef.current.cancelling) {
      return;
    }
    actionGateRef.current.cancelling = true;
    retainTailRef.current = false;
    isRecordingRef.current = false;
    isProcessingRef.current = false;
    stopDurationTracking();
    setDuration(0);
    setError(null);

    try {
      try {
        senderRef.current?.cancel();
      } catch {
        // no-op
      }
      await audio.stop();
    } catch (err) {
      reportError(err, "Failed to cancel dictation");
    } finally {
      isRecordingRef.current = false;
      setIsRecording(false);
      setIsProcessing(false);
      isProcessingRef.current = false;
      setStatus({ kind: "idle" });
      clearStreamingState();
      removeRecording();
      actionGateRef.current.cancelling = false;
    }
  }, [
    audio,
    clearStreamingState,
    removeRecording,
    reportError,
    stopDurationTracking,
    wakeDelivery,
  ]);

  const confirmDictation = useCallback(async () => {
    if (actionGateRef.current.confirming) {
      return;
    }
    if (!isRecordingRef.current || isProcessingRef.current) {
      return;
    }
    const confirmAllowed = completionAllowed();
    if (!confirmAllowed && client?.isConnected && !reconnectPendingRef.current) {
      return;
    }

    actionGateRef.current.confirming = true;
    setError(null);
    stopDurationTracking();
    setIsProcessing(true);
    isProcessingRef.current = true;

    const attemptId = attemptGuardRef.current.next();

    try {
      await audio.stop();
      attemptGuardRef.current.assertCurrent(attemptId);

      setStatus({ kind: "uploading" });
      isRecordingRef.current = false;
      setIsRecording(false);

      const finalSeq = senderRef.current?.getFinalSeq() ?? -1;
      if (finalSeq < 0) {
        handleStreamingTranscriptionSuccess("", generateMessageId());
        return;
      }

      const transcriptText = await ensureFinalTranscript(finalSeq, attemptId);
      attemptGuardRef.current.assertCurrent(attemptId);
      if (!completionAllowed()) throw new Error("VOICE_AUTH_REQUIRED");
      handleStreamingTranscriptionSuccess(transcriptText, generateMessageId());
    } catch (err) {
      if (err instanceof Error && err.name === "AttemptCancelledError") {
        return;
      }
      handleDictationFailure(err);
    } finally {
      actionGateRef.current.confirming = false;
    }
  }, [
    audio,
    client,
    completionAllowed,
    handleDictationFailure,
    handleStreamingTranscriptionSuccess,
    stopDurationTracking,
    ensureFinalTranscript,
  ]);

  const retryFailedDictation = useCallback(async () => {
    if (!captureAllowed() || actionGateRef.current.confirming || isProcessingRef.current) return;
    if (!senderRef.current?.hasSegments()) {
      return;
    }
    setError(null);
    setStatus({ kind: "uploading" });
    setIsProcessing(true);
    isProcessingRef.current = true;
    const attemptId = attemptGuardRef.current.next();

    try {
      if (!client?.isConnected) {
        throw new Error(t("common.errors.daemonClientDisconnected"));
      }
      senderRef.current.resetStreamForReplay();
      const finalSeq = senderRef.current.getFinalSeq();
      const text = await ensureFinalTranscript(finalSeq, attemptId);
      attemptGuardRef.current.assertCurrent(attemptId);
      if (!completionAllowed()) throw new Error("VOICE_AUTH_REQUIRED");
      handleStreamingTranscriptionSuccess(text, generateMessageId());
    } catch (err) {
      if (err instanceof Error && err.name === "AttemptCancelledError") {
        return;
      }
      handleDictationFailure(err);
    }
  }, [
    client,
    captureAllowed,
    completionAllowed,
    ensureFinalTranscript,
    handleDictationFailure,
    handleStreamingTranscriptionSuccess,
    t,
  ]);

  const discardFailedDictation = useCallback(() => {
    attemptGuardRef.current.cancel();
    wakeDelivery();
    setIsProcessing(false);
    isProcessingRef.current = false;
    setDuration(0);
    setStatus({ kind: "idle" });
    setError(null);
    retainTailRef.current = false;
    clearStreamingState();
    removeRecording();
  }, [clearStreamingState, removeRecording, wakeDelivery]);

  const canSaveRecording =
    !!keptKey &&
    (awaitsDictationDecision(status) || status.kind === "waiting") &&
    !!senderRef.current?.hasSegments();

  const saveRecording = useCallback(async () => {
    const segments = senderRef.current?.getSegments();
    if (!segments?.length) return;
    try {
      await saveFileToDevice(buildDictationRecordingWav(segments), dictationRecordingFileName(), {
        isActive: () => true,
        mimeType: "audio/wav",
        unbounded: true,
      });
    } catch (err) {
      reportError(err, "Failed to save the recording");
    }
  }, [reportError]);

  // Stops the microphone and leaves the recording to be retried, saved or discarded.
  const keepActiveRecording = useCallback(() => {
    const active =
      isRecordingRef.current || isProcessingRef.current || actionGateRef.current.starting;
    if (!active) return;
    attemptGuardRef.current.cancel();
    wakeDelivery();
    senderRef.current?.cancel();
    isRecordingRef.current = false;
    isProcessingRef.current = false;
    setIsRecording(false);
    setIsProcessing(false);
    stopDurationTracking();
    setStatus({ kind: "failed", kept: true });
    retainTailRef.current = true;
    // Nothing new starts until the microphone has closed.
    pendingAudioStopsRef.current++;
    tailStopRef.current = audioStopRef
      .current()
      .catch(() => undefined)
      .then(() => {
        pendingAudioStopsRef.current--;
        // Nothing was recorded at all, so there is nothing to offer.
        if (retainTailRef.current && !senderRef.current?.hasSegments()) setStatus({ kind: "idle" });
        return;
      });
  }, [stopDurationTracking, wakeDelivery]);

  const reset = useCallback(() => {
    attemptGuardRef.current.cancel();
    wakeDelivery();
    setIsRecording(false);
    isRecordingRef.current = false;
    setIsProcessing(false);
    isProcessingRef.current = false;
    stopDurationTracking();
    setDuration(0);
    setError(null);
    setStartError(null);
    setStatus({ kind: "idle" });
    retainTailRef.current = false;
    clearStreamingState();
    recordingRef.current?.release();
    recordingRef.current = null;
  }, [clearStreamingState, stopDurationTracking, wakeDelivery]);

  const accessActionsRef = useRef({ cancel: cancelDictation, confirm: confirmDictation });
  accessActionsRef.current = { cancel: cancelDictation, confirm: confirmDictation };
  useEffect(() => {
    const attemptGuard = attemptGuardRef.current;
    const sender = senderRef.current;
    const audioStop = audioStopRef;
    const pendingAudioStops = pendingAudioStopsRef;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disconnectedInfo: unknown;
    reconnectPendingRef.current = false;
    const cancelIfActive = () => {
      if (keptKey) {
        keepActiveRecording();
      } else if (
        isRecordingRef.current ||
        isProcessingRef.current ||
        actionGateRef.current.starting ||
        sender?.hasSegments()
      )
        void accessActionsRef.current.cancel();
    };
    const restartIfRecording = () => {
      if (isRecordingRef.current && captureAllowed() && !sender?.getDictationId()) {
        void startNewStream("reconnect").catch((err) => {
          if (client?.isConnected && !reconnectPendingRef.current)
            reportError(err, "Failed to restart dictation stream after reconnect");
        });
      }
    };
    const reconcile = () => {
      if (timer) clearTimeout(timer);
      const info = serverId ? useSessionStore.getState().sessions[serverId]?.serverInfo : null;
      // Cached or expired status during an outage is not a revocation. Wait for
      // this host's new status before replaying, including after a long outage.
      if (!client?.isConnected) return;
      if (reconnectPendingRef.current) {
        // Only held audio waits for a new status. An unchanged status is never stored again,
        // so waiting while idle would leave the microphone dead until the computer's next change.
        const holdsAudio =
          isRecordingRef.current ||
          isProcessingRef.current ||
          actionGateRef.current.starting ||
          sender?.hasSegments();
        if (holdsAudio && info === disconnectedInfo) return;
        reconnectPendingRef.current = false;
        wakeDelivery();
      }
      const usage = serverId ? managedVoiceUsage(info) : null;
      if (!usage) {
        cancelIfActive();
      } else if (!managedVoiceAllowed(info) && isRecordingRef.current) {
        // Stop capture, but let the last authorized segment finish and preserve its text.
        void accessActionsRef.current.confirm();
      } else {
        restartIfRecording();
      }
      if (usage)
        timer = setTimeout(reconcile, Math.max(1, Date.parse(usage.expiresAt) - Date.now()));
    };
    const unsubscribe = useSessionStore.subscribe(reconcile);
    const disconnect = client?.subscribeConnectionStatus((next) => {
      if (next.status !== "connected") {
        if (!reconnectPendingRef.current)
          disconnectedInfo = serverId
            ? useSessionStore.getState().sessions[serverId]?.serverInfo
            : null;
        reconnectPendingRef.current = true;
        connectionRevisionRef.current++;
        // The open stream belonged to the old session. Keep its segments and drop the stream, so
        // a recording still in progress replays them on the new session once access is fresh.
        sender?.resetStreamForReplay();
        wakeDelivery();
      } else if (reconnectPendingRef.current) {
        disconnectedInfo = serverId
          ? useSessionStore.getState().sessions[serverId]?.serverInfo
          : null;
      }
      reconcile();
    });
    reconcile();
    let left = false;
    if (keptKey) {
      setIsRestoring(true);
      restoreRef.current = drainRef.current
        .then(() =>
          openKeptRecording({ serverId: serverId!, chatKey: recordingKey! }, reportStorageError),
        )
        .then((kept) => {
          if (!kept) return;
          if (left || sender?.hasSegments()) return kept.recording.release();
          recordingRef.current = kept.recording;
          sender?.loadSegments(kept.segments);
          setStatus({ kind: "failed", kept: true });
          return;
        })
        .catch(reportStorageError)
        .finally(() => {
          if (!left) setIsRestoring(false);
        });
    }
    return () => {
      left = true;
      unsubscribe();
      disconnect?.();
      if (timer) clearTimeout(timer);
      attemptGuard.cancel();
      wakeDelivery();
      audioOwnerRef.current = null;
      isRecordingRef.current = false;
      isProcessingRef.current = false;
      setIsRecording(false);
      setIsProcessing(false);
      setStatus({ kind: "idle" });
      stopDurationTracking();
      const recording = recordingRef.current;
      recordingRef.current = null;
      keptTailRef.current = recording;
      retainTailRef.current = false;
      sender?.clearAll();
      // A stopping capture can emit its final PCM after an await. Keep new starts
      // blocked until it has fully drained, even when the replacement host is allowed.
      pendingAudioStops.current++;
      drainRef.current = Promise.all([tailStopRef.current, audioStop.current()])
        .catch(() => {})
        .finally(() => {
          pendingAudioStops.current--;
          recording?.release();
        });
    };
  }, [
    client,
    serverId,
    stopDurationTracking,
    captureAllowed,
    reportError,
    startNewStream,
    wakeDelivery,
    keptKey,
    keepActiveRecording,
    recordingKey,
    reportStorageError,
  ]);

  useEffect(() => {
    const attemptGuard = attemptGuardRef.current;
    const audioStop = audioStopRef;
    disposedRef.current = false;
    return () => {
      disposedRef.current = true;
      attemptGuard.cancel();
      stopDurationTracking();
      void audioStop.current().catch(() => undefined);
      senderRef.current?.dispose();
    };
  }, [stopDurationTracking]);

  return {
    isRecording,
    isRecordingActive,
    isProcessing,
    partialTranscript,
    volume: audio.volume,
    duration,
    error,
    startError,
    clearStartError,
    status: status.kind === "recording" && audio.isPaused ? { kind: "paused" } : status,
    startDictation,
    cancelDictation,
    confirmDictation,
    retryFailedDictation,
    discardFailedDictation,
    canSaveRecording,
    saveRecording,
    keepDictation: keepActiveRecording,
    isRestoring,
    reset,
  };
}

export type {
  DictationStatus,
  UseDictationOptions,
  UseDictationResult,
} from "./use-dictation.shared";
