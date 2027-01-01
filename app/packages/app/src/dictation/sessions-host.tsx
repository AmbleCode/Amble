/** Runs each chat's dictation outside its composer, and shows those whose composer is off screen. */
import { useCallback, useEffect, useLayoutEffect } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { outputMute } from "@/audio/output-mute";
import { DictationOverlay } from "@/components/dictation-controls";
import { forgetLeftLiveDraft } from "@/composer/input/use-live-dictation-draft";
import { useToast } from "@/contexts/toast-context";
import { listKeptTargets } from "@/dictation/recording-store";
import {
  deliverDictationTranscript,
  ensureDictationTarget,
  findDictationComposer,
  hasDictationDestination,
  removeDictationTarget,
  useDictationSessions,
  type DictationTarget,
} from "@/dictation/sessions";
import { useDictation } from "@/hooks/use-dictation";
import { useSettings } from "@/hooks/use-settings";
import { useHostRuntimeClient } from "@/runtime/host-runtime";

export function DictationSessionsHost() {
  // Recordings left over from before a quit or reload.
  useEffect(() => {
    listKeptTargets()
      .then((targets) => {
        for (const { serverId, chatKey } of targets) ensureDictationTarget({ serverId, chatKey });
        return;
      })
      .catch((error: unknown) => console.error("[dictation] Failed to list recordings", error));
  }, []);
  const targets = useDictationSessions((state) => state.targets);
  return (
    <View style={styles.stack} pointerEvents="box-none">
      {Object.entries(targets).map(([key, target]) => (
        <Session key={key} id={key} target={target} />
      ))}
    </View>
  );
}

function Session({ id, target }: { id: string; target: DictationTarget }) {
  const { serverId, chatKey } = target;
  const client = useHostRuntimeClient(serverId);
  const toast = useToast();
  const muteWhileDictating = useSettings((settings) => settings.muteAudioWhileDictating);
  const attached = useDictationSessions((state) => state.attached[id]);

  const result = useDictation({
    serverId,
    client,
    recordingKey: chatKey,
    enableDuration: true,
    onTranscript: (text) => deliverDictationTranscript(id, text),
    onPartialTranscript: (text) => findDictationComposer(id)?.receivePartial?.(text),
    onError: (error) => {
      const composer = findDictationComposer(id);
      if (composer) composer.receiveError(error);
      else toast.error(error.message);
    },
    canStart: () => findDictationComposer(id)?.canStart() ?? true,
    canConfirm: () => findDictationComposer(id)?.canConfirm() ?? true,
  });

  useLayoutEffect(() => {
    useDictationSessions.setState((state) => ({ results: { ...state.results, [id]: result } }));
  });

  const { isRecording, isProcessing, isRestoring, status } = result;
  useEffect(() => {
    if (!isRecording || !muteWhileDictating) return;
    const lease = outputMute.acquire();
    return () => void lease.release();
  }, [isRecording, muteWhileDictating]);

  // With nowhere for a transcript to go, stop the microphone and keep the recording.
  const { keepDictation } = result;
  const stranded = !attached?.count && (isRecording || isProcessing);
  useEffect(() => {
    if (stranded && !hasDictationDestination(id)) keepDictation();
  }, [stranded, keepDictation, id]);

  const busy = isRecording || isProcessing || isRestoring || status.kind !== "idle";
  useEffect(() => {
    if (busy || attached?.count) return;
    forgetLeftLiveDraft(id);
    removeDictationTarget(id);
  }, [busy, attached?.count, id]);

  const { confirmDictation, cancelDictation, retryFailedDictation } = result;
  const finish = useCallback(() => void confirmDictation(), [confirmDictation]);
  const cancel = useCallback(() => void cancelDictation(), [cancelDictation]);
  const retry = useCallback(() => void retryFailedDictation(), [retryFailedDictation]);
  const { saveRecording } = result;
  const save = useCallback(() => void saveRecording(), [saveRecording]);

  if (attached?.onScreen || status.kind === "idle") return null;
  return (
    <View style={styles.card} testID="dictation-off-screen">
      <DictationOverlay
        volume={result.volume}
        duration={result.duration}
        isRecording={isRecording}
        isProcessing={isProcessing}
        status={status}
        errorText={status.kind === "failed" ? (result.error ?? undefined) : undefined}
        onCancel={cancel}
        onAccept={finish}
        onRetry={hasDictationDestination(id) ? retry : undefined}
        onDiscard={result.discardFailedDictation}
        onSave={result.canSaveRecording ? save : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: {
    position: "absolute",
    left: theme.spacing[4],
    right: theme.spacing[4],
    bottom: theme.spacing[6],
    alignItems: "center",
    gap: theme.spacing[2],
    zIndex: 1000,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
}));
