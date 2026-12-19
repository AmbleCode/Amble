import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createReplySpeechController, type ReplySpeechPort } from "./controller";
import { createDeviceSpeechPort } from "./port";
import { createHostSpeechPort } from "./host-port";
import { parseHostVoice } from "./host-voice";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { replyToSpokenSummary, replyToSpeechText } from "./speech-text";
import { useOptionalToast } from "@/contexts/toast-api-context";
import { useTranslation } from "react-i18next";
import type { ReplySpeechFailure } from "./failure";

export interface ReplySpeechValue {
  speakingId: string | null;
  /** Speak or stop one reply (markdown in, plain speech out). */
  toggle(id: string, markdown: string): void;
  /** Called once when a reply finishes arriving while this surface was watching. */
  onReplyLanded(id: string, markdown: string): void;
  /** True when this bot reads answers aloud; approvals are announced only then. */
  autoRead: boolean;
  /** Speaks one plain line, replacing other speech. */
  speakLine(id: string, text: string): void;
  /** Stops speech only when this id is the one being spoken. */
  stopIfSpeaking(id: string): void;
}

const ReplySpeechContext = createContext<ReplySpeechValue | null>(null);

export function useReplySpeechOptional(): ReplySpeechValue | null {
  return useContext(ReplySpeechContext);
}

/**
 * Mounts one speech controller for a conversation. Renders children without the context when this
 * device cannot speak or `disabled` (for example during a call), so no control is offered.
 */
export function ReplySpeechProvider({
  autoRead,
  disabled = false,
  voice,
  serverId,
  children,
}: {
  autoRead: boolean;
  disabled?: boolean;
  /** This bot's chosen on-device voice id. Absent uses the device default. */
  voice?: string;
  /** The computer whose voices read host-voice bots aloud. */
  serverId?: string;
  children: ReactNode;
}) {
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const client = useHostRuntimeClient(serverId ?? "");
  const deviceAvailable = useMemo(() => createDeviceSpeechPort() !== null, []);
  const clientRef = useRef(client);
  clientRef.current = client;
  const { t } = useTranslation();
  const toast = useOptionalToast();
  // Read-aloud that fails says so, with the code, instead of ending as if it had played.
  const reportFailure = useRef<(failure: ReplySpeechFailure) => void>(() => undefined);
  reportFailure.current = (failure) =>
    toast?.show(
      t("voicePreview.replyFailed.message", {
        reason: t(`voicePreview.replyFailed.${failure.kind}`),
        code: failure.code,
      }),
      { variant: "error", testID: "reply-speech-failed" },
    );
  const controller = useMemo(() => {
    const devicePort = createDeviceSpeechPort(() => voiceRef.current);
    const hostPort = createHostSpeechPort(
      () => clientRef.current,
      () => parseHostVoice(voiceRef.current),
    );
    // The bot's current voice picks the engine for each reply.
    const speak: ReplySpeechPort["speak"] = (text, onDone) => {
      if (parseHostVoice(voiceRef.current) !== null) return hostPort.speak(text, onDone);
      if (devicePort) return devicePort.speak(text, onDone);
      onDone();
      return () => undefined;
    };
    return createReplySpeechController(
      { speak },
      { onFailure: (_id, failure) => reportFailure.current(failure) },
    );
  }, []);
  useEffect(() => () => controller.dispose(), [controller]);
  useEffect(() => {
    if (disabled) controller.stop();
  }, [disabled, controller]);
  const speakingId = useSyncExternalStore(
    controller.subscribe,
    controller.getSpeakingId,
    controller.getSpeakingId,
  );
  const value = useMemo<ReplySpeechValue>(
    () => ({
      speakingId,
      toggle: (id, markdown) => controller.toggle(id, replyToSpeechText(markdown)),
      onReplyLanded: (id, markdown) => {
        if (autoRead) controller.speak(id, replyToSpokenSummary(markdown));
      },
      autoRead,
      speakLine: (id, text) => controller.speak(id, text),
      stopIfSpeaking: (id) => {
        if (controller.getSpeakingId() === id) controller.stop();
      },
    }),
    [controller, speakingId, autoRead],
  );
  // A host voice needs a connected computer; a device voice needs a local engine.
  const supported = parseHostVoice(voice) !== null ? client !== null : deviceAvailable;
  if (!supported || disabled)
    return <ReplySpeechContext.Provider value={null}>{children}</ReplySpeechContext.Provider>;
  return <ReplySpeechContext.Provider value={value}>{children}</ReplySpeechContext.Provider>;
}
