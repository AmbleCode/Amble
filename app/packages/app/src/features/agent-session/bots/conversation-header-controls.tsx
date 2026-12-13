import { useCallback } from "react";
import { View } from "react-native";
import { MessagesSquare, Monitor, Phone, PhoneOff, Plus, ScrollText } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { useIsCompactFormFactor } from "@/constants/layout";
import { Button } from "@/components/ui/button";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useToast } from "@/contexts/toast-context";
import { useVoiceOptional } from "@/contexts/voice-context";
import { useExecutionLocation } from "@/features/agent-session/execution-location";
import { liveCallVoiceFor } from "@/features/voice/reply-speech";
import { useLiveCallOptions } from "@/features/voice/live-call/use-live-call-options";
import { useThirdPartyAiAllowed } from "@/features/safety/third-party-ai-consent";
import { useSessionStore } from "@/stores/session-store";
import { useBrowserStore } from "@/desktop/browser/store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { findAgentBrowser, type OpenAgentBrowserPorts } from "./computer/open-agent-browser";
import { useBotTerminal } from "./computer/use-bot-terminal";
import { resolveVoiceUnavailableMessage } from "@/utils/server-info-capabilities";
import { tx, useRoomTranscriptAvailable } from "./project-room/transcript-access";

const ComputerIcon = withUnistyles(Monitor, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
}));
const ChatsIcon = withUnistyles(MessagesSquare, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
}));
const TranscriptIcon = withUnistyles(ScrollText, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
}));
const CallIcon = withUnistyles(Phone, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
}));
const EndCallIcon = withUnistyles(PhoneOff, (theme) => ({
  color: theme.colors.statusDanger,
  size: theme.iconSize.md,
}));

/** Why a call cannot start from here, or null when it can. Pure so it can be tested. */
export function callUnavailableReason(input: {
  hasVoice: boolean;
  agentId: string | null;
  consent: boolean;
  otherCall: boolean;
  readiness: string | null;
}): string | null {
  if (!input.hasVoice) return "Voice is unavailable on this device.";
  if (!input.agentId) return "Send a message first, then call this bot.";
  if (input.otherCall) return "End the active call before calling this bot.";
  if (!input.consent) return "Allow managed voice in Settings before starting a call.";
  return input.readiness;
}

/**
 * Header controls for one bot conversation: start a new task, call the
 * bot, and open its computer. Presentation only. A call uses the existing voice runtime and its
 * consent and readiness checks; opening the computer grants no access and starts no capture.
 */
export function BotsConversationHeaderControls({
  active,
  isCurrent,
  serverId,
  agentId,
  onNewTask,
  dotId,
  savedVoice,
  openPanel,
  onShowChats,
  coordinatesRoom = false,
  computerShownElsewhere = false,
  onOpenAgentBrowser,
  agentBrowserPorts,
  workspaceId = null,
}: {
  active: boolean;
  isCurrent(): boolean;
  serverId: string;
  agentId: string | null;
  onNewTask(): void;
  dotId: string;
  /** The voice saved for this bot; a live call asks the computer to speak with it when it can. */
  savedVoice?: string;
  openPanel(kind: "computer" | "call" | "transcript", dotId: string): void;
  /** Opens the bot sidebar with this bot's chats expanded. */
  onShowChats?(): void;
  /**
   * This bot coordinates a project room. Only then does the room transcript button show, and only
   * on a host that offers the transcript to a session with Owner authority.
   */
  coordinatesRoom?: boolean;
  /** The bot's browser already has its own header button, so no second monitor is shown. */
  computerShownElsewhere?: boolean;
  /**
   * Shows the browser (or terminal) the bot is using. With it, the button appears only while the bot
   * has one of them (or a cloud desktop) and never opens the computer settings; without it the button
   * asks `openPanel` for the computer.
   */
  onOpenAgentBrowser?(dotId: string, hasTerminal: boolean): void;
  /** Where to look for the bot's browser; required for the button to appear with the callback above. */
  agentBrowserPorts?: Omit<OpenAgentBrowserPorts, "showBrowser">;
  /** The workspace the bot's chat runs in, where its terminal lives. */
  workspaceId?: string | null;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const compact = useIsCompactFormFactor();
  const retainedActive = useRetainedPanelActive();
  const interactive = active && retainedActive;
  const voice = useVoiceOptional();
  const consent = useThirdPartyAiAllowed("managed-voice");
  const serverInfo = useSessionStore((state) => state.sessions[serverId]?.serverInfo);
  const inCall =
    !!voice &&
    voice.phase !== "disabled" &&
    voice.activeServerId === serverId &&
    voice.activeAgentId === agentId;
  const otherCall = !!voice && voice.phase !== "disabled" && !inCall;
  const reason = callUnavailableReason({
    hasVoice: !!voice,
    agentId,
    consent,
    otherCall,
    readiness: resolveVoiceUnavailableMessage({ serverInfo, mode: "voice" }),
  });
  const liveOptions = useLiveCallOptions(serverId);

  const newTask = useCallback(() => {
    if (interactive && isCurrent()) onNewTask();
  }, [interactive, isCurrent, onNewTask]);
  const showChats = useCallback(() => {
    if (interactive && isCurrent()) onShowChats?.();
  }, [interactive, isCurrent, onShowChats]);
  const transcriptAvailable = useRoomTranscriptAvailable(serverId);
  const showTranscript = useCallback(() => {
    if (interactive && isCurrent()) openPanel("transcript", dotId);
  }, [interactive, isCurrent, openPanel, dotId]);
  // Re-evaluate when a browser opens or a tab is added, so the button follows the agent's work.
  const browsers = useBrowserStore((state) => state.browsersById);
  const layouts = useWorkspaceLayoutStore((state) => state.layoutByWorkspace);
  const terminal = useBotTerminal({
    serverId,
    workspaceId,
    enabled: interactive && onOpenAgentBrowser !== undefined && agentId !== null,
  });
  const hasTerminal = terminal.terminalId !== null;
  // The two subscriptions above only trigger this render; the lookup reads the same stores.
  const hasAgentBrowser =
    browsers !== undefined &&
    layouts !== undefined &&
    agentBrowserPorts !== undefined &&
    findAgentBrowser(dotId, agentBrowserPorts) !== null;
  // Only a Bot meant to run in Amble Cloud has a cloud desktop; a local Bot never starts one.
  const runsInCloud = useExecutionLocation(serverId)?.kind === "cloud";
  const hasCloudDesktop = runsInCloud && serverInfo?.features?.botCloudDesktop === true;
  // Wherever the Bot runs, the host's live view shows the screen it is using, so the button is
  // offered once the Bot has a chat on a host that advertises it.
  const hasLiveScreen = agentId !== null && serverInfo?.features?.botLiveBrowser === true;
  const showComputerButton =
    !computerShownElsewhere &&
    (!onOpenAgentBrowser || hasAgentBrowser || hasTerminal || hasCloudDesktop || hasLiveScreen);
  const openComputer = useCallback(() => {
    if (!interactive || !isCurrent()) return;
    if (onOpenAgentBrowser)
      onOpenAgentBrowser(dotId, hasTerminal || hasCloudDesktop || hasLiveScreen);
    else openPanel("computer", dotId);
  }, [
    interactive,
    isCurrent,
    openPanel,
    onOpenAgentBrowser,
    dotId,
    hasTerminal,
    hasCloudDesktop,
    hasLiveScreen,
  ]);
  const toggleCall = useCallback(() => {
    if (!interactive || !isCurrent() || !voice || !agentId) return;
    if (inCall) {
      void voice.stopVoice().catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : t("Could not end the call."));
      });
      return;
    }
    if (reason || voice.isVoiceSwitching || voice.isVoiceMode) return;
    // The live call panel opens with the call: beside the conversation on a wide screen, over it on
    // a compact one.
    openPanel("call", dotId);
    const botVoice = liveCallVoiceFor(savedVoice).voice;
    void voice
      .startVoice(serverId, agentId, {
        ...(botVoice ? { voice: botVoice } : {}),
        ...liveOptions,
      })
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : t("Could not start the call."));
      });
  }, [
    interactive,
    isCurrent,
    voice,
    agentId,
    inCall,
    reason,
    serverId,
    toast,
    t,
    openPanel,
    dotId,
    savedVoice,
    liveOptions,
  ]);

  const callLabel = inCall ? t("End call") : t("Call this bot");
  let callTooltip = t("Talk with this bot live");
  if (inCall) callTooltip = t("End the live call");
  else if (reason) callTooltip = t(reason);
  return (
    <View style={styles.group} testID="bot-header-controls">
      <Button
        size="sm"
        variant="ghost"
        leftIcon={Plus}
        onPress={newTask}
        disabled={!interactive}
        accessibilityLabel={t("New task")}
        testID="bot-header-new-task"
      >
        {compact ? null : t("Task")}
      </Button>
      {onShowChats ? (
        <ToolbarButton
          label={t("Tasks")}
          tooltip={t("See all tasks with this bot")}
          onPress={showChats}
          disabled={!interactive}
          testID="bot-header-tasks"
        >
          <ChatsIcon />
        </ToolbarButton>
      ) : null}
      {coordinatesRoom && transcriptAvailable ? (
        <ToolbarButton
          label={tx(t, "viewTranscript")}
          tooltip={tx(t, "viewTranscript")}
          onPress={showTranscript}
          disabled={!interactive}
          testID="bot-header-transcript"
        >
          <TranscriptIcon />
        </ToolbarButton>
      ) : null}
      <View>
        <ToolbarButton
          label={callLabel}
          tooltip={callTooltip}
          onPress={toggleCall}
          disabled={!interactive || (!inCall && reason !== null)}
          testID="bot-header-call"
        >
          {inCall ? <EndCallIcon /> : <CallIcon />}
        </ToolbarButton>
        {inCall ? (
          <View pointerEvents="none" style={styles.liveDot} testID="bot-header-call-live" />
        ) : null}
      </View>
      {showComputerButton ? (
        <ToolbarButton
          label={onOpenAgentBrowser ? t("Open agent browser") : t("Open computer")}
          tooltip={
            onOpenAgentBrowser
              ? t("See the browser this bot is controlling")
              : t("See and take over this bot's computer")
          }
          onPress={openComputer}
          disabled={!interactive}
          testID="bot-header-computer"
        >
          <ComputerIcon />
        </ToolbarButton>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  group: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  liveDot: {
    position: "absolute",
    top: 1,
    right: 1,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: theme.colors.statusWarning,
    borderWidth: 1,
    borderColor: theme.colors.surface0,
  },
}));
