import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Text,
  View,
  type LayoutChangeEvent,
  type ScrollView as NativeScrollView,
} from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { StyleSheet } from "react-native-unistyles";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import Mic from "lucide-react-native/icons/mic";
import MicOff from "lucide-react-native/icons/mic-off";
import Phone from "lucide-react-native/icons/phone";
import PhoneOff from "lucide-react-native/icons/phone-off";
import Volume2 from "lucide-react-native/icons/volume-2";
import VolumeX from "lucide-react-native/icons/volume-x";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";
import { ScrollView } from "@/components/ui/scroll-view";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useVoiceOptional, useVoiceTelemetryOptional } from "@/contexts/voice-context";
import { useSessionStore } from "@/stores/session-store";
import { deriveTurnActivity } from "@/agent-stream/turn-activity";
import type { Dot } from "./model";
import {
  liveCallVoiceFor,
  liveCallVoiceNotice,
  type LiveCallVoiceChoice,
} from "@/features/voice/reply-speech";
import { botsLiveVoiceResources } from "@/i18n/resources/bots-live-voice";
import { DotMascot } from "./mascot";
import { addCallTurn, type CallTurn } from "./call-turns";

type Voice = NonNullable<ReturnType<typeof useVoiceOptional>>;
type OrbMode = "connecting" | "listening" | "speaking" | "thinking" | "muted" | "ended";

const phaseLabels = {
  disabled: "Call ended",
  starting: "Connecting…",
  listening: "Listening",
  submitting: "Sending voice",
  waiting: "Thinking…",
  playing: "Speaking",
  stopping: "Ending call…",
} as const;

function orbModeFor(voice: Voice | null, inCall: boolean): OrbMode {
  if (!voice || !inCall) return "ended";
  if (voice.isMuted && voice.phase === "listening") return "muted";
  switch (voice.phase) {
    case "starting":
      return "connecting";
    case "playing":
      return "speaking";
    case "submitting":
    case "waiting":
      return "thinking";
    case "listening":
      return "listening";
    default:
      return "ended";
  }
}

/**
 * The live call with a bot. A calm stage: the bot's avatar in a living halo (it breathes while
 * listening, ripples while the bot speaks, turns while it thinks), the call's timer, the confirmed
 * back-and-forth as chat bubbles, and a dock of round controls. It opens beside the conversation on a
 * wide screen and takes the whole view on a compact one, and lays itself out from the room it has.
 * It reads the existing voice runtime; it starts no call of its own except "Call again", records only
 * the confirmed captions the runtime already shows and grants nothing.
 */
export function BotsCallPanel({ dot, onClose }: { dot: Dot | null; onClose(): void }) {
  const { t } = useTranslation();
  const voice = useVoiceOptional();
  const compactForm = useIsCompactFormFactor();
  const [width, setWidth] = useState(0);
  const inCall = !!voice && voice.phase !== "disabled";
  const mode = orbModeFor(voice, inCall);
  const turns = useCallTranscript(voice);
  const progress = useCallProgressSummary(voice, inCall);
  const duration = useCallDuration(inCall ? (voice?.callStartedAt ?? null) : null);
  const name = dot?.name || t("Specialist");
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setWidth(Math.round(event.nativeEvent.layout.width));
  }, []);
  // The orb grows with the room: a narrow desktop pane, a phone and a wide window each get a fit.
  let orbSize = 112;
  if (width >= 560) orbSize = 156;
  else if (width >= 400 || compactForm) orbSize = 132;
  const status = statusLine(t, voice, inCall);
  const connecting = inCall && mode === "connecting";
  // The live call names the Bot it is calling, the way the phone call screen does, with the
  // reference's big centered orb underneath.
  const headline = callHeadline(t, name, connecting);
  const showTimer = timerVisible(inCall, voice?.callStartedAt, duration);
  const voiceChoice = useMemo(() => liveCallVoiceFor(dot?.voice), [dot?.voice]);
  const voiceNote = inCall
    ? liveCallVoiceNotice(voiceChoice, voice?.botVoiceStatus ?? "none")
    : null;

  const [transcriptOpen, setTranscriptOpen] = useState(true);
  const toggleTranscript = useCallback(() => setTranscriptOpen((open) => !open), []);
  const statusSentence = callStatusSentence(t, connecting, headline, name, status);

  return (
    <View style={styles.root} testID="bot-call-panel" onLayout={onLayout}>
      <View style={styles.column}>
        <View style={styles.stage}>
          <Text style={styles.name} numberOfLines={1} accessibilityRole="header">
            {headline}
          </Text>
          <CallOrb mode={mode} size={orbSize} dot={dot} />
          <View
            style={styles.statusRow}
            accessibilityLiveRegion="polite"
            accessibilityLabel={statusSentence}
            role="status"
            testID="bot-call-panel-status"
          >
            <StatusBadge label={status} variant={badgeVariant(mode)} />
            {showTimer ? (
              <Text style={styles.timer} testID="bot-call-panel-timer">
                {duration}
              </Text>
            ) : null}
          </View>
          {progress ? (
            <Text
              style={styles.progress}
              accessibilityLiveRegion="polite"
              numberOfLines={2}
              testID="bot-call-panel-progress"
            >
              {progress}
            </Text>
          ) : null}
          <LevelBars mode={mode} />
        </View>
        {voiceNote ? (
          <Text style={styles.voiceNotice} testID="bot-call-panel-voice-notice">
            {t(`botsLiveVoice.${voiceNote}`, {
              defaultValue: botsLiveVoiceResources.en[voiceNote],
            })}
          </Text>
        ) : null}
        <CallTranscript
          turns={turns}
          name={name}
          inCall={inCall}
          open={transcriptOpen}
          onToggle={toggleTranscript}
        />
        <CallDock
          voice={voice}
          voiceChoice={voiceChoice}
          inCall={inCall}
          onClose={onClose}
          compact={width > 0 && width < 380}
        />
      </View>
    </View>
  );
}

function statusLine(t: (key: string) => string, voice: Voice | null, inCall: boolean): string {
  if (!voice || !inCall) return t("Call ended");
  if (voice.isMuted && voice.phase === "listening") return t("Microphone muted");
  return t(phaseLabels[voice.phase]);
}

function callHeadline(
  t: ReturnType<typeof useTranslation>["t"],
  name: string,
  connecting: boolean,
): string {
  return connecting ? t("Calling {{name}}…", { name }) : name;
}

function callStatusSentence(
  t: ReturnType<typeof useTranslation>["t"],
  connecting: boolean,
  headline: string,
  name: string,
  status: string,
): string {
  return connecting ? headline : t("{{name}}: {{status}}", { name, status });
}

function timerVisible(
  inCall: boolean,
  callStartedAt: number | null | undefined,
  duration: string,
): boolean {
  return inCall ? callStartedAt != null : duration !== "0:00";
}

function badgeVariant(mode: OrbMode): StatusBadgeVariant {
  if (mode === "ended" || mode === "thinking") return "muted";
  if (mode === "muted" || mode === "connecting") return "warning";
  return "success";
}

/** The confirmed back-and-forth of the current call; a finished call stays readable until the next. */
function useCallTranscript(voice: Voice | null): CallTurn[] {
  const [turns, setTurns] = useState<CallTurn[]>([]);
  const nextId = useRef(0);
  const callKey = useRef<number | null>(null);
  const callStartedAt = voice?.callStartedAt ?? null;
  const userCaption = voice?.userCaption ?? "";
  const assistantCaption = voice?.assistantCaption ?? "";
  useEffect(() => {
    if (callStartedAt === null || callKey.current === callStartedAt) return;
    callKey.current = callStartedAt;
    setTurns([]);
  }, [callStartedAt]);
  useEffect(() => {
    if (userCaption) setTurns((current) => addCallTurn(current, "you", userCaption, nextId));
  }, [userCaption]);
  useEffect(() => {
    if (assistantCaption)
      setTurns((current) => addCallTurn(current, "bot", assistantCaption, nextId));
  }, [assistantCaption]);
  return turns;
}

/**
 * The running turn's latest work item as a short spoken/visible status note. It reads the
 * canonical agent stream so a long tool run no longer feels silent while the call waits.
 */
function useCallProgressSummary(voice: Voice | null, inCall: boolean): string | null {
  const { t } = useTranslation();
  const serverId = inCall ? (voice?.activeServerId ?? null) : null;
  const agentId = inCall ? (voice?.activeAgentId ?? null) : null;
  const activityKey = useSessionStore((state) => {
    if (!serverId || !agentId) return null;
    const session = state.sessions[serverId];
    if (!session) return null;
    const items = [
      ...(session.agentStreamTail.get(agentId) ?? []),
      ...(session.agentStreamHead.get(agentId) ?? []),
    ];
    const activity = deriveTurnActivity(items);
    if (!activity) return null;
    return activity.kind === "tool" ? `tool:${activity.name}` : activity.kind;
  });
  if (!inCall || !activityKey) return null;
  if (voice?.phase !== "waiting" && voice?.phase !== "submitting") {
    if (voice?.phase !== "listening") return null;
    return t("botsLiveVoice.progress.lastActivity", {
      defaultValue: "Last activity: {{activity}}",
      activity: activityKey.startsWith("tool:")
        ? t("botsLiveVoice.progress.running", {
            defaultValue: "Running {{tool}}",
            tool: activityKey.slice(5),
          })
        : activityLabel(t, activityKey),
    });
  }
  if (activityKey.startsWith("tool:")) {
    return t("botsLiveVoice.progress.running", {
      defaultValue: "Running {{tool}}",
      tool: activityKey.slice(5),
    });
  }
  return activityLabel(t, activityKey);
}

function activityLabel(t: (key: string, options: Record<string, string>) => string, key: string) {
  if (key === "drafting") {
    return t("botsLiveVoice.progress.writing", { defaultValue: "Writing the reply" });
  }
  return t("botsLiveVoice.progress.thinking", { defaultValue: "Thinking through the next step" });
}

function useCallDuration(startedAt: number | null): string {
  const active = useRetainedPanelActive();
  const [clock, setClock] = useState(Date.now);
  const lastKnown = useRef("0:00");
  useEffect(() => {
    if (!startedAt || !active) return;
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt, active]);
  if (startedAt) {
    const elapsed = Math.max(0, Math.floor((clock - startedAt) / 1000));
    lastKnown.current = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
  }
  // After the call the last time stays up, so the length of the call is not lost.
  return lastKnown.current;
}

// ---------------------------------------------------------------------------------------------
// The orb
// ---------------------------------------------------------------------------------------------

function CallOrb({ mode, size, dot }: { mode: OrbMode; size: number; dot: Dot | null }) {
  const reduceMotion = useReducedMotion();
  const telemetry = useVoiceTelemetryOptional();
  const breathe = useSharedValue(0);
  const ripple = useSharedValue(0);
  const spin = useSharedValue(0);
  const level = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(breathe);
    cancelAnimation(ripple);
    cancelAnimation(spin);
    breathe.value = 0;
    ripple.value = 0;
    spin.value = 0;
    if (reduceMotion) return;
    if (mode === "listening" || mode === "connecting") {
      breathe.value = withRepeat(
        withTiming(1, {
          duration: mode === "connecting" ? 900 : 2400,
          easing: Easing.inOut(Easing.sin),
        }),
        -1,
        true,
      );
    } else if (mode === "speaking") {
      ripple.value = withRepeat(
        withTiming(1, { duration: 2200, easing: Easing.out(Easing.quad) }),
        -1,
        false,
      );
    } else if (mode === "thinking") {
      spin.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.linear }), -1, false);
    }
  }, [mode, reduceMotion, breathe, ripple, spin]);

  const volume = telemetry?.volume ?? 0;
  useEffect(() => {
    const live = mode === "speaking" || mode === "listening";
    level.value = withTiming(live ? Math.min(1, volume * 1.6) : 0, { duration: 140 });
  }, [volume, mode, level]);

  const glow = useAnimatedStyle(() => ({
    opacity: interpolate(breathe.value, [0, 1], [0.16, 0.3]) + level.value * 0.18,
    transform: [{ scale: interpolate(breathe.value, [0, 1], [1, 1.06]) + level.value * 0.12 }],
  }));
  const ringOne = useAnimatedStyle(() => rippleStyle(ripple.value, 0));
  const ringTwo = useAnimatedStyle(() => rippleStyle(ripple.value, 1 / 3));
  const ringThree = useAnimatedStyle(() => rippleStyle(ripple.value, 2 / 3));
  const arc = useAnimatedStyle(() => ({
    opacity: mode === "thinking" ? 1 : 0,
    transform: [{ rotate: `${spin.value * 360}deg` }],
  }));

  const halo = Math.round(size * 1.5);
  const ring = { width: size, height: size, borderRadius: size };
  return (
    <View
      style={[styles.orbBox, { width: halo, height: halo }]}
      testID={`bot-call-orb-${mode}`}
      dataSet={{ motion: reduceMotion ? "reduced" : "full" }}
    >
      <Animated.View
        style={[styles.glow, { width: halo - 8, height: halo - 8, borderRadius: halo }, glow]}
      />
      <Animated.View style={[styles.ripple, ring, ringOne]} />
      <Animated.View style={[styles.ripple, ring, ringTwo]} />
      <Animated.View style={[styles.ripple, ring, ringThree]} />
      <Animated.View
        style={[styles.arc, { width: size + 18, height: size + 18, borderRadius: size }, arc]}
      />
      <View style={[styles.avatar, ring, mode === "ended" ? styles.avatarDim : null]}>
        {dot ? (
          <DotMascot identity={dot.id} size={Math.round(size * 0.78)} voiceLevel={level} />
        ) : null}
      </View>
    </View>
  );
}

function rippleStyle(progress: number, offset: number) {
  "worklet";
  const phase = (progress + offset) % 1;
  return {
    opacity: progress === 0 ? 0 : interpolate(phase, [0, 1], [0.38, 0]),
    transform: [{ scale: interpolate(phase, [0, 1], [1, 1.4]) }],
  };
}

// ---------------------------------------------------------------------------------------------
// Level bars
// ---------------------------------------------------------------------------------------------

const BAR_WEIGHTS = [0.55, 0.85, 1, 0.85, 0.55];

/** A quiet five-bar level meter: it follows the voice level while someone is talking, rests otherwise. */
function LevelBars({ mode }: { mode: OrbMode }) {
  const reduceMotion = useReducedMotion();
  const telemetry = useVoiceTelemetryOptional();
  const live = !reduceMotion && (mode === "listening" || mode === "speaking");
  const level = live ? Math.min(1, (telemetry?.volume ?? 0) * 1.6) : 0;
  return (
    <View
      style={styles.bars}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      testID="bot-call-level"
    >
      {BAR_WEIGHTS.map((weight, index) => (
        <View
          // eslint-disable-next-line react/no-array-index-key -- Fixed five-bar meter.
          key={index}
          style={[
            styles.bar,
            mode === "ended" ? styles.barIdle : null,
            { height: 4 + Math.round(level * weight * 16) },
          ]}
        />
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Transcript
// ---------------------------------------------------------------------------------------------

function CallTranscript({
  turns,
  name,
  inCall,
  open,
  onToggle,
}: {
  turns: CallTurn[];
  name: string;
  inCall: boolean;
  open: boolean;
  onToggle(): void;
}) {
  const { t } = useTranslation();
  const scroll = useRef<NativeScrollView>(null);
  const lastTurn = turns[turns.length - 1];
  const lastText = lastTurn?.text;
  useEffect(() => {
    if (open && turns.length > 0) scroll.current?.scrollToEnd({ animated: true });
  }, [open, turns.length, lastText]);
  let empty = null;
  if (turns.length === 0) {
    empty = (
      <Text style={styles.empty}>
        {inCall ? t("Say something. I'm listening.") : t("The conversation will appear here.")}
      </Text>
    );
  }
  const toggleLabel = open ? t("Hide transcript") : t("Show transcript");
  return (
    <View style={[styles.transcriptWrap, open ? styles.transcriptOpen : null]}>
      <View style={styles.transcriptHeader}>
        <Text style={styles.transcriptTitle} accessibilityRole="header">
          {t("Transcript")}
        </Text>
        <Button
          size="sm"
          variant="ghost"
          leftIcon={open ? ChevronDown : ChevronUp}
          accessibilityLabel={toggleLabel}
          accessibilityState={{ expanded: open }}
          onPress={onToggle}
          testID="bot-call-transcript-toggle"
        >
          {toggleLabel}
        </Button>
      </View>
      {open ? (
        <ScrollView
          ref={scroll}
          style={styles.transcript}
          contentContainerStyle={styles.transcriptContent}
          showsVerticalScrollIndicator={false}
          testID="bot-call-transcript"
        >
          {empty}
          {turns.map((turn) => (
            <View
              key={turn.id}
              style={[styles.turn, turn.role === "you" ? styles.turnYou : styles.turnBot]}
              testID={`bot-call-turn-${turn.role}`}
            >
              <Text style={styles.turnWho}>{turn.role === "you" ? t("You") : name}</Text>
              <Text selectable style={styles.turnText}>
                {turn.text}
              </Text>
            </View>
          ))}
          {turns.length > 0 ? (
            <Text style={styles.note}>
              {t(
                "Captions show confirmed text, not every sound. The full transcript stays in the chat.",
              )}
            </Text>
          ) : null}
        </ScrollView>
      ) : (
        <Text style={styles.lastHeard} numberOfLines={1} testID="bot-call-last-heard">
          {lastTurn
            ? `${lastTurn.role === "you" ? t("You") : name}: ${lastTurn.text}`
            : t("Nothing heard yet.")}
        </Text>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Dock
// ---------------------------------------------------------------------------------------------

function CallDock({
  voice,
  voiceChoice,
  inCall,
  onClose,
  compact,
}: {
  voice: Voice | null;
  voiceChoice: LiveCallVoiceChoice;
  inCall: boolean;
  onClose(): void;
  compact: boolean;
}) {
  const { t } = useTranslation();
  const lastTarget = useRef<{ serverId: string; agentId: string } | null>(null);
  if (voice?.activeServerId && voice.activeAgentId)
    lastTarget.current = { serverId: voice.activeServerId, agentId: voice.activeAgentId };
  const again = useCallback(() => {
    const target = lastTarget.current;
    if (voice && target)
      void voice.startVoice(target.serverId, target.agentId, { voice: voiceChoice.voice });
  }, [voice, voiceChoice]);
  const endCall = useCallback(() => {
    void voice?.stopVoice();
  }, [voice]);
  if (!inCall || !voice) {
    return (
      <View
        style={styles.dock}
        testID="bot-call-panel-actions"
        role="toolbar"
        aria-label={t("Call controls")}
      >
        <DockButton
          label="Call again"
          icon={Phone}
          variant="default"
          wide
          compact={compact}
          disabled={!voice || !lastTarget.current}
          onPress={again}
        />
        <DockButton label="Close" variant="ghost" wide compact={compact} onPress={onClose} />
      </View>
    );
  }
  return (
    <View
      style={styles.dock}
      testID="bot-call-panel-actions"
      role="toolbar"
      aria-label={t("Call controls")}
    >
      <DockButton
        label={voice.isMuted ? "Unmute" : "Mute"}
        icon={voice.isMuted ? MicOff : Mic}
        variant={voice.isMuted ? "destructive" : "secondary"}
        compact={compact}
        disabled={voice.isVoiceSwitching}
        pressed={voice.isMuted}
        onPress={voice.toggleMute}
      />
      <DockButton
        label="End call"
        icon={PhoneOff}
        variant="destructive"
        wide
        compact={compact}
        disabled={voice.phase === "stopping"}
        onPress={endCall}
      />
      <DockButton
        label={voice.isOutputMuted ? "Sound off" : "Sound"}
        icon={voice.isOutputMuted ? VolumeX : Volume2}
        variant={voice.isOutputMuted ? "outline" : "secondary"}
        compact={compact}
        disabled={voice.isVoiceSwitching}
        pressed={voice.isOutputMuted}
        onPress={voice.toggleOutputMute}
      />
    </View>
  );
}

function DockButton({
  label,
  icon,
  variant,
  wide = false,
  compact,
  disabled,
  pressed,
  onPress,
}: {
  label: string;
  pressed?: boolean;
  icon?: React.ComponentProps<typeof Button>["leftIcon"];
  variant: "default" | "secondary" | "outline" | "ghost" | "destructive";
  wide?: boolean;
  compact: boolean;
  disabled?: boolean;
  onPress(): void;
}) {
  const { t } = useTranslation();
  const diameter = compact ? 48 : 56;
  const shape = useMemo(
    () =>
      wide
        ? { minWidth: diameter * 1.7, height: diameter, borderRadius: diameter }
        : { width: diameter, height: diameter, borderRadius: diameter },
    [wide, diameter],
  );
  return (
    <View style={styles.dockItem}>
      <Button
        size="md"
        variant={variant}
        leftIcon={icon}
        accessibilityLabel={t(label)}
        aria-pressed={pressed}
        disabled={disabled}
        onPress={onPress}
        style={shape}
      >
        {wide ? t(label) : undefined}
      </Button>
      {wide ? null : <Text style={styles.dockLabel}>{t(label)}</Text>}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, minWidth: 0, alignItems: "center" },
  column: {
    flex: 1,
    minHeight: 0,
    width: "100%",
    maxWidth: 560,
    gap: theme.spacing[3],
  },
  stage: { alignItems: "center", gap: theme.spacing[2], paddingTop: theme.spacing[2] },
  bars: { flexDirection: "row", alignItems: "center", gap: 4, height: 20 },
  bar: { width: 4, borderRadius: 2, backgroundColor: theme.colors.accent },
  barIdle: { backgroundColor: theme.colors.foregroundMuted, opacity: 0.4 },
  orbBox: { alignItems: "center", justifyContent: "center" },
  glow: { position: "absolute", backgroundColor: theme.colors.accent, opacity: 0.2 },
  ripple: {
    position: "absolute",
    borderWidth: 2,
    borderColor: theme.colors.accent,
  },
  arc: {
    position: "absolute",
    borderWidth: 3,
    borderColor: "transparent",
    borderTopColor: theme.colors.accent,
  },
  avatar: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent,
  },
  avatarDim: { opacity: 0.55 },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.medium,
    maxWidth: "100%",
  },
  statusRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  progress: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
    paddingHorizontal: theme.spacing[4],
  },
  voiceNotice: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
    paddingHorizontal: theme.spacing[4],
  },
  timer: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontVariant: ["tabular-nums"],
  },
  transcriptWrap: {
    minHeight: 0,
    borderRadius: theme.borderRadius.xl,
    backgroundColor: theme.colors.surface0,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  transcriptOpen: { flex: 1 },
  transcriptHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: theme.spacing[3],
    paddingRight: theme.spacing[1],
    paddingVertical: theme.spacing[1],
  },
  transcriptTitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  lastHeard: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[3],
    paddingBottom: theme.spacing[3],
  },
  transcript: { flex: 1, minHeight: 0 },
  transcriptContent: {
    flexGrow: 1,
    justifyContent: "flex-end",
    gap: theme.spacing[2],
    padding: theme.spacing[3],
  },
  empty: { alignSelf: "center", color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  turn: {
    maxWidth: "88%",
    borderRadius: theme.borderRadius.xl,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    gap: 2,
  },
  turnYou: { alignSelf: "flex-end", backgroundColor: theme.colors.surface2 },
  turnBot: { alignSelf: "flex-start", backgroundColor: theme.colors.surface1 },
  turnWho: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  turnText: { fontSize: theme.fontSize.base, color: theme.colors.foreground, lineHeight: 22 },
  note: {
    alignSelf: "center",
    textAlign: "center",
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    paddingTop: theme.spacing[2],
  },
  dock: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "center",
    gap: theme.spacing[4],
    marginBottom: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    borderRadius: theme.borderRadius["2xl"],
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  dockItem: { alignItems: "center", gap: theme.spacing[1] },
  dockLabel: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
}));
