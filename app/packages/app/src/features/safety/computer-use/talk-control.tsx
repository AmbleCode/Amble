// Talk, it clicks: hold-to-talk or type a short command for an allowlisted app, preview the
// planned actions, then run through the host's computer-use permissions. Risky actions need the
// person's per-action approval (a one-use host confirmation token) before they run.
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { settingsStyles } from "@/styles/settings";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { getElectronHost } from "@/desktop/electron/host";
import {
  useHostRuntimeAgentDirectoryStatus,
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
} from "@/runtime/host-runtime";
import { useDictation } from "@/hooks/use-dictation";
import { useIsDictationReady } from "@/hooks/use-is-dictation-ready";
import { confirmDialog } from "@/utils/confirm-dialog";
import { canRunTalkPreview, type TalkBridgeInput, type TalkResponse } from "./talk-types";

type ComputerUseTalk = (input: TalkBridgeInput) => Promise<TalkResponse>;
const HOLD_LIMIT_MS = 20_000;

export function talkBridge(): ComputerUseTalk | null {
  const owner = getElectronHost()?.remoteOwner as { computerUseTalk?: ComputerUseTalk } | undefined;
  return typeof owner?.computerUseTalk === "function" ? owner.computerUseTalk : null;
}

export function TalkControlSetting({
  serverId,
  enabled,
  supported,
}: {
  serverId: string;
  enabled: boolean;
  supported: boolean;
}) {
  const bridge = talkBridge();
  if (!bridge) return null;
  return <TalkPanel bridge={bridge} serverId={serverId} enabled={enabled} supported={supported} />;
}

function holdButtonLabel(
  phase: "idle" | "opening" | "listening" | "transcribing",
  t: (key: string) => string,
) {
  if (phase === "opening" || phase === "listening") return t("talkControl.releaseToTranscribe");
  if (phase === "transcribing") return t("talkControl.transcribing");
  return t("talkControl.holdToTalk");
}

function useTalkHold({
  serverId,
  enabled,
  supported,
  busy,
  onTranscript,
  setResult,
  clearBeforeHold,
}: {
  serverId: string;
  enabled: boolean;
  supported: boolean;
  busy: boolean;
  onTranscript: (text: string) => void;
  setResult: (message: string) => void;
  clearBeforeHold: () => void;
}) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const directoryStatus = useHostRuntimeAgentDirectoryStatus(serverId);
  const dictationReady = useIsDictationReady({
    serverId,
    isConnected,
    agentDirectoryStatus: directoryStatus,
  });
  const [phase, setPhase] = useState<"idle" | "opening" | "listening" | "transcribing">("idle");
  const holdToken = useRef<symbol | null>(null);
  const releasedEarly = useRef<symbol | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const clearHoldTimer = () => {
    clearTimeout(holdTimer.current);
    holdTimer.current = undefined;
  };

  const dictation = useDictation({
    serverId,
    client,
    onTranscript: useCallback(
      (text: string) => {
        if (!holdToken.current) return;
        const next = text.trim().slice(0, 2100);
        if (!next) {
          setResult(t("talkControl.noWords"));
          return;
        }
        onTranscript(next);
      },
      [onTranscript, setResult, t],
    ),
    onError: useCallback(() => {
      setResult(t("talkControl.voiceUnavailable"));
    }, [setResult, t]),
  });

  const cancelHold = useCallback(() => {
    clearHoldTimer();
    const had = holdToken.current !== null;
    holdToken.current = null;
    releasedEarly.current = null;
    if (had) void dictation.cancelDictation();
    if (phaseRef.current !== "idle") setPhase("idle");
  }, [dictation]);

  useEffect(
    () => () => {
      clearHoldTimer();
      holdToken.current = null;
      releasedEarly.current = null;
      void dictation.cancelDictation();
    },
    [dictation],
  );

  const beginHold = useCallback(() => {
    if (!enabled || !supported || busy || phaseRef.current !== "idle") return;
    if (!dictationReady) {
      setResult(t("talkControl.voiceUnavailable"));
      return;
    }
    clearBeforeHold();
    const token = Symbol("talk-hold");
    holdToken.current = token;
    releasedEarly.current = null;
    setPhase("opening");
    clearHoldTimer();
    holdTimer.current = setTimeout(cancelHold, HOLD_LIMIT_MS);
    void (async () => {
      await dictation.startDictation();
      if (holdToken.current !== token) {
        void dictation.cancelDictation();
        return;
      }
      if (!dictation.isRecordingActive() || releasedEarly.current === token) {
        clearHoldTimer();
        holdToken.current = null;
        if (releasedEarly.current === token) void dictation.cancelDictation();
        setPhase("idle");
        return;
      }
      setPhase("listening");
    })();
  }, [
    busy,
    cancelHold,
    clearBeforeHold,
    dictation,
    dictationReady,
    enabled,
    setResult,
    supported,
    t,
  ]);

  const releaseHold = useCallback(() => {
    if (phaseRef.current === "opening") {
      releasedEarly.current = holdToken.current;
      return;
    }
    if (phaseRef.current !== "listening") return;
    clearHoldTimer();
    const token = holdToken.current;
    if (!token) return;
    setPhase("transcribing");
    void dictation.confirmDictation().finally(() => {
      if (holdToken.current === token) {
        holdToken.current = null;
        setPhase("idle");
      }
    });
  }, [dictation]);

  return { phase, beginHold, releaseHold, cancelHold };
}

function TalkActionButtons({
  usable,
  hasInputs,
  previewMatches,
  busy,
  idle,
  holding,
  onPreview,
  onRun,
  onStop,
}: {
  usable: boolean;
  hasInputs: boolean;
  previewMatches: boolean;
  busy: boolean;
  idle: boolean;
  holding: boolean;
  onPreview: () => void;
  onRun: () => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <Button
        variant="outline"
        size="sm"
        disabled={!usable || !hasInputs || busy || !idle}
        onPress={onPreview}
        accessibilityLabel={t("talkControl.preview")}
        testID="talk-preview"
      >
        {t("talkControl.preview")}
      </Button>
      <Button
        variant="default"
        size="sm"
        disabled={!usable || !previewMatches || busy || !idle}
        onPress={onRun}
        accessibilityLabel={t("talkControl.run")}
        testID="talk-run"
      >
        {t("talkControl.run")}
      </Button>
      {busy || holding ? (
        <Button
          variant="secondary"
          size="sm"
          onPress={onStop}
          accessibilityLabel={t("talkControl.stop")}
          testID="talk-stop"
        >
          {t("talkControl.stop")}
        </Button>
      ) : null}
    </View>
  );
}

function TalkPanel({
  bridge,
  serverId,
  enabled,
  supported,
}: {
  bridge: ComputerUseTalk;
  serverId: string;
  enabled: boolean;
  supported: boolean;
}) {
  const { t } = useTranslation();
  const [app, setApp] = useState("");
  const [command, setCommand] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [preview, setPreview] = useState<{ command: string; app: string } | null>(null);
  const appInput = useRef<EditingTextInputHandle | null>(null);
  const commandInput = useRef<EditingTextInputHandle | null>(null);
  const ticket = useRef<symbol | null>(null);

  const clearBeforeHold = useCallback(() => {
    setResult("");
    setPreview(null);
    setCommand("");
    commandInput.current?.replaceText("");
  }, []);

  const handleTranscript = useCallback((next: string) => {
    setCommand(next);
    commandInput.current?.replaceText(next);
    setPreview(null);
  }, []);

  const { phase, beginHold, releaseHold, cancelHold } = useTalkHold({
    serverId,
    enabled,
    supported,
    busy,
    onTranscript: handleTranscript,
    setResult,
    clearBeforeHold,
  });

  useEffect(() => {
    const onBlur = () => cancelHold();
    if (typeof window !== "undefined") window.addEventListener("blur", onBlur);
    return () => {
      if (typeof window !== "undefined") window.removeEventListener("blur", onBlur);
      ticket.current = null;
      cancelHold();
    };
  }, [cancelHold]);

  const invoke = useCallback(
    async (input: TalkBridgeInput, activeTicket: symbol) => {
      try {
        const response = await bridge(input);
        if (ticket.current !== activeTicket) return null;
        if (input.action === "request" && input.mode === "live" && response.confirmation) {
          const approved = await confirmDialog({
            title: t("talkControl.confirmTitle"),
            message: `${response.message}\n${t("talkControl.confirmHint")}`,
            confirmLabel: t("talkControl.confirmAction"),
            cancelLabel: t("talkControl.cancel"),
            destructive: true,
          });
          if (ticket.current !== activeTicket) return null;
          const settled = await bridge({
            action: "confirm",
            token: response.confirmation.token,
            approve: approved,
          });
          if (ticket.current !== activeTicket) return null;
          return settled;
        }
        return response;
      } catch {
        if (ticket.current === activeTicket) setResult(t("talkControl.failed"));
        return null;
      }
    },
    [bridge, t],
  );

  const inputValues = useCallback(
    () => ({ command: command.trim(), app: app.trim() }),
    [app, command],
  );

  const runPreview = useCallback(async () => {
    const input = inputValues();
    if (!enabled || !supported || busy || phase !== "idle") return;
    if (!input.command || !input.app) return;
    const activeTicket = Symbol("talk-preview");
    ticket.current = activeTicket;
    setBusy(true);
    setResult("");
    setPreview(null);
    try {
      const response = await invoke({ action: "request", ...input, mode: "dry-run" }, activeTicket);
      if (response) {
        setResult(response.message);
        if (canRunTalkPreview(response)) setPreview(input);
      }
    } finally {
      if (ticket.current === activeTicket) {
        ticket.current = null;
        setBusy(false);
      }
    }
  }, [busy, enabled, inputValues, invoke, phase, supported]);

  const runLive = useCallback(async () => {
    const input = inputValues();
    if (!preview || preview.command !== input.command || preview.app !== input.app) return;
    if (!enabled || !supported || busy || phase !== "idle") return;
    const activeTicket = Symbol("talk-live");
    ticket.current = activeTicket;
    setBusy(true);
    setResult("");
    setPreview(null);
    try {
      const response = await invoke({ action: "request", ...input, mode: "live" }, activeTicket);
      if (response) setResult(response.message);
    } finally {
      if (ticket.current === activeTicket) {
        ticket.current = null;
        setBusy(false);
      }
    }
  }, [busy, enabled, inputValues, invoke, phase, preview, supported]);

  const stop = useCallback(() => {
    ticket.current = null;
    setBusy(false);
    setPreview(null);
    cancelHold();
    setResult(t("talkControl.stopped"));
    void bridge({ action: "stop" }).catch(() => undefined);
  }, [bridge, cancelHold, t]);

  const trimmedApp = app.trim();
  const trimmedCommand = command.trim();
  const previewMatches =
    preview !== null &&
    preview.command === trimmedCommand &&
    preview.app === trimmedApp &&
    trimmedApp.length > 0 &&
    trimmedCommand.length > 0;
  const usable = enabled && supported;
  const holding = phase === "opening" || phase === "listening";

  return (
    <View style={styles.section} testID="talk-control">
      <Text style={settingsStyles.rowTitle}>{t("talkControl.title")}</Text>
      <Text style={settingsStyles.rowHint}>{t("talkControl.hint")}</Text>
      {!usable ? (
        <Text style={settingsStyles.rowHint}>{t("talkControl.needsComputerUse")}</Text>
      ) : null}
      <Text style={settingsStyles.rowTitle}>{t("talkControl.appLabel")}</Text>
      <FormTextInput
        ref={appInput}
        initialValue={app}
        editable={usable && !busy}
        placeholder={t("talkControl.appPlaceholder")}
        accessibilityLabel={t("talkControl.appLabel")}
        testID="talk-app-input"
        style={styles.input}
        onChangeText={(next) => {
          setApp(next.slice(0, 120));
          setPreview(null);
        }}
      />
      <View style={styles.row}>
        <Button
          variant="outline"
          size="sm"
          disabled={!usable || busy || phase === "transcribing"}
          accessibilityLabel={t("talkControl.holdToTalk")}
          testID="talk-hold"
          onPressIn={beginHold}
          onPressOut={releaseHold}
        >
          {holdButtonLabel(phase, t)}
        </Button>
        {phase !== "idle" ? (
          <Button
            variant="ghost"
            size="sm"
            onPress={cancelHold}
            accessibilityLabel={t("talkControl.cancel")}
            testID="talk-cancel"
          >
            {t("talkControl.cancel")}
          </Button>
        ) : null}
      </View>
      <Text style={settingsStyles.rowTitle}>{t("talkControl.commandLabel")}</Text>
      <FormTextInput
        ref={commandInput}
        initialValue={command}
        editable={usable && !busy && phase === "idle"}
        multiline
        accessibilityLabel={t("talkControl.commandLabel")}
        testID="talk-command-input"
        style={styles.command}
        onChangeText={(next) => {
          setCommand(next.slice(0, 2100));
          setPreview(null);
        }}
      />
      <TalkActionButtons
        usable={usable}
        hasInputs={trimmedApp.length > 0 && trimmedCommand.length > 0}
        previewMatches={previewMatches}
        busy={busy}
        idle={phase === "idle"}
        holding={holding}
        onPreview={() => void runPreview()}
        onRun={() => void runLive()}
        onStop={stop}
      />
      {result ? (
        <Text style={settingsStyles.rowHint} accessibilityRole="alert" testID="talk-result">
          {result}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: {
    gap: theme.spacing[2],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2], flexWrap: "wrap" },
  input: {
    backgroundColor: theme.colors.surface0,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    color: theme.colors.foreground,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    minHeight: 36,
  },
  command: {
    backgroundColor: theme.colors.surface0,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    color: theme.colors.foreground,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    minHeight: 72,
  },
}));
