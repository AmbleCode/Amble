import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useDictationAudioSource, useRpc, type PluginSurfaceProps } from "@amble/plugin/client";
import { copyText } from "@amble/plugin/client/ui";
import { SettingsSelect } from "@amble/plugin/client/ui";
import { dictationAction, type Action, type Snapshot } from "../shared/contracts";
import { LANGUAGES, MODELS, type Language, type ModelId } from "../shared/catalog";
import { DictationSession, type CaptureState } from "./session";

export function DictationPanel(props: PluginSurfaceProps) {
  return <DictationControls key={props.host.id} {...props} />;
}
export function DictationSettings(props: PluginSurfaceProps) {
  return <DictationControls key={props.host.id} {...props} scrollable={false} />;
}
export function DictationControls({
  theme,
  host,
  layout,
  scrollable = true,
}: PluginSurfaceProps & { scrollable?: boolean }) {
  const call = useRpc(dictationAction);
  const active = layout.visible !== false;
  const sessionRef = useRef<DictationSession | null>(null);
  const audio = useDictationAudioSource({
    serverId: host.id,
    active,
    onPcmSegment: (pcm) => sessionRef.current?.segment(pcm),
    onError: () => {
      void sessionRef.current?.fail("WHISPER_MICROPHONE_FAILED");
    },
    onInterruption: () => {
      void sessionRef.current?.fail("WHISPER_MICROPHONE_INTERRUPTED");
    },
  });
  const current = useRef({ call, audio });
  current.current = { call, audio };
  const [session] = useState(
    () =>
      new DictationSession({
        start: () => current.current.audio.start(),
        stop: () => current.current.audio.stop(),
        call: (action) => current.current.call(action),
        createId: () => `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      }),
  );
  sessionRef.current = session;
  const capture = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [status, setStatus] = useState<Snapshot | null>(null);
  const [executable, setExecutable] = useState("");
  const [model, setModel] = useState<ModelId>("tiny");
  const [language, setLanguage] = useState<Language>("auto");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const mounted = useRef(true);
  const visible = useRef(active);
  visible.current = active;
  const generation = useRef(0);
  const retireSurface = useCallback(() => {
    mounted.current = false;
    generation.current++;
    void session.dispose();
  }, [session]);
  useEffect(() => {
    mounted.current = true;
    session.activate();
    return retireSurface;
  }, [session, retireSurface]);
  useEffect(() => {
    if (!active) {
      generation.current++;
      void session.cancel();
    }
  }, [active, session]);
  useEffect(() => {
    if (!active) return;
    let disposed = false;
    let pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      const revision = generation.current;
      try {
        const value = await call({ kind: "status" });
        if (!disposed && revision === generation.current) setStatus(value);
      } catch {
        if (!disposed && revision === generation.current)
          setNotice("WHISPER_HOST_UNAVAILABLE: Reconnect to this computer and refresh.");
      } finally {
        pending = false;
      }
    };
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 2000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [active, call]);
  const action = useCallback(
    async (input: Action) => {
      if (busy || !active) return;
      const revision = ++generation.current;
      setBusy(true);
      setNotice(null);
      try {
        const value = await call(input);
        if (mounted.current && visible.current && revision === generation.current) setStatus(value);
      } catch {
        if (mounted.current && visible.current && revision === generation.current)
          setNotice(
            "WHISPER_ACTION_FAILED: Check the local CLI path or reconnect, then try again.",
          );
      } finally {
        if (mounted.current) setBusy(false);
      }
    },
    [busy, active, call],
  );
  const styles = useDictationStyles(theme, layout.compact);
  const onEditText = useCallback((text: string) => session.setText(text), [session]);
  const onCopyTranscript = useCallback(async () => {
    try {
      await copyText(capture.text);
      if (mounted.current) setNotice("Transcript copied.");
    } catch {
      if (mounted.current)
        setNotice("WHISPER_CLIPBOARD_DENIED: Select the transcript and copy it manually.");
    }
  }, [capture.text]);
  const content = (
    <>
      <Text style={styles.title}>Whisper dictation</Text>
      <Text style={styles.muted}>
        Runs on {host.label}. Audio goes to this computer after Stop &amp; transcribe. Models
        download from Hugging Face only when you choose Download.
      </Text>
      {status ? (
        <AvailableControls
          status={status}
          styles={styles}
          theme={theme}
          executable={executable}
          setExecutable={setExecutable}
          model={model}
          setModel={setModel}
          language={language}
          setLanguage={setLanguage}
          capture={capture}
          session={session}
          busy={busy}
          action={action}
        />
      ) : (
        <Text style={styles.text}>Connecting to this computer…</Text>
      )}
      {notice || capture.code || status?.code ? (
        <Text accessibilityRole="alert" style={styles.text}>
          {notice ?? `${capture.code ?? status?.code}: Try again or check the local CLI and model.`}
        </Text>
      ) : null}
      <Text style={styles.text}>Transcript</Text>
      <TextInput
        accessibilityLabel="Editable dictation transcript"
        value={capture.text}
        onChangeText={onEditText}
        maxLength={32_768}
        multiline
        style={styles.transcript}
      />
      <DictationButton
        label="Copy transcript"
        onPress={onCopyTranscript}
        disabled={!capture.text}
        styles={styles}
      />
      <Text style={styles.muted}>
        Disable stops extension work. Remove downloaded models before uninstalling if you want to
        free their storage. Amble retains plugin settings and model data after uninstall.
      </Text>
    </>
  );
  return scrollable ? (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {content}
    </ScrollView>
  ) : (
    <View style={styles.content}>{content}</View>
  );
}

function useDictationStyles(theme: PluginSurfaceProps["theme"], compact: boolean) {
  const styles = useMemo(
    () => ({
      content: {
        padding: compact ? 16 : 24,
        gap: 16,
        backgroundColor: theme.colors.surface0,
      },
      title: {
        fontSize: compact ? 20 : 24,
        color: theme.colors.foreground,
        fontWeight: "600" as const,
      },
      text: { color: theme.colors.foreground },
      muted: { color: theme.colors.foregroundMuted },
      input: {
        padding: 12,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: 8,
        color: theme.colors.foreground,
        minHeight: 44,
      },
      button: {
        padding: 12,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: 8,
        minHeight: 44,
        justifyContent: "center" as const,
      },
      primary: {
        backgroundColor: theme.colors.accent,
        padding: 12,
        borderRadius: 8,
        minHeight: 44,
        justifyContent: "center" as const,
      },
      primaryText: { color: theme.colors.accentForeground },
      transcript: {
        padding: 12,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: 8,
        color: theme.colors.foreground,
        minHeight: 120,
      },
      operation: { gap: 8 },
      scroll: { flex: 1 },
    }),
    [theme, compact],
  );
  return styles;
}
type DictationStyles = ReturnType<typeof useDictationStyles>;

function DictationButton({
  label,
  onPress,
  disabled = false,
  primary = false,
  styles,
}: {
  label: string;
  onPress(): void;
  disabled?: boolean;
  primary?: boolean;
  styles: DictationStyles;
}) {
  const accessibilityState = useMemo(() => ({ disabled }), [disabled]);
  const buttonStyle = useMemo(
    () => [primary ? styles.primary : styles.button, disabled ? { opacity: 0.5 } : undefined],
    [disabled, primary, styles],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={accessibilityState}
      disabled={disabled}
      onPress={onPress}
      style={buttonStyle}
    >
      <Text style={primary ? styles.primaryText : styles.text}>{label}</Text>
    </Pressable>
  );
}

const MODEL_OPTIONS = Object.entries(MODELS).map(([value, info]) => ({
  value: value as ModelId,
  label: `${info.label} · ${Math.round(info.bytes / 1_000_000)} MB`,
}));
const operationId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
function recordingLabel(capture: CaptureState): string {
  if (capture.phase === "recording")
    return `Recording · ${(capture.bytes / 32_000).toFixed(1)} / 30 seconds`;
  if (capture.phase === "starting") return "Requesting microphone access…";
  return "Transcribing…";
}

interface AvailableControlProps {
  status: Snapshot;
  styles: DictationStyles;
  theme: PluginSurfaceProps["theme"];
  executable: string;
  setExecutable(value: string): void;
  model: ModelId;
  setModel(value: ModelId): void;
  language: Language;
  setLanguage(value: Language): void;
  capture: CaptureState;
  session: DictationSession;
  busy: boolean;
  action(input: Action): Promise<void>;
}
function AvailableControls({
  status,
  styles,
  theme,
  executable,
  setExecutable,
  model,
  setModel,
  language,
  setLanguage,
  capture,
  session,
  busy,
  action,
}: AvailableControlProps) {
  const recording = capture.phase !== "idle";
  const operation = status.operation;
  const locked = busy || recording || !!operation;
  const ready =
    status.enabled && status.runtimeConfigured && status.installed.includes(model) && !operation;
  const button = (label: string, onPress: () => void, disabled = false, primary = false) => (
    <DictationButton
      label={label}
      onPress={onPress}
      disabled={disabled}
      primary={primary}
      styles={styles}
    />
  );
  return (
    <>
      <Text style={styles.text}>
        {status.enabled ? "Dictation enabled" : "Dictation disabled"} ·{" "}
        {status.runtimeConfigured
          ? "CLI path configured; compatibility checked when used"
          : "Local CPU Whisper CLI required"}
      </Text>
      <Text style={styles.muted}>
        Supply your trusted whisper.cpp CPU CLI. No executable is downloaded by this extension.
      </Text>
      <TextInput
        accessibilityLabel="Whisper CLI absolute path on this computer"
        placeholder="Absolute path to whisper-cli"
        placeholderTextColor={theme.colors.foregroundMuted}
        value={executable}
        onChangeText={setExecutable}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        editable={!locked}
      />
      {button(
        "Save CLI path",
        () => {
          void action({ kind: "configure", executable });
        },
        locked || !executable.trim(),
      )}
      {button(
        status.enabled ? "Disable dictation" : "Enable dictation",
        () => {
          void session.cancel();
          void action({ kind: "enable", enabled: !status.enabled });
        },
        busy,
      )}
      <SettingsSelect<ModelId>
        label="Model"
        value={model}
        options={MODEL_OPTIONS}
        onValueChange={setModel}
        disabled={locked}
      />
      {status.installed.includes(model) ? (
        <>
          <Text style={styles.text}>
            Model stored on this computer. Integrity is checked before each transcription.
          </Text>
          {button(
            "Remove downloaded model",
            () => {
              void action({ kind: "remove", model });
            },
            locked,
          )}
        </>
      ) : (
        button(
          `Download ${MODELS[model].label} (${Math.round(MODELS[model].bytes / 1_000_000)} MB)`,
          () => {
            void action({ kind: "download", model, operationId: operationId() });
          },
          locked,
          true,
        )
      )}
      {operation ? (
        <View style={styles.operation}>
          <Text accessibilityLiveRegion="polite" style={styles.text}>
            {operation.kind === "download"
              ? `Downloading ${Math.floor((operation.received / Math.max(1, operation.total)) * 100)}% · ${Math.round(operation.received / 1_000_000)} MB`
              : "Transcribing on this computer…"}
          </Text>
          {button(
            "Cancel current operation",
            () => {
              void action({ kind: "cancel", operationId: operation.id });
            },
            busy,
          )}
        </View>
      ) : null}
      <SettingsSelect<Language>
        label="Spoken language"
        value={language}
        options={LANGUAGES}
        onValueChange={setLanguage}
        disabled={locked}
      />
      {capture.phase === "idle" ? (
        button(
          "Start dictation",
          () => {
            void session.start(model, language);
          },
          !ready || busy,
          true,
        )
      ) : (
        <>
          <Text accessibilityLiveRegion="polite" style={styles.text}>
            {recordingLabel(capture)}
          </Text>
          {capture.phase === "recording"
            ? button(
                "Stop & transcribe",
                () => {
                  void session.finish();
                },
                false,
                true,
              )
            : null}
          {button("Cancel dictation", () => {
            void session.cancel();
          })}
        </>
      )}
      {!ready && !recording ? (
        <Text style={styles.muted}>
          Enable dictation, save a compatible CLI path and download the selected model to record.
        </Text>
      ) : null}
    </>
  );
}
